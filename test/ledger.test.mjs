// AI ledger: the published aggregates must never name private, withdrawn or Microsoft work, the raw
// machine exports must never reach Git, and the page must render accessibly in a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { startServer } from '../src/build/serve.mjs';
import { chromePath } from '../src/build/capture.mjs';
import { renderLedger } from '../src/build/ledger.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const read = p => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));
const hasLedger = existsSync(resolve(ROOT, 'catalog/ai-ledger.json'));
const ready = hasLedger && existsSync(resolve(ROOT, 'dist/ai-ledger/index.html'));

function strings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach(v => strings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach(v => strings(v, out));
  return out;
}

test('published ledger names no withdrawn, hash-excluded or Microsoft-ledger repository', { skip: !hasLedger && 'no catalog/ai-ledger.json' }, () => {
  const ledger = read('catalog/ai-ledger.json');
  const config = read('config/ai-ledger.json');
  const dispositions = read('catalog/dispositions.json');
  const exclusions = read('catalog/exclusions.json');
  const all = strings(ledger).map(s => s.toLowerCase());
  const repoLike = all.flatMap(s => s.match(/[\w.-]+\/[\w.-]+/g) || []);
  for (const repo of Object.keys(dispositions.withdrawn)) {
    assert.ok(!repoLike.includes(repo.toLowerCase()), `withdrawn repository ${repo} is not named`);
  }
  for (const name of repoLike) {
    assert.ok(!exclusions.sha256.includes(createHash('sha256').update(name).digest('hex')), 'hash-excluded repository is not named');
  }
  const ms = config.ledgers.microsoft;
  for (const name of repoLike) {
    assert.ok(!ms.owners.some(o => name.startsWith(`${o.toLowerCase()}/`)), `${name} belongs to the Microsoft ledger`);
    assert.ok(!ms.repos.map(r => r.toLowerCase()).includes(name), `${name} belongs to the Microsoft ledger`);
  }
  assert.equal(ledger.microsoft.published, false);
  assert.ok(!all.some(s => /@|\\|local:/.test(s)), 'no emails, local paths or local folder names');
});

test('ledger page speaks in one voice from the measured numbers', { skip: !hasLedger && 'no catalog/ai-ledger.json' }, () => {
  const data = read('catalog/ai-ledger.json');
  const html = renderLedger({ site: read('config/site.json'), snapshot: read('catalog/snapshot.json'), data, config: read('config/ai-ledger.json') });
  assert.doesNotMatch(html, /data-tone|tone-switch|js\/ledger\.js/, 'no second voice or tone switch');
  assert.match(html, /<h1>Wow, that’s <span class="display-em">a lot of code<\/span>\.<\/h1>/);
  assert.ok(html.includes(data.written.added.toLocaleString('en-US')), 'headline uses the measured total');
  assert.ok(html.includes(`${data.coverage.found_commits.toLocaleString('en-US')} / ${data.coverage.github_graph_commits}`));
});

test('ledger project rows use the current approved project titles', { skip: !hasLedger && 'no catalog/ai-ledger.json' }, () => {
  const data = read('catalog/ai-ledger.json');
  const snapshot = read('catalog/snapshot.json');
  const row = data.written.by_repo.find(r => r.project && snapshot.projects.some(p => p.id === r.project));
  const projects = snapshot.projects.map(p => p.id === row.project ? { ...p, title: 'Retitled ledger project' } : p);
  const html = renderLedger({ site: read('config/site.json'), snapshot: { ...snapshot, projects }, data, config: read('config/ai-ledger.json') });
  assert.ok(html.includes(`<a href="../p/${row.project}/">Retitled ledger project</a>`));
});

