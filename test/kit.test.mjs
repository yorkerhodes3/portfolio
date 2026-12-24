// Portfolio Kit (kit/SPECIFICATION.md): the published contract, the single-file command and its rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { orderProjects } from '../src/site/js/project-order.js';
import { validateRecord as portfolioValidate } from '../src/lib/validate.mjs';
import { writeKitContract } from '../src/build/kit-contract.mjs';
import { startServer } from '../src/build/serve.mjs';
import { CUTOFF, OWNERS } from '../src/refresh/config.mjs';
import { KIT_VERSION, REFERENCE_LAYOUT, SUPPORTED_KEYWORDS, checkPictures, defaultOrder, filmChanges, latestHumanCommitDate, pictureInfo, presentationProblems, titleWidth, unsupportedKeywords, validateRecord as kitValidate } from '../kit/portfolio-kit.mjs';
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
function contractSite(projects = []) {
  const site = tmp('kit-site-');
  writeKitContract({ dist: site, siteUrl: json('config/site.json').siteUrl, projects, filmIds: new Set(), published: '2026-12-20' });
  return site;
}

// A project folder holding the example record and three distinct pictures.
async function exampleProject(record = base) {
  const dir = tmp('kit-project-');
  mkdirSync(join(dir, '.portfolio'));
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
  delete childEnv.GITHUB_REPOSITORY;
  delete childEnv.PORTFOLIO_KIT_CONTRACT;
  if (env.GITHUB_REPOSITORY) childEnv.GITHUB_REPOSITORY = env.GITHUB_REPOSITORY;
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
  assert.match(own.out, /Order {7}\d+ of 56 in the default order/, 'and replaces its published entry in the order');
});
