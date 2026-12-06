import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { compareProjects } from '../../src/site/js/project-order.js';
import { chromePath } from '../../src/build/capture.mjs';
import { animatedWebp } from '../../src/lib/picture.mjs';
import { approvedProjects, buildDesk, captureMotion, publicDemo, stageCapturePair } from './review.mjs';

const { maxEdge, fps, durationMs: duration } = captureMotion;
const step = 1000 / fps, readyLabel = 'Alt+G ready';
const sessionDir = id => {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) throw new Error('Use the session ID from the control room or terminal.');
  return resolve('.work', 'media-review', 'sessions', id);
};
export function queueFor(projects, args) {
  const eligible = projects.filter(publicDemo).sort(compareProjects);
  if (!eligible.length) throw new Error('No approved public demo links to capture.');
  const find = id => {
    const p = eligible.find(p => p.id === id);
    if (!p) throw new Error(`No eligible public demo for "${id}". Use --list for the capture queue, or nominate local files in the media desk.`);
    return p;
  };
  if (!args.length) return eligible;
  if (args[0] === '--from' && args.length === 2) {
    const i = eligible.indexOf(find(args[1])); return [...eligible.slice(i), ...eligible.slice(0, i)];
  }
  if (new Set(args).size !== args.length) throw new Error('List each project only once.');
  return args.map(find);
}
export function scopeFor(p) {
  const url = publicDemo(p);
  if (!url) throw new Error('Only approved public HTTPS demos can enter a capture session.');
  const parts = url.pathname.split('/').filter(Boolean);
  let prefix = url.pathname.replace(/\/$/, '');
  if (url.hostname.endsWith('.github.io')) prefix = parts.length ? '/' + parts[0] : '';
  else if (url.hostname === 'github.com') prefix = '/' + parts.slice(0, 2).join('/');
  else if (parts.at(-1)?.includes('.')) prefix = prefix.slice(0, prefix.lastIndexOf('/'));
  return { origin: url.origin, prefix };
}
export function inScope(raw, scope) {
  const url = new URL(raw);
  return !url.username && !url.password && url.origin === scope.origin && (url.pathname === scope.prefix || url.pathname.startsWith(scope.prefix + '/'));
}

export function listenForAnswers(dir, studio) {
  const response = join(dir, 'answer.json');
  const timer = setInterval(() => {
    if (!existsSync(response)) return;
    try {
      const choice = JSON.parse(readFileSync(response, 'utf8')); unlinkSync(response);
      studio.answer(choice).catch(error => console.error(`Checkpoint answer: ${error.message}`));
    } catch (error) { console.error(`Cannot read checkpoint answer: ${error.message}`); }
  }, 500);
  return () => clearInterval(timer);
}

// An isolated Chromium world receives only the physical capture shortcut. Project scripts
// cannot call the binding, and no text input or OS-wide keyboard events are collected.
async function installShortcut(page, scope, signal) {
  const cdp = await page.context().newCDPSession(page), world = 'media-desk-' + randomUUID();
  await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
  cdp.on('Runtime.bindingCalled', e => { if (e.name === 'deskSignal') signal(e.payload); });
  await cdp.send('Runtime.addBinding', { name: 'deskSignal', executionContextName: world });
  const source = `(() => {
    const {origin,prefix} = ${JSON.stringify(scope)};
    if (globalThis.deskArmed || location.origin !== origin || !(location.pathname === prefix || location.pathname.startsWith(prefix + '/'))) return;
    globalThis.deskArmed = true;
    addEventListener('keydown', e => {
      const captureKey = e.altKey ? e.code === 'KeyG' : e.code === 'F8';
      if (captureKey && e.isTrusted && !e.repeat && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.getModifierState('AltGraph') && document.visibilityState === 'visible' && document.hasFocus()) {
        e.preventDefault(); e.stopImmediatePropagation(); deskSignal('capture');
      }
    }, true);
    if (self === top) {
      document.addEventListener('visibilitychange', () => { if (document.hidden) deskSignal('hidden'); });
      if (document.readyState === 'loading') addEventListener('DOMContentLoaded', () => deskSignal('armed'), { once: true });
      else deskSignal('armed');
    }
  })();`;
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source, worldName: world, runImmediately: true });
  // A target=_blank page may already be loaded by the time Playwright announces it.
  const { frameTree } = await cdp.send('Page.getFrameTree');
  if (inScope(frameTree.frame.url, scope)) {
    try {
      const { executionContextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: world });
      const result = await cdp.send('Runtime.evaluate', { contextId: executionContextId, expression: source });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    } catch (error) {
      if (!page.isClosed() && (await cdp.send('Page.getFrameTree')).frameTree.frame.loaderId === frameTree.frame.loaderId) throw error;
    }
  }
}

