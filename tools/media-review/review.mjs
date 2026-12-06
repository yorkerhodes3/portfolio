import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { adoptPicture, mirrorPicture } from '../../src/lib/picture.mjs';
import { validateRecord } from '../../src/lib/validate.mjs';
import { compareProjects } from '../../src/site/js/project-order.js';
import { inlineFontFaces } from '../../src/lib/fonts.mjs';

const work = join('.work', 'media-review'), snapshotFile = 'catalog/snapshot.json';
const maxFile = 16 * 1024 ** 2, maxUploads = 48 * 1024 ** 2;
export const captureMotion = { maxEdge: 1600, fps: 10, durationMs: 3000 };
const formats = ['png', 'jpeg', 'gif', 'webp'], keyPattern = /^[a-f0-9]{64}$/;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const encode = value => JSON.stringify(value, null, 2) + '\n';
const insist = (condition, message) => { if (!condition) throw new Error(message); };
const savedFile = id => join(work, 'reviews', `${id}.json`);
const savedReview = id => existsSync(savedFile(id)) ? json(savedFile(id)) : null;
const revision = review => review && digest(encode(review));
const keys = obj => Object.keys(obj || {}).map(v => v.toLowerCase());

export function approvedProjects(snapshot = json(snapshotFile)) {
  const d = json('catalog/dispositions.json'), hidden = new Set(json('catalog/exclusions.json').sha256);
  const excluded = new Set([...keys(d.excluded), ...keys(d.withdrawn)]), duplicates = new Set(keys(d.duplicates)), cases = new Set(keys(d.caseStudies));
  return snapshot.projects.filter(p => !excluded.has(p.id) && !duplicates.has(p.repo.toLowerCase()) &&
    [p.repo, ...(p.aliases || [])].every(repo => !excluded.has(repo.toLowerCase()) && !hidden.has(digest(repo.toLowerCase()))) &&
    (p.sourceVisibility !== 'private' || cases.has(p.repo.toLowerCase())));
}
function project(id, snapshot = json(snapshotFile)) {
  const p = approvedProjects(snapshot).find(p => p.id === id);
  insist(p && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id), 'Project is not in the currently approved portfolio.');
  return p;
}
function imageMedia(p, im) {
  const m = p.media[im.id], base = `media/${p.id}/${im.id}`;
  insist(/^[a-z0-9-]+$/.test(im.id) && m?.full === `${base}.webp` && m.thumb === `${base}-640.webp` &&
    (!m.motion || m.motion === `${base}.motion.webp`), `Unexpected gallery media for ${p.id}/${im.id}`);
  return m;
}
function galleryKey(p) {
  const assets = p.images.map(im => {
    const m = imageMedia(p, im);
    return [digest(readFileSync(m.full)), m.motion && digest(readFileSync(m.motion))];
  });
  return digest(JSON.stringify([p.repo, p.source, p.sourceVisibility, p.images, p.defaultImageId, p.media, assets]));
}
function cited(p, im) {
  const m = imageMedia(p, im);
  return p.evidence.links.filter(e => [m.full, m.thumb, m.motion].some(path => path && new URL(e.url).pathname.endsWith('/' + path))).map(e => e.label);
}
function boundedRead(path, limit) {
  const stat = statSync(path);
  insist(stat.isFile() && stat.size <= limit, `File exceeds the ${Math.round(limit / 1024 ** 2)} MiB limit or is not a file: ${basename(path)}`);
  return readFileSync(path);
}
function short(value, max, label) {
  insist(typeof value === 'string' && value.length <= max, `Invalid ${label} (maximum ${max} characters)`);
  return value.trim();
}

// Prepare every write before replacing anything. Restore originals if a later rename fails.
function writeBatch(entries) {
  const staged = [], replaced = [];
  try {
    for (const [file, input] of entries) {
      const bytes = Buffer.from(input), old = existsSync(file) ? readFileSync(file) : null;
      if (old?.equals(bytes)) continue;
      mkdirSync(dirname(file), { recursive: true });
      const temp = `${file}.${randomUUID()}.tmp`;
      staged.push({ file, temp, old }); writeFileSync(temp, bytes, { flag: 'wx' });
    }
    for (const entry of staged) { renameSync(entry.temp, entry.file); replaced.push(entry); }
  } catch (error) {
    for (const { file, old } of replaced.reverse()) {
      if (old === null) unlinkSync(file); else writeFileSync(file, old);
    }
    throw error;
  } finally {
    for (const { temp } of staged) if (existsSync(temp)) unlinkSync(temp);
  }
}

