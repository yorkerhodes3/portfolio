import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { chromium } from 'playwright-core';
import { cache, out, sources, json, encode, digest, save } from './lib.mjs';

const fps = 24;
const dir = join(out, 'footage');
mkdirSync(dir, { recursive: true });
const receipts = json(join(cache, 'sources', 'receipts.json'));
const camera = { bridge: [1152, 648], passport: [450, 760], labor: [1200, 700] };

async function action(key, page, hold, log) {
  if (key === 'bridge') {
    const count = page.locator('#cur');
    const stage = page.locator('.slide[aria-hidden="false"] .stage');
    const frame = () => stage.evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 78));
    assert.equal((await count.textContent()).trim(), '1 of 5');
    assert.ok(await stage.locator('img').evaluate(img => img.complete && img.naturalWidth > 0));
    await frame(); await hold(2.8);
    for (const [number, id, seconds] of [[2, 'canyon-massing', 4], [3, 'canyon-section', 2.6], [4, 'walk-map', 4.4], [5, 'walk-known', 5.6]]) {
      await page.keyboard.press('ArrowRight');
      assert.equal((await count.textContent()).trim(), `${number} of 5`);
      assert.equal(await page.locator('.slide[aria-hidden="false"]').getAttribute('data-id'), id);
      await frame(); log.push(`Selected ${id}; counter ${number} of 5.`); await hold(seconds);
    }
  } else if (key === 'passport') {
    await hold(2.4);
    await page.getByText(/^tap to open$/i).click();
    await page.getByText('Explorer', { exact: true }).waitFor();
    await hold(2.3);
    await page.getByRole('button', { name: 'Add stamp' }).click();
    await page.getByRole('button', { name: 'Enter code' }).click(); await hold(1.4);
    const input = page.getByPlaceholder('e.g. CHROMA-14');
    await input.pressSequentially('BURA01', { delay: 160 }); await hold(1.8);
    await page.getByRole('button', { name: 'Stamp passport' }).click();
    await page.getByText('Stamped: Bura Ceramics', { exact: true }).waitFor();
    log.push('Guest entered the published example code; app displayed “Stamped: Bura Ceramics”.');
    await hold(2.5);
    const next = page.getByRole('button', { name: 'Next page' });
    for (const number of ['02', '03']) {
      await next.click();
      await page.getByText(new RegExp(`^${number} / 05$`)).waitFor(); await hold(1.15);
    }
    await page.getByText('BURA CERAMICS', { exact: true }).first().waitFor();
    log.push('Turned the sample passport pages. No account, server write or real visit.'); await hold(3.2);
  } else if (key === 'labor') {
    const result = page.locator('#sim-sim');
    const frame = () => result.evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 125));
    const baseline = await result.innerText();
    assert.match(baseline, /^0\.\d+$/);
    await frame(); await hold(3.3);
    const op = page.getByRole('button', { name: 'Arithmetic mean', exact: true });
    await op.click(); assert.equal(await op.getAttribute('aria-pressed'), 'true');
    assert.notEqual(await result.innerText(), baseline);
    log.push(`Changed the combining rule; displayed score ${baseline} → ${await result.innerText()}.`);
    await hold(3.4);
    const weight = page.locator('#sim-weight'); await weight.focus();
    for (let i = 0; i < 16; i++) { await weight.press('ArrowRight'); await page.waitForTimeout(80); }
    assert.equal(await weight.inputValue(), '66');
    await frame(); log.push(`Moved the model weight from 50 to 66; displayed score ${await result.innerText()}.`); await hold(4.2);
    for (let i = 0; i < 16; i++) { await weight.press('ArrowLeft'); await page.waitForTimeout(45); }
    await page.getByRole('button', { name: 'Geometric mean', exact: true }).click(); await frame();
    assert.equal(await result.innerText(), baseline);
    assert.equal(await weight.inputValue(), '50');
    log.push('Reset restored the published baseline; this changes a model, not conditions in the world.'); await hold(4.6);
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  for (const key of (process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(camera))) {
    assert.ok(camera[key], `Unknown capture: ${key}`);
    const s = sources[key], [width, height] = camera[key], files = receipts[key].files;
    for (const f of files) assert.equal(digest(readFileSync(join(cache, 'sources', key, f.path))), f.sha256);
    const url = pathToFileURL(join(cache, 'sources', key, s.entry)).href + (key === 'labor' ? '#simulate' : '');
    for (const record of [false, true]) {
      // Each rehearsal and take gets fresh guest state. No external network or live service.
      const context = await browser.newContext({ viewport: { width, height }, offline: true, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const log = [], errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await page.goto(url, { waitUntil: 'load' });
        assert.equal(await page.evaluate(() => document.visibilityState), 'visible');
        if (!record) {
          await action(key, page, () => page.waitForTimeout(160), log);
          assert.deepEqual(errors, []); console.log(`${key}: rehearsal passed`); continue;
        }
        const frames = [{ data: await page.screenshot({ type: 'jpeg', quality: 92 }), at: 0 }];
        const start = performance.now();
        await page.screencast.start({ size: { width, height }, quality: 92, fps,
          onFrame: f => frames.push({ data: f.data, at: (performance.now() - start) / 1000 }) });
        let ok = false;
        try {
          await page.screencast.showActions({ duration: 550, style: { point: 'width:20px;height:20px;border:2px solid #f5ba58;border-radius:50%', title: 'display:none' } });
          await action(key, page, seconds => page.waitForTimeout(seconds * 1000), log);
          assert.deepEqual(errors, []); ok = true;
        } finally {
          await page.screencast.stop();
          const duration = (performance.now() - start) / 1000;
          // CDP emits changed frames. Hold the actual preceding frame during stationary intervals.
          const samples = []; let n = 0;
          for (let i = 0; i < Math.ceil(duration * fps); i++) {
            while (n + 1 < frames.length && frames[n + 1].at <= i / fps) n++;
            samples.push(frames[n].data);
          }
          const file = join(dir, `${key}${ok ? '' : '.partial'}.webm`);
          encode(['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0', '-an', '-c:v', 'libvpx-vp9', '-row-mt', '1', '-threads', '3', '-cpu-used', '5', '-crf', '29', '-b:v', '0', '-pix_fmt', 'yuv420p', file], { input: Buffer.concat(samples) });
          save(join(dir, `${key}.json`), { source: s.demo, revision: s.revision, actual: log, offline: true, passed: ok, changedFrames: frames.length, fps, frames: samples.length, sha256: digest(readFileSync(file)) });
          console.log(`${key}: ${duration.toFixed(1)}s, ${frames.length} source frames, assertions ${ok ? 'passed' : 'failed'}`);
        }
      } finally { await context.close(); }
    }
  }
  copyFileSync(fileURLToPath(import.meta.url), join(dir, 'capture.mjs'));
} finally { await browser.close(); }
