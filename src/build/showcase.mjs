import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { head, esc } from './html.mjs';
import { selectLineup } from '../site/js/lineup.js';

const distinctIds = ids => Array.isArray(ids) && ids.every(id => typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) && new Set(ids).size === ids.length;

function copyFilm(dir, filename, dist) {
  mkdirSync(join(dist, dir), { recursive: true });
  for (const file of [filename, 'captions.vtt']) copyFileSync(join(dir, file), join(dist, dir, file));
  // File-to-file text tracks are restricted in browsers; carry the approved cues for offline playback.
  return { video: `../${dir}/${filename}`, captions: `../${dir}/captions.vtt`,
    offlineCaptions: `data:text/vtt;base64,${readFileSync(join(dir, 'captions.vtt')).toString('base64')}` };
}

export function buildEpics(definitions, projects, dist) {
  if (!Array.isArray(definitions) || !distinctIds(definitions.map(e => e?.id))) throw new Error('config/showcase.json: epics require distinct IDs');
  return definitions.flatMap(({ id, title, seconds, projects: sources }) => {
    if (typeof title !== 'string' || !title.trim() || !Number.isSafeInteger(seconds) || seconds <= 0 || !distinctIds(sources) || !sources.length) {
      throw new Error(`showcase: ${id} needs a title, runtime in seconds and public source project IDs`);
    }
    if (!sources.every(source => projects.some(p => p.id === source && p.sourceVisibility !== 'private'))) {
      console.warn(`showcase: withholding epic ${id}; not all source projects are in the approved public portfolio`);
      return [];
    }
    const dir = `media/epics/${id}`, media = copyFilm(dir, 'epic.mp4', dist);
    copyFileSync(join(dir, 'credits.txt'), join(dist, dir, 'credits.txt'));
    return [{ format: 'epic', id, title, seconds, ...media, credits: `../${dir}/credits.txt` }];
  });
}

export function epicLink(epic, player) {
  const runtime = `${Math.floor(epic.seconds / 60)}:${String(epic.seconds % 60).padStart(2, '0')}`;
  return `<a class="btn" href="${player}?reels=epic:${epic.id}">Play epic: ${esc(epic.title)} (${runtime})</a>`;
}

export function renderShowcase({ site, projects, vocab, films, epics = [], dist }) {
  if (!distinctIds(films)) throw new Error('config/showcase.json: reels must be a list of distinct project IDs');
  for (const id of films) if (!projects.some(p => p.id === id)) console.warn(`showcase: not screening ${id} (not in the approved snapshot)`);
  const items = projects.map(p => {
    const images = [...p.images].sort((a, b) => Number(b.id === p.defaultImageId) - Number(a.id === p.defaultImageId));
    const item = {
      id: p.id, title: p.title, summary: p.summary, decision: p.narrative.decision, limit: p.narrative.limitation,
      privateSource: p.sourceVisibility === 'private',
      pictures: images.map(im => ({
        still: `../${p.media[im.id].full}`, ...(p.media[im.id].motion ? { motion: `../${p.media[im.id].motion}`, motionMs: p.media[im.id].motionMs } : {}),
        alt: im.alt,
      })),
    };
    // Only IDs still in the approved snapshot can contribute files, even after a withdrawal.
    if (films.includes(p.id)) {
      if (item.privateSource) throw new Error(`showcase: ${p.id} is approved for a private-source gallery, not a film`);
      Object.assign(item, copyFilm(`media/${p.id}`, 'reel.mp4', dist));
    }
    return item;
  });
  const filmCount = items.filter(item => item.video).length;
  const galleries = projects.filter(p => !films.includes(p.id));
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
    ${epics.map(e => `<p>${epicLink(e, './index.html')} · <a href="${esc(e.credits)}">${esc(e.title)} credits</a></p>`).join('')}
    ${filmCount ? '<p class="small">Edited excerpts: <i>The Missing Line</i>. <a href="../media/field-notes-credits.txt">Research, image and sound credits</a>.</p>' : ''}
    <details><summary>Build a program link</summary><p>Use <code>1-3</code> for a range, or comma-separated project IDs in your preferred order. Numbers start at 1.</p>
      <form action="./index.html" method="get"><label>Reels <input id="program-input" name="reels" value="all" required></label>
        <label><input type="checkbox" name="autoplay" value="1"> Start automatically even if the first item is a gallery</label>
        <button type="submit" class="btn sm">Open program</button></form>
      <ol>${items.map(p => `<li><a href="?reels=${p.id}">${esc(p.title)}</a>${p.video ? ' · Film' : ''} <code>${p.id}</code></li>`).join('')}</ol>
    </details>
    ${galleries.length ? `<details id="gallery-credits"><summary>Gallery credits</summary>${galleries.map(p => {
      const people = p.contribution.credits.map(c => c.name).join(', ');
      return `<h2>${esc(p.title)}</h2><p>Yorke: ${esc(vocab.roles[p.contribution.role])}${people ? ` · With ${esc(people)}` : ''}</p>
        <ul>${p.images.map(im => `<li>${esc(im.caption)} — ${esc(im.credit)}</li>`).join('')}</ul>`;
    }).join('')}</details>` : ''}
  </section>
  <noscript><p class="screen-intro">Enable JavaScript for continuous playback, or visit the <a href="${esc(site.siteUrl)}">portfolio website (online)</a>.</p></noscript>
  <div id="controls" class="screen-controls" role="group" aria-label="Screening controls" hidden>
    <button type="button" id="previous">Previous</button><button type="button" id="pause">Pause</button><button type="button" id="next">Next</button>
    <button type="button" id="sound" aria-pressed="false">Sound off</button><button type="button" id="captions" aria-pressed="false">Captions off</button>
    <button type="button" id="fullscreen">Full screen</button>
    <a href="./index.html">Choose program</a>
  </div><p id="screen-status" class="screen-status" role="status" aria-live="polite"></p>
</main><script id="lineup" type="application/json">${JSON.stringify([...items, ...epics]).replace(/</g, '\\u003c')}</script>
<script defer src="../assets/js/showcase.js"></script></body></html>`;
}

export function showcaseScript() {
  return `(() => { 'use strict';\n${selectLineup.toString()}\n${readFileSync(new URL('../site/js/showcase.js', import.meta.url), 'utf8')}\n})();\n`;
}