async function capturePair(page, valid) {
  const view = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, visible: document.visibilityState === 'visible' && document.hasFocus() }));
  if (!view.visible || !valid()) throw new Error('Focus the queued project tab before pressing Alt+G or F8.');
  const scale = Math.min(1, maxEdge / Math.max(view.width, view.height));
  const size = { width: Math.max(1, Math.round(view.width * scale)), height: Math.max(1, Math.round(view.height * scale)) };
  const png = await page.screenshot({ type: 'png', timeout: 6000 });
  const ticks = Array(duration / step); ticks[0] = png;
  if (!valid()) throw new Error('The project changed before recording began.');
  const start = performance.now();
  await page.screencast.start({ size, fps, quality: 96, onFrame: ({ data }) => {
    // Only the latest real frame before each playback tick is needed.
    const tick = Math.ceil((performance.now() - start) / step);
    if (tick > 0 && tick < ticks.length && valid()) ticks[tick] = data;
  } });
  try { await sleep(Math.max(0, duration - (performance.now() - start))); }
  finally { if (!page.isClosed()) await page.screencast.stop(); }
  if (!valid() || !await page.evaluate(() => document.visibilityState === 'visible')) throw new Error('Tab hidden, closed, or outside the project. Pair discarded.');
  const samples = [], delay = [];
  let previous;
  for (const data of ticks) {
    if (!data || previous?.equals(data)) { delay[delay.length - 1] += step; continue; }
    previous = data;
    samples.push(await sharp(data).resize(size.width, size.height, { fit: 'contain' }).png({ compressionLevel: 1 }).toBuffer());
    delay.push(step);
  }
  const webp = await animatedWebp(sharp(samples, { join: { animated: true } }), { quality: 92, smartSubsample: true, effort: 3, delay, loop: 0 });
  const meta = await sharp(webp).metadata();
  if (meta.format !== 'webp' || !(meta.pages > 1) || meta.loop !== 0 || meta.width !== size.width || (meta.pageHeight || meta.height) !== size.height ||
      meta.delay?.reduce((sum, ms) => sum + ms, 0) !== duration) throw new Error('Incomplete three-second WebP. No pair saved.');
  return { png, webp };
}

