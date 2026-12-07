import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { mirrorPicture } from '../src/lib/picture.mjs';
import { chromePath } from '../src/build/capture.mjs';
import { renderShowcase } from '../src/build/showcase.mjs';
import { deskModel } from '../tools/media-review/review.mjs';
import { connectDesk } from '../tools/media-review/session.mjs';

const root = resolve(import.meta.dirname, '..'), cli = join(root, 'tools/media-review/review.mjs');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
async function fixture(t) {
  const scratch = join(root, '.work');
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(join(scratch, 'media-desk-test-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = (...parts) => join(dir, ...parts);
  const recordDir = path('catalog/projects/example'), mirror = path('media/example');
  mkdirSync(join(recordDir, '.portfolio'), { recursive: true }); mkdirSync(mirror, { recursive: true });
  const media = {}, frames = [];
  const images = ['overview', 'choice', 'result'].map(id => ({ id, src: `.portfolio/${id}.webp`,
    alt: `The original ${id} state`, caption: `Original ${id} caption`, credit: 'Fixture author' }));
  for (const [i, im] of images.entries()) {
    const png = await sharp({ create: { width: 24, height: 16, channels: 3, background: ['red', 'blue', 'green'][i] } }).png().toBuffer();
    frames.push(png);
    const source = await sharp(png).webp().toBuffer();
    writeFileSync(join(recordDir, im.src), source);
    const result = await mirrorPicture('example', im.id, source);
    media[im.id] = result.media;
    for (const [file, bytes] of result.files) writeFileSync(path(file), bytes);
  }
  const record = { ...read(join(root, 'catalog/projects/vango/portfolio.json')), id: 'example', repo: 'example/project',
    title: 'Sample project', aliases: ['example/mirror'], images, defaultImageId: 'overview' };
  write(join(recordDir, 'portfolio.json'), record);
  const other = { ...record, id: 'other', repo: 'example/other', aliases: [], source: 'upstream',
    media: Object.fromEntries(images.map(im => [im.id, { ...media[im.id], full: `media/other/${im.id}.webp`, thumb: `media/other/${im.id}-640.webp` }])) };
  mkdirSync(path('media/other'));
  for (const m of Object.values(other.media)) for (const file of [m.thumb, m.full]) writeFileSync(path(file), readFileSync(join(mirror, basename(file))));
  const decisions = { duplicates: { 'example/mirror': record.repo }, withdrawn: { 'example/withdrawn': 'Withdrawn' }, caseStudies: {} };
  write(path('catalog/dispositions.json'), decisions);
  write(path('catalog/exclusions.json'), { sha256: [createHash('sha256').update('example/hidden').digest('hex')] });
  const snapshot = { inventoryDate: '2026-11-26', complete: true, counts: { projects: 2 }, projects: [{ ...record, source: 'draft', media }, other,
    ...['withdrawn', 'hidden', 'private'].map(id => ({ id, repo: `example/${id}`, ...(id === 'private' ? { sourceVisibility: 'private' } : {}) }))] };
  write(path('catalog/snapshot.json'), snapshot);
  const gif = await sharp(frames.slice(0, 2), { join: { animated: true } }).gif({ delay: [170, 320], loop: 3 }).toBuffer();
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const desk = path('.work/media-review/index.html');
  const model = () => JSON.parse(readFileSync(desk, 'utf8').match(/id="model" type="application\/json">([^<]*)</)[1]);
  const snap = () => read(path('catalog/snapshot.json'));
  const review = id => {
    const p = model().projects.find(p => p.id === id);
    return { version: 1, project: id, base: p.base, revision: p.revision, status: 'approved', defaultImageId: p.defaultImageId, note: '', uploads: [],
      slots: p.images.map(({ id, alt, caption, credit, source }) => ({ id, pick: null, alt, caption, credit, source })) };
  };
  return { path, run, desk, model, snap, review, snapshot, record, gif, frames };
}

test('owner and Copilot can exchange a draft, approve just one GIF and see it in the real default placeholder', async t => {
  const f = await fixture(t);
  const original = readFileSync(f.path('catalog/snapshot.json'));
  writeFileSync(f.path('candidate.png'), f.frames[0]);
  f.run('suggest', 'example', f.path('candidate.png'), 'Consider this still as an alternative.');
  assert.deepEqual(f.model().projects.map(p => p.id).sort(), ['example', 'other']);
  const browser = await chromium.launch({ executablePath: chromePath() });
  try {
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(f.desk).href + '#example');
    assert.equal(await page.getByRole('combobox', { name: 'Project', exact: true }).inputValue(), 'example');
    assert.ok(await page.getByText('Consider this still as an alternative.', { exact: true }).isVisible());
    await page.getByRole('button', { name: /Slot 2 .*choice/i }).click();
    await page.getByLabel('Add screenshots or animations').setInputFiles({ name: 'changing.gif', mimeType: 'image/gif', buffer: f.gif });
    const tile = page.locator('.candidate').filter({ hasText: 'changing.gif' });
    await tile.getByRole('button', { name: 'Try in slot 2' }).click();
    assert.equal(await page.getByLabel('Credit · creator or owner').inputValue(), '', 'do not misattribute a replacement');
    const proposed = page.getByRole('article', { name: 'Proposed picture' });
    const poster = await proposed.locator('img').getAttribute('src');
    await proposed.getByRole('button', { name: 'Play animation' }).click();
    assert.notEqual(await proposed.locator('img').getAttribute('src'), poster);
    await proposed.getByRole('button', { name: 'Show still' }).click();
    assert.equal(await proposed.locator('img').getAttribute('src'), poster);
    await page.getByRole('combobox', { name: 'Default picture', exact: true }).selectOption('choice');
    await page.getByLabel(/Private note/).fill('Check the first frame with me.');
    const download = async (button, dest) => {
      const result = page.waitForEvent('download');
      await page.getByRole('button', { name: button }).click();
      await (await result).saveAs(f.path(dest));
    };
    await download('Save draft for Copilot', 'draft.json');
    f.run('import', f.path('draft.json'));
    assert.throws(() => f.run('apply', 'example'), /Draft only/);
    assert.ok(readFileSync(f.path('catalog/snapshot.json')).equals(original));
    assert.deepEqual(readdirSync(f.path('catalog/projects/example/.portfolio')).sort(), ['choice.webp', 'overview.webp', 'result.webp']);

    await page.reload();
    assert.equal(await page.getByLabel(/Private note/).inputValue(), 'Check the first frame with me.');
    await page.getByRole('button', { name: /Slot 2 .*choice/i }).click();
    await page.getByLabel(/Alt text/).fill('Two test frames change from red to blue.');
    await page.getByLabel(/^Caption/).fill('A color change demonstrates the reviewed animation.');
    await page.getByLabel(/^Credit/).fill('Fixture artist');
    await page.getByLabel(/^Source/).fill('Local test recording');
    await page.getByRole('button', { name: 'Export approved selection' }).click();
    assert.match(await page.getByRole('status').textContent(), /Confirm rights/);
    await page.getByRole('checkbox').check();
    await download('Export approved selection', 'approved.json');
    assert.equal(read(f.path('approved.json')).uploads.length, 0, 'shared candidates are referenced, not re-embedded');
    f.run('import', f.path('approved.json'));
    assert.match(f.run('plan', 'example'), /choice <- changing.gif \(animated\)/);
    assert.ok(readFileSync(f.path('catalog/snapshot.json')).equals(original), 'plan must not modify the gallery');
    f.run('apply', 'example');
    const next = f.snap(), updated = next.projects[0], draft = read(f.path('catalog/projects/example/portfolio.json'));
    assert.deepEqual(next.projects.slice(1), f.snapshot.projects.slice(1));
    assert.deepEqual([next.inventoryDate, next.complete, next.counts], [f.snapshot.inventoryDate, true, f.snapshot.counts]);
    assert.deepEqual(updated.images, draft.images); assert.equal(updated.defaultImageId, 'choice');
    assert.deepEqual(updated.images[0], f.record.images[0]);
    assert.deepEqual(updated.media.result, f.snapshot.projects[0].media.result);
    assert.equal(readdirSync(f.path('catalog/projects/example/.portfolio')).length, 4, 'only one new adopted file and all three originals');
    assert.ok(!JSON.stringify(next).includes('Check the first frame with me.'));
    const m = updated.media.choice;
    assert.deepEqual((await sharp(readFileSync(f.path(m.motion))).metadata()).delay, [170, 320]);
    assert.equal(m.motionMs, 490);
    assert.equal((await sharp(readFileSync(f.path(m.full))).metadata()).pages || 1, 1);
    const html = renderShowcase({ site: { name: 'Test', siteUrl: 'https://example.org/' }, projects: [updated], vocab: read(join(root, 'catalog/tags.json')), films: [], dist: f.path('dist') });
    assert.equal(JSON.parse(html.match(/id="lineup" type="application\/json">([^<]*)</)[1])[0].pictures[0].motion, '../' + m.motion);
    assert.throws(() => f.run('apply', 'example'), /Stale gallery/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('invalid handoffs, changed candidates, cited evidence and upstream records cannot overwrite the catalog', async t => {
  const f = await fixture(t);
  const s = f.snap(); s.projects[0].evidence.links.push({ label: 'Dated picture', date: '2026-11-26', url: 'https://example.org/portfolio/media/example/overview.webp' });
  write(f.path('catalog/snapshot.json'), s); const original = readFileSync(f.path('catalog/snapshot.json'));
  writeFileSync(f.path('test.gif'), f.gif); f.run('suggest', 'example', f.path('test.gif'));
  const key = f.model().projects.find(p => p.id === 'example').candidates[0].key, recipe = f.review('example');
  const submit = r => { write(f.path('handoff.json'), r); return f.run('import', f.path('handoff.json')); };
  for (const project of ['withdrawn', 'hidden', 'private']) assert.throws(() => submit({ ...recipe, project }), /not in the currently approved/);
  assert.throws(() => submit({ ...recipe, uploads: [{ key, name: 'bad.gif', data: 'bad' }] }), /checksum mismatch/);
  recipe.slots[0].pick = recipe.slots[1].pick = key;
  assert.throws(() => submit(recipe), /distinct candidates/); recipe.slots[1].pick = null;
  submit(recipe); assert.throws(() => f.run('apply', 'example'), /dated evidence/);
  assert.throws(() => submit({ ...recipe, note: 'stale feedback' }), /newer review/);
  const changed = f.review('example'); changed.slots[1].pick = key; changed.slots[1].source = 'Local recording'; submit(changed);
  writeFileSync(f.path('.work/media-review/candidates/example', key, 'original.gif'), f.frames[0]);
  assert.throws(() => f.run('apply', 'example'), /changed after review/);
  submit(f.review('other')); assert.throws(() => f.run('apply', 'other'), /Upstream-maintained/);
  rmSync(f.path('.work/media-review/candidates/example', key, 'original.gif'));
  const queue = JSON.parse(f.run('queue'));
  assert.match(queue.find(p => p.project === 'example').reason, /Selected original is missing/);
  assert.equal(queue.find(p => p.project === 'other').status, 'approved', 'one missing pick does not block other reviews');
  assert.ok(readFileSync(f.path('catalog/snapshot.json')).equals(original));
});

test('connected desk autosaves per project, queues approvals with unfinished copy, and resumes without a download', async t => {
  const f = await fixture(t), before = readFileSync(f.path('catalog/snapshot.json')), cwd = process.cwd();
  f.run('open');
  const browser = await chromium.launch({ executablePath: chromePath() });
  try {
    process.chdir(f.path());
    const page = await browser.newPage({ offline: true });
    const downloads = [], errors = [];
    page.on('download', d => downloads.push(d.suggestedFilename())); page.on('pageerror', e => errors.push(e.message));
    await connectDesk(page, f.desk);
    await page.goto(pathToFileURL(f.desk).href + '#example');
    await page.locator('body[data-storage="project"] #editor:not([hidden])').waitFor();
    const select = page.getByRole('combobox', { name: 'Project', exact: true });
    const file = f.path('.work/media-review/reviews/example.json');
    await page.getByRole('button', { name: /Slot 2 .*choice/i }).click();
    await page.getByLabel('Add screenshots or animations').setInputFiles({ name: 'take.gif', mimeType: 'image/gif', buffer: f.gif });
    await page.locator('.candidate').filter({ hasText: 'take.gif' }).getByRole('button', { name: 'Try in slot 2' }).click();
    await page.getByLabel(/Private note/).fill('Finish the copy together at pickup.');
    await select.selectOption('other');
    await page.waitForFunction(() => [...document.querySelector('#project').options].some(o => o.value === 'example' && o.text.endsWith('· draft')));
    const draft = read(file);
    assert.equal(draft.status, 'draft'); assert.equal(draft.note, 'Finish the copy together at pickup.');
    assert.equal(draft.slots[1].pick, createHash('sha256').update(f.gif).digest('hex'));
    assert.ok(!existsSync(f.path('.work/media-review/reviews/other.json')), 'visiting a project does not queue it');
    await select.selectOption('example');
    await page.getByRole('button', { name: 'Approve for batch' }).click();
    assert.match(await page.getByRole('status').textContent(), /Confirm rights/);
    assert.equal(read(file).status, 'draft');
    await page.getByLabel(/Private note/).fill('Review the picture copy at pickup.');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Approve for batch' }).click();
    await page.waitForFunction(() => document.querySelector('#progress').textContent.includes('Approved selection queued'));
    const queue = JSON.parse(f.run('queue'));
    assert.deepEqual(queue.find(p => p.project === 'example').needsText, ['choice']);
    assert.equal(read(file).status, 'approved', 'the pending draft does not supersede the approval');
    assert.equal(queue.find(p => p.project === 'other').status, 'keep-current');
    assert.throws(() => f.run('apply', 'example'), /where the replacement came from|text is not ready/);
    await page.reload();
    await page.locator('body[data-storage="project"] #editor:not([hidden])').waitFor();
    assert.equal(await page.getByLabel(/Private note/).inputValue(), 'Review the picture copy at pickup.');
    assert.match(await page.locator('.candidate').innerText(), /take.gif[\s\S]*In slot 2/);
    await page.getByLabel(/Private note/).fill('Changed after approval');
    await page.waitForFunction(() => document.querySelector('#progress').textContent.startsWith('Draft saved'));
    assert.equal(read(file).status, 'draft', 'editing revokes approval without affecting other projects');
    write(file, { ...read(file), note: 'Newer note saved by a collaborator.' });
    await page.getByLabel(/Private note/).fill('An edit from the older window');
    await page.waitForFunction(() => document.querySelector('#progress').textContent.includes('newer review'));
    assert.equal(read(file).note, 'Newer note saved by a collaborator.');
    await select.selectOption('other');
    page.once('dialog', dialog => dialog.accept());
    await page.reload();
    await page.locator('body[data-storage="project"] #editor:not([hidden])').waitFor();
    assert.equal(await select.inputValue(), 'other', 'reload resumes the active project');
    assert.deepEqual(downloads, []); assert.deepEqual(errors, []);
    assert.ok(readFileSync(f.path('catalog/snapshot.json')).equals(before));
  } finally { await browser.close(); process.chdir(cwd); }
});

test('sparse selections keep existing assets, metadata, order and default and never substitute a missing pick', async t => {
  const f = await fixture(t);
  writeFileSync(f.path('animated.gif'), f.gif);
  write(f.path('details.json'), { alt: 'Two animated color states.', caption: 'An animation of the two states.', source: 'Reviewed source recording', credit: 'Fixture artist' });
  f.run('suggest', 'example', f.path('animated.gif'), '--details', f.path('details.json'));
  const p = f.model().projects.find(p => p.id === 'example'), key = p.candidates[0].key;
  const handoff = { version: 1, project: p.id, status: 'approved', base: p.base, slots: [{ id: 'result', pick: key }, { id: 'overview', alt: '' }] };
  write(f.path('sparse.json'), handoff); f.run('import', f.path('sparse.json')); f.run('import', f.path('sparse.json'));
  const saved = read(f.path('.work/media-review/reviews/example.json'));
  assert.equal(saved.defaultImageId, f.record.defaultImageId); assert.deepEqual(saved.slots.map(s => s.pick), [null, null, key]);
  assert.equal(saved.slots[2].credit, 'Fixture artist');
  f.run('apply', 'example'); const next = f.snap().projects[0];
  assert.deepEqual(next.images.slice(0, 2), f.record.images.slice(0, 2)); assert.deepEqual(next.media.choice, f.snapshot.projects[0].media.choice);
  const bad = { ...f.review('example'), slots: [{ id: 'result', pick: '0'.repeat(64) }] };
  write(f.path('missing.json'), bad); assert.throws(() => f.run('import', f.path('missing.json')), /Candidate .* is missing/);
});

test('retained artwork resolves from the old mirror, local project, then the pinned public project; never fetch a private case', async t => {
  const f = await fixture(t), cwd = process.cwd(), p = f.snap().projects[0], snap = f.snap();
  const rev = 'a'.repeat(40);
  p.evidence.links.push({ label: 'Latest commit', url: `https://github.com/${p.repo}/commit/${rev}`, date: '2026-03-01' });
  snap.projects[0] = p; write(f.path('catalog/snapshot.json'), snap);
  const orig = f.path('catalog/projects/example/.portfolio'), originalBytes = readFileSync(join(orig, 'result.webp'));
  const originalFull = readFileSync(f.path(p.media.result.full));
  rmSync(f.path(p.media.overview.thumb));  // full mirror is still available
  for (const id of ['choice', 'result']) for (const k of ['full', 'thumb']) rmSync(f.path(p.media[id][k]));
  rmSync(join(orig, 'result.webp'));      // only this one needs the public repo
  const fetcher = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, `https://raw.githubusercontent.com/${p.repo}/${rev}/.portfolio/result.webp`);
    assert.equal(options.credentials, 'omit'); assert.equal(options.redirect, 'error');
    return new Response(originalBytes);
  });
  try {
    process.chdir(f.path()); const model = await deskModel();
    assert.ok(model.projects.find(row => row.id === p.id).images[2].still.startsWith('retained/'));
    assert.equal(fetcher.mock.callCount(), 1);
    assert.ok(!existsSync(f.path(p.media.result.full)), 'reviewing caches privately; it does not change the gallery');
    assert.match(f.run('plan', 'example'), /keep the current gallery/);
    f.run('apply', 'example'); assert.ok(readFileSync(f.path(p.media.result.full)).equals(originalFull));
    assert.deepEqual(f.snap(), snap);
    p.source = 'case-study'; p.sourceVisibility = 'private'; write(f.path('catalog/snapshot.json'), snap);
    const d = read(f.path('catalog/dispositions.json')); d.caseStudies[p.repo] = 'Approved local case study'; write(f.path('catalog/dispositions.json'), d);
    rmSync(f.path(p.media.result.full)); rmSync(f.path(p.media.result.thumb));
    const blocked = (await deskModel()).projects.find(row => row.id === p.id);
    assert.match(blocked.blocked, /private repositories are never fetched/);
    assert.equal(fetcher.mock.callCount(), 1);
  } finally { process.chdir(cwd); }
});