test('early-year gap card follows the merged telemetry, not fixed months', { skip: !hasLedger && 'no catalog/ai-ledger.json' }, () => {
  const data = read('catalog/ai-ledger.json');
  const render = coverage => renderLedger({ site: read('config/site.json'), snapshot: read('catalog/snapshot.json'), data: { ...data, coverage: { ...data.coverage, ...coverage } }, config: read('config/ai-ledger.json') });
  const covered = render({ pre_telemetry_commits: 0, pre_telemetry_landed: 0, first_landed_day: '2026-02-14' });
  assert.match(covered, /<h3>The start of the year<\/h3>/);
  assert.doesNotMatch(covered, /in 0 commits before the first telemetry/);
  const early = render({ pre_telemetry_commits: 54, pre_telemetry_landed: 22576, first_telemetry_day: '2026-03-03' });
  assert.match(early, /<h3>January to March<\/h3>/);
  assert.match(early, /22,576 code and docs lines landed in 54 commits before the first telemetry/);
});

test('billing gap card follows what GitHub’s billing reports returned', { skip: !hasLedger && 'no catalog/ai-ledger.json' }, () => {
  const data = read('catalog/ai-ledger.json');
  const badge = billing => {
    const html = renderLedger({ site: read('config/site.json'), snapshot: read('catalog/snapshot.json'), data: { ...data, coverage: { ...data.coverage, billing } }, config: read('config/ai-ledger.json') });
    return html.match(/<h3>Account-wide billing<\/h3><span class="badge st-(\w+)">([^<]+)<\/span><\/div><p>([^<]*)/).slice(1);
  };
  assert.deepEqual(badge(null).slice(0, 2), ['pending', 'Needs consent']);
  const checked = { checked: '2026-12-17', accounts: 2, readable: 2, premium_requests: 0, ai_credits: 0, by_model: [] };
  assert.deepEqual(badge(checked).slice(0, 2), ['missing', 'Billed usage']);
  const [status, label, fact] = badge({ ...checked, premium_requests: 1234, by_model: [{ id: 'claude-opus-5', label: 'Claude Opus 5', requests: 1000 }] });
  assert.deepEqual([status, label], ['recovered', 'Recovered']);
  assert.match(fact, /1,234 premium requests .*mostly Claude Opus 5/);
});

test('machine exports and the private ledger stay out of Git', () => {
  const ignored = path => {
    try { execFileSync('git', ['check-ignore', '-q', path], { cwd: ROOT }); return true; } catch { return false; }
  };
  for (const path of ['.work/ai-ledger/exports/ai-ledger-export-host-20260101.json', '.work/ai-ledger/microsoft-ledger.json', '.work/ai-ledger/review.md', '.work/ai-ledger/receipts/usage-data.json']) {
    assert.ok(ignored(path), `${path} is ignored`);
  }
  assert.equal(execFileSync('git', ['ls-files', '.work'], { cwd: ROOT, encoding: 'utf8' }).trim(), '', 'nothing under .work/ is tracked');
});

test('ledger page works in a browser, is linked from the site and passes axe', { skip: !ready && 'run npm run build first' }, async () => {
  const server = await startServer(resolve(ROOT, 'dist'), 0);
  const browser = await chromium.launch({ executablePath: chromePath() });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/ai-ledger/`, { waitUntil: 'networkidle' });
    assert.match(await page.locator('h1').innerText(), /^WOW, THAT’S A LOT OF CODE\.$/);
    assert.equal(await page.locator('.site-head a[aria-current="page"]').innerText(), 'AI ledger');
    assert.equal(await page.locator('section[aria-labelledby="glance-h"] .glance-item').count(), 8);
    assert.ok(await page.locator('.month-chart rect.nodata').count() >= 1, 'months without telemetry are marked');

    const axe = readFileSync(resolve(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');
    await page.addScriptTag({ content: axe });
    const r = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
    assert.deepEqual(r.violations.map(v => `${v.id}: ${v.nodes[0].target}`), [], 'axe on the ledger');

    await page.goto(`${origin}/`);
    assert.equal(new URL(await page.locator('.site-head a', { hasText: 'AI ledger' }).getAttribute('href'), page.url()).pathname, '/ai-ledger/');

    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(`${origin}/ai-ledger/`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll at 320 px');
  } finally {
    await browser.close();
    server.close();
  }
});
