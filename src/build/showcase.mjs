import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { head, esc } from './html.mjs';
import { selectLineup } from '../site/js/lineup.js';

export function renderShowcase({ site, projects, vocab, films, dist }) {
  if (!Array.isArray(films) || films.some(id => typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) || new Set(films).size !== films.length) {
    throw new Error('config/showcase.json: reels must be a list of distinct project IDs');
  }
  for (const id of films) if (!projects.some(p => p.id === id)) console.warn(`showcase: not screening ${id} (not in the approved snapshot)`);
  const items = projects.map(p => {
    const images = [...p.images].sort((a, b) => Number(b.id === p.defaultImageId) - Number(a.id === p.defaultImageId));
    const item = {
      id: p.id, title: p.title, summary: p.summary, decision: p.narrative.decision, limit: p.narrative.limitation,
      role: vocab.roles[p.contribution.role], evidence: vocab.evidenceLevels[p.evidence.level],
      credit: p.contribution.credits.map(c => c.name).join(', '), privateSource: p.sourceVisibility === 'private',
      pictures: images.map(im => ({
        still: `../${p.media[im.id].full}`, ...(p.media[im.id].motion ? { motion: `../${p.media[im.id].motion}`, motionMs: p.media[im.id].motionMs } : {}),
        alt: im.alt, caption: im.caption, credit: im.credit,
      })),
    };
    // Only IDs still in the approved snapshot can contribute files, even after a withdrawal.
    if (films.includes(p.id)) {
      if (item.privateSource) throw new Error(`showcase: ${p.id} is approved for a private-source gallery, not a film`);
      const dir = join('media', p.id);
      mkdirSync(join(dist, dir), { recursive: true });
      for (const file of ['reel.mp4', 'captions.vtt']) copyFileSync(join(dir, file), join(dist, dir, file));
      item.video = `../media/${p.id}/reel.mp4`;
      item.captions = `../media/${p.id}/captions.vtt`;
      // Browsers restrict file-to-file text track requests. Include the approved cues for offline events.
      item.offlineCaptions = `data:text/vtt;base64,${readFileSync(join(dir, 'captions.vtt')).toString('base64')}`;
    }
    return item;
  });
  const filmCount = items.filter(item => item.video).length;
  if (filmCount) copyFileSync('media/field-notes-credits.txt', join(dist, 'media/field-notes-credits.txt'));
  return `<!doctype html><html lang="en"><head>
${head({ title: `Event showcase · ${site.name}`, description: 'Continuous screening of project reels and approved gallery highlights.', canonical: new URL('showcase/', site.siteUrl).href, image: new URL('assets/brand/og.png', site.siteUrl).href, imageAlt: site.name, prefix: '../', extra: '<link rel="stylesheet" href="../assets/css/showcase.css">' })}
</head><body class="showcase"><main id="main" aria-label="Portfolio event showcase">
  <section id="scene" class="screen" aria-label="Currently showing" hidden>
    <div class="screen-top"><span>Portfolio <b>/</b> Field notes</span><span id="position"></span></div>
    <div id="stage"></div>
    <div id="slate" class="slate" aria-hidden="true"><span class="eyebrow">Portfolio screening</span><p id="slate-count"></p><h2 id="slate-title"></h2><p id="slate-format"></p></div>
    <span id="announce-item" class="sr-only" aria-live="polite"></span>
  </section>
  <section id="intro" class="screen-intro" hidden>
    <span class="eyebrow">Field notes / Screening room</span><h1>Event showcase</h1>
    <p id="selection">Select a program and start the continuous loop.</p>
    <button id="start" class="btn primary" type="button" hidden>Start showcase</button>
    <p><a href="?reels=all">Entire portfolio (${items.length})</a>${filmCount ? ` · <a href="?reels=films">Edited films only (${filmCount})</a>` : ''} · <a href="${esc(site.siteUrl)}">Portfolio website (online)</a></p>
    ${filmCount ? '<p class="small">Edited excerpts: <i>The Missing Line</i>. <a href="../media/field-notes-credits.txt">Research, image and sound credits</a>.</p>' : ''}
    <details><summary>Build a program link</summary><p>Use <code>1-3</code> for a range, or comma-separated project IDs in your preferred order. Numbers start at 1.</p>
      <form action="./index.html" method="get"><label>Reels <input id="program-input" name="reels" value="all" required></label>
        <label><input type="checkbox" name="autoplay" value="1"> Start automatically even if the first item is a gallery</label>
        <button type="submit" class="btn sm">Open program</button></form>
      <ol>${items.map(p => `<li><a href="?reels=${p.id}">${esc(p.title)}</a>${p.video ? ' · Film' : ''} <code>${p.id}</code></li>`).join('')}</ol>
    </details>
  </section>
  <noscript><p class="screen-intro">Enable JavaScript for continuous playback, or visit the <a href="${esc(site.siteUrl)}">portfolio website (online)</a>.</p></noscript>
  <div id="controls" class="screen-controls" role="group" aria-label="Screening controls" hidden>
    <button type="button" id="previous">Previous</button><button type="button" id="pause">Pause</button><button type="button" id="next">Next</button>
    <button type="button" id="sound" aria-pressed="false">Sound off</button><button type="button" id="captions" aria-pressed="false">Captions off</button>
    <button type="button" id="fullscreen">Full screen</button>
    <a href="./index.html">Choose program</a>
  </div><p id="screen-status" class="screen-status" role="status" aria-live="polite"></p>
</main><script id="lineup" type="application/json">${JSON.stringify(items).replace(/</g, '\\u003c')}</script>
<script defer src="../assets/js/showcase.js"></script></body></html>`;
}

export function showcaseScript() {
  return `(() => { 'use strict';\n${selectLineup.toString()}\n${readFileSync(new URL('../site/js/showcase.js', import.meta.url), 'utf8')}\n})();\n`;
}
