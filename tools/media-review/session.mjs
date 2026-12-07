import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { chromePath } from '../../src/build/capture.mjs';
import { buildDesk, deskModel, saveReview } from './review.mjs';

export async function connectDesk(page, file) {
  const url = pathToFileURL(resolve(file)).href;
  await page.exposeBinding('projectMediaDesk', ({ page: sender, frame }, action, input) => {
    if (sender !== page || frame !== page.mainFrame() || frame.url().split('#')[0] !== url) throw new Error('Only the local media desk can access the project review queue.');
    if (action === 'load') return deskModel();
    if (action === 'save') return saveReview(input);
    throw new Error('Unknown review queue operation.');
  });
}

export async function launchDesk(id) {
  const file = await buildDesk();
  const browser = await chromium.launch({ executablePath: chromePath(), headless: false });
  try {
    const context = await browser.newContext({ viewport: null, offline: true, acceptDownloads: false });
    const page = await context.newPage();
    await connectDesk(page, file);
    const closed = page.waitForEvent('close', { timeout: 0 });
    await page.goto(pathToFileURL(resolve(file)).href + (id ? '#' + encodeURIComponent(id) : ''));
    await page.waitForFunction(() => document.body.dataset.storage === 'project' && document.getElementById('project').value);
    await page.bringToFront();
    const selected = await page.locator('#project').inputValue();
    const status = await page.locator('#editor').isVisible() ? '#progress' : '#authority';
    console.log(`${await page.title()} · ${selected}: ${await page.locator(status).innerText()}\nSelections are saved to .work/media-review/reviews/. Nothing is applied or published.`);
    await closed;
  } finally { await browser.close(); await buildDesk(); }
}