export async function startSession(context, queue, save, report = () => {}, sessionId = randomUUID()) {
  const control = await context.newPage(), hooks = new WeakMap();
  let i = 0, count = 0, checkpoint = 3, phase = 'ready', note = '', preview, recording, pending, ended = false, moving = false;
  let resolveDone;
  const done = new Promise(resolve => { resolveDone = resolve; });
  const current = () => queue[i];
  const markTab = async (page, prefix) => {
    if (page && !page.isClosed() && inScope(page.url(), scopeFor(current()))) {
      await page.evaluate(prefix => { document.title = `[Media desk: ${prefix}] ` + document.title.replace(/^\[Media desk: [^\]]*\] /, ''); }, prefix);
    }
  };
  const state = () => ({ session: sessionId, phase, note, id: current().id, title: current().title, position: i + 1, total: queue.length, count,
    nextTitle: queue[i + 1]?.title || '', nextCheckpoint: checkpoint });
  async function display(next, message, focus = false) {
    if (ended && next !== 'finished') return;
    phase = next; note = message; const model = state(); report(model);
    if (!control.isClosed()) {
      await control.evaluate(model => window.paint(model), model);
      if (focus && !control.isClosed()) await control.bringToFront();
    }
  }
  async function finish() {
    if (ended) return;
    ended = true; if (recording) recording.valid = false;
    try { await pending; await display('finished', 'Session ended. Saved pairs remain in the private media desk.'); }
    finally { resolveDone(); }
  }
  async function grab(page) {
    if (phase !== 'browsing' || ended || !inScope(page.url(), scopeFor(current()))) return;
    const mark = { page, valid: true }, p = current(), url = new URL(page.url());
    const valid = () => !ended && mark.valid && !page.isClosed() && inScope(page.url(), scopeFor(p));
    recording = mark; preview = page;
    try {
      const drawing = display('recording', `Recording pair ${count + 1}: keep navigating for three seconds.`);
      const [pair] = await Promise.all([capturePair(page, valid), drawing, markTab(page, 'Recording 3s')]);
      if (!valid()) throw new Error('Preview changed. No pair saved.');
      await save(p, count + 1, url.origin + url.pathname, pair.png, pair.webp, valid);
      count++;
      if (count === checkpoint) {
        await markTab(page, `Paused · ${count} saved`);
        await display('decision', `${count} pairs saved for ${p.title}. Capture more here or continue to the next project?`, true);
      }
      else { await markTab(page, `${readyLabel} · ${count} saved`); await display('browsing', `Saved pair ${count}. Press Alt+G or F8 in the project for another.`); }
    } catch (error) {
      if (!ended) await display('browsing', `Capture failed: ${error.message}`, true);
    } finally { recording = null; }
  }
  function watch(page) {
    if (hooks.has(page)) return hooks.get(page);
    const scope = scopeFor(current());
    const cancel = () => { if (recording?.page === page) recording.valid = false; };
    page.on('framenavigated', f => { if (f === page.mainFrame() && !inScope(page.url(), scope)) cancel(); });
    page.on('close', cancel); page.on('crash', cancel);
    const hook = installShortcut(page, scope, event => {
      if (event === 'hidden') cancel();
      else if (event === 'armed' && phase === 'browsing' && !ended) {
        markTab(page, `${readyLabel} · ${count} saved`).catch(error => { if (!page.isClosed()) console.warn(`Preview title unavailable: ${error.message}`); });
      }
      else if (event === 'capture' && !pending && phase === 'browsing' && !ended) {
        pending = grab(page).finally(() => { pending = null; });
      }
    });
    hooks.set(page, hook); return hook;
  }
  context.on('page', page => { watch(page).catch(error => {
    if (!ended && !page.isClosed()) void display('error', `Could not arm the preview shortcut: ${error.message}`, true);
  }); });
  async function openProject() {
    await display('opening', 'Opening the reviewed public demo in a guest preview…');
    for (const page of context.pages()) if (page !== control) await page.close();
    const page = await context.newPage(); await watch(page);
    preview = page;
    const response = await page.goto(publicDemo(current()).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response?.ok() || !inScope(page.url(), scopeFor(current()))) throw new Error('The approved demo is unavailable or redirected outside its project. Retry or skip it.');
    await markTab(page, readyLabel);
    await page.bringToFront();
    await display('browsing', 'Navigate to a shot, then hold Alt and tap G (or press F8) in the demo. No recording between presses.');
  }
  async function operate(action) {
    if (ended) return;
    if (action === 'finish') { await finish(); return; }
    if (moving || ['opening', 'recording'].includes(phase)) return;
    moving = true;
    try {
      if (action === 'next') {
        if (i + 1 === queue.length) { await finish(); return; }
        i++; count = 0; checkpoint = 3; await openProject();
      } else if (action === 'open') {
        if (phase === 'decision') checkpoint = count + 3;
        if (!preview || preview.isClosed() || phase === 'error' || !inScope(preview.url(), scopeFor(current()))) await openProject();
        else {
          await markTab(preview, `${readyLabel} · ${count} saved`); await preview.bringToFront();
          await display('browsing', 'Press Alt+G or F8 in the project to capture the next pair.');
        }
      }
    } catch (error) { if (!ended) await display('error', error.message, true); }
    finally { moving = false; }
  }
  await control.exposeBinding('deskControl', async (source, action) => {
    if (source.frame !== control.mainFrame() || control.url() !== 'about:blank' || !['open', 'next', 'finish'].includes(action)) return;
    await operate(action);
  });
  await control.setContent(readFileSync(new URL('live.html', import.meta.url), 'utf8'));
  control.on('close', () => { void finish(); });
  await display('ready', 'Open the project when you are ready. Nothing is recording.', true);
  const answer = async choice => {
    if (ended || moving || phase !== 'decision' || choice.id !== current().id || choice.count !== count || !['more', 'next'].includes(choice.action)) {
      throw new Error('That checkpoint is no longer waiting for this answer.');
    }
    await operate(choice.action === 'more' ? 'open' : 'next');
  };
  return { control, done, finish, answer };
}

