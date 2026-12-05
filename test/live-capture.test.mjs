import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { chromePath } from '../src/build/capture.mjs';
import { stageCapturePair } from '../tools/media-review/review.mjs';
import { inScope, listenForAnswers, queueFor, scopeFor, startSession } from '../tools/media-review/live.mjs';

const projects = ['one', 'two', 'three'].map((id, i) => ({ id, title: `Item ${i + 1}`, repo: `fixture/${id}`,
  links: { demo: `https://studio.test/${id}/` }, contribution: { role: 'built', date: '2026-03-01' } }));

test('the public queue respects selection order, opt-outs and hosted project boundaries', () => {
  const input = [...projects, { ...projects[0], id: 'private', sourceVisibility: 'private' }, { ...projects[0], id: 'no-demo', links: {} }];
  assert.deepEqual(queueFor(input, ['--from', 'two']).map(p => p.id), ['two', 'three', 'one']);
  assert.deepEqual(queueFor(input, ['three', 'one']).map(p => p.id), ['three', 'one']);
  for (const id of ['private', 'no-demo', 'https://studio.test/random']) assert.throws(() => queueFor(input, [id]), /eligible public demo/);
  const scope = scopeFor({ links: { demo: 'https://team.github.io/portfolio-map/screen.html' } });
  assert.ok(inScope('https://team.github.io/portfolio-map/next?view=2#end', scope));
  for (const url of ['https://team.github.io/portfolio-map-other/', 'https://team.github.io/private/', 'https://elsewhere.test/portfolio-map/']) assert.ok(!inScope(url, scope));
});

test('Alt+G and F8 capture the starting pixels and following motion, pause at three, and advance only on request', { timeout: 120000 }, async () => {
  const cwd = process.cwd(), scratch = resolve(cwd, '.work');
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(join(scratch, 'live-media-test-')), session = randomUUID();
  let browser, studio, stopListening;
  try {
    process.chdir(dir); mkdirSync('catalog');
    const snapshot = JSON.stringify({ projects });
    writeFileSync('catalog/snapshot.json', snapshot);
    writeFileSync('catalog/dispositions.json', '{}'); writeFileSync('catalog/exclusions.json', '{"sha256":[]}');
    browser = await chromium.launch({ executablePath: chromePath() });
    const context = await browser.newContext({ viewport: { width: 400, height: 300 } });
    await context.route('https://studio.test/**', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>Test scene</title>
      <body style="background:#ef1717"><button onclick="document.body.style.background='#1717ef'">Change scene</button><a href="detail" target="_blank">Open detail</a></body>` }));
    const receipts = [], sessionFolder = resolve('.work/media-review/sessions', session);
    mkdirSync(sessionFolder, { recursive: true });
    studio = await startSession(context, projects.slice(0, 2), async (...args) => {
      receipts.push(await stageCapturePair(session, ...args));
    }, s => writeFileSync(join(sessionFolder, 'status.json'), JSON.stringify(s)), session);
    stopListening = listenForAnswers(sessionFolder, studio);
    const control = studio.control;
    const phase = name => control.waitForFunction(name => document.body.dataset.phase === name, name);
    await control.getByRole('button', { name: 'Open project preview' }).click(); await phase('browsing');
    const demo = context.pages().find(p => p !== control);
    await demo.bringToFront();
    assert.equal(receipts.length, 0);
    assert.equal(await demo.evaluate(() => typeof window.deskSignal), 'undefined', 'the demo cannot call the capture binding');
    await demo.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', altKey: true, bubbles: true })));
    for (const keys of ['g', 'Alt+F8', 'Control+Alt+g', 'Alt+Shift+g']) await demo.keyboard.press(keys);
    await sleep(100); assert.equal(await control.locator('body').getAttribute('data-phase'), 'browsing');
    await demo.keyboard.press('Alt+g'); await phase('recording'); await sleep(900);
    await demo.getByRole('button', { name: 'Change scene' }).click(); await demo.keyboard.press('F8');
    await phase('browsing'); assert.equal(receipts.length, 1, 'a press while recording does not create a second pair');
    const first = receipts[0], files = resolve('.work/media-review/candidates/one');
    const pic = readFileSync(join(files, first.screenshot, 'original.png')), gif = readFileSync(join(files, first.gif, 'original.gif'));
    const meta = await sharp(gif).metadata(); assert.equal(meta.pages, 30); assert.equal(meta.delay.reduce((a, b) => a + b), 3000);
    const pixel = (input, page) => sharp(input, { page, pages: 1 }).extract({ left: 160, top: 150, width: 1, height: 1 }).raw().toBuffer();
    const start = await pixel(pic, 0), head = await pixel(gif, 0), tail = await pixel(gif, 29);
    assert.ok(start[0] > start[2] + 100 && head[0] > head[2] + 100 && tail[2] > tail[0] + 100, 'the PNG precedes the operator click; the GIF shows it');
    for (const next of ['browsing', 'decision']) { await demo.keyboard.press('F8'); await phase('recording'); await phase(next); }
    assert.equal(receipts.length, 3); assert.match(await control.locator('#note').textContent(), /3 pairs saved/);
    assert.ok(await control.getByRole('button', { name: 'Capture more' }).isVisible());
    await assert.rejects(studio.answer({ id: 'two', count: 3, action: 'next' }), /no longer waiting/);
    const liveCli = (...args) => execFileSync(process.execPath, [join(cwd, 'tools/media-review/live.mjs'), ...args], { encoding: 'utf8' });
    assert.equal(JSON.parse(liveCli('--status', session)).phase, 'decision');
    assert.match(liveCli('--answer', session, 'more'), /queued for one, checkpoint 3/); await phase('browsing');
    const pop = demo.waitForEvent('popup');
    await demo.getByRole('link', { name: 'Open detail' }).click();
    const detail = await pop; await detail.waitForLoadState(); await detail.bringToFront();
    await detail.waitForFunction(() => document.title.includes('Alt+G ready'));
    await detail.keyboard.press('Alt+g'); await phase('recording'); await phase('browsing'); assert.equal(receipts.length, 4);
    assert.equal(receipts[3].source, 'https://studio.test/one/detail');
    await control.getByRole('button', { name: 'Next project: Item 2' }).click(); await phase('browsing');
    assert.match(await control.locator('#counter').textContent(), /PROJECT 2 OF 2 \/ 0 SAVED PAIRS/);
    const second = context.pages().find(p => p !== control); assert.ok(inScope(second.url(), scopeFor(projects[1])));
    await second.keyboard.press('F8'); await phase('recording'); await sleep(350);
    await second.goto('https://studio.test/outside/'); await phase('browsing');
    assert.match(await control.locator('#note').textContent(), /discarded|changed/); assert.equal(receipts.length, 4);
    await control.getByRole('button', { name: 'Finish session' }).click(); await studio.done;
    assert.equal(readdirSync(join('.work/media-review/sessions', session, 'one')).length, 4);
    assert.equal(readFileSync('catalog/snapshot.json', 'utf8'), snapshot);
  } finally {
    stopListening?.(); await studio?.finish(); await browser?.close(); process.chdir(cwd); rmSync(dir, { recursive: true, force: true });
  }
});
