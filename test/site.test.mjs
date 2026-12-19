// Browser smoke test of the built site (run after `npm run build`): filters, grouping, gallery, downloads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { startServer } from '../src/build/serve.mjs';
import { chromePath } from '../src/build/capture.mjs';
import { featuredProjects, depthRoles, frameworkSummaries, ASSET_VERSION } from '../src/build/html.mjs';
import { renderCv } from '../src/build/print.mjs';
import { compareProjects, orderProjects } from '../src/site/js/project-order.js';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '..');
const ready = existsSync(resolve(ROOT, 'dist/index.html'));

test('CV omits education dates, including legacy years, while retaining role dates and escaped credentials', () => {
  const career = JSON.parse(readFileSync(resolve(ROOT, 'career/career.json'), 'utf8'));
  const site = JSON.parse(readFileSync(resolve(ROOT, 'config/site.json'), 'utf8'));
  const html = renderCv({
    site,
    career: { ...career, education: [
      { institution: 'Example & Institute', degree: 'B.S., Computing', year: '1985' },
      { institution: 'Another University', degree: 'M.S., Systems' },
    ] },
    selected: [],
  });
  const education = html.split('<h2>Education</h2>')[1].split('</section>')[0];
  assert.equal(education, '<ul><li><b>Example &amp; Institute</b>, B.S., Computing</li><li><b>Another University</b>, M.S., Systems</li></ul>');
  assert.doesNotMatch(html, /\b1985\b|undefined/);
  assert.match(html, /Jul 2023 – Present/);
});

test('CV selected work uses a portfolio introduction and omits role labels', () => {
  const career = JSON.parse(readFileSync(resolve(ROOT, 'career/career.json'), 'utf8'));
  const site = JSON.parse(readFileSync(resolve(ROOT, 'config/site.json'), 'utf8'));
  const selected = [
    { title: 'A & B', summary: 'A working prototype.', contribution: { role: 'built' } },
    { title: 'Shared work', summary: 'A joint project.', contribution: { role: 'co-built' } },
  ];
  const html = renderCv({ site, career, selected });
  const work = html.split('<h2>Selected work since 2026</h2>')[1].split('</section>')[0];
  assert.equal(work, `<p class="lead">From the portfolio at ${site.siteUrl}</p>
<ul><li><b>A &amp; B</b>: A working prototype.</li><li><b>Shared work</b>: A joint project.</li></ul>`);
  assert.deepEqual(selected.map(p => p.contribution.role), ['built', 'co-built']);
});

test('featured projects honor the flag and reject invalid selections', () => {
  const projects = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(featuredProjects({ enabled: false, projects: ['missing'] }, projects), []);
  assert.deepEqual(featuredProjects({ enabled: true, projects: ['b', 'a'] }, projects), [projects[1], projects[0]]);
  for (const ids of [['a', 'a'], ['missing'], ['a', 'b', 'c', 'd']]) {
    assert.throws(() => featuredProjects({ enabled: true, projects: ids }, projects));
  }
});

test('project sorting keeps builders first even when advisory work is newer or alphabetically earlier', () => {
  const projects = [
    { id: 'advisor', title: 'Aardvark', contribution: { role: 'advisor-prof', date: '2026-11-30' } },
    { id: 'built', title: 'Alpha', contribution: { role: 'built', date: '2026-02-01' } },
    { id: 'co-built', title: 'Zebra', contribution: { role: 'co-built', date: '2026-03-01' } },
    { id: 'directed', title: 'Before', contribution: { role: 'directed', date: '2026-12-01' } },
  ];
  assert.deepEqual([...projects].sort(compareProjects).map(p => p.id), ['co-built', 'built', 'advisor', 'directed']);
  assert.deepEqual([...projects].sort((a, b) => compareProjects(a, b, 'title')).map(p => p.id), ['built', 'co-built', 'advisor', 'directed']);
});

