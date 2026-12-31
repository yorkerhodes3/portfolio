// Portfolio Kit (kit/SPECIFICATION.md): the published contract, the single-file command and its rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { orderProjects } from '../src/site/js/project-order.js';
import { validateRecord as portfolioValidate } from '../src/lib/validate.mjs';
import { RELEASE_TAG, kitRelease, kitReleases, writeKitContract } from '../src/build/kit-contract.mjs';
import { adoptionFiles } from '../kit/owner/adopt.mjs';
import { releaseProblems } from '../kit/owner/release.mjs';
import { startServer } from '../src/build/serve.mjs';
import { CUTOFF, OWNERS } from '../src/refresh/config.mjs';
import { CALLER_WORKFLOW, HYPE_WORDS, KIT_VERSION, RECORD_PATHS, REFERENCE_LAYOUT, SKILL_DIRS, SKILL_FILE, SUPPORTED_KEYWORDS, checkPictures, readmeTitle, defaultOrder, filmChanges, latestHumanCommitDate, pictureInfo, presentationProblems, titleWidth, unsupportedKeywords, validateRecord as kitValidate } from '../kit/portfolio-kit.mjs';
import { publishedProjects } from '../src/build/kit-contract.mjs';
import { filmEvidence } from '../src/lib/project-film.mjs';
import { chromium } from 'playwright-core';
import { chromePath } from '../src/build/capture.mjs';
import { INVALID, READ_FROM } from '../kit/test/fixtures/invalid.mjs';

const ROOT = resolve(import.meta.dirname, '..');
process.chdir(ROOT);
const KIT = resolve(ROOT, 'kit/portfolio-kit.mjs');
const ready = existsSync(resolve(ROOT, 'dist/kit/kit.json'));
const read = p => readFileSync(resolve(ROOT, p));
const json = p => JSON.parse(read(p).toString('utf8'));
const schema = json('catalog/schema/portfolio.schema.json');
const vocab = json('catalog/tags.json');
const base = json('kit/test/fixtures/record.json');
const tmp = prefix => mkdtempSync(join(tmpdir(), prefix));

// A contract built exactly as the site build does, in a temporary site folder.
function contractSite(projects = [], { filmIds = new Set() } = {}) {
  const site = tmp('kit-site-');
  writeKitContract({ dist: site, siteUrl: json('config/site.json').siteUrl, projects, filmIds, published: '2026-12-20' });
  return site;
}

// An adopted project: a record, its pictures and, unless skill is false, the three skill copies.
async function exampleProject(record = base, { skill = true } = {}) {
  const dir = tmp('kit-project-');
  mkdirSync(join(dir, '.portfolio'));
  if (skill) for (const folder of SKILL_DIRS) {
    mkdirSync(join(dir, folder, 'portfolio-record'), { recursive: true });
    writeFileSync(join(dir, folder, 'portfolio-record/SKILL.md'), read('kit/skill/portfolio-record/SKILL.md'));
  }
  const picture = (r, g, b) => sharp({ create: { width: 800, height: 450, channels: 3, background: { r, g, b } } });
  await picture(30, 20, 60).webp().toFile(join(dir, '.portfolio/overview.webp'));
  await picture(200, 240, 75).png().toFile(join(dir, '.portfolio/entry.png'));
  await picture(120, 90, 255).jpeg().toFile(join(dir, '.portfolio/compare.jpg'));
  writeFileSync(join(dir, 'portfolio.json'), JSON.stringify(record, null, 2));
  return dir;
}

// Asynchronous, so a contract server running in this test process can answer the child.
function runKit(args, { cwd, cache = tmp('kit-cache-'), env = {} } = {}) {
  const childEnv = { ...process.env, PORTFOLIO_KIT_CACHE: cache, ...env };
  // Only what a test sets: in CI these would otherwise add annotations and job summaries to every run.
  for (const name of ['GITHUB_REPOSITORY', 'PORTFOLIO_KIT_CONTRACT', 'GITHUB_ACTIONS', 'GITHUB_STEP_SUMMARY']) if (!(name in env)) delete childEnv[name];
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [KIT, ...args], { cwd, env: childEnv });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('error', fail);
    child.on('close', code => done({ code, out, cache }));
  });
}

test('the kit command reports its version without any dependencies', () => {
  const out = execFileSync(process.execPath, [KIT, 'version'], { cwd: '/', encoding: 'utf8' });
  assert.equal(out.trim(), `portfolio-kit ${KIT_VERSION} (schema v1)`);
  assert.equal(REFERENCE_LAYOUT.titleWidthPx, 334, 'owner decision OQ-01: one line at 1280 px and wider');
});

test('the build publishes the kit contract with matching digests and the schema at its $id', { skip: !ready && 'run npm run build first' }, () => {
  const site = json('config/site.json');
  const manifest = json('dist/kit/kit.json');
  assert.equal(manifest.version, KIT_VERSION);
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.cutoff, CUTOFF);
  assert.deepEqual(manifest.owners, OWNERS);
  assert.deepEqual(manifest.referenceLayout, REFERENCE_LAYOUT);
  assert.equal(manifest.schema, schema.$id, 'the manifest points to the schema\'s declared $id');
  assert.ok(manifest.schema.startsWith(site.siteUrl));
  for (const [name, { url, sha256 }] of Object.entries(manifest.files)) {
    assert.equal(url, new URL(`kit/${name}`, site.siteUrl).href);
    assert.equal(createHash('sha256').update(read(`dist/kit/${name}`)).digest('hex'), sha256, `${name} digest`);
  }
  assert.ok(read('dist/kit/portfolio.schema.json').equals(read('catalog/schema/portfolio.schema.json')));
  assert.ok(read('dist/schema/portfolio.schema.json').equals(read('catalog/schema/portfolio.schema.json')));
  assert.ok(read('dist/kit/tags.json').equals(read('catalog/tags.json')));
  assert.ok(read('dist/kit/title-metrics.json').equals(read('kit/title-metrics.json')));
  // The command and skill come from the release tag (this tree's copies before the first release).
  const release = kitRelease();
  assert.ok(read(`dist/kit/${SKILL_FILE}`).equals(release.skill));
  assert.ok(read('dist/kit/v0/portfolio-kit.mjs').equals(release.command));
  assert.deepEqual({ ...manifest.command, url: undefined }, { url: undefined, sha256: createHash('sha256').update(release.command).digest('hex'), ref: release.ref, ...(release.commit ? { commit: release.commit } : {}) });
  assert.deepEqual(Object.keys(manifest.channels), kitReleases().map(r => `v${r.version.split('.')[0]}`));
  assert.deepEqual(manifest.acceptedAcronyms, json('config/kit.json').acceptedAcronyms);
});

test('published projects follow the site\'s default order and flag published films', { skip: !ready && 'run npm run build first' }, () => {
  const snapshot = json('catalog/snapshot.json');
  const { projects } = json('dist/kit/projects.json');
  const expected = orderProjects(snapshot.projects, json('config/project-order.json').placeAfter).map(p => p.id);
  assert.deepEqual(projects.map(p => p.id), expected);
  for (const p of projects) {
    assert.equal(p.hasFilm, existsSync(resolve(ROOT, 'dist/media/project-films', p.id, 'reel.mp4')), `${p.id} film flag`);
    assert.ok(['builder', 'advisor-prof', 'other'].includes(p.roleGroup));
  }
});

test('the kit refuses schema keywords, formats and references it cannot validate', () => {
  assert.deepEqual(unsupportedKeywords(schema), [], 'the published schema is fully supported');
  const grown = structuredClone(schema);
  grown.properties.schemaVersion.minimum = 1;
  grown.properties.summary.format = 'email';
  grown.properties.links.properties.source.$ref = 'https://example.org/url.json';
  assert.deepEqual(unsupportedKeywords(grown), [
    '/properties/schemaVersion/minimum',
    '/properties/summary/format "email"',
    '/properties/links/properties/source/$ref (only a local "#/" reference on its own is supported)',
  ]);
  assert.ok(SUPPORTED_KEYWORDS.includes('uniqueItems') && !SUPPORTED_KEYWORDS.includes('oneOf'));
});

