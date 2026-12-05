import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { digest } from './lib.mjs';

export function sceneKey(base, cue, quote, hashes) {
  // A scene runs on its own clock. Moving it later in the edit or changing speech
  // requires reassembly/audio, but does not change a picture unless its credit changes.
  const { start, end, lines, ...visual } = cue;
  const used = (cue.pictures || []).map(id => ['picture', id, hashes.pictures[id]]);
  if (cue.clip) used.push(['take', cue.clip, hashes.movies[cue.clip]]);
  for (const [, id, hash] of used) assert.ok(hash, `Unknown visual "${id}" in ${cue.id}`);
  return digest(JSON.stringify([base, visual, quote?.voice || null, used])).slice(0, 18);
}

// Predecode the actual composited pages. Canvas can then draw any frame repeatedly,
// without depending on a GIF's wall clock or on asynchronous browser video seeks.
export async function loadPicture(file) {
  const bytes = readFileSync(file), meta = await sharp(bytes).metadata();
  const mime = { jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' }[meta.format];
  assert.ok(mime, `Unsupported reel picture format: ${file}`);
  if (!(meta.pages > 1)) return { src: `data:${mime};base64,${bytes.toString('base64')}` };
  assert.ok(['gif', 'webp'].includes(meta.format), `Unsupported animated picture: ${file}`);
  const w = Math.min(meta.width, 1600), h = Math.round(meta.height * w / meta.width);
  assert.ok(w*h*meta.pages <= 96_000_000, `Film highlight is too large to decode in memory: ${file}. Shorten or downsize it first.`);
  assert.equal(meta.delay?.length, meta.pages, `Missing animation timing: ${file}`);
  const frames = [];
  for (let page = 0; page < meta.pages; page++) {
    const png = await sharp(bytes, { page, pages: 1 }).resize({ width: w }).png().toBuffer();
    frames.push({ src: `data:image/png;base64,${png.toString('base64')}`, ms: Math.max(10, meta.delay[page]) });
  }
  return { frames, loops: meta.loop ?? 1 };
}
