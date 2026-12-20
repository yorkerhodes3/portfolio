// Portfolio Kit (kit/SPECIFICATION.md): the published contract and the single-file command.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { orderProjects } from '../src/site/js/project-order.js';
import { KIT_VERSION, REFERENCE_LAYOUT } from '../kit/portfolio-kit.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const ready = existsSync(resolve(ROOT, 'dist/kit/kit.json'));
const read = p => readFileSync(resolve(ROOT, p));
const json = p => JSON.parse(read(p).toString('utf8'));

test('the kit command reports its version without any dependencies', () => {
  const out = execFileSync(process.execPath, [resolve(ROOT, 'kit/portfolio-kit.mjs'), 'version'], { cwd: '/', encoding: 'utf8' });
  assert.equal(out.trim(), `portfolio-kit ${KIT_VERSION} (schema v1)`);
  assert.equal(REFERENCE_LAYOUT.titleWidthPx, 334, 'owner decision OQ-01: one line at 1280 px and wider');
});

test('the build publishes the kit contract with matching digests and the schema at its $id', { skip: !ready && 'run npm run build first' }, () => {
  const site = json('config/site.json');
  const manifest = json('dist/kit/kit.json');
  assert.equal(manifest.version, KIT_VERSION);
  assert.equal(manifest.schemaVersion, 1);
  assert.deepEqual(manifest.referenceLayout, REFERENCE_LAYOUT);
  assert.equal(manifest.schema, json('catalog/schema/portfolio.schema.json').$id, 'the manifest points to the schema\'s declared $id');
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