test('default order places curated projects directly after their anchor within its role group', () => {
  const projects = [
    { id: 'anchor', title: 'Anchor', contribution: { role: 'built', date: '2026-11-10' } },
    { id: 'newer', title: 'Newer', contribution: { role: 'built', date: '2026-11-20' } },
    { id: 'middle', title: 'Middle', contribution: { role: 'co-built', date: '2026-11-01' } },
    { id: 'old-a', title: 'Old A', contribution: { role: 'built', date: '2026-09-01' } },
    { id: 'old-b', title: 'Old B', contribution: { role: 'built', date: '2026-07-01' } },
    { id: 'advisor', title: 'Advisor', contribution: { role: 'advisor-prof', date: '2026-12-01' } },
  ];
  assert.deepEqual(orderProjects(projects, { anchor: ['old-b', 'missing', 'advisor', 'old-a'] }).map(p => p.id),
    ['newer', 'anchor', 'old-b', 'old-a', 'middle', 'advisor']);
});

test('Depth combines builder counts and omits empty roles without changing project credits', () => {
  const roles = { built: 'Built', 'co-built': 'Co-built', directed: 'Directed', 'advisor-prof': 'Advisor/Prof' };
  const counts = { built: 3, 'co-built': 2, 'advisor-prof': 4 };
  assert.deepEqual(depthRoles(counts, roles), [['Built / Co-built', 5], ['Advisor/Prof', 4]]);
  assert.equal(counts.built, 3);
  assert.deepEqual(depthRoles({ 'co-built': 2, directed: 1 }, roles), [['Built / Co-built', 2], ['Directed', 1]]);
});

test('framework summaries merge Blockchain/Ethereum as a union and hide only the requested domain rows', () => {
  const projects = [
    { methodTags: ['blockchain'] }, { methodTags: ['ethereum'] },
    { methodTags: ['blockchain', 'ethereum'] }, { methodTags: ['open-source'] },
  ];
  const counts = { byMethod: { blockchain: 2, ethereum: 2, 'open-source': 1 }, byDomain: { collaboration: 2, 'creative-media': 1, commerce: 3 } };
  const vocab = { facets: { method: { tags: { blockchain: 'Blockchain', ethereum: 'Ethereum', 'open-source': 'Open source' } }, domain: { tags: { collaboration: 'Teams & collaboration', 'creative-media': 'Creative media & games', commerce: 'Commerce & payments' } } } };
  const summaries = frameworkSummaries(projects, counts, vocab);
  assert.deepEqual(summaries.methods.counts, { 'open-source': 1, 'blockchain,ethereum': 3 });
  assert.equal(summaries.methods.labels['blockchain,ethereum'], 'Blockchain & Ethereum');
  assert.deepEqual(summaries.domains.counts, { commerce: 3 });
  assert.equal(counts.byMethod.blockchain, 2, 'original tag counts remain intact');
  assert.equal(counts.byDomain.collaboration, 2, 'domain tags remain available outside the summary');
  assert.ok(!('blockchain,ethereum' in frameworkSummaries([], { byMethod: {}, byDomain: {} }, vocab).methods.counts), 'no empty merged row');
});

test('built pages request content-versioned stylesheets and scripts that exist', { skip: !ready && 'run npm run build first' }, () => {
  for (const page of ['index.html', 'p/dtsf/index.html', 'showcase/index.html', 'ai-ledger/index.html']) {
    const html = readFileSync(resolve(ROOT, 'dist', page), 'utf8');
    const refs = [...html.matchAll(/(?:href|src)="((?:\.\.\/)*assets\/(?:css|js)\/[^"]+)"/g)].map(m => m[1]);
    assert.ok(refs.length >= 2, `${page} references its CSS and JS`);
    for (const ref of refs) {
      assert.ok(ref.endsWith(`?v=${ASSET_VERSION}`), `${page}: ${ref} carries the current asset version`);
      assert.ok(existsSync(resolve(ROOT, 'dist', page, '..', ref.split('?')[0])), `${page}: ${ref} exists`);
    }
  }
});

