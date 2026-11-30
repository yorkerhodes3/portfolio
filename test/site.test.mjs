// Browser smoke test of the built site (run after `npm run build`): filters, grouping, gallery, downloads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { startServer } from '../src/build/serve.mjs';
import { chromePath } from '../src/build/capture.mjs';
import { featuredProjects, depthRoles } from '../src/build/html.mjs';
import { compareProjects } from '../src/site/js/project-order.js';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '..');
const ready = existsSync(resolve(ROOT, 'dist/index.html'));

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

test('Depth combines builder counts and omits empty roles without changing project credits', () => {
  const roles = { built: 'Built', 'co-built': 'Co-built', directed: 'Directed', 'advisor-prof': 'Advisor/Prof' };
  const counts = { built: 3, 'co-built': 2, 'advisor-prof': 4 };
  assert.deepEqual(depthRoles(counts, roles), [['Built / Co-built', 5], ['Advisor/Prof', 4]]);
  assert.equal(counts.built, 3);
  assert.deepEqual(depthRoles({ 'co-built': 2, directed: 1 }, roles), [['Built / Co-built', 2], ['Directed', 1]]);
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
  const expected = [...p.images.flatMap(img => [p.media[img.id].full, p.media[img.id].thumb]), p.socialImage.full].map(path => path.split('/').pop()).sort();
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
  const assertOrder = (ids, sort = 'newest') => {
    const rank = p => ['built', 'co-built'].includes(p.contribution.role) ? 0 : p.contribution.role === 'advisor-prof' ? 1 : 2;
    const projects = ids.map(id => byId.get(id));
    for (let i = 1; i < projects.length; i++) {
      const [a, b] = [projects[i - 1], projects[i]];
      assert.ok(rank(a) <= rank(b), 'builders precede advisors in every list');
      if (rank(a) !== rank(b)) continue;
      if (sort === 'title') assert.ok(a.title.localeCompare(b.title) <= 0, 'titles ascend within each role group');
      else assert.ok(a.contribution.date >= b.contribution.date, 'dates descend within each role group');
    }
  };
  const server = await startServer('dist', 0);
  const browser = await chromium.launch({ executablePath: chromePath() });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/`);
    assert.equal(await page.locator('.brand').innerText(), 'YORKE E. RHODES III');
    assert.equal(await page.locator('.hero .eyebrow').textContent(), 'Open Source & Case Study Portfolio · work since Jan 2026');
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
    assert.equal(downloadLabels.length, 6);
    assert.ok(downloadLabels.every(label => !label.includes('(PDF)')), 'download buttons omit the PDF suffix');
    const portfolioDownload = page.locator('.download').filter({ has: page.getByRole('heading', { name: 'Full portfolio', exact: true }) });
    assert.equal(await portfolioDownload.locator('p:not(.edition)').textContent(), 'Every published project, its credits, evidence and default picture.');
    assert.equal(await page.locator('.download p:not(.edition)').count(), 4, 'all download descriptions remain');
    assert.deepEqual(await page.locator('.featured-item').evaluateAll(links => links.map(a => a.getAttribute('href'))), [
      'p/agentic-language-development/', 'p/agentic-ontology/', 'p/neocloud-supply-os/',
    ]);
    assert.ok(await page.locator('.featured-item img').evaluateAll(imgs => imgs.every(img => img.complete && img.naturalWidth > 0)));
    assert.deepEqual(await page.locator('.lens h3').allTextContents(), ['01Volume', '02Depth', '03Domains', '04Methods', '05Type']);
    assert.equal(await page.locator('.lens .decision').count(), 0);
    assert.ok(await page.locator('.featured-item').last().evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), 'featured projects appear above the fold at desktop size');
    for (const width of [1280, 768, 320]) {
      await page.setViewportSize({ width, height: 900 });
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
    assert.match(await page.locator('meta[property="og:image:alt"]').getAttribute('content'), /simulation in progress/);
    await page.goto(`${origin}/`);
    const visible = () => page.locator('#cards li.card').count();
    assert.equal(await visible(), snap.projects.length);
    assert.equal(await page.locator('#clear').isVisible(), false, 'no Clear filters button without filters');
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