test('the kit and the portfolio give identical verdicts and messages on every record and invalid variant', () => {
  let compared = 0;
  const same = (record, repo, label) => {
    const expected = portfolioValidate(record, { repo });
    assert.deepEqual(kitValidate(record, { schema, vocab, repo }), expected, label);
    compared++;
    return expected;
  };
  for (const id of readdirSync('catalog/projects')) {
    const file = join('catalog/projects', id, 'portfolio.json');
    if (!existsSync(file)) continue;
    const record = JSON.parse(readFileSync(file, 'utf8'));
    same(record, undefined, id);
    same(record, record.repo, `${id} read from its repository`);
  }
  assert.deepEqual(same(base, READ_FROM, 'example record'), [], 'the example record is valid');
  assert.ok(INVALID.length >= 12);
  for (const [name, mutate] of INVALID) {
    const record = structuredClone(base);
    const problems = same(mutate(record) ?? record, READ_FROM, name);
    assert.ok(problems.length > 0, `"${name}" is a real violation`);
  }
  assert.ok(compared >= 56 * 2 + 1 + 12);
});

test('the kit and the portfolio agree on thousands of seeded random variants of the example record', () => {
  // A deterministic mulberry32 generator, so a failure always reproduces with the same seed.
  let seed = 20261224;
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = list => list[Math.floor(random() * list.length)];
  const values = () => [null, 1, 2.5, true, '', 'x', 'constructor', '2026-02-30', 'https://exa mple.org', 'ftp://x', '#12', 'x'.repeat(301), [], ['a', 'a'], [{}, {}], {}, { extra: 1 }];
  const paths = record => {
    const out = [];
    const walk = (node, at) => { out.push(at); if (node && typeof node === 'object') for (const key of Object.keys(node)) walk(node[key], [...at, key]); };
    walk(record, []);
    return out.filter(p => p.length);
  };
  for (let n = 0; n < 3000; n++) {
    const record = structuredClone(base);
    for (let edits = 1 + Math.floor(random() * 3); edits--;) {
      const path = pick(paths(record)), key = path.at(-1);
      const parent = path.slice(0, -1).reduce((node, k) => node[k], record);
      const action = random();
      if (action < 0.2 && !Array.isArray(parent)) delete parent[key];
      else if (action < 0.35 && Array.isArray(parent)) parent.push(structuredClone(parent[0] ?? 'x'));
      else if (action < 0.45 && !Array.isArray(parent)) parent[`extra${n}`] = pick(values());
      else parent[key] = structuredClone(pick(values()));
    }
    const repo = random() < 0.5 ? READ_FROM : undefined;
    assert.deepEqual(kitValidate(record, { schema, vocab, repo }), portfolioValidate(record, { repo }), `seeded variant ${n}: ${JSON.stringify(record).slice(0, 400)}`);
  }
});

