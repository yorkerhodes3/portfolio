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
import { KIT_VERSION, REFERENCE_LAYOUT, SUPPORTED_KEYWORDS, checkPictures, pictureInfo, unsupportedKeywords, validateRecord as kitValidate } from '../kit/portfolio-kit.mjs';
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
function contractSite() {
  const site = tmp('kit-site-');
  writeKitContract({ dist: site, siteUrl: json('config/site.json').siteUrl, projects: [], filmIds: new Set(), published: '2026-12-20' });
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