test('withdrawn projects are absent from pages, media, downloads data and the sitemap', { skip: !ready && 'run npm run build first' }, () => {
  const snap = JSON.parse(readFileSync(resolve(ROOT, 'catalog/snapshot.json'), 'utf8'));
  const inventory = JSON.parse(readFileSync(resolve(ROOT, 'catalog/inventory.json'), 'utf8'));
  const checks = JSON.parse(readFileSync(resolve(ROOT, 'catalog/checks.json'), 'utf8'));
  const sitemap = readFileSync(resolve(ROOT, 'dist/sitemap.xml'), 'utf8');
  const prints = ['portfolio', 'portfolio-light'].map(key => readFileSync(resolve(ROOT, `dist/print/${key}.html`), 'utf8'));
  for (const id of ['dropboard', 'website', 'colab-board', 'webpage-note', 'grant-valuation-tool', 'read-as-book']) {
    assert.ok(!snap.projects.some(p => p.id === id));
    assert.equal(inventory.candidates.find(p => p.id === id).disposition, 'withdrawn');
    assert.equal(checks.demos[id], undefined);
    assert.ok(!existsSync(resolve(ROOT, 'dist/p', id, 'index.html')));
    assert.ok(!existsSync(resolve(ROOT, 'dist/media', id)));
    assert.ok(!sitemap.includes(`/p/${id}/`));
    for (const print of prints) assert.ok(!print.includes(`data-project="${id}"`));
    assert.ok(existsSync(resolve(ROOT, 'catalog/projects', id, 'portfolio.json')), 'source record retained for audit');
  }
});

test('light portfolio preserves the dark cover, content and screenshots with readable paper colors', { skip: !ready && 'run npm run build first' }, async () => {
  const server = await startServer(resolve(ROOT, 'dist'), 0);
  const browser = await chromium.launch({ executablePath: chromePath() });
  try {
    const page = await browser.newPage({ viewport: { width: 816, height: 1056 } });
    await page.emulateMedia({ media: 'print' });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const render = async key => {
      await page.goto(`${origin}/print/${key}.html`);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map(img => img.decode()));
        window.fitSheets();
      });
    };
    await render('portfolio');
    const cover = await page.locator('.cover').screenshot();
    const content = await page.locator('.sheet').allTextContents();
    const images = await page.locator('figure img').evaluateAll(imgs => imgs.map(img => [img.getAttribute('src'), img.getAttribute('alt')]));
    const dark = await page.locator('.project').first().evaluate(el => getComputedStyle(el).backgroundColor);
    await render('portfolio-light');
    assert.ok((await page.locator('.cover').screenshot()).equals(cover), 'the first page is visually unchanged');
    assert.deepEqual(await page.locator('.sheet').allTextContents(), content, 'same projects, claims and credits in the same order');
    assert.deepEqual(await page.locator('figure img').evaluateAll(imgs => imgs.map(img => [img.getAttribute('src'), img.getAttribute('alt')])), images, 'project UI is not recolored or replaced');
    assert.notEqual(await page.locator('.project').first().evaluate(el => getComputedStyle(el).backgroundColor), dark);
    assert.equal(await page.locator('figure img').evaluateAll(imgs => imgs.every(img => getComputedStyle(img).objectFit === 'contain')), true);
    const pictures = await page.locator('.project figure img').evaluateAll(imgs => imgs.map(img => {
      const style = getComputedStyle(img), rect = img.getBoundingClientRect();
      const width = rect.width - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
      const height = rect.height - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth);
      return { id: img.closest('.project').dataset.project, width, height, ratio: width / height, naturalRatio: img.naturalWidth / img.naturalHeight, radius: parseFloat(style.borderRadius) };
    }));
    for (const picture of pictures) {
      assert.ok(Math.abs(picture.ratio / picture.naturalRatio - 1) < 0.005, `frame hugs the screenshot without letterboxing: ${picture.id}`);
      assert.ok(picture.radius <= 3, `near-square screenshot frame: ${picture.id}`);
    }
    const oldFrames = await page.addStyleTag({ content: '.portfolio-light figure img { width: 100%; }' });
    const previousPictures = await page.locator('.project figure img').evaluateAll(imgs => imgs.map(img => {
      const style = getComputedStyle(img), rect = img.getBoundingClientRect();
      const width = rect.width - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
      const height = rect.height - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth);
      const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight);
      return { width: img.naturalWidth * scale, height: img.naturalHeight * scale };
    }));
    await oldFrames.evaluate(el => el.remove());
    for (const [i, picture] of pictures.entries()) {
      assert.ok(Math.abs(picture.width - previousPictures[i].width) < 1 && Math.abs(picture.height - previousPictures[i].height) < 1,
        `screenshot scale is preserved when tightening the frame: ${picture.id}`);
    }
    assert.equal(await page.locator('.sheet[data-fit="overflow"]').count(), 0, 'content fits above the printed footer');
    const axe = readFileSync(resolve(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');
    await page.addScriptTag({ content: axe });
    const contrast = await page.evaluate(() => window.axe.run(document, { runOnly: ['color-contrast'] }));
    assert.deepEqual(contrast.violations.map(v => `${v.id}: ${v.nodes[0].target}`), [], 'light text and paper surfaces meet WCAG AA contrast');
  } finally {
    await browser.close();
    server.close();
  }
});