test('picture headers give the format, size and animation of WebP, PNG, JPEG and GIF files', async () => {
  const solid = (width, height, channels = 3) => sharp({ create: { width, height, channels, background: channels === 4 ? { r: 9, g: 9, b: 9, alpha: 0.5 } : '#2a1d3f' } });
  const frames = await Promise.all(['#ff0000', '#0000ff'].map(c => sharp({ create: { width: 40, height: 30, channels: 3, background: c } }).png().toBuffer()));
  const cases = [
    ['webp lossy', await solid(640, 360).webp({ quality: 80 }).toBuffer(), { format: 'webp', width: 640, height: 360, animated: false }],
    ['webp lossless', await solid(321, 123).webp({ lossless: true }).toBuffer(), { format: 'webp', width: 321, height: 123, animated: false }],
    ['webp with alpha', await solid(200, 100, 4).webp().toBuffer(), { format: 'webp', width: 200, height: 100, animated: false }],
    ['webp animated', await sharp(frames, { join: { animated: true } }).webp({ delay: [100, 100] }).toBuffer(), { format: 'webp', width: 40, height: 30, animated: true }],
    ['png', await solid(1601, 900).png().toBuffer(), { format: 'png', width: 1601, height: 900, animated: false }],
    ['jpeg baseline', await solid(1024, 768).jpeg().toBuffer(), { format: 'jpeg', width: 1024, height: 768, animated: false }],
    ['jpeg progressive', await solid(77, 55).jpeg({ progressive: true }).toBuffer(), { format: 'jpeg', width: 77, height: 55, animated: false }],
    ['gif still', await solid(64, 48).gif().toBuffer(), { format: 'gif', width: 64, height: 48, animated: false }],
    ['gif animated', await sharp(frames, { join: { animated: true } }).gif({ delay: [100, 100] }).toBuffer(), { format: 'gif', width: 40, height: 30, animated: true }],
  ];
  for (const [label, bytes, expected] of cases) assert.deepEqual(pictureInfo(bytes), expected, label);
  assert.equal(pictureInfo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.equal(pictureInfo(Buffer.from([0x89, 0x50, 0x4e])), null, 'truncated');
});

test('picture checks catch missing, unsupported, oversized, duplicate and out-of-repository pictures', async () => {
  const dir = tmp('kit-pictures-');
  mkdirSync(join(dir, '.portfolio'));
  const ok = await sharp({ create: { width: 800, height: 450, channels: 3, background: '#123456' } }).webp().toBuffer();
  writeFileSync(join(dir, '.portfolio/a.webp'), ok);
  writeFileSync(join(dir, '.portfolio/copy.webp'), ok);
  await sharp({ create: { width: 1440, height: 2037, channels: 3, background: '#654321' } }).webp().toFile(join(dir, '.portfolio/tall.webp'));
  await sharp(randomBytes(600 * 600 * 3), { raw: { width: 600, height: 600, channels: 3 } }).png().toFile(join(dir, '.portfolio/heavy.png'));
  writeFileSync(join(dir, '.portfolio/vector.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  const record = srcs => ({ images: srcs.map((src, i) => ({ id: `p${i}`, src })), defaultImageId: 'p0' });
  const run = srcs => checkPictures(record(srcs), dir);

  assert.deepEqual(run(['.portfolio/a.webp', 'https://example.org/b.png', '.portfolio/heavy.png']).errors, []);
  // The refresh fetches pictures from GitHub: lowercase https only, case-sensitive paths, no symlinks.
  symlinkSync(join(dir, '.portfolio/a.webp'), join(dir, '.portfolio/link.webp'));
  assert.deepEqual(run(['HTTPS://example.org/b.png', '.portfolio/A.webp', '.portfolio/link.webp']).errors, [
    '/images/0/src "HTTPS://example.org/b.png" must be a path in this repository or an https URL',
    '/images/1/src ".portfolio/A.webp" differs in letter case from the file in the repository; GitHub paths are case-sensitive',
    '/images/2/src ".portfolio/link.webp" goes through a symbolic link; commit the picture itself',
  ]);
  assert.match(run(['.portfolio/heavy.png']).warnings[0], /^\/images\/0\/src "\.portfolio\/heavy\.png" is \d+ KB; pictures are normally under 250 KB$/);
  assert.deepEqual(run(['.portfolio/a.webp', '.portfolio/copy.webp', '.portfolio/missing.webp', '.portfolio/vector.svg', '.portfolio/tall.webp', 'http://example.org/c.png', '../outside.png']).errors, [
    '/images/1/src ".portfolio/copy.webp" is the same picture as ".portfolio/a.webp"; use three distinct views',
    '/images/2/src ".portfolio/missing.webp" was not found',
    '/images/3/src ".portfolio/vector.svg" is not a WebP, PNG, JPEG or GIF picture',
    '/images/4/src ".portfolio/tall.webp" is 1440×2037; the long side must be at most 1,600 px',
    '/images/5/src "http://example.org/c.png" must be a path in this repository or an https URL',
    '/images/6/src "../outside.png" must be a path inside this repository',
  ]);
});

test('check reports pass, errors with fixes, a missing record and usage problems with exit codes 0, 1 and 2', async () => {
  const contract = join(contractSite(), 'kit');
  const project = await exampleProject();
  const pass = await runKit(['check', '--contract', contract], { cwd: project });
  assert.equal(pass.code, 0, pass.out);
  assert.match(pass.out, /Contract 0\.4\.0 · published 2026-12-20 · local/);
  assert.match(pass.out, /overview \(default\)  \.portfolio\/overview\.webp  WEBP 800×450/);
  assert.match(pass.out, /PASS · 0 errors · 0 warnings$/m);

  const broken = structuredClone(base);
  broken.methodTags.push('quantum');
  broken.summary = 'x'.repeat(221);
  writeFileSync(join(project, 'portfolio.json'), JSON.stringify(broken));
  const schemaFail = await runKit(['check', project, '--contract', contract], { cwd: tmpdir() });
  assert.equal(schemaFail.code, 1);
  assert.match(schemaFail.out, /x \/summary must NOT have more than 220 characters\n {4}Fix: Shorten it to at most 220 characters\./);
  broken.summary = base.summary;
  writeFileSync(join(project, 'portfolio.json'), JSON.stringify(broken));
  const report = JSON.parse((await runKit(['check', '--json', '--contract', contract], { cwd: project })).out);
  assert.equal(report.verdict, 'fail');
  assert.equal(report.errors[0].message, '/methodTags unknown tag "quantum" (add it to catalog/tags.json first)');
  assert.match(report.errors[0].fix, /tags\.json\. Adding one is an owner decision/);

  writeFileSync(join(project, 'portfolio.json'), JSON.stringify(base));
  const mismatch = await runKit(['check', '--contract', contract], { cwd: project, env: { GITHUB_REPOSITORY: 'yorkerhodes3/another-project' } });
  assert.equal(mismatch.code, 1);
  assert.match(mismatch.out, /does not match the repository it was read from \(yorkerhodes3\/another-project\)/);

  const outsider = { ...structuredClone(base), repo: 'someone/example-field-notes', links: { source: 'https://github.com/someone/example-field-notes' } };
  writeFileSync(join(project, 'portfolio.json'), JSON.stringify(outsider));
  const warned = await runKit(['check', '--contract', contract], { cwd: project });
  assert.equal(warned.code, 0, 'a warning alone still passes');
  assert.match(warned.out, /someone is not one of them, so this record will not be listed/);

  const empty = tmp('kit-empty-');
  const missing = await runKit(['check', '--contract', contract], { cwd: empty });
  assert.equal(missing.code, 1);
  assert.match(missing.out, /No record at .*portfolio\.json/);
  assert.equal((await runKit(['check', '--bogus'], { cwd: empty })).code, 2);
  assert.equal((await runKit(['check', '--contract'], { cwd: empty })).code, 2);
});

test('check fetches the contract live, falls back to a cache under 7 days old, and otherwise refuses to pass', async () => {
  const site = contractSite();
  const project = await exampleProject();
  const server = await startServer(site, 0);
  const url = `http://127.0.0.1:${server.address().port}/kit/kit.json`;
  const cache = tmp('kit-cache-');
  try {
    const live = await runKit(['check', '--contract', url], { cwd: project, cache });
    assert.equal(live.code, 0, live.out);
    assert.match(live.out, / · live · http:\/\/127\.0\.0\.1/);
    // A half-deployed contract (digest mismatch) uses the fresh cache instead of mixing versions.
    writeFileSync(join(site, 'kit/tags.json'), '{}');
    const torn = await runKit(['check', '--contract', url], { cwd: project, cache });
    assert.equal(torn.code, 0, torn.out);
    assert.match(torn.out, /Notice: The live contract could not be reached \(tags\.json does not match the digest/);
  } finally {
    server.close();
  }
  const offline = await runKit(['check', '--contract', url], { cwd: project, cache });
  assert.equal(offline.code, 0, offline.out);
  assert.match(offline.out, / · cache · /);
  assert.match(offline.out, /Notice: The live contract could not be reached \(ECONNREFUSED\); using the copy cached 0 day\(s\) ago\./);

  const [entry] = readdirSync(cache);
  const meta = JSON.parse(readFileSync(join(cache, entry, 'meta.json'), 'utf8'));
  writeFileSync(join(cache, entry, 'meta.json'), JSON.stringify({ ...meta, fetchedAt: new Date(Date.now() - 8 * 86400000).toISOString() }));
  const stale = await runKit(['check', '--contract', url], { cwd: project, cache });
  assert.equal(stale.code, 2);
  assert.match(stale.out, /COULD NOT CHECK: .*cached copy is more than 7 days old\. Nothing was checked\./);
  const none = await runKit(['check', '--json', '--contract', url], { cwd: project, cache: tmp('kit-cache-') });
  assert.equal(none.code, 2);
  assert.equal(JSON.parse(none.out).verdict, 'error');
  assert.match(JSON.parse(none.out).error, /there is no cached copy/);
});

test('the kit file runs alone, with only Node built-ins, from a folder without node_modules', async () => {
  const imports = [...readFileSync(KIT, 'utf8').matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]);
  assert.ok(imports.length > 0 && imports.every(m => m.startsWith('node:')), `only node: imports, got ${imports}`);
  const alone = tmp('kit-alone-');
  copyFileSync(KIT, join(alone, 'portfolio-kit.mjs'));
  const contract = join(contractSite(), 'kit');
  const project = await exampleProject();
  const r = spawnSync(process.execPath, [join(alone, 'portfolio-kit.mjs'), 'check', project, '--contract', contract], { cwd: alone, encoding: 'utf8', env: { PATH: process.env.PATH, PORTFOLIO_KIT_CACHE: tmp('kit-cache-') } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(!existsSync(join(alone, 'node_modules')));
  rmSync(alone, { recursive: true, force: true });
});

// ---------------------------------------------------------------- M2: presentation

const metrics = json('kit/title-metrics.json');
const fits = title => titleWidth(title, metrics).width <= REFERENCE_LAYOUT.titleWidthPx;

test('title metrics come from the self-hosted card font', () => {
  const font = readFileSync(resolve(ROOT, 'node_modules', metrics.fontFile));
  assert.equal(createHash('sha256').update(font).digest('hex'), metrics.fontSha256, 'the font changed: rerun node kit/owner/title-metrics.mjs');
  assert.equal(metrics.fontSizePx, REFERENCE_LAYOUT.fontSizePx);
  assert.equal(metrics.letterSpacingEm, REFERENCE_LAYOUT.letterSpacingEm);
  assert.ok(Object.keys(metrics.advances).length > 100 && Object.keys(metrics.kerning).length > 100);
});

test('predicted title widths match real project cards within 1 px, and the one-line verdict matches the browser', { skip: !ready && 'run npm run build first' }, async () => {
  const snapshot = json('catalog/snapshot.json');
  // Published titles, the specification's measured examples, and seeded titles near the 334 px limit.
  const words = [...new Set(snapshot.projects.flatMap(p => p.title.split(/\s+/)))];
  let seed = 7;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const near = [];
  while (near.length < 150) {
    const title = Array.from({ length: 3 + Math.floor(random() * 3) }, () => words[Math.floor(random() * words.length)]).join(' ');
    if (Math.abs(titleWidth(title, metrics).width - 334) < 40) near.push(title);
  }
  const titles = [...snapshot.projects.map(p => p.title), '3D Agentic Evacuation Simulation', 'DTSF - Digital Twin Systems Framework', 'Sovereign Agent Trust Mesh (SATM)', 'Evacuation Inform Index (EII)', 'Œuvre “Quoted” Title — Ünïcode & Co.', ...near];
  const server = await startServer(resolve(ROOT, 'dist'), 0);
  const browser = await chromium.launch({ executablePath: chromePath() });
  try {
    const page = await browser.newPage({ viewport: { width: REFERENCE_LAYOUT.viewportWidth, height: 900 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(advances => { window.__advances = advances; }, metrics.advances);
    const real = await page.evaluate(list => {
      const h3 = document.querySelector('#cards li.card h3'), link = h3.querySelector('a'), original = link.textContent;
      const probe = Object.assign(document.createElement('span'), { style: 'white-space:nowrap' });
      const out = { box: h3.getBoundingClientRect().width, rows: [] };
      for (const title of list) {
        h3.append(probe); probe.textContent = title; const width = probe.getBoundingClientRect().width; probe.remove();
        link.textContent = title;
        const range = document.createRange(); range.selectNodeContents(link);
        const lines = new Set([...range.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.top))).size;
        out.rows.push({ width, lines });
      }
      link.textContent = original;
      // Every measured character, between two letters so a lone space is not collapsed.
      out.chars = Object.fromEntries(Object.keys(window.__advances).map(c => { h3.append(probe); probe.textContent = `I${c}I`; const w = probe.getBoundingClientRect().width; probe.textContent = 'II'; const ii = probe.getBoundingClientRect().width; probe.remove(); return [c, w - ii]; }));
      return out;
    }, titles);
    assert.equal(real.box, REFERENCE_LAYOUT.titleWidthPx, 'the card title box at the reference layout');
    for (const [c, width] of Object.entries(real.chars)) {
      const predicted = titleWidth(`I${c}I`, metrics).width - titleWidth('II', metrics).width;
      assert.ok(Math.abs(predicted - width) <= 0.1, `U+${c.codePointAt(0).toString(16)} "${c}": predicted ${predicted}, real ${width} (a fallback font in either place?)`);
    }
    titles.forEach((title, i) => {
      assert.deepEqual(titleWidth(title, metrics).unknown, [], `${title} uses only measured characters`);
      const predicted = titleWidth(title, metrics).width;
      assert.ok(Math.abs(predicted - real.rows[i].width) <= 1, `${title}: predicted ${predicted}, real ${real.rows[i].width}`);
      if (Math.abs(predicted - 334) > 1 && /\s/.test(title)) assert.equal(fits(title), real.rows[i].lines === 1, `${title}: one line in the browser = ${real.rows[i].lines === 1}`);
    });
  } finally {
    await browser.close();
    server.close();
  }
});

test('the specification\'s measured titles pass and fail as listed, with the acronym and hype-word rules', () => {
  const layout = REFERENCE_LAYOUT;
  const errors = (title, summary = base.summary) => presentationProblems({ title, summary }, { metrics, layout }).errors;
  for (const title of ['3D Agentic Evacuation Simulation', 'DTSF - Digital Twin Systems Framework', 'Sovereign Agent Trust Mesh (SATM)']) {
    assert.match(errors(title, `${title} spelled out.`).join(), /must fit on one line \(334 px, in windows 1280 px and wider\)/, title);
  }
  assert.deepEqual(errors('Agentic Evacuation Simulation'), []);
  assert.deepEqual(errors('Digital Twin Systems Factory'), []);
  assert.deepEqual(errors('Evacuation Inform Index (EII)'), ['/title acronym "EII" does not appear in the summary']);
  assert.deepEqual(errors('Evacuation Inform Index (EII)', 'The Evacuation Inform Index (EII) scores crises for planners.'), []);
  assert.deepEqual(errors('Ethical AI Proxy', 'An AI-ready proxy for demos.'), [], 'an acronym bounded by punctuation counts');
  assert.deepEqual(errors('Example', 'A powerful, seamless tool for students in the field.'), ['/summary uses the hype word "powerful"']);
  assert.deepEqual(presentationProblems({ title: 'Cyrillic Жар', summary: base.summary }, { metrics, layout }).warnings, ['/title uses characters the card font does not include (Ж А Р), so its width was not fully checked']);
  // The card collapses whitespace like any HTML text, so neither a stray line break nor padding changes the verdict.
  assert.match(errors('DTSF - Digital Twin Systems Framework\n', 'DTSF, spelled out.').join(), /must fit on one line/);
  assert.equal(titleWidth('  Agentic Evacuation\n\tSimulations ', metrics).width, titleWidth('Agentic Evacuation Simulations', metrics).width);
  assert.deepEqual(errors('  Agentic Evacuation Simulations '), []);
  // Unknown characters do not hide a title that is already too wide.
  assert.match(errors('Digital Twin Systems Framework Ж').join(), /must fit on one line/);
});

test('the kit\'s default order equals the site\'s, including curated placements, for any input order', () => {
  const snapshot = json('catalog/snapshot.json');
  const { placeAfter } = json('config/project-order.json');
  const expected = orderProjects(snapshot.projects, placeAfter).map(p => p.id);
  const entries = publishedProjects(snapshot.projects, new Set());
  let seed = 11;
  for (let n = 0; n < 20; n++) {
    const shuffled = [...entries].sort(() => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; });
    assert.deepEqual(defaultOrder(shuffled, placeAfter).map(p => p.id), expected);
  }
});

test('film changes name exactly the inputs that make a published film stale', () => {
  const snapshot = json('catalog/snapshot.json');
  const site = json('config/site.json');
  const filmed = snapshot.projects.filter(p => p.sourceVisibility !== 'private' && existsSync(resolve(ROOT, 'media/project-films', p.id, 'film.json')) && filmEvidence(p, site.siteUrl));
  assert.ok(filmed.length > 40);
  const digest = p => createHash('sha256').update(JSON.stringify(filmEvidence(p, site.siteUrl))).digest('hex');
  for (const p of filmed.slice(0, 12)) {
    const [published] = publishedProjects([p], new Set([p.id]));
    const record = json(`catalog/projects/${p.id}/portfolio.json`);
    const pictures = Object.fromEntries(record.images.filter(i => existsSync(resolve(ROOT, 'catalog/projects', p.id, i.src))).map(i => [i.id, createHash('sha256').update(read(`catalog/projects/${p.id}/${i.src}`)).digest('hex')]));
    assert.deepEqual(filmChanges(record, published.film, pictures), [], `${p.id}: its own draft changes nothing`);
    const edits = [
      ['title', r => { r.title += ' 2'; }],
      ['summary', r => { r.summary += ' More.'; }],
      ['narrative.problem', r => { r.narrative.problem += ' More.'; }],
      ['contribution.date', r => { r.contribution.date = '2026-12-31'; }],
      ['contribution.credits', r => { r.contribution.credits = [...r.contribution.credits, { name: 'Someone New' }]; }],
      ['evidence.level', r => { r.evidence.level = r.evidence.level === 'design' ? 'working-demo' : 'design'; }],
      ['evidence.links', r => { r.evidence.links = [...r.evidence.links, { label: 'Paper', url: 'https://example.org/paper', date: '2026-12-01' }]; }],
      [`images.${record.images[1].id}.caption`, r => { r.images[1].caption += ' More.'; }],
      [`images.${record.images[2].id}.alt`, r => { r.images[2].alt += ' More.'; }],
      ['repo', r => { r.aliases = [r.repo]; r.repo = `${r.repo.split('/')[0]}/renamed-${p.id}`; }],
      ['auto', r => { r.images = [r.images[0], r.images[2], r.images[1]]; }],
      ['auto', r => { r.images = [r.images[2], r.images[0], r.images[1]]; }],
      [null, r => { const d = r.images.find(i => i.id === r.defaultImageId); r.images = [...r.images.filter(i => i !== d), d]; }],
      [null, r => { r.methodTags = [...r.methodTags].reverse(); r.links = { ...r.links, demo: 'https://example.org/demo' }; r.kind = 'tool'; }],
    ];
    for (const [field, edit] of edits) {
      const changed = structuredClone(record); edit(changed);
      const shown = structuredClone(p); edit(shown);
      const changes = filmChanges(changed, published.film, pictures);
      const stale = digest(shown) !== digest(p);
      if (field === 'auto') assert.deepEqual(changes, stale ? ['images (order)'] : [], `${p.id}: a picture reorder is reported exactly when the film receipt changes`);
      else {
        assert.deepEqual(changes, field ? [field] : [], `${p.id}: ${field || 'unchanged film inputs'}`);
        assert.equal(stale, Boolean(field), `${p.id}: the film receipt agrees about ${field || 'unchanged film inputs'}`);
      }
    }
    const other = structuredClone(pictures); other[record.images[0].id] = '0'.repeat(64);
    if (Object.keys(pictures).length === 3) assert.deepEqual(filmChanges(record, published.film, other), [`images.${record.images[0].id} picture`]);
  }
});

test('the latest commit by a person ignores bots and AI agents, and an older contribution date is a warning', async () => {
  const dir = tmp('kit-git-');
  // A throwaway fixture repository: no hooks, no signing, fixed authors and dates.
  const git = (args, env = {}) => execFileSync('git', ['-C', dir, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { env: { ...process.env, ...env }, stdio: 'pipe' });
  git(['init', '-q']);
  const commit = (name, date) => git(['commit', '-q', '--allow-empty', '-m', `${name} ${date}`], { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: 'x@example.org', GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: 'x@example.org', GIT_AUTHOR_DATE: `${date}T12:00:00Z`, GIT_COMMITTER_DATE: `${date}T12:00:00Z` });
  commit('Example Student', '2026-12-10');
  commit('Yorke E. Rhodes III', '2026-12-21');
  commit('copilot-swe-agent[bot]', '2026-12-22');
  commit('Claude', '2026-12-23');
  assert.equal(latestHumanCommitDate(dir), '2026-12-21');
  assert.equal(latestHumanCommitDate(tmp('kit-nogit-')), null);
  const project = await exampleProject();
  for (const f of readdirSync(project)) execFileSync('cp', ['-r', join(project, f), dir]);
  const contract = join(contractSite(), 'kit');
  const r = await runKit(['check', '--contract', contract], { cwd: dir });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /! \/contribution\/date 2026-12-20 is older than the latest commit by a person \(2026-12-21\); update it so the project sorts by its latest work\./);
  assert.match(r.out, /In the portfolio\n {2}Card title {2}\d+\.\d px of 334 px: fits on one line\n {2}Filters {5}Methods: Applied AI, Open source · Domains: Education & research methods · Type: Tools & libraries\n {2}Order {7}1 of 1 in the default order\n {2}Film {8}none published/);
});

test('a record cannot take a published project\'s id, or change its own published id', async () => {
  const snapshot = json('catalog/snapshot.json');
  const contract = join(contractSite(orderProjects(snapshot.projects, json('config/project-order.json').placeAfter)), 'kit');
  const taken = await runKit(['check', '--contract', contract], { cwd: await exampleProject({ ...structuredClone(base), id: 'agentic-ontology' }) });
  assert.equal(taken.code, 1, taken.out);
  assert.match(taken.out, /x \/id "agentic-ontology" belongs to yorkerhodes3\/agentic-ontology; choose another id/);
  const published = snapshot.projects.find(p => p.id === 'agentic-ontology');
  const renamed = { ...structuredClone(base), id: 'wayfinder', repo: published.repo, links: { source: `https://github.com/${published.repo}` } };
  const changed = await runKit(['check', '--contract', contract], { cwd: await exampleProject(renamed) });
  assert.equal(changed.code, 1, changed.out);
  assert.match(changed.out, /x \/id changed from "agentic-ontology" to "wayfinder"; ids are stable/);
  const own = await runKit(['check', '--contract', contract], { cwd: await exampleProject({ ...renamed, id: 'agentic-ontology' }) });
  assert.doesNotMatch(own.out, /belongs to|ids are stable/, 'the project itself may use its id');
  assert.match(own.out, new RegExp(`Order {7}\\d+ of ${snapshot.projects.length} in the default order`), 'and replaces its published entry in the order');
  const moved = snapshot.projects.find(p => p.id === 'reverse-stress');
  const fromAlias = await runKit(['check', '--contract', contract], { cwd: await exampleProject({ ...structuredClone(base), id: moved.id, repo: moved.aliases[0], links: { source: `https://github.com/${moved.aliases[0]}` } }) });
  assert.doesNotMatch(fromAlias.out, /belongs to|ids are stable/, 'a published alias is the same project, as in the refresh');
});

// ---------------------------------------------------------------- M3: skill and init

const skillText = read('kit/skill/portfolio-record/SKILL.md').toString('utf8');

test('the skill is a valid Agent Skills file whose version, links and lists match the kit and the vocabulary', () => {
  const [, front, body] = skillText.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const field = key => front.match(new RegExp(`^${key}: (.+)$`, 'm'))?.[1];
  const meta = Object.fromEntries([...front.matchAll(/^ {2}([a-z-]+): "([^"]*)"$/gm)].map(m => [m[1], m[2]]));
  assert.equal(field('name'), 'portfolio-record', 'name matches the folder, as the Agent Skills standard requires');
  assert.match(field('name'), /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.ok(field('description').length <= 1024 && field('compatibility').length <= 500);
  assert.equal(meta['kit-version'], KIT_VERSION);
  assert.equal(meta.source, new URL(`kit/${SKILL_FILE}`, json('config/site.json').siteUrl).href);
  assert.ok(body.split('\n').length < 500 && body.length < 20000, 'within the recommended size (about 5,000 tokens)');
  // Every drafting-guide field and every vocabulary value is covered, so the skill cannot silently drift from them.
  const drafting = readFileSync('docs/DRAFTING.md', 'utf8');
  for (const [, name] of drafting.slice(drafting.indexOf('## Fields'), drafting.indexOf('## Pictures')).matchAll(/^\| `([^`]+)` \|/gm)) assert.ok(skillText.includes(`\`${name.split('.').pop()}\``) || skillText.includes(name), `the skill covers ${name}`);
  for (const values of [vocab.facets.method.tags, vocab.facets.domain.tags, vocab.kinds, vocab.roles, vocab.evidenceLevels]) for (const key of Object.keys(values)) assert.ok(skillText.includes(`\`${key}\``), `the skill lists ${key}`);
  assert.equal(body.match(/unless the owner accepts it \(currently ([^)]+)\)/)[1], Object.keys(json('config/kit.json').acceptedAcronyms).join(', '));
  for (const word of body.match(/No hype words: ([^.]+)\./)[1].split(/, /)) assert.match(word, HYPE_WORDS, `"${word}" is a hype word the check catches`);
  assert.match(body, /334 px/);
});

test('accepted acronyms pass the acronym rule, so every published title passes presentation', () => {
  const acceptedAcronyms = Object.keys(json('config/kit.json').acceptedAcronyms);
  for (const p of json('catalog/snapshot.json').projects) assert.deepEqual(presentationProblems(p, { metrics, layout: REFERENCE_LAYOUT, acceptedAcronyms }).errors, [], p.id);
  assert.deepEqual(presentationProblems({ title: 'Neocloud Supply OS', summary: base.summary }, { metrics, layout: REFERENCE_LAYOUT, acceptedAcronyms }).errors, []);
  assert.deepEqual(presentationProblems({ title: 'Evacuation Inform Index (EII)', summary: base.summary }, { metrics, layout: REFERENCE_LAYOUT, acceptedAcronyms }).errors, ['/title acronym "EII" does not appear in the summary'], 'other acronyms still need a definition');
});

function fixtureRepo(remote) {
  const dir = tmp('kit-repo-');
  const git = (args, env = {}) => execFileSync('git', ['-C', dir, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { env: { ...process.env, ...env }, stdio: 'pipe' });
  git(['init', '-q']);
  if (remote) git(['remote', 'add', 'origin', `https://github.com/${remote}.git`]);
  writeFileSync(join(dir, 'README.md'), '# Field Notes [Demo](https://example.org) ![badge](x.svg)\n\nA demo.\n');
  git(['add', 'README.md']);
  const commit = (name, email, date, message = `${name} ${date}`, files = []) => {
    for (const [path, bytes] of files) { mkdirSync(join(dir, path, '..'), { recursive: true }); writeFileSync(join(dir, path), bytes); git(['add', '--', path]); }
    git(['commit', '-q', '--allow-empty', '-m', message], { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email, GIT_AUTHOR_DATE: `${date}T12:00:00Z`, GIT_COMMITTER_DATE: `${date}T12:00:00Z` });
  };
  return { dir, commit, git };
}

test('init drafts a record from the repository, never overwrites it, and check then fails only on its TODOs', async () => {
  const history = repo => {
    const f = fixtureRepo(repo);
    f.commit('Yorke E. Rhodes III', '17415717+yorkerhodes3@users.noreply.github.com', '2026-12-01');
    f.commit('Ada Student', '99+ada-s@users.noreply.github.com', '2026-12-02');
    f.commit('Yorke Rhodes', 'yorke@example.org', '2026-12-03');
    f.commit('Copilot', '198982749+Copilot@users.noreply.github.com', '2026-12-04');
    f.commit('copilot-swe-agent[bot]', '198982749+Copilot@users.noreply.github.com', '2026-12-05');
    f.commit('dependabot[bot]', '49699333+dependabot[bot]@users.noreply.github.com', '2026-12-06');
    f.commit('Yorke E. Rhodes III', '17415717+yorkerhodes3@users.noreply.github.com', '2026-12-07');
    return f.dir;
  };
  const shown = { ...base, id: 'shown-notes', title: 'Shown Notes', repo: 'yorkerhodes3/shown-notes', aliases: ['yorkerhodes3/old-notes'] };
  const contract = join(contractSite([shown]), 'kit');
  const init = (cwd, ...args) => runKit(['init', ...args, '--contract', contract], { cwd });
  const own = history('yorkerhodes3/field-notes');
  const drafted = await init(own);
  assert.equal(drafted.code, 0, drafted.out);
  const record = JSON.parse(readFileSync(join(own, 'portfolio.json'), 'utf8'));
  assert.equal(record.id, 'field-notes');
  assert.equal(record.title, 'Field Notes Demo', 'from the README heading, without links or images');
  assert.equal(record.repo, 'yorkerhodes3/field-notes');
  assert.equal(record.contribution.date, '2026-12-07', 'the latest commit by a person');
  assert.equal(record.contribution.role, 'built', 'in Yorke\'s own repository, agent commits count as his: 5 of 6');
  assert.deepEqual(record.contribution.credits, [{ name: 'Ada Student', github: 'ada-s', role: 'Contributor' }]);
  assert.equal(record.evidence.level, 'design');
  assert.match(record.evidence.links[1].url, /^https:\/\/github\.com\/yorkerhodes3\/field-notes\/commit\/[0-9a-f]{40}$/);
  const bytes = readFileSync(join(own, 'portfolio.json'));
  const again = await init(own);
  assert.equal(again.code, 1);
  assert.match(again.out, /already exists; init never overwrites a record/);
  assert.ok(readFileSync(join(own, 'portfolio.json')).equals(bytes), 'the second init changed nothing');

  const checked = await runKit(['check', '--json', '--contract', contract], { cwd: own });
  assert.equal(checked.code, 1);
  const report = JSON.parse(checked.out);
  assert.ok(report.errors.length >= 15);
  assert.deepEqual(report.errors.filter(e => !/ is still a TODO from init$/.test(e.message)), [], 'the only errors are the TODOs');

  const colab = history('Ethical-Tech-CoLab/field-notes');
  assert.equal((await init(colab)).code, 0);
  assert.equal(JSON.parse(readFileSync(join(colab, 'portfolio.json'), 'utf8')).contribution.role, 'co-built', 'elsewhere agent commits do not count: 3 of 4');

  const unknown = fixtureRepo(null);
  const refused = await init(unknown.dir);
  assert.equal(refused.code, 1);
  assert.match(refused.out, /Run init with --repo owner\/name/);
  for (const repo of ['yorkerhodes3/Shown-Notes', 'yorkerhodes3/old-notes']) {
    const adopted = await init(unknown.dir, '--repo', repo);
    assert.equal(adopted.code, 1, 'a published project adopts through the owner\'s pull request, not init');
    assert.match(adopted.out, /is already in the portfolio as "shown-notes" \("Shown Notes"\)\. Do not draft a new record/);
  }
  const notRepo = await init(unknown.dir, '--repo', 'field-notes');
  assert.equal(notRepo.code, 1);
  assert.match(notRepo.out, /"field-notes" is not a GitHub repository; give --repo as owner\/name/);
  const fromUrl = await init(unknown.dir, '--repo', 'https://github.com/yorkerhodes3/shown-notes.git');
  assert.match(fromUrl.out, /already in the portfolio as "shown-notes"/, 'a repository URL is read as owner/name');
  const offline = await runKit(['init', '--repo', 'yorkerhodes3/field-notes', '--id', 'notes', '--contract', join(unknown.dir, 'no-contract')], { cwd: unknown.dir });
  assert.equal(offline.code, 0, 'init still works without the contract');
  assert.match(offline.out, /could not load the portfolio contract .* cannot tell whether this project is already published/);
  assert.equal(JSON.parse(readFileSync(join(unknown.dir, 'portfolio.json'), 'utf8')).id, 'notes');

  // One person with two addresses is one credit; partial history leaves role, credits and date to a person.
  const two = fixtureRepo('yorkerhodes3/two-addresses');
  two.commit('Yorke E. Rhodes III', '17415717+yorkerhodes3@users.noreply.github.com', '2026-12-01');
  two.commit('Ada Student', 'ada@school.example', '2026-12-02');
  two.commit('Ada Student', '99+ada-s@users.noreply.github.com', '2026-12-03');
  assert.equal((await init(two.dir)).code, 0);
  const merged = JSON.parse(readFileSync(join(two.dir, 'portfolio.json'), 'utf8')).contribution;
  assert.deepEqual(merged.credits, [{ name: 'Ada Student', github: 'ada-s', role: 'Contributor' }]);
  assert.equal(merged.role, 'co-built', 'both of her commits count: 1 of 3 is Yorke\'s');
  const shallow = tmp('kit-shallow-');
  execFileSync('git', ['clone', '-q', '--depth', '1', `file://${two.dir}`, shallow], { stdio: 'pipe' });
  execFileSync('git', ['-C', shallow, 'remote', 'set-url', 'origin', 'https://github.com/yorkerhodes3/two-addresses.git']);
  const partial = await init(shallow);
  assert.equal(partial.code, 0, partial.out);
  assert.match(partial.out, /Could not read the full commit history \(this clone is shallow, so its history is incomplete; run `git fetch --unshallow` first\), so the role, contributors and date are left as TODOs\./);
  const guessed = JSON.parse(readFileSync(join(shallow, 'portfolio.json'), 'utf8'));
  assert.match(guessed.contribution.role, /^TODO/);
  assert.match(guessed.contribution.date, /^TODO/);
  const todoReport = JSON.parse((await runKit(['check', '--json', '--contract', contract], { cwd: shallow })).out);
  assert.deepEqual(todoReport.errors.filter(e => /^\/contribution\//.test(e.message)).map(e => e.message), ['/contribution/date is still a TODO from init', '/contribution/role is still a TODO from init']);
  assert.deepEqual(todoReport.errors.filter(e => !/ is still a TODO from init$/.test(e.message)), [], 'a TODO date reports only that, not also its format');

  for (const [name, id] of [[`${'a'.repeat(60)}-b`, 'a'.repeat(60)], [`${'a'.repeat(59)}-bc`, 'a'.repeat(59)], ['___', null]]) {
    const odd = fixtureRepo(`yorkerhodes3/${name}`);
    odd.commit('Yorke E. Rhodes III', '17415717+yorkerhodes3@users.noreply.github.com', '2026-12-01');
    assert.equal((await init(odd.dir)).code, 0);
    const drafted = JSON.parse(readFileSync(join(odd.dir, 'portfolio.json'), 'utf8')).id;
    if (id) assert.equal(drafted, id); else assert.match(drafted, /^TODO/, 'a name without letters or digits leaves the id to a person');
  }
});

test('init takes the title from the README\'s first level-one heading, skipping code, comments and front matter', () => {
  const title = text => { const dir = tmp('kit-readme-'); writeFileSync(join(dir, 'README.md'), text); return readmeTitle(dir); };
  assert.equal(title('Field Notes\n===\n\n```bash\n# clone the repository\n```\n'), 'Field Notes');
  assert.equal(title('<p>logo</p>\n<h1 align="center">\n  <img src="x.svg"> Field &amp; Notes\n</h1>\n\n```\n# Install\n```\n'), 'Field & Notes');
  assert.equal(title('---\ntitle: x\n# yaml comment\n---\n# Real Title\n'), 'Real Title');
  assert.equal(title('<!--\n# hidden\n-->\n# field_notes_tool\n'), 'field_notes_tool');
  assert.equal(title('# F#\n'), 'F#');
  assert.equal(title('# 🚀 **Rocket** _Notes_ [docs](https://example.org) ##\n'), 'Rocket Notes docs');
  assert.equal(title('~~~\n# not this\n~~~\nSecond\n======\n# Third\n'), 'Second', 'the earliest heading wins');
  assert.equal(title('No heading at all.\n'), null);
});

test('skill installs three identical copies, and check names a missing or edited copy until skill restores it', async () => {
  const site = contractSite();
  const contract = join(site, 'kit');
  const project = await exampleProject(base, { skill: false });
  const bare = await runKit(['check', '--contract', contract], { cwd: project });
  assert.match(bare.out, /current in 0 of 3 folders/);
  assert.equal(bare.out.match(/Fix: Run `node portfolio-kit\.mjs skill`/g).length, 1, 'a shared fix is printed once');
  const installed = await runKit(['skill', '--contract', contract], { cwd: project });
  assert.equal(installed.code, 0, installed.out);
  for (const dir of SKILL_DIRS) assert.ok(readFileSync(join(project, dir, 'portfolio-record/SKILL.md')).equals(read('kit/skill/portfolio-record/SKILL.md')), dir);
  const current = await runKit(['check', '--contract', contract], { cwd: project });
  assert.match(current.out, /Skill portfolio-record 0\.4\.0: current in 3 of 3 folders/);
  assert.match(current.out, /PASS · 0 errors · 0 warnings/);

  writeFileSync(join(project, '.claude/skills/portfolio-record/SKILL.md'), 'edited');
  rmSync(join(project, '.agents/skills/portfolio-record/SKILL.md'));
  const drifted = await runKit(['check', '--contract', contract], { cwd: project });
  assert.equal(drifted.code, 0, 'a stale skill is a warning, not an error');
  assert.match(drifted.out, /! \.claude\/skills\/portfolio-record\/SKILL\.md differs from the published 0\.4\.0 \(2026-12-20\)/);
  assert.match(drifted.out, /! \.agents\/skills\/portfolio-record\/SKILL\.md is missing\n {4}Fix: Run `node portfolio-kit\.mjs skill`/);
  assert.match(drifted.out, /current in 1 of 3 folders/);
  writeFileSync(join(project, '.github/skills/portfolio-record/SKILL.md'), read('kit/skill/portfolio-record/SKILL.md').toString('utf8').replace(/\n/g, '\r\n'));
  const restored = await runKit(['skill', '--contract', contract], { cwd: project });
  assert.match(restored.out, /unchanged \.github\/skills\/portfolio-record\/SKILL\.md\nupdated {3}\.claude\/skills\/portfolio-record\/SKILL\.md\ninstalled \.agents\/skills\/portfolio-record\/SKILL\.md/);
  assert.match((await runKit(['check', '--contract', contract], { cwd: project })).out, /current in 3 of 3 folders/, 'a CRLF checkout is still current');

  // Never through a link, and never over something that is not a regular file.
  const outside = join(tmp('kit-outside-'), 'victim.txt');
  writeFileSync(outside, 'keep');
  rmSync(join(project, '.claude/skills/portfolio-record/SKILL.md'));
  symlinkSync(outside, join(project, '.claude/skills/portfolio-record/SKILL.md'));
  rmSync(join(project, '.agents/skills/portfolio-record'), { recursive: true });
  writeFileSync(join(project, '.agents/skills/portfolio-record'), 'a file');
  rmSync(join(project, '.github/skills/portfolio-record/SKILL.md'));
  mkdirSync(join(project, '.github/skills/portfolio-record/SKILL.md'));
  const blocked = await runKit(['check', '--contract', contract], { cwd: project });
  assert.equal(blocked.code, 0, blocked.out);
  assert.match(blocked.out, /! \.claude\/skills\/portfolio-record\/SKILL\.md skill copy is refused: \.claude\/skills\/portfolio-record\/SKILL\.md is a symbolic link/);
  assert.match(blocked.out, /! \.agents\/skills\/portfolio-record\/SKILL\.md skill copy is refused: \.agents\/skills\/portfolio-record is not a folder/);
  assert.match(blocked.out, /! \.github\/skills\/portfolio-record\/SKILL\.md skill copy is refused: \.github\/skills\/portfolio-record\/SKILL\.md is not a file/);
  const refused = await runKit(['skill', '--contract', contract], { cwd: project });
  assert.equal(refused.code, 1, refused.out);
  assert.match(refused.out, /refused {3}\.claude\/skills\/portfolio-record\/SKILL\.md \(\.claude\/skills\/portfolio-record\/SKILL\.md is a symbolic link; replace it/);
  assert.equal(readFileSync(outside, 'utf8'), 'keep', 'nothing outside the project was written');
});

// ---------------------------------------------------------------- M4: workflow, release and adoption

const YORKE_ID = ['Yorke E. Rhodes III', '17415717+yorkerhodes3@users.noreply.github.com'];

test('the latest-work date ignores merges, record-only commits and commits marked as portfolio metadata', () => {
  const f = fixtureRepo('yorkerhodes3/field-notes');
  f.commit(...YORKE_ID, '2026-12-01', 'Start', [['src/app.js', 'one']]);
  assert.equal(latestHumanCommitDate(f.dir), '2026-12-01');
  f.commit(...YORKE_ID, '2026-12-05', 'Update the portfolio record', [['portfolio.json', '{}'], ['.portfolio/overview.webp', 'x'], ['.github/skills/portfolio-record/SKILL.md', 's'], [CALLER_WORKFLOW, 'w']]);
  f.commit(...YORKE_ID, '2026-12-06', 'Add a share preview\n\nPortfolio-Kit: metadata\nCo-authored-by: Someone <a@example.org>', [['site/og-image.png', 'p'], ['site/index.html', '<head></head>']]);
  f.git(['switch', '-q', '-c', 'side']);
  f.commit('Ada Student', '99+ada-s@users.noreply.github.com', '2026-12-07', 'Side work', [['src/side.js', 's']]);
  f.git(['switch', '-q', '-']);
  f.git(['merge', '-q', '--no-ff', '-m', 'Merge side', 'side'], { GIT_AUTHOR_NAME: YORKE_ID[0], GIT_AUTHOR_EMAIL: YORKE_ID[1], GIT_COMMITTER_NAME: YORKE_ID[0], GIT_COMMITTER_EMAIL: YORKE_ID[1], GIT_AUTHOR_DATE: '2026-12-09T12:00:00Z', GIT_COMMITTER_DATE: '2026-12-09T12:00:00Z' });
  assert.equal(latestHumanCommitDate(f.dir), '2026-12-07', 'the merged work counts at its own date, not the merge');
  f.commit(...YORKE_ID, '2026-12-10', 'Record and code together', [['portfolio.json', '{"a":1}'], ['src/app.js', 'two']]);
  assert.equal(latestHumanCommitDate(f.dir), '2026-12-10', 'a commit that also changes the project counts');
  // GitHub's squash message lists each commit, and moves co-author lines below a rule.
  f.commit(...YORKE_ID, '2026-12-12', 'Adopt Portfolio Kit (#3)\n\n* Adopt Portfolio Kit\n\nPortfolio-Kit: metadata\n\n* Add a share preview\n\nPortfolio-Kit: metadata\n\n---------\n\nCo-authored-by: copilot-swe-agent[bot] <198982749+Copilot@users.noreply.github.com>', [['portfolio.json', '{"b":1}'], ['site/index.html', '<head>x</head>']]);
  assert.equal(latestHumanCommitDate(f.dir), '2026-12-10', 'a squash-merged adoption is still metadata');
  f.commit(...YORKE_ID, '2026-12-13', 'Explain the Portfolio-Kit: metadata trailer', [['docs/notes.md', 'n']]);
  assert.equal(latestHumanCommitDate(f.dir), '2026-12-13', 'only a line of its own marks metadata');
});

test('the caller template is at most 12 lines, read-only, and runs the released workflow on every record path', () => {
  const uncommented = text => text.replace(/^\s*#.*\n/gm, '').replace(/\s+#\s.*$/gm, '');
  const caller = readFileSync('kit/templates/portfolio.yml', 'utf8');
  assert.ok(caller.trimEnd().split('\n').length <= 12, 'spec FR-11');
  assert.match(caller, new RegExp(`^ {4}uses: yorkerhodes3/portfolio/\\.github/workflows/portfolio-record\\.yml@${RELEASE_TAG}$`, 'm'));
  assert.match(caller, /^permissions:\n {2}contents: read$/m);
  assert.doesNotMatch(uncommented(caller), /secrets|pull_request_target|write/);
  assert.deepEqual(JSON.parse(caller.match(/^ {4}paths: (\[.*\])$/m)[1].replace(/'/g, '"')), RECORD_PATHS);

  const reusable = readFileSync('.github/workflows/portfolio-record.yml', 'utf8');
  assert.match(reusable, /^on:\n {2}workflow_call:\n/m);
  assert.match(reusable, /^permissions:\n {2}contents: read\n/m);
  assert.doesNotMatch(uncommented(reusable), /secrets|write|pull_request_target/);
  assert.match(reusable, /repository: \$\{\{ job\.workflow_repository \|\| 'yorkerhodes3\/portfolio' \}\}\n {10}ref: \$\{\{ job\.workflow_sha \|\| 'kit-v0' \}\}/, 'the kit comes from the same commit as the workflow');
  assert.match(reusable, /sparse-checkout: kit\/portfolio-kit\.mjs\n/);
  assert.match(reusable, /run: node \.portfolio-kit\/kit\/portfolio-kit\.mjs check\n/);
});

test('in GitHub Actions, check annotates the record and writes the report to the job summary', async () => {
  const contract = join(contractSite(), 'kit');
  const summary = join(tmp('kit-summary-'), 'summary.md');
  const actions = { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: summary };
  const project = await exampleProject({ ...structuredClone(base), title: 'Sovereign Agent Trust Mesh (SATM)' });
  const failed = await runKit(['check', '--contract', contract], { cwd: project, env: actions });
  assert.equal(failed.code, 1);
  assert.match(failed.out, /^::error file=portfolio\.json,title=Portfolio record::\/title "Sovereign Agent Trust Mesh \(SATM\)" is 369\.4 px wide on a project card; .+%0AFix: Shorten the title/m);
  const written = readFileSync(summary, 'utf8');
  assert.match(written, /^### Portfolio record: FAIL\n\n2 errors · 0 warnings\n\n```text\nPortfolio Kit /);
  assert.match(written, /FAIL · 2 errors · 0 warnings\n```\n$/);
  const json = await runKit(['check', '--json', '--contract', contract], { cwd: project, env: actions });
  assert.doesNotThrow(() => JSON.parse(json.out), '--json output stays JSON');
  const unavailable = await runKit(['check', '--contract', join(project, 'missing')], { cwd: project, env: actions });
  assert.equal(unavailable.code, 2);
  assert.match(unavailable.out, /^::error title=Portfolio record%3A could not check::No contract at /m);
  assert.match(readFileSync(summary, 'utf8'), /### Portfolio record: COULD NOT CHECK\n\nthe portfolio contract was not available, so nothing was passed/);
});

test('projects get the command and skill from the release tag, and main only after a passing build', () => {
  const repo = tmp('kit-release-');
  const git = args => execFileSync('git', ['-C', repo, '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], { stdio: 'pipe' });
  const put = (command, skill) => { mkdirSync(join(repo, 'kit/skill/portfolio-record'), { recursive: true }); writeFileSync(join(repo, 'kit/portfolio-kit.mjs'), command); writeFileSync(join(repo, 'kit/skill/portfolio-record/SKILL.md'), skill); };
  git(['init', '-q']);
  put("export const KIT_VERSION = '0.4.1';\n", 'skill one');
  assert.equal(kitRelease({ cwd: repo }).ref, 'working tree', 'before the first release');
  git(['add', '-A']); git(['commit', '-q', '-m', 'one']); git(['tag', RELEASE_TAG]);
  put("export const KIT_VERSION = '0.5.0';\n", 'skill two');
  const release = kitRelease({ cwd: repo });
  assert.deepEqual({ ...release, command: release.command.toString(), skill: release.skill.toString() }, { ref: RELEASE_TAG, major: 0, commit: execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), version: '0.4.1', command: "export const KIT_VERSION = '0.4.1';\n", skill: 'skill one' });
  const siteUrl = json('config/site.json').siteUrl;
  const site = tmp('kit-site-');
  const manifest = writeKitContract({ dist: site, siteUrl, projects: [], filmIds: new Set(), published: '2026-12-24', releases: kitReleases({ cwd: repo }) });
  assert.equal(readFileSync(join(site, 'kit/v0/portfolio-kit.mjs'), 'utf8'), "export const KIT_VERSION = '0.4.1';\n");
  assert.equal(readFileSync(join(site, `kit/${SKILL_FILE}`), 'utf8'), 'skill one');
  assert.equal(manifest.version, '0.4.1');
  assert.equal(manifest.command.ref, RELEASE_TAG);

  // A new major on main changes nothing until it is released, and its release keeps the old channel.
  put("export const KIT_VERSION = '1.0.0';\n", 'skill three');
  git(['add', '-A']); git(['commit', '-q', '-m', 'three']);
  assert.deepEqual(kitReleases({ cwd: repo }).map(r => [r.ref, r.version]), [[RELEASE_TAG, '0.4.1']]);
  git(['tag', 'kit-v1']);
  put("export const KIT_VERSION = '1.1.0';\n", 'skill four');
  assert.deepEqual(kitReleases({ cwd: repo }).map(r => [r.ref, r.version]), [[RELEASE_TAG, '0.4.1'], ['kit-v1', '1.0.0']]);
  const both = tmp('kit-site-');
  const next = writeKitContract({ dist: both, siteUrl, projects: [], filmIds: new Set(), published: '2026-12-24', releases: kitReleases({ cwd: repo }) });
  assert.equal(readFileSync(join(both, 'kit/v0/portfolio-kit.mjs'), 'utf8'), "export const KIT_VERSION = '0.4.1';\n", 'v0 projects keep their command');
  assert.equal(readFileSync(join(both, 'kit/v1/portfolio-kit.mjs'), 'utf8'), "export const KIT_VERSION = '1.0.0';\n");
  assert.equal(readFileSync(join(both, `kit/${SKILL_FILE}`), 'utf8'), 'skill three', 'the newest released skill, never main\'s');
  assert.deepEqual([next.version, next.command.ref, Object.keys(next.channels)], ['1.0.0', 'kit-v1', ['v0', 'v1']]);

  const ok = { branch: 'main', clean: true, head: 'a'.repeat(40), originMain: 'a'.repeat(40), ci: { status: 'completed', conclusion: 'success', url: 'u' } };
  assert.deepEqual(releaseProblems(ok), []);
  assert.deepEqual(releaseProblems({ ...ok, branch: 'kit/m4', clean: false }), ['Switch to main (this checkout is on kit/m4).', 'Commit or stash the local changes first.']);
  assert.match(releaseProblems({ ...ok, originMain: 'b'.repeat(40) })[0], /differs from origin\/main/);
  assert.match(releaseProblems({ ...ok, ci: undefined })[0], /No build-and-deploy run/);
  assert.match(releaseProblems({ ...ok, ci: { ...ok.ci, conclusion: 'failure' } })[0], /ended "failure", so nothing is released: u/);
  assert.match(releaseProblems({ ...ok, ci: { ...ok.ci, status: 'action_required', conclusion: '' } })[0], /is action_required; wait for it to pass/);
});

test('an adoption carries the published record, its pictures, the skill and the workflow, and passes with its film current', async () => {
  const id = 'sovereign-agent-trust-mesh', draftDir = `catalog/projects/${id}`;
  const snapshot = json('catalog/snapshot.json');
  const published = snapshot.projects.find(p => p.id === id);
  const draft = json(`${draftDir}/portfolio.json`);
  const release = { command: read('kit/portfolio-kit.mjs'), skill: read('kit/skill/portfolio-record/SKILL.md') };
  const { files, record } = adoptionFiles({ draft, draftDir, release, template: read('kit/templates/portfolio.yml') });
  assert.deepEqual(files.map(f => f[0]), ['portfolio.json', ...draft.images.map(im => `.portfolio/${im.id}.webp`), ...SKILL_DIRS.map(d => `${d}/portfolio-record/SKILL.md`), CALLER_WORKFLOW]);
  draft.images.forEach((im, i) => assert.ok(files[1 + i][1].equals(read(join(draftDir, im.src))), im.id));
  assert.deepEqual({ ...record, $schema: undefined, images: record.images.map(im => ({ ...im, src: undefined })) }, { ...draft, $schema: undefined, images: draft.images.map(im => ({ ...im, src: undefined })) }, 'only picture paths change');
  assert.equal(Object.keys(record)[0], '$schema');
  const usage = spawnSync(process.execPath, ['kit/owner/adopt.mjs', 'zz-not-published', '--contract', 'https://example.org/kit/kit.json'], { encoding: 'utf8' });
  assert.equal(usage.status, 1);
  assert.match(usage.stderr, /"zz-not-published" is not a published project\./, 'the id is read whatever the options');

  // A clone of the project: its last work, then the adoption and a share preview, both marked as metadata.
  const project = fixtureRepo(published.repo);
  project.commit(...YORKE_ID, draft.contribution.date, 'Phase 2 work', [['src/mesh.js', 'work']]);
  project.commit(...YORKE_ID, '2026-12-24', 'Adopt Portfolio Kit\n\nPortfolio-Kit: metadata', files);
  project.commit(...YORKE_ID, '2026-12-24', 'Add a share preview\n\nPortfolio-Kit: metadata', [['site/og-image.png', 'png'], ['site/index.html', '<head></head>']]);
  const contract = join(contractSite(orderProjects(snapshot.projects, json('config/project-order.json').placeAfter), { filmIds: new Set([id]) }), 'kit');
  const checked = await runKit(['check', '--json', '--repo', published.repo, '--contract', contract], { cwd: project.dir });
  const report = JSON.parse(checked.out);
  assert.equal(checked.code, 0, checked.out);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.warnings.map(w => w.message), ['/images/1/src ".portfolio/binding.webp" is 716 KB; pictures are normally under 250 KB'], 'no date warning: the adoption is not new work');
  assert.deepEqual(report.portfolio.film, { published: true, changes: [] }, 'the published reel and epic stay current');
  assert.deepEqual(report.skill.copies.map(c => c.status), ['current', 'current', 'current']);
});