async function main() {
  const args = process.argv.slice(2);
  if (['--status', '--answer'].includes(args[0])) {
    const dir = sessionDir(args[1]), s = JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8'));
    if (args[0] === '--status' && args.length === 2) { console.log(JSON.stringify(s, null, 2)); return; }
    if (args[0] !== '--answer' || args.length !== 3 || !['more', 'next'].includes(args[2]) || s.phase !== 'decision') {
      throw new Error('Only a waiting three-pair checkpoint accepts --answer <session-id> more|next.');
    }
    writeFileSync(join(dir, 'answer.json'), JSON.stringify({ id: s.id, count: s.count, action: args[2] }), { flag: 'wx' });
    console.log(`Answer queued for ${s.id}, checkpoint ${s.count}: ${args[2]}.`); return;
  }
  const projects = approvedProjects();
  if (args[0] === '--list' && args.length === 1) {
    for (const p of queueFor(projects, [])) console.log(`${p.id}\t${p.title}`); return;
  }
  const queue = queueFor(projects, args), session = randomUUID(), dir = sessionDir(session);
  mkdirSync(dir, { recursive: true });
  const chrome = chromePath() || (process.platform === 'win32' ? [
    join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ].find(existsSync) : undefined);
  console.log(`Live media session: ${dir}\nGuest preview only. Alt+G or F8 = full PNG + 3-second animated WebP (up to ${maxEdge}px). Close the control room to finish.`);
  const browser = await chromium.launch({ executablePath: chrome, headless: false });
  let studio;
  try {
    const context = await browser.newContext({ viewport: null, acceptDownloads: false });
    studio = await startSession(context, queue, async (...a) => {
      const receipt = await stageCapturePair(session, ...a);
      console.log(`Saved ${receipt.project} pair ${receipt.pair}: screenshot ${receipt.screenshot.slice(0, 12)}, animated WebP ${receipt.webp.slice(0, 12)}.`);
    }, state => {
      writeFileSync(join(dir, 'status.tmp'), JSON.stringify(state, null, 2) + '\n');
      renameSync(join(dir, 'status.tmp'), join(dir, 'status.json'));
      console.log(`${state.position}/${state.total} · ${state.id} · ${state.note}`);
      if (state.phase === 'decision') buildDesk();
    }, session);
    const stopListening = listenForAnswers(dir, studio);
    const finish = () => { void studio.finish(); };
    process.once('SIGINT', finish);
    try { await studio.done; } finally { stopListening(); process.off('SIGINT', finish); }
  } finally { await browser.close(); buildDesk(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(`media:live: ${error.message}`); process.exitCode = 1; });
}
