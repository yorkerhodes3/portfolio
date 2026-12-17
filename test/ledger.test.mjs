// AI ledger: the published aggregates must never name private, withdrawn or Microsoft work,
// and the page must switch tone from the URL and its buttons while staying accessible.
import { test } from 'node:test';
import assert from 'node:assert/strict';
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

test('ledger page renders both tones from the same numbers', { skip: !hasLedger && 'no catalog/ai-ledger.json' }, () => {
  const data = read('catalog/ai-ledger.json');
  const html = renderLedger({ site: read('config/site.json'), snapshot: read('catalog/snapshot.json'), data, config: read('config/ai-ledger.json') });
  const serious = (html.match(/<(span|p)[^>]*data-tone="serious"/g) || []).length;
  const roast = (html.match(/<(span|p)[^>]*data-tone="roast"/g) || []).length;
  assert.ok(serious > 10 && serious === roast, 'every toned passage has both voices');
  assert.match(html, /<html lang="en" data-tone="serious">/, 'serious is the default without JavaScript');
  assert.ok(html.includes(data.written.added.toLocaleString('en-US')), 'headline uses the measured total');
  assert.ok(html.includes(`${data.coverage.found_commits.toLocaleString('en-US')} / ${data.coverage.github_graph_commits}`));
});

test('ledger tone follows ?tone= and the buttons, and passes axe in both tones', { skip: !ready && 'run npm run build first' }, async () => {
  const server = await startServer(resolve(ROOT, 'dist'), 0);
  const browser = await chromium.launch({ executablePath: chromePath() });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/ai-ledger/?tone=roast`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('html').getAttribute('data-tone'), 'roast');
    assert.equal(await page.locator('[data-set-tone="roast"]').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('h1').innerText(), /APPROVED/);
    await page.click('[data-set-tone="serious"]');
    assert.equal(await page.locator('html').getAttribute('data-tone'), 'serious');
    assert.equal(new URL(page.url()).searchParams.get('tone'), null, 'the default tone keeps a clean URL');
    assert.match(await page.locator('h1').innerText(), /HOLY COW/);
    await page.click('[data-set-tone="roast"]');
    assert.equal(new URL(page.url()).searchParams.get('tone'), 'roast', 'the roast is shareable by URL');
    assert.equal(await page.locator('.site-head a[aria-current="page"]').innerText(), 'AI ledger');
    assert.equal(await page.locator('section[aria-labelledby="glance-h"] .glance-item').count(), 8);
    assert.ok(await page.locator('.month-chart rect.nodata').count() >= 1, 'months without telemetry are marked');

    const axe = readFileSync(resolve(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');
    for (const tone of ['serious', 'roast']) {
      await page.goto(`${origin}/ai-ledger/?tone=${tone}`, { waitUntil: 'networkidle' });
      await page.addScriptTag({ content: axe });
      const r = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
      assert.deepEqual(r.violations.map(v => `${v.id}: ${v.nodes[0].target}`), [], `axe on the ${tone} ledger`);
    }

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
