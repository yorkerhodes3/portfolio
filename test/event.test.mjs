import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { chromium } from 'playwright-core';
import { pictureVersions } from '../src/lib/picture.mjs';
import { buildFeatureCuts, filmProblem, renderShowcase } from '../src/build/showcase.mjs';
import { selectLineup } from '../src/site/js/lineup.js';
import { caseStudyStills, filmEvidence } from '../src/lib/project-film.mjs';
import { chromePath } from '../src/build/capture.mjs';

const root = resolve(import.meta.dirname, '..');
const rootFile = path => join(root, path);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const built = existsSync(rootFile('dist/showcase/index.html'));
const browserBranch = { skip: !built && 'build the site before browser tests' };
const offlinePage = pathToFileURL(rootFile('dist/showcase/index.html')).href;
// A project reel the build published (films whose record changed since rendering are withheld until re-rendered).
const publishedReel = built ? (() => {
  const entries = JSON.parse(readFileSync(rootFile('dist/showcase/index.html'), 'utf8').match(/id="lineup" type="application\/json">([^<]*)</)[1]);
  const reels = selectLineup(entries, '?reels=project-reels').map(c => c.id).filter(id => id !== 'vango');
  return reels.includes('agentic-ontology') ? 'agentic-ontology' : reels[0];
})() : null;
const ids = ['first', '2nd-study', 'last'].map((id, i) => ({ id, ...(i !== 1 ? { video: `${id}.mp4` } : {}) }));
function temp(t) {
  const scratch = rootFile('.work');
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(join(scratch, 'event-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
async function gif() {
  const frames = await Promise.all(['#ee1720', '#153bec'].map(background => sharp({ create: { width: 16, height: 12, channels: 3, background } }).png().toBuffer()));
  return sharp(frames, { join: { animated: true } }).gif({ delay: [170, 320], loop: 3 }).toBuffer();
}

test('event selectors use approved IDs or inclusive one-based ranges in requested order', () => {
  for (const search of ['', '?reels=all']) assert.deepEqual(selectLineup(ids, search), ids);
  assert.deepEqual(selectLineup(ids, '?reels=films'), [ids[0], ids[2]]);
  assert.deepEqual(selectLineup(ids, '?reels=2-3'), ids.slice(1));
  assert.deepEqual(selectLineup(ids, '?reels=last,1-2,last'), [ids[2], ids[0], ids[1]]);
  assert.deepEqual(selectLineup(ids, '?reels=2nd-study'), [ids[1]]);
  assert.deepEqual(selectLineup([{ id: '3d-agentic-evacuation-simulation' }], '?reels=3d-agentic-evacuation-simulation'), [{ id: '3d-agentic-evacuation-simulation' }]);
  for (const bad of ['', '0', '3-2', '1-4', 'unknown', 'first,', 'all,2', 'https://unreviewed.invalid/movie.mp4']) {
    assert.throws(() => selectLineup(ids, `?reels=${bad}`));
  }
  assert.throws(() => selectLineup(ids, '?reels=first&reels=last'));
  assert.throws(() => selectLineup([], '?reels=all'));
  assert.throws(() => selectLineup([{ id: 'gallery-only' }], '?reels=films'));
  const epic = { id: 'first', format: 'epic', video: 'epic.mp4' }, reel = { id: 'first', format: 'reel', video: 'reel.mp4' }, collection = [...ids, epic, reel];
  assert.deepEqual(selectLineup(collection, '?reels=epic:first,first'), [epic, ids[0]]);
  assert.deepEqual(selectLineup(collection, '?reels=reel:first,epic:first,first'), [reel, epic, ids[0]]);
  assert.deepEqual(selectLineup(collection, '?reels=all'), ids);
  assert.deepEqual(selectLineup(collection, '?reels=films'), [ids[0], ids[2]]);
  assert.throws(() => selectLineup(collection, '?reels=4'));
  assert.throws(() => selectLineup(collection, '?reels=epic:missing'));
  const pair = [reel, epic].map(e => ({ ...e, projectCut: true }));
  const edition = [...ids, ...pair];
  assert.deepEqual(selectLineup(edition, '?reels=all'), [pair[0], ...ids.slice(1)]);
  assert.deepEqual(selectLineup(edition, '?reels=1-2'), [pair[0], ids[1]]);
  assert.deepEqual(selectLineup(edition, '?reels=project-epics'), [pair[1]]);
  assert.deepEqual(selectLineup(edition, '?reels=first'), [ids[0]], 'pre-existing single-project links keep their original exhibit');
});

test('a case-study cut accepts only the three pinned, separately cleared public evidence images', () => {
  const p = read(rootFile('catalog/snapshot.json')).projects.find(p => p.id === 'dtsf'), url = read(rootFile('config/site.json')).siteUrl;
  assert.equal(filmEvidence(p, url, {}), null);
  const approved = filmEvidence(p, url);
  assert.equal(approved.isCase, true); assert.equal(approved.revision, null);
  assert.ok(!JSON.stringify(approved).includes('github.com/yorkerhodes3/dtsf'));
  assert.equal(filmEvidence(p, url, { dtsf: { ...caseStudyStills.dtsf, 'mission-control':'0'.repeat(64) } }), null);
  assert.equal(filmEvidence({ ...p, media: { ...p.media, 'mission-control': { ...p.media['mission-control'], motion:'media/dtsf/mission-control.motion.webp' } } },url),null);
});

test('a multi-project epic is withheld if a source is withdrawn or becomes private', t => {
  const dist = temp(t), epic = { id: 'example', title: 'Example', seconds: 180, reelSeconds: 90, projects: ['a', 'b'] };
  const warnings = t.mock.method(console, 'warn', () => {});
  for (const projects of [[{ id: 'a' }], [{ id: 'a' }, { id: 'b', sourceVisibility: 'private' }]]) {
    assert.deepEqual(buildFeatureCuts([epic], projects, dist), []);
    assert.ok(!existsSync(join(dist, 'media')), 'no epic media copied');
  }
  assert.equal(warnings.mock.callCount(), 2);
});

test('a blank opening frame stays in motion but does not become the print or card picture', async () => {
  const blank = await sharp({ create: { width: 64, height: 32, channels: 3, background: 'white' } }).png().toBuffer();
  const content = await sharp(blank).composite([{ input: { create: { width: 24, height: 20, channels: 3, background: 'black' } } }]).png().toBuffer();
  const capture = await sharp([blank, content], { join: { animated: true } }).gif({ delay: [300, 2700] }).toBuffer();
  const { full, thumb, motion, motionMs } = await pictureVersions(capture);
  for (const still of [full, thumb]) assert.ok((await sharp(still).stats()).channels[0].stdev > 50);
  assert.ok((await sharp(motion, { page: 0 }).stats()).channels[0].stdev < 1);
  assert.deepEqual((await sharp(motion).metadata()).delay, [300, 2700]);
  assert.equal(motionMs, 3000);
});

test('adoption and mirroring keep GIF timing and different frames, while print and thumbnail remain stills', async t => {
  const dir = temp(t), file = join(dir, 'demo.gif');
  writeFileSync(file, await gif());
  execFileSync(process.execPath, [rootFile('src/build/draft-media.mjs'), 'adopt', 'example', file, 'demo'], { cwd: dir });
  const projectDir = join(dir, 'catalog/projects/example'), assetDir = join(projectDir, '.portfolio');
  const source = readFileSync(join(assetDir, 'demo.webp'));
  const images = ['demo', 'first', 'second'].map(id => ({
    id, src: `.portfolio/${id}.webp`, alt: `Test animation state: ${id}`, caption: 'Two-color test fixture', credit: 'Test fixture',
  }));
  for (const [page, name] of ['first', 'second'].entries()) writeFileSync(join(assetDir, `${name}.webp`), await sharp(source, { page }).webp().toBuffer());
  const repo = 'yorkerhodes3/example';
  writeFileSync(join(projectDir, 'portfolio.json'), JSON.stringify({
    schemaVersion: 1, id: 'example', title: 'Animation fixture', repo, summary: 'A generated two-color fixture for the media test.',
    kind: 'tool', methodTags: ['data-visualization'], domainTags: ['global-affairs'], contribution: { role: 'built', date: '2026-03-01', credits: [] },
    narrative: { problem: 'Test whether a two-color animation survives refresh.', decision: 'Mirror a still separately from the animation.', tradeoff: 'Keep two published files for the same picture.', limitation: 'This is test media, not a project demonstration.' },
    evidence: { level: 'design', links: [{ label: 'Fixture', url: 'https://example.org/', date: '2026-03-01' }] },
    links: { source: 'https://example.org/' }, images, defaultImageId: 'demo',
  }));
  writeFileSync(join(dir, 'catalog/inventory.json'), JSON.stringify({ candidates: [{ repo }] }));
  execFileSync(process.execPath, [rootFile('src/refresh/refresh.mjs'), '--offline'], { cwd: dir });
  const { projects } = read(join(dir, 'catalog/snapshot.json'));
  assert.equal(projects.length, 1, readFileSync(join(dir, 'catalog/refresh-report.md'), 'utf8'));
  const { full, thumb, motion, width, height, motionMs } = projects[0].media.demo;
  assert.deepEqual([width, height], [16, 12]);
  assert.equal(motionMs, 490, 'the event can hold at least one complete cycle');
  const moving = readFileSync(join(dir, motion));
  for (const input of [readFileSync(file), source, moving]) {
    const m = await sharp(input).metadata();
    assert.deepEqual([m.pages, m.loop, m.delay], [2, 3, [170, 320]]);
  }
  const first = await sharp(moving, { page: 0 }).raw().toBuffer();
  const second = await sharp(moving, { page: 1 }).raw().toBuffer();
  assert.ok(first[0] > first[2] && second[2] > second[0], 'both source states survive');
  for (const path of [full, thumb]) assert.equal((await sharp(readFileSync(join(dir, path))).metadata()).pages || 1, 1);
  assert.ok(!projects[0].media.first.motion, 'ordinary images gain no animation asset');
  const html = renderShowcase({ site: read(rootFile('config/site.json')), projects, vocab: read(rootFile('catalog/tags.json')), films: [], dist: dir });
  const [item] = JSON.parse(html.match(/id="lineup" type="application\/json">([^<]*)</)[1]);
  assert.deepEqual([item.pictures[0].still, item.pictures[0].motion, item.pictures[0].motionMs], [`../${full}`, `../${motion}`, 490]);
});

test('event page packages only selected, extant public-output files and defaults to the approved project order', browserBranch, () => {
  const html = readFileSync(rootFile('dist/showcase/index.html'), 'utf8');
  const entries = JSON.parse(html.match(/id="lineup" type="application\/json">([^<]*)</)[1]);
  const items = selectLineup(entries, '?reels=all');
  const home = readFileSync(rootFile('dist/index.html'), 'utf8');
  const projects = JSON.parse(home.match(/id="catalog-data">([^<]*)</)[1]).projects;
  assert.deepEqual(items.map(p => p.id), projects.map(p => p.id));
  const configured = read(rootFile('config/showcase.json')).reels;
  assert.deepEqual(selectLineup(entries,'?reels=films').map(p => p.id).sort(), configured.filter(id => items.some(p => p.id === id)).sort());
  // Every commissioned film is published unless the build withheld it because its record changed since rendering.
  const site = read(rootFile('config/site.json')), approved = read(rootFile('catalog/snapshot.json')).projects;
  const commissioned = Object.keys(read(rootFile('config/project-film-edits.json'))).filter(id=>items.some(p=>p.id===id))
    .filter(id => filmProblem(approved.find(p => p.id === id), site) !== 'stale').sort();
  for (const [selector,seconds,duration] of [['project-reels',73,'1:13'],['project-epics',158,'2:38']]) {
    const cuts=selectLineup(entries,`?reels=${selector}`);
    assert.deepEqual(cuts.map(c=>c.id).sort(),commissioned);
    assert.ok(cuts.every(c=>c.seconds===seconds && c.video.includes('/project-films/')));
    assert.ok(html.includes(`${cuts.length}, ${duration} each`));
    for (const c of cuts) {
      const link=readFileSync(rootFile(`dist/p/${c.id}/index.html`),'utf8').split(`?reels=${c.format}:${c.id}">`)[1];
      assert.ok(link?.split('</a>')[0].endsWith(`(${duration})`),`${c.id} ${c.format} link must state its actual runtime`);
    }
  }
  for (const p of entries) for (const path of [p.video, p.captions, p.credits, ...(p.pictures || []).flatMap(i => [i.still, i.motion])].filter(Boolean)) {
    assert.ok(existsSync(resolve(rootFile('dist/showcase'), path)), `Missing published asset: ${path}`);
  }
  assert.ok(!html.includes('https://github.com/yorkerhodes3/dtsf'));
  const [priv] = selectLineup(entries,'?reels=dtsf');
  assert.ok(priv.privateSource && !priv.video);
  assert.ok(!readdirSync(rootFile('dist/media/dtsf')).some(f => f.endsWith('.png')));
});

test('the portfolio home plays the full three-minute epic in one click, with optional full-length captions', browserBranch, async t => {
  const browser = await chromium.launch({ executablePath: chromePath() }); t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  await page.goto(pathToFileURL(rootFile('dist/index.html')).href);
  await page.getByRole('link', { name: 'Play epic: The Missing Line (3:00)' }).click();
  assert.equal(new URL(page.url()).searchParams.get('reels'), 'epic:the-missing-line');
  await page.waitForFunction(() => document.querySelector('#stage video')?.currentTime > .05);
  assert.equal(await page.locator('#intro').isVisible(), false);
  const film = page.locator('#stage video');
  assert.deepEqual(await film.evaluate(v => [v.duration, v.videoWidth, v.videoHeight, v.muted, v.textTracks[0].mode]), [180, 1920, 1080, true, 'disabled']);
  await page.mouse.move(30, 40);
  await page.getByRole('button', { name: 'Captions off' }).click();
  await page.waitForFunction(() => {
    const track = document.querySelector('video').textTracks[0];
    return track.mode === 'showing' && Array.from(track.cues || []).some(c => c.endTime > 160);
  });
});

test('the home reel plays the separate 90-second cut with its own captions', browserBranch, async t => {
  const browser = await chromium.launch({ executablePath: chromePath() }); t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  await page.goto(pathToFileURL(rootFile('dist/index.html')).href);
  await page.getByRole('link', { name: 'Play reel: The Missing Line (1:30)' }).click();
  await page.waitForFunction(() => document.querySelector('#stage video')?.currentTime > .05);
  assert.equal(await page.locator('video').evaluate(v => v.duration), 90);
  await page.getByRole('button', { name: 'Captions off' }).press('Enter');
  await page.waitForFunction(() => {
    const cues = Array.from(document.querySelector('video').textTracks[0].cues || []);
    return cues.length && cues.at(-1).endTime > 75 && cues.at(-1).endTime <= 90;
  });
});

test('reduced-motion gallery starts on the still and can play, stop, and navigate an approved animation', async t => {
  const browser = await chromium.launch({ executablePath: chromePath() }); t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce', offline: true });
  const { full, motion } = await pictureVersions(await gif());
  const still = `data:image/webp;base64,${full.toString('base64')}`, animation = `data:image/webp;base64,${motion.toString('base64')}`;
  const item = { full: still, width: 16, height: 12, alt: 'Two colored states', caption: 'Sample states', credit: 'Test' };
  const images = [{ ...item, motion: animation }, item, item];
  await page.setContent(`<figure data-gallery data-default="0"><script type="application/json">${JSON.stringify(images)}</script>
    <div class="stage"><img><span class="img-fallback" hidden></span></div><span class="pos"></span><span class="caption-text"></span><span class="credit"></span>
    <button data-prev>Previous</button><button data-next>Next</button><button data-motion hidden></button><div class="thumbs"><button></button><button></button><button></button></div></figure>`);
  await page.addScriptTag({ path: rootFile('src/site/js/project.js') });
  const display = page.locator('.stage img');
  assert.equal(await display.getAttribute('src'), still);
  await page.getByRole('button', { name: 'Play animation' }).click();
  assert.equal(await display.getAttribute('src'), animation);
  await page.getByRole('button', { name: 'Show still' }).click();
  assert.equal(await display.getAttribute('src'), still);
  await page.locator('[data-next]').click();
  assert.equal(await page.locator('[data-motion]').isVisible(), false);
});

test('films start edge to edge, cut directly to the next film and retain independent sound and caption choices', browserBranch, async t => {
  const browser = await chromium.launch({ executablePath: chromePath() }); t.after(() => browser.close());
  const viewport = { width: 1920, height: 1080 };
  const page = await browser.newPage({ viewport, offline: true });
  await page.goto(offlinePage + '?reels=vango,forced-labor-structural-risk-index');
  const film = page.locator('#stage video'), menu = page.getByRole('group', { name: 'Screening controls' });
  const options = () => film.evaluate(v => [v.muted, v.textTracks[0].mode]);
  const playing = id => page.waitForFunction(id => {
    const v = document.querySelector('#stage video');
    return v?.getAttribute('src') === `../media/${id}/reel.mp4` && !v.paused && v.currentTime > .05;
  }, id);
  async function cutTo(id) {
    const nextSource = await film.evaluate(v => new Promise(resolve => {
      v.addEventListener('ended', () => resolve(document.querySelector('#stage video')?.getAttribute('src')), { once: true });
      v.currentTime = v.duration - .2;
    }));
    assert.equal(nextSource, `../media/${id}/reel.mp4`, 'no portfolio slide between the native end and the next film');
    await playing(id);
  }
  assert.equal(await page.locator('#intro').isVisible(), false);
  await playing('vango');
  assert.equal(await page.locator('.screen-top').isVisible(), false);
  assert.equal(await page.locator('#slate').isVisible(), false);
  assert.equal(await film.getAttribute('poster'), null);
  assert.deepEqual(await film.boundingBox(), { x: 0, y: 0, ...viewport });
  assert.deepEqual(await options(), [true, 'disabled']);
  await page.mouse.move(30, 40);
  await menu.getByRole('button', { name: 'Captions off', pressed: false }).click();
  await page.waitForFunction(() => document.querySelector('video').textTracks[0].cues?.length > 0);
  assert.deepEqual(await options(), [true, 'showing']);
  await menu.getByRole('button', { name: 'Sound off', pressed: false }).click();
  await cutTo('forced-labor-structural-risk-index');
  assert.deepEqual(await options(), [false, 'showing']);
  await menu.getByRole('button', { name: 'Captions on', pressed: true }).press('Enter');
  assert.deepEqual(await options(), [false, 'disabled']);
  await cutTo('vango');
  assert.deepEqual(await options(), [false, 'disabled']);
  await menu.getByRole('button', { name: 'Sound on', pressed: true }).press('Enter');
  assert.deepEqual(await options(), [true, 'disabled']);
  await page.goto(offlinePage + '?reels=absent');
  assert.match(await page.locator('[role=status]').textContent(), /Cannot start showcase/);
  assert.equal(await page.locator('#start').isVisible(), false);
});

test('real Reel/Epic end events preserve both showcase and video-element fullscreen', browserBranch, async t => {
  const browser = await chromium.launch({ executablePath: chromePath() }); t.after(() => browser.close());
  for (const native of [true, false]) {
    const page = await browser.newPage({ offline: true });
    await page.goto(offlinePage + `?reels=reel:${publishedReel},epic:vango` + (native ? '' : ',dtsf'));
    const film = page.locator('#stage video');
    const playing = path => page.waitForFunction(path => {
      const v = document.querySelector('#stage video');
      return v?.getAttribute('src') === path && !v.paused && v.currentTime > .05;
    }, path);
    const start = `../media/project-films/${publishedReel}/reel.mp4`;
    await playing(start);
    const original = await film.elementHandle();
    if (native) {
      await film.evaluate(v => v.addEventListener('click', () => v.requestFullscreen(), { once: true }));
      await film.click({ position: { x: 60, y: 70 } });
    } else {
      await page.getByRole('button', { name: 'Full screen', exact: true }).press('Enter');
    }
    await page.waitForFunction(() => document.fullscreenElement);
    for (const path of ['../media/project-films/vango/epic.mp4', start]) {
      await film.evaluate(v => { v.currentTime = v.duration - .18; });
      if (!native && path === start) {
        await page.locator('#stage .highlight img').waitFor();
        assert.equal(await page.evaluate(() => document.fullscreenElement === document.documentElement), true);
        await page.keyboard.press('ArrowRight');
      }
      await playing(path);
      assert.equal(await original.evaluate((v, native) => v === document.querySelector('#stage video') &&
        document.fullscreenElement === (native ? v : document.documentElement), native), true);
    }
    await page.evaluate(() => document.exitFullscreen());
    await page.keyboard.press('ArrowRight');
    await playing('../media/project-films/vango/epic.mp4');
    assert.equal(await page.evaluate(() => document.fullscreenElement === null), true, 'respect an intentional fullscreen exit');
    await page.close();
  }
  const mixed = await browser.newPage({ offline: true });
  await mixed.goto(offlinePage + '?reels=vango,dtsf');
  await mixed.waitForFunction(() => document.querySelector('video')?.currentTime > .05);
  const v = mixed.locator('#film');
  await v.evaluate(el => el.addEventListener('click', () => el.requestFullscreen(), { once: true }));
  await v.click({ position: { x: 65, y: 80 } });
  await mixed.waitForFunction(() => document.fullscreenElement === document.querySelector('#film'));
  await v.evaluate(el => { el.currentTime = el.duration-.18; });
  await mixed.locator('.highlight img').waitFor();
  assert.equal(await mixed.evaluate(() => document.fullscreenElement === null), true, 'do not leave the operator facing an empty fullscreen video on an HTML gallery');
});

test('screening fits the viewport without cropping films or overflowing gallery copy; the chooser can still scroll', browserBranch, async t => {
  const browser = await chromium.launch({ executablePath: chromePath(), ignoreDefaultArgs: ['--hide-scrollbars'] }); t.after(() => browser.close());
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce', viewport: { width: 640, height: 320 } });
  await page.goto(offlinePage);
  await page.getByText('Build a program link', { exact: true }).click();
  assert.ok(await page.evaluate(() => {
    const el = document.scrollingElement; window.scrollTo(0,el.scrollHeight); return window.scrollY > 0;
  }), 'the chooser is an ordinary scrollable page');
  const sizes = [[3840,1080],[1366,768],[1024,768],[900,1440],[320,568],[640,320],[480,240],[320,256]];
  for (const token of [`reel:${publishedReel}`,'ariane-501-blind-spot-lab']) {
    await page.goto(offlinePage + `?reels=${token}&autoplay=1`);
    const film = token.startsWith('reel:');
    if (film) await page.waitForFunction(() => document.querySelector('video')?.currentTime > .05);
    else await page.locator('#stage .highlight img').waitFor();
    await page.keyboard.press('Space');
    await page.getByRole('button', { name: 'Resume', exact: true }).waitFor();
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      const result = await page.evaluate(film => {
        const doc = document.scrollingElement, stage = document.querySelector('#stage').getBoundingClientRect();
        const boxes = film ? ['#stage video'] : ['.highlight img','.highlight h2','.highlight-copy'];
        const allFit = boxes.every(s => {
          const r = document.querySelector(s).getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.top >= stage.top-1 && r.left >= stage.left-1 && r.right <= stage.right+1 && r.bottom <= stage.bottom+1;
        });
        const fullFrame = !film || (stage.width === innerWidth && stage.height === innerHeight && getComputedStyle(document.querySelector('video')).objectFit === 'contain');
        return [doc.scrollWidth,doc.scrollHeight,allFit,fullFrame];
      }, film);
      assert.deepEqual(result,[width,height,true,true],`${token} at ${width}×${height}`);
    }
  }
});

test('mixed programs keep the gallery header and slate but can move to a film while paused without starting it', browserBranch, async t => {
  const browser = await chromium.launch({ executablePath: chromePath() }); t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce', offline: true });
  await page.goto(offlinePage + '?reels=dtsf,vango&autoplay=1');
  await page.locator('#slate.is-visible').waitFor();
  assert.equal(await page.locator('.screen-top').isVisible(), true);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  assert.equal(await page.locator('#slate').isVisible(), false);
  assert.equal(await page.locator('.screen-top').isVisible(), false);
  assert.equal(await page.locator('video').evaluate(v => v.paused), true);
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > .05);
  await page.keyboard.press('ArrowRight');
  await page.locator('#slate.is-visible').waitFor();
  assert.match(await page.locator('#slate-title').textContent(), /Digital Twin Systems Factory/);
  await page.locator('#stage .highlight img').waitFor();
  assert.equal(await page.locator('.screen-top').isVisible(), true);
  await page.mouse.move(30, 40);
  await page.getByRole('link', { name: 'Choose program' }).click();
  assert.equal(await page.getByRole('button', { name: 'Start showcase' }).isVisible(), true);
});

test('missing films skip with a notice; an entirely broken program stops for the operator', browserBranch, async t => {
  const browser = await chromium.launch({ executablePath: chromePath() }); t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  // Simulate a corrupt local video without modifying the built event folder.
  await page.addInitScript(() => {
    const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
    Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...src, set() { src.set.call(this, 'data:video/mp4;base64,YmFk'); } });
  });
  await page.goto(offlinePage + '?reels=vango,dtsf&autoplay=1');
  await page.waitForFunction(() => document.getElementById('screen-status').textContent.includes('Skipped unavailable film'));
  assert.match(await page.locator('#slate-title').textContent(), /Digital Twin Systems Factory/);
  await page.locator('#stage .highlight img').waitFor();
  assert.match(await page.locator('.highlight').textContent(), /Gallery highlight · Source not yet public/);
  await page.goto(offlinePage + '?reels=vango&autoplay=1');
  await page.getByRole('button', { name: 'Retry showcase' }).waitFor();
  assert.match(await page.locator('#screen-status').textContent(), /No playable items remain/);
});

