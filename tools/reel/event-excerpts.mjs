// Export demo + proof chapters as a single event reel per project. Do not cut away the caveat.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { out, sources, json, digest, encode, info, sourceUrl } from './lib.mjs';

const [delivery = out, destination = join(out, 'event-reels'), ...ids] = process.argv.slice(2);
const selected = new Set(ids);
for (const id of selected) assert.ok(Object.values(sources).some(s => s.id === id), `No edited event reel for project "${id}"`);
const dir = join(resolve(delivery), 'sizzle');
const master = json(join(dir, 'master.json')), audio = json(join(dir, 'audio.json'));
const film = join(dir, 'the-missing-line-90s.mp4');
assert.equal(master.sha256, digest(readFileSync(film)), 'Master differs from verified edit');
for (const [key, source] of Object.entries(sources)) {
  if (selected.size && !selected.has(source.id)) continue;
  const demo = master.chapters.find(c => c.id === `${key}-demo`);
  const proof = master.chapters.find(c => c.id === `${key}-proof`);
  assert.ok(demo && proof && demo.end === proof.start && proof.sources.includes(key), `Missing consecutive demo and proof for ${key}`);
  const seconds = proof.end - demo.start;
  const dest = join(resolve(destination), source.id);
  mkdirSync(dest, { recursive: true });
  const video = join(dest, 'reel.mp4');
  encode(['-ss', String(demo.start), '-i', film, '-t', String(seconds), '-map', '0:v:0', '-map', '0:a:0', '-map_metadata', '-1', '-map_chapters', '-1',
    '-vf', 'scale=1280:720', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-threads', '3',
    '-af', `afade=t=in:d=0.12,afade=t=out:st=${seconds - .3}:d=0.3`, '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', video]);
  assert.equal(Number(info(video).streams[0].nb_frames), seconds * master.fps);
  const stamp = n => new Date(Math.round((n - demo.start) * 1000)).toISOString().slice(11, 23);
  const captions = audio.captions.filter(c => c.start < proof.end && c.end > demo.start);
  assert.ok(captions.length && captions.every(c => c.start >= demo.start && c.end <= proof.end), 'Caption crosses excerpt boundary');
  writeFileSync(join(dest, 'captions.vtt'), `WEBVTT\n\n${captions.map(c => `${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}`).join('\n\n')}\n`);
  console.log(`${source.id}: ${seconds}s, ${captions.length} captions (source ${demo.start}–${proof.end}s)`);
}
const credits = Object.values(sources).map(s => `${s.title}\n${s.credit}\nResearch: ${sourceUrl(s, s.paper)}\nRecorded interface: ${sourceUrl(s, s.entry)}\n${s.attribution}\n${s.limit}`);
writeFileSync(join(resolve(destination), 'field-notes-credits.txt'), [
  'THE MISSING LINE / EVENT EXCERPTS',
  'Edited and time-condensed from the 90-second film. Each excerpt includes the project action and the limit of its claim. No quotes or field outcomes are implied.',
  ...credits,
  'Stock synthetic narration: Kitten TTS Nano 0.8 int8. Original score synthesized in code. Typeface credits: Bebas Neue, Space Mono and Inter (SIL Open Font License).',
].join('\n\n') + '\n');