const candidateDir = (id, key) => join(work, 'candidates', id, key);
function candidate(id, key) {
  insist(typeof key === 'string' && keyPattern.test(key), 'Invalid candidate ID.');
  const dir = candidateDir(id, key);
  insist(existsSync(join(dir, 'candidate.json')), `Candidate ${key.slice(0, 12)} is missing for ${id}. Import it before applying.`);
  const c = json(join(dir, 'candidate.json'));
  insist(formats.includes(c.format), 'Unsupported candidate format.');
  const path = `candidates/${id}/${key}`;
  return { ...c, key, still: `${path}/preview.webp`, original: `${path}/original.${c.format}` };
}
async function inspectPicture(bytes) {
  insist(bytes.length > 0 && bytes.length <= maxFile, 'Each candidate must be between 1 byte and 16 MiB.');
  const meta = await sharp(bytes).metadata(), pages = meta.pages || 1, height = meta.pageHeight || meta.height;
  insist(formats.includes(meta.format) && (pages === 1 || ['webp', 'gif'].includes(meta.format)), 'Choose a PNG, JPEG, GIF or WebP image.');
  const captureSized = meta.format === 'webp' && Math.max(meta.width, height) <= captureMotion.maxEdge &&
    pages <= captureMotion.fps * captureMotion.durationMs / 1000;
  insist(meta.width * height * pages <= 64_000_000 || captureSized, 'Image is too large to review safely. Shorten it or resize it (64 million total pixels, or WebP up to 1600 × 1600 and 30 frames).');
  return { format: meta.format, width: meta.width, height, pages };
}
async function candidateWrites(id, bytes, name, details, preserve = false) {
  const meta = await inspectPicture(bytes);
  const key = digest(bytes), dir = candidateDir(id, key), file = join(dir, 'candidate.json');
  const previous = existsSync(file) ? candidate(id, key) : null;
  if (previous && preserve) {
    insist(digest(boundedRead(join(work, previous.original), maxFile)) === key, 'A staged candidate no longer matches its checksum.');
    return { key, files: [] };
  }
  const info = { name: short(basename(name.replaceAll('\\', '/')), 200, 'filename'), ...meta };
  for (const [field, max] of Object.entries({ note: 1500, alt: 300, caption: 300, credit: 200, source: 200 })) {
    info[field] = short(details[field] ?? previous?.[field] ?? '', max, field);
  }
  const preview = await sharp(bytes).resize({ width: 960, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  return { key, files: [[join(dir, `original.${meta.format}`), bytes], [join(dir, 'preview.webp'), preview], [file, encode(info)]] };
}
async function nominate(id, bytes, name, details = {}) {
  const { key, files } = await candidateWrites(id, bytes, name, details);
  writeBatch(files);
  return key;
}

export function publicDemo(p) {
  if (p.sourceVisibility === 'private' || !p.links.demo) return null;
  const url = new URL(p.links.demo);
  return url.protocol === 'https:' && !url.username && !url.password ? url : null;
}
export async function stageCapturePair(session, p, number, source, png, webp, stillAllowed) {
  insist(/^[a-f0-9-]{36}$/.test(session) && Number.isSafeInteger(number) && number > 0, 'Invalid capture session or pair number.');
  const pair = `pair-${String(number).padStart(2, '0')}`, note = `Live capture · ${pair} · ${session.slice(0, 8)}. Review before choosing either file.`;
  const details = { note, source: source.length <= 200 ? source : '' };
  const [pic, motion] = await Promise.all([
    candidateWrites(p.id, png, `${p.id}-${pair}.png`, details, true),
    candidateWrites(p.id, webp, `${p.id}-${pair}.webp`, details, true),
  ]);
  const currentDemo = publicDemo(project(p.id));
  insist(currentDemo && currentDemo.href === publicDemo(p)?.href && stillAllowed(), 'Capture canceled: project or preview changed.');
  const receipt = { project: p.id, session, pair: number, at: new Date().toISOString(), source, durationMs: captureMotion.durationMs, screenshot: pic.key, webp: motion.key };
  const file = join(work, 'sessions', session, p.id, pair + '.json');
  insist(!existsSync(file), 'Capture pair already exists.');
  writeBatch([...pic.files, ...motion.files, [file, encode(receipt)]]);
  return receipt;
}

function cleanReview(input, p) {
  insist(input.version === 1 && input.project === p.id && ['draft', 'approved'].includes(input.status), 'Not a version 1 media-desk review.');
  insist(input.base === galleryKey(p), 'Stale gallery: the approved pictures changed. Rebuild the desk and review against the current images.');
  insist(Array.isArray(input.slots) && input.slots.length === 3 && p.images.some(im => im.id === input.defaultImageId), 'Choose three slots and a valid default.');
  const used = new Set();
  const slots = input.slots.map((slot, i) => {
    insist(slot.id === p.images[i].id, 'Gallery slot IDs or order changed.');
    if (slot.pick !== null) {
      insist(typeof slot.pick === 'string' && keyPattern.test(slot.pick) && !used.has(slot.pick), 'Choose distinct candidates for the three slots.');
      used.add(slot.pick);
    }
    return { id: slot.id, pick: slot.pick, alt: short(slot.alt, 300, 'alt text'), caption: short(slot.caption, 300, 'caption'),
      credit: short(slot.credit, 200, 'credit'), source: short(slot.source, 200, 'source') };
  });
  return { version: 1, project: p.id, base: input.base, status: input.status, note: short(input.note, 1500, 'review note'), defaultImageId: input.defaultImageId, slots };
}
async function importReview(file) {
  const input = JSON.parse(boundedRead(file, Math.ceil(maxUploads * 4 / 3) + 128 * 1024)), p = project(input.project);
  const review = cleanReview(input, p), old = savedReview(p.id);
  insist(input.revision === revision(old) || encode(old) === encode(review), 'A coworker saved a newer review. Reopen the desk before replacing it.');
  insist(Array.isArray(input.uploads), 'Missing handoff uploads list.');
  let total = 0;
  for (const upload of input.uploads) {
    insist(typeof upload.data === 'string' && upload.data.length <= Math.ceil(maxFile / 3) * 4, 'Invalid or oversized uploaded candidate.');
    const bytes = Buffer.from(upload.data, 'base64'); total += bytes.length;
    insist(total <= maxUploads && digest(bytes) === upload.key, 'Upload limit exceeded or candidate checksum mismatch.');
    await nominate(p.id, bytes, upload.name);
  }
  for (const slot of review.slots) if (slot.pick) candidate(p.id, slot.pick);
  insist(galleryKey(project(p.id)) === review.base && revision(savedReview(p.id)) === revision(old), 'The gallery or shared review changed during import; reopen the desk.');
  writeBatch([[savedFile(p.id), encode(review)]]);
  console.log(`Imported ${review.status} review for ${p.id} into the shared desk. No catalog files changed.`);
}

async function applyReview(id, apply) {
  const snapshot = json(snapshotFile), p = project(id, snapshot), saved = savedReview(id);
  insist(saved, `No saved review for ${id}. Import the handoff first.`);
  const review = cleanReview(saved, p);
  if (apply) insist(review.status === 'approved', 'Draft only. The owner must export an approved selection before apply.');
  insist(['draft', 'case-study'].includes(p.source), 'Upstream-maintained record: use the saved review to propose changes in the source repository. Local apply is disabled.');
  const dir = join('catalog', 'projects', id), recordFile = join(dir, 'portfolio.json'), record = json(recordFile);
  insist(record.id === id && record.repo === p.repo && record.sourceVisibility === p.sourceVisibility &&
    encode([record.images, record.defaultImageId]) === encode([p.images, p.defaultImageId]), 'The local draft and approved gallery differ. Reconcile them before applying.');
  const media = { ...p.media }, images = [], writes = [], changes = [];
  for (const [i, slot] of review.slots.entries()) {
    const old = record.images[i], next = { ...old, alt: slot.alt, caption: slot.caption, credit: slot.credit };
    if (slot.source) next.source = slot.source; else delete next.source;
    if (slot.pick) {
      const refs = [...cited(p, old), ...cited({ ...p, evidence: record.evidence }, old)];
      insist(!refs.length, `${old.id} is cited as dated evidence (${refs[0]}). Keep it or review its evidence links separately; the desk will not overwrite the cited image.`);
      insist(slot.source, `${old.id}: record where the replacement came from.`);
      const c = candidate(id, slot.pick), bytes = boundedRead(join(work, c.original), maxFile);
      insist(digest(bytes) === slot.pick, `Candidate changed after review: ${c.name}`);
      await inspectPicture(bytes);
      const adopted = await adoptPicture(bytes);
      next.src = `.portfolio/pick-${digest(adopted).slice(0, 20)}.webp`;
      const picture = await mirrorPicture(id, old.id, adopted);
      media[old.id] = picture.media;
      writes.push([join(dir, next.src), adopted], ...picture.files);
      changes.push(`${old.id} <- ${c.name}${picture.media.motion ? ' (animated)' : ' (still)'}\n  ${slot.caption}\n  Credit: ${slot.credit}\n  Source: ${slot.source}`);
    } else if (encode(old) !== encode(next)) changes.push(`${old.id}: update image description/credit`);
    images.push(next);
  }
  const nextRecord = { ...record, images, defaultImageId: review.defaultImageId };
  const problems = validateRecord(nextRecord, { repo: p.repo });
  insist(!problems.length, `Invalid proposed record:\n${problems.join('\n')}`);
  if (p.defaultImageId !== review.defaultImageId) changes.push(`Default: ${p.defaultImageId} -> ${review.defaultImageId}`);
  console.log(`${id} · ${review.status}\n${changes.join('\n') || 'No changes.'}${review.note ? '\nReview note: ' + review.note : ''}`);
  if (!apply || !changes.length) return;
  const latest = json(snapshotFile), current = project(id, latest);
  insist(revision(savedReview(id)) === revision(saved) && galleryKey(current) === review.base && encode(current) === encode(p) &&
    encode(json(recordFile)) === encode(record), 'Project or review changed while preparing; retry from the current version.');
  latest.projects[latest.projects.indexOf(current)] = { ...current, images, defaultImageId: review.defaultImageId, media };
  writeBatch([...writes, [recordFile, encode(nextRecord)], [snapshotFile, encode(latest)]]);
  console.log('Applied locally. Run npm run build to preview. Nothing was committed or published.');
}

export function buildDesk() {
  const projects = approvedProjects(json(snapshotFile)).sort(compareProjects).map(p => {
    const base = galleryKey(p), saved = savedReview(p.id);
    const dir = join(work, 'candidates', p.id);
    const candidates = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory() && keyPattern.test(d.name)).map(d => candidate(p.id, d.name)) : [];
    return { id: p.id, title: p.title, summary: p.summary, authority: p.source, private: p.sourceVisibility === 'private', live: Boolean(publicDemo(p)), base,
      defaultImageId: p.defaultImageId, candidates, revision: revision(saved), saved: saved?.base === base ? saved : null, stale: Boolean(saved && saved.base !== base),
      images: p.images.map(im => {
        const m = imageMedia(p, im);
        return { id: im.id, alt: im.alt, caption: im.caption, credit: im.credit, source: im.source || '', cited: cited(p, im),
          still: `../../${m.full}?v=${base.slice(0, 12)}`, motion: m.motion ? `../../${m.motion}?v=${base.slice(0, 12)}` : null };
      }) };
  });
  const template = readFileSync(new URL('desk.html', import.meta.url), 'utf8'), script = readFileSync(new URL('desk.js', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../../src/site/css/tokens.css', import.meta.url), 'utf8') + inlineFontFaces();
  const model = JSON.stringify({ projects, maxFile, maxUploads }).replace(/</g, '\\u003c');
  const file = join(work, 'index.html');
  writeBatch([[file, template.replace('/* MEDIA_DESK_STYLE */', () => styles).replace('/* MEDIA_DESK_APP */', () => script).replace('/* MEDIA_DESK_DATA */', () => model)]]);
  console.log(`Media desk: ${projects.length} projects\n${pathToFileURL(file).href}`);
}

async function main() {
  const [command = 'open', arg, file, note, ...extra] = process.argv.slice(2);
  if (command === 'open' && !arg) buildDesk();
  else if (command === 'suggest' && file && (note === '--details' ? extra.length === 1 : !extra.length)) {
    const p = project(arg);
    const details = note === '--details' ? JSON.parse(boundedRead(extra[0], 16 * 1024)) : { note };
    const key = await nominate(p.id, boundedRead(file, maxFile), basename(file), details);
    console.log(`Staged for ${p.id} (not selected): ${candidateDir(p.id, key)}`);
    buildDesk();
  } else if (command === 'import' && arg && !file) {
    await importReview(arg); buildDesk();
  } else if (['plan', 'apply'].includes(command) && arg && !file) {
    if (command === 'plan') await applyReview(arg, false);
    else {
      const lock = join(work, 'apply.lock');
      mkdirSync(work, { recursive: true });
      writeFileSync(lock, String(process.pid), { flag: 'wx' });
      try { await applyReview(arg, true); } finally { unlinkSync(lock); }
      buildDesk();
    }
  } else throw new Error('Usage: npm run media:review -- [open | suggest <project> <file> ["why" | --details metadata.json] | import <handoff.json> | plan <project> | apply <project>]');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(`media:review: ${error.message}`); process.exitCode = 1; });
}