test('DTSF publishes approved case-study media without a private source button or unreviewed originals', { skip: !ready && 'run npm run build first' }, async () => {
  const snap = JSON.parse(readFileSync(resolve(ROOT, 'catalog/snapshot.json'), 'utf8'));
  const p = snap.projects.find(p => p.id === 'dtsf');
  assert.equal(p.sourceVisibility, 'private');
  assert.equal(p.source, 'case-study');
  assert.equal(p.links.demo, undefined);
  assert.ok(!p.methodTags.includes('open-source'));
  const html = readFileSync(resolve(ROOT, 'dist/p/dtsf/index.html'), 'utf8');
  const dashboard = readFileSync(resolve(ROOT, 'dist/index.html'), 'utf8');
  const print = readFileSync(resolve(ROOT, 'dist/print/portfolio.html'), 'utf8');
  assert.match(html, /Source not yet public/);
  assert.match(html, /No public interactive demo/);
  assert.match(html, /twin-versus-twin/);
  for (const page of [html, dashboard, print]) assert.ok(!page.includes(`href="${p.links.source}"`));
  const sheet = print.split('data-project="dtsf"')[1].split('</section>')[0];
  assert.match(sheet, /Source not yet public/);
  assert.ok(!sheet.includes('github.com/yorkerhodes3/dtsf'));
  const expected = [...p.images.flatMap(img => {
    const { full, thumb, motion } = p.media[img.id];
    return motion ? [full, thumb, motion] : [full, thumb];
  }), p.socialImage.full].map(path => path.split('/').pop()).sort();
  assert.deepEqual(readdirSync(resolve(ROOT, 'dist/media/dtsf')).sort(), expected, 'only referenced media is deployed');
  const social = await sharp(resolve(ROOT, 'dist', p.socialImage.full)).metadata();
  assert.deepEqual([social.width, social.height], [1200, 630]);
  assert.ok(html.includes(`content="https://yorkerhodes3.github.io/portfolio/${p.socialImage.full}"`));
  for (const link of p.evidence.links) {
    const path = new URL(link.url).pathname.replace(/^\/portfolio\//, '');
    assert.ok(existsSync(resolve(ROOT, 'dist', path)), 'each public screenshot evidence link resolves to a built asset');
  }
});

test('dashboard filters, groups and project gallery work in a browser', { skip: !ready && 'run npm run build first' }, async () => {
  process.chdir(ROOT);
  const snap = JSON.parse(readFileSync('catalog/snapshot.json', 'utf8'));
  const byId = new Map(snap.projects.map(p => [p.id, p]));
  const defaultRank = new Map(orderProjects(snap.projects, JSON.parse(readFileSync('config/project-order.json', 'utf8')).placeAfter).map((p, i) => [p.id, i]));
  const assertOrder = (ids, sort = 'newest') => {
    const rank = p => ['built', 'co-built'].includes(p.contribution.role) ? 0 : p.contribution.role === 'advisor-prof' ? 1 : 2;
    const projects = ids.map(id => byId.get(id));
    for (let i = 1; i < projects.length; i++) {
      const [a, b] = [projects[i - 1], projects[i]];
      assert.ok(rank(a) <= rank(b), 'builders precede advisors in every list');
      if (rank(a) !== rank(b)) continue;
      if (sort === 'title') assert.ok(a.title.localeCompare(b.title) <= 0, 'titles ascend within each role group');
      else assert.ok(defaultRank.get(a.id) < defaultRank.get(b.id), 'lists follow the default order, including curated placements');
    }
  };
  const server = await startServer('dist', 0);
  const browser = await chromium.launch({ executablePath: chromePath() });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/`);
    assert.equal(await page.locator('.brand').innerText(), 'YORKE E. RHODES III');
    assert.equal(await page.locator('.site-head .site-subtitle').textContent(), 'Open Source & Case Study Portfolio · work since Jan 2026');
    assert.equal(await page.locator('.hero .eyebrow').count(), 0, 'portfolio line is moved, not duplicated');
    assert.deepEqual(await page.locator('.site-foot .footer-heading').allTextContents(), ['Navigate', 'Connect']);
    assert.match(await page.locator('.hero').textContent(), /explicitly approved case studies with private source/);
    assert.doesNotMatch(await page.locator('.hero').textContent(), /NYU Center for Global Affairs/);
    const volume = page.locator('.lens').nth(0);
    assert.doesNotMatch(await volume.textContent(), /NYU Center for Global Affairs/);
    assert.equal(await volume.locator('.months').count(), 0, 'misleading monthly contribution graph is removed');
    assert.deepEqual(await volume.locator('.stat b').allTextContents(), [snap.counts.projects, snap.counts.withDemo, ...Object.values(snap.counts.byOwner)].map(String));
    const depth = page.locator('.lens').nth(1);
    assert.doesNotMatch(await depth.textContent(), /No expertise scores/);
    assert.deepEqual(await depth.locator('.bar').evaluateAll(rows => rows.map(row => [row.firstElementChild.textContent, Number(row.lastElementChild.textContent)])), [
      ['Built / Co-built', snap.counts.byRole.built + snap.counts.byRole['co-built']],
      ['Advisor/Prof', snap.counts.byRole['advisor-prof']],
    ]);
    const downloadLabels = await page.locator('[data-download]').allTextContents();
    assert.equal(downloadLabels.length, 7);
    assert.ok(downloadLabels.every(label => !label.includes('(PDF)')), 'download buttons omit the PDF suffix');
    const portfolioDownload = page.locator('.download').filter({ has: page.getByRole('heading', { name: 'Full portfolio – Dark', exact: true }) });
    assert.equal(await portfolioDownload.locator('p:not(.edition)').textContent(), 'Every published project, its credits, evidence and default picture.');
    assert.equal(await page.locator('.download p:not(.edition)').count(), 5, 'all download descriptions remain');
    assert.equal(await page.getByRole('link', { name: 'Download dark portfolio', exact: true }).getAttribute('href'), 'downloads/yorke-rhodes-portfolio.pdf');
    assert.equal(await page.getByRole('link', { name: 'Download light portfolio', exact: true }).getAttribute('href'), 'downloads/yorke-rhodes-portfolio-light.pdf');
    assert.equal(await page.locator('.hero').getByRole('link', { name: 'Download CV', exact: true }).getAttribute('href'), 'downloads/yorke-rhodes-cv.pdf');
    assert.deepEqual(await page.locator('.featured-item').evaluateAll(links => links.map(a => a.getAttribute('href'))), [
      'p/agentic-language-development/', 'p/agentic-ontology/', 'p/neocloud-supply-os/',
    ]);
    assert.ok(await page.locator('.featured-item img').evaluateAll(imgs => imgs.every(img => img.complete && img.naturalWidth > 0)));
    assert.deepEqual(await page.locator('.lens h3').allTextContents(), ['01Volume', '02Depth', '03Domains', '04Methods', '05Type']);
    const blockchainProjects = snap.projects.filter(p => p.methodTags.some(tag => ['blockchain', 'ethereum'].includes(tag)));
    const combinedBar = page.locator('.lens').nth(3).locator('[data-apply="blockchain,ethereum"]');
    assert.equal(await combinedBar.textContent(), 'Blockchain & Ethereum');
    assert.equal(Number(await combinedBar.locator('..').locator('.v').textContent()), blockchainProjects.length);
    assert.equal(await page.locator('.lens').nth(3).locator('[data-apply="blockchain"], [data-apply="ethereum"]').count(), 0);
    assert.equal(await page.locator('.lens').nth(2).locator('[data-apply="collaboration"], [data-apply="creative-media"]').count(), 0);
    assert.equal(await page.locator('.lens .decision').count(), 0);
    assert.ok(await page.locator('.featured-item').last().evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), 'featured projects appear above the fold at desktop size');
    for (const width of [1280, 768, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.locator('.site-subtitle').evaluate(el => el.getBoundingClientRect().top >= el.previousElementSibling.getBoundingClientRect().bottom), `portfolio line sits below the name at ${width}px`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `no horizontal page scroll at ${width}px`);
      const previews = await page.locator('.featured-item img').evaluateAll(imgs => imgs.map(img => {
        const { width, height } = img.getBoundingClientRect();
        return { ratio: width / height, fit: getComputedStyle(img).objectFit };
      }));
      for (const preview of previews) {
        assert.ok(Math.abs(preview.ratio - 16 / 9) < 0.01, `16:9 featured preview at ${width}px`);
        assert.equal(preview.fit, 'contain', `uncropped featured screenshot at ${width}px`);
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${origin}/p/3d-agentic-evacuation-simulation/`);
    assert.match(await page.locator('meta[property="og:image"]').getAttribute('content'), /3d-agentic-evacuation-simulation\/console\.webp$/);
    const evacuation = byId.get('3d-agentic-evacuation-simulation');
    assert.equal(await page.locator('meta[property="og:image:alt"]').getAttribute('content'), evacuation.images.find(im => im.id === evacuation.defaultImageId).alt);
    await page.goto(`${origin}/`);
    const visible = () => page.locator('#cards li.card').count();
    assert.equal(await visible(), snap.projects.length);
    assert.equal(await page.locator('#clear').isVisible(), false, 'no Clear filters button without filters');
    await page.click('[data-apply="blockchain,ethereum"]');
    assert.deepEqual((await page.locator('#cards li.card').evaluateAll(cards => cards.map(card => card.dataset.id))).sort(), blockchainProjects.map(p => p.id).sort());
    assert.equal(new URL(page.url()).searchParams.get('m'), 'blockchain,ethereum');
    await page.reload();
    assert.equal(await visible(), blockchainProjects.length, 'combined method selection survives reload');
    await page.click('#clear');
    assertOrder(await page.locator('#cards li.card').evaluateAll(cards => cards.map(card => card.dataset.id)));
    const staticPage = await browser.newPage({ javaScriptEnabled: false });
    await staticPage.goto(`${origin}/`);
    assertOrder(await staticPage.locator('#cards li.card').evaluateAll(cards => cards.map(card => card.dataset.id)));
    await staticPage.close();
    await page.selectOption('#sort', 'title');
    assertOrder(await page.locator('#cards li.card').evaluateAll(cards => cards.map(card => card.dataset.id)), 'title');
    for (const group of ['method', 'domain', 'kind']) {
      await page.selectOption('#group', group);
      const lists = await page.locator('#cards ul.cards').evaluateAll(lists => lists.map(list => [...list.children].map(card => card.dataset.id)));
      for (const ids of lists) assertOrder(ids, 'title');
    }
    await page.goto(`${origin}/`);

    // Pick a method and a domain that co-occur, then expect exactly their intersection.
    const p0 = snap.projects[0];
    const [m, d] = [p0.methodTags[0], p0.domainTags[0]];
    const expected = snap.projects.filter(p => p.methodTags.includes(m) && p.domainTags.includes(d)).length;
    await page.click(`[data-facet="m"][data-tag="${m}"]`);
    await page.click(`[data-facet="d"][data-tag="${d}"]`);
    assert.equal(await visible(), expected);
    assertOrder(await page.locator('#cards li.card').evaluateAll(cards => cards.map(card => card.dataset.id)));
    assert.match(await page.locator('#status-text').innerText(), new RegExp(`Showing ${expected} of ${snap.projects.length}`));
    assert.match(page.url(), new RegExp(`m=${m}`));

    await page.selectOption('#group', 'method');
    assert.match(await page.locator('#status-text').innerText(), new RegExp(`Showing ${expected} of`), 'grouping keeps the distinct count');
    await page.click('#clear');
    assert.equal(await page.locator('#cards li.card').count() >= snap.projects.length, true);
    await page.selectOption('#group', 'none');
    assert.equal(await visible(), snap.projects.length);

    // Empty state: a method and a domain that no project shares.
    const tags = Object.keys(snap.counts.byDomain);
    const method = Object.keys(snap.counts.byMethod).find(t => !snap.projects.some(p => p.methodTags.includes(t) && p.domainTags.includes(tags[0])));
    if (method) {
      await page.click(`[data-facet="m"][data-tag="${method}"]`);
      await page.click(`[data-facet="d"][data-tag="${tags[0]}"]`);
      assert.equal(await page.locator('#empty').isVisible(), true);
      await page.click('[data-clear]');
      assert.equal(await page.locator('#empty').isVisible(), false);
    }

    // Project page: gallery opens on the default, keyboard moves it, the default stays put.
    const p = snap.projects.find(x => x.images[0].id !== x.defaultImageId) || snap.projects[0];
    await page.goto(`${origin}/p/${p.id}/`);
    const idx = p.images.findIndex(i => i.id === p.defaultImageId);
    const footerWork = page.locator('.site-foot a').filter({ hasText: /^Work$/ });
    assert.equal(new URL(await footerWork.getAttribute('href'), page.url()).pathname, '/', 'footer navigation works on nested project pages');
    assert.equal(await page.locator('.gallery .pos').innerText(), `${idx + 1} / 3`);
    await page.focus('.gallery .stage');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.gallery .pos').innerText(), `${((idx + 1) % 3) + 1} / 3`);
    assert.equal(await page.locator('meta[property="og:image"]').getAttribute('content'), new URL(p.socialImage?.full || p.media[p.defaultImageId].full, 'https://yorkerhodes3.github.io/portfolio/').href);

    // Accessibility: no WCAG 2.1 A/AA violations on the dashboard or a project page.
    const axe = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
    for (const path of ['/', `/p/${p.id}/`, '/p/dtsf/']) {
      await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
      await page.addScriptTag({ content: axe });
      const r = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
      assert.deepEqual(r.violations.map(v => `${v.id}: ${v.nodes[0].target}`), [], `axe on ${path}`);
    }

    await page.goto(`${origin}/print/portfolio.html`);
    assert.deepEqual(await page.locator('.framework .lens h3').allTextContents(), ['01 · Volume', '02 · Depth', '03 · Domains', '04 · Methods', '05 · Type']);
    assert.match(await page.locator('.cover').textContent(), /Open Source & Case Study Portfolio/);
    assert.match(await page.locator('.framework .lens').nth(1).textContent(), new RegExp(`Built / Co-built ${snap.counts.byRole.built + snap.counts.byRole['co-built']}`));
    assert.doesNotMatch(await page.locator('.framework .lens').nth(1).textContent(), /Directed/);
    assert.doesNotMatch(await page.locator('.framework .lens').nth(2).textContent(), /Teams & collaboration|Creative media & games/);
    assert.ok((await page.locator('.framework .lens').nth(3).textContent()).includes(`Blockchain & Ethereum${blockchainProjects.length}`));
    assertOrder(await page.locator('.sheet.project').evaluateAll(sheets => sheets.map(sheet => sheet.dataset.project)));

    // Narrow screen: no horizontal page scroll.
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(`${origin}/`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll at 320 px');
  } finally {
    await browser.close();
    server.close();
  }
});