test('the offline program form accepts a range and can autoplay one gallery through its three views and back to its slate', browserBranch, async t => {
  const browser = await chromium.launch({ executablePath: chromePath() }); t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce', offline: true });
  await page.clock.install();
  await page.goto(offlinePage);
  async function submit(reels, autoplay) {
    await page.getByText('Build a program link', { exact: true }).click();
    await page.getByRole('textbox', { name: 'Reels' }).fill(reels);
    await page.getByRole('checkbox').setChecked(autoplay);
    await Promise.all([
      page.waitForURL(url => url.searchParams.get('reels') === reels),
      page.getByRole('button', { name: 'Open program' }).click(),
    ]);
  }
  await submit('2-3', false);
  assert.match(await page.locator('#selection').textContent(), /^2 items/);
  if (await page.locator('#scene').isVisible()) await page.getByRole('link', { name: 'Choose program' }).click();
  await submit('dtsf', true);
  assert.equal(new URL(page.url()).searchParams.get('autoplay'), '1');
  await page.locator('#slate.is-visible').waitFor();
  const project = await page.locator('#lineup').evaluate(el => JSON.parse(el.textContent).find(p => p.id === 'dtsf'));
  const record = read(rootFile('catalog/snapshot.json')).projects.find(p => p.id === project.id);
  assert.equal(await page.locator('#slate-title').textContent(), project.title);
  await page.clock.fastForward(2200);
  for (const [shot, copy] of [project.summary, project.decision, project.limit].entries()) {
    await page.waitForFunction(expected => {
      const img = document.querySelector('.highlight img');
      return img?.naturalWidth && !img.onload && document.querySelector('.highlight-copy').textContent === expected;
    }, copy);
    const slide = page.locator('.highlight');
    assert.equal(await slide.locator('img').getAttribute('alt'), project.pictures[shot].alt);
    assert.equal(await slide.locator('figcaption').count(), 0);
    const visible = await slide.innerText();
    assert.doesNotMatch(visible, /Yorke:/);
    const im = record.images.find(im => im.alt === project.pictures[shot].alt);
    assert.ok(!visible.includes(im.caption) && !visible.includes(im.credit));
    await page.clock.fastForward(Math.max(6500, project.pictures[shot].motionMs || 0) + 1);
  }
  await page.locator('#slate.is-visible').waitFor();
  assert.equal(await page.locator('#position').textContent(), '01 / 01');
  assert.equal(await page.locator('#slate-title').textContent(), project.title);
  await page.mouse.move(30, 40);
  await page.getByRole('link', { name: 'Choose program' }).click();
  await page.getByText('Gallery credits', { exact: true }).click();
  const credits = await page.locator('#gallery-credits').innerText();
  for (const im of record.images) assert.ok(credits.includes(im.caption) && credits.includes(im.credit));
});
