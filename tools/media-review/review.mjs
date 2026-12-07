import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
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
function sourceRevision(p) {
  const prefix = `https://github.com/${p.repo.toLowerCase()}/commit/`;
  return [p.sourceCommit, ...p.evidence.links.map(e => e.url.toLowerCase()).filter(u => u.startsWith(prefix)).map(u => u.slice(prefix.length))]
    .find(ref => typeof ref === 'string' && /^[a-f0-9]{40}$/i.test(ref));
}
function mirrorPath(p, im, file) {
  if (existsSync(file)) return file;
  const key = digest(JSON.stringify([p.repo, p.source, p.sourceVisibility, sourceRevision(p), im.src, imageMedia(p, im)]));
  return join(work, 'retained', p.id, key, basename(file));
}
const mirrorFiles = m => [m.full, m.thumb, ...(m.motion ? [m.motion] : [])];
class ReviewMediaUnavailable extends Error {}
function requireMedia(ok, message) { if (!ok) throw new ReviewMediaUnavailable(message); }

// Recover only the recorded asset, never a suggested replacement or a guessed URL.
// Recovery is private until an explicit apply, even when the published mirror is missing.
async function recoverGallery(p) {
  for (const im of p.images) {
    const m = imageMedia(p, im), missing = mirrorFiles(m).filter(f => !existsSync(mirrorPath(p, im, f)));
    if (!missing.length) continue;
    const old = [m.motion, m.full].find(f => f && existsSync(mirrorPath(p, im, f)) && (!missing.includes(m.motion) || f === m.motion));
    let bytes;
    if (old) bytes = readFileSync(mirrorPath(p, im, old));
    else {
      requireMedia(!/[:\\]/.test(im.src) && im.src.split('/').every(s => s && s !== '.' && s !== '..'), `Cannot recover ${p.id}/${im.id}: expected a recorded repository-relative source.`);
      const privateSource = p.sourceVisibility === 'private';
      requireMedia(!privateSource || /^\.portfolio\/[a-z0-9][a-z0-9-]*\.(webp|png|jpe?g|gif)$/.test(im.src), 'Private-source recovery requires an approved local image.');
      const local = join('catalog', 'projects', p.id, im.src);
      if (p.source !== 'upstream' && existsSync(local)) {
        try { bytes = boundedRead(local, maxFile); } catch (cause) {
          throw new ReviewMediaUnavailable(`Cannot read the recorded local image for ${p.id}/${im.id}: ${cause.message}`, { cause });
        }
      } else {
        requireMedia(!privateSource, `Restore the approved local ${im.src} for ${p.id}; private repositories are never fetched.`);
        const ref = sourceRevision(p);
        requireMedia(ref && /^[\w.-]+\/[\w.-]+$/.test(p.repo), `No reviewed public revision for ${p.id}/${im.id}; restore its original locally.`);
        const url = `https://raw.githubusercontent.com/${p.repo}/${ref}/${im.src.split('/').map(encodeURIComponent).join('/')}`;
        try {
          const response = await fetch(url, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(20000) });
          insist(response.ok, `HTTP ${response.status}`);
          const parts = []; let size = 0;
          for await (const part of response.body) { size += part.length; insist(size <= maxFile, 'Recorded source exceeds the 16 MiB limit.'); parts.push(part); }
          bytes = Buffer.concat(parts);
        } catch (cause) {
          throw new ReviewMediaUnavailable(`Cannot recover ${p.id}/${im.id} from its reviewed public revision: ${cause.message}`, { cause });
        }
      }
    }
    const rebuilt = await mirrorPicture(p.id, im.id, bytes).catch(cause => {
      throw new ReviewMediaUnavailable(`Cannot decode the recorded image for ${p.id}/${im.id}: ${cause.message}`, { cause });
    });
    requireMedia(rebuilt.media.width === m.width && rebuilt.media.height === m.height, `Recovered ${p.id}/${im.id} dimensions differ from the approved picture.`);
    requireMedia(!missing.includes(m.motion) || rebuilt.media.motionMs === m.motionMs, `Recovered ${p.id}/${im.id} timing differs from the approved animation.`);
    const files = new Map(rebuilt.files);
    writeBatch(missing.map(f => {
      requireMedia(files.has(f), `Recorded source cannot restore ${f}; inspect it before continuing.`);
      return [mirrorPath(p, im, f), files.get(f)];
    }));
  }
}
function galleryKey(p) {
  const assets = p.images.map(im => {
    const m = imageMedia(p, im);
    return [digest(readFileSync(mirrorPath(p, im, m.full))), m.motion && digest(readFileSync(mirrorPath(p, im, m.motion)))];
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
  requireMedia(existsSync(join(dir, 'candidate.json')), `Candidate ${key.slice(0, 12)} is missing for ${id}. Import it before applying.`);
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
  const provided = input.slots ?? [], defaultImageId = input.defaultImageId ?? p.defaultImageId;
  insist(Array.isArray(provided) && provided.length <= 3 && p.images.some(im => im.id === defaultImageId), 'Choose existing slots and a valid default.');
  const byId = new Map();
  for (const s of provided) {
    insist(s && p.images.some(im => im.id === s.id) && !byId.has(s.id), 'Unknown or repeated gallery slot ID.');
    byId.set(s.id, s);
  }
  const used = new Set();
  const slots = p.images.map(im => {
    const slot = byId.get(im.id) || {}, pick = slot.pick ?? null;
    if (pick !== null) {
      insist(typeof pick === 'string' && keyPattern.test(pick) && !used.has(pick), 'Choose distinct candidates for the three slots.');
      used.add(pick);
    }
    const result = { id: im.id, pick };
    for (const [field, max] of Object.entries({ alt: 300, caption: 300, credit: 200, source: 200 })) {
      result[field] = short(slot[field] ?? '', max, field) || (!pick && im[field]) || '';
    }
    return result;
  });
  return { version: 1, project: p.id, base: input.base, status: input.status, note: short(input.note ?? '', 1500, 'review note'), defaultImageId, slots };
}
const needsText = review => review.slots.filter(s => s.alt.length < 10 || s.caption.length < 5 || s.credit.length < 2 || (s.pick && !s.source)).map(s => s.id);

function selectedCandidate(id, slot) {
  const c = candidate(id, slot.pick);
  requireMedia(existsSync(join(work, c.original)), `Selected original is missing for ${id}/${slot.id}. Restore that candidate; it will not be silently substituted.`);
  return c;
}
function resolvePicks(review, p) {
  for (const slot of review.slots) if (slot.pick) {
    const c = selectedCandidate(p.id, slot);
    let identical;
    for (const [field, max] of Object.entries({ alt: 300, caption: 300, credit: 200, source: 200 })) {
      if (slot[field]) continue;
      slot[field] = short(c[field] ?? '', max, field);
      if (slot[field]) continue;
      // Only reuse a different slot's description if these are actually the same image bytes.
      identical ??= p.images.find(im => {
        const m = imageMedia(p, im);
        return [m.full, m.motion].filter(Boolean).some(f => digest(readFileSync(mirrorPath(p, im, f))) === slot.pick);
      }) || {};
      slot[field] = identical[field] || '';
    }
  }
  return review;
}
export async function saveReview(input) {
  const p = project(input.project);
  await recoverGallery(p);
  const review = cleanReview(input, p), old = savedReview(p.id);
  if ((input.revision ?? null) !== revision(old)) {
    const known = old && review.slots.every(s => !s.pick || existsSync(join(candidateDir(p.id, s.pick), 'candidate.json')));
    insist(known && encode(old) === encode(resolvePicks(review, p)), 'A coworker saved a newer review. Reopen the desk before replacing it.');
  }
  const uploads = input.uploads ?? [];
  insist(Array.isArray(uploads), 'Invalid handoff uploads list.');
  let total = 0;
  for (const upload of uploads) {
    insist(typeof upload.data === 'string' && upload.data.length <= Math.ceil(maxFile / 3) * 4, 'Invalid or oversized uploaded candidate.');
    const bytes = Buffer.from(upload.data, 'base64'); total += bytes.length;
    insist(total <= maxUploads && digest(bytes) === upload.key, 'Upload limit exceeded or candidate checksum mismatch.');
    await nominate(p.id, bytes, upload.name);
  }
  resolvePicks(review, p);
  insist(galleryKey(project(p.id)) === review.base && revision(savedReview(p.id)) === revision(old), 'The gallery or shared review changed during import; reopen the desk.');
  writeBatch([[savedFile(p.id), encode(review)]]);
  return { project: p.id, status: review.status, revision: revision(review), needsText: needsText(review) };
}

async function applyReview(id, apply) {
  const snapshot = json(snapshotFile), p = project(id, snapshot), saved = savedReview(id);
  await recoverGallery(p);
  const restore = im => mirrorFiles(imageMedia(p, im)).filter(f => !existsSync(f)).map(f => [f, readFileSync(mirrorPath(p, im, f))]);
  if (!saved) {
    const files = p.images.flatMap(restore);
    console.log(`${id}: no queued selections; keep the current gallery. Missing approved files to restore: ${files.length}.`);
    if (apply && files.length) {
      insist(encode(project(id)) === encode(p) && !savedReview(id), 'Project or selection changed during recovery.');
      writeBatch(files);
    }
    return;
  }
  const review = cleanReview(saved, p);
  if (apply) insist(review.status === 'approved', 'Draft only. The owner must approve the selection before apply.');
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
      insist(!needsText(review).includes(slot.id), `Picture text is not ready for ${id}/${slot.id}. Complete it from the selected picture and project evidence before applying.`);
      const c = selectedCandidate(id, slot), bytes = boundedRead(join(work, c.original), maxFile);
      insist(digest(bytes) === slot.pick, `Candidate changed after review: ${c.name}`);
      await inspectPicture(bytes);
      const adopted = await adoptPicture(bytes);
      next.src = `.portfolio/pick-${digest(adopted).slice(0, 20)}.webp`;
      const picture = await mirrorPicture(id, old.id, adopted);
      media[old.id] = picture.media;
      writes.push([join(dir, next.src), adopted], ...picture.files);
      changes.push(`${old.id} <- ${c.name}${picture.media.motion ? ' (animated)' : ' (still)'}\n  ${slot.caption}\n  Credit: ${slot.credit}\n  Source: ${slot.source}`);
    } else {
      const restored = restore(old); writes.push(...restored);
      if (restored.length) changes.push(`${old.id}: restore ${restored.length} missing approved file(s)`);
      if (encode(old) !== encode(next)) changes.push(`${old.id}: update image description/credit`);
    }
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

export async function deskModel() {
  const approved = approvedProjects().sort(compareProjects), projects = [];
  for (const p of approved) {
    const saved = savedReview(p.id);
    let base;
    try {
      await recoverGallery(p);
      base = galleryKey(p);
      if (saved?.base === base) for (const s of saved.slots) if (s.pick) selectedCandidate(p.id, s);
    } catch (error) {
      if (!(error instanceof ReviewMediaUnavailable)) throw error;
      console.warn(`Media desk: ${p.id} blocked: ${error.message}`);
      projects.push({ id: p.id, title: p.title, summary: p.summary, saved, candidates: [], blocked: error.message });
      continue;
    }
    const dir = join(work, 'candidates', p.id);
    const candidates = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory() && keyPattern.test(d.name)).map(d => candidate(p.id, d.name)) : [];
    projects.push({ id: p.id, title: p.title, summary: p.summary, authority: p.source, private: p.sourceVisibility === 'private', live: Boolean(publicDemo(p)), base,
      defaultImageId: p.defaultImageId, candidates, revision: revision(saved), saved: saved?.base === base ? saved : null, stale: Boolean(saved && saved.base !== base),
      images: p.images.map(im => {
        const m = imageMedia(p, im);
        const url = file => `${relative(work, mirrorPath(p, im, file)).split(sep).join('/')}?v=${base.slice(0, 12)}`;
        return { id: im.id, alt: im.alt, caption: im.caption, credit: im.credit, source: im.source || '', cited: cited(p, im),
          still: url(m.full), motion: m.motion ? url(m.motion) : null };
      }) });
  }
  return { projects, maxFile, maxUploads };
}

export async function buildDesk() {
  const data = await deskModel();
  const template = readFileSync(new URL('desk.html', import.meta.url), 'utf8'), script = readFileSync(new URL('desk.js', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../../src/site/css/tokens.css', import.meta.url), 'utf8') + inlineFontFaces();
  const model = JSON.stringify(data).replace(/</g, '\\u003c');
  const file = join(work, 'index.html');
  writeBatch([[file, template.replace('/* MEDIA_DESK_STYLE */', () => styles).replace('/* MEDIA_DESK_APP */', () => script).replace('/* MEDIA_DESK_DATA */', () => model)]]);
  console.log(`Media desk: ${data.projects.length} projects\n${pathToFileURL(file).href}`);
  return file;
}

async function main() {
  const [command = 'open', arg, file, note, ...extra] = process.argv.slice(2);
  if (command === 'open' && !arg) await buildDesk();
  else if (command === 'session' && !file) {
    if (arg) project(arg);
    const { launchDesk } = await import('./session.mjs');
    await launchDesk(arg);
  } else if (command === 'queue' && !arg) {
    const { projects } = await deskModel();
    console.log(encode(projects.map(p => ({ project: p.id, status: p.blocked ? 'blocked' : p.stale ? 'stale' : p.saved?.status ?? 'keep-current',
      ...(p.blocked ? { reason: p.blocked } : {}),
      ...(p.saved ? { file: savedFile(p.id), defaultImageId: p.saved.defaultImageId, needsText: needsText(p.saved) } : {}) }))));
  }
  else if (command === 'suggest' && file && (note === '--details' ? extra.length === 1 : !extra.length)) {
    const p = project(arg);
    const details = note === '--details' ? JSON.parse(boundedRead(extra[0], 16 * 1024)) : { note };
    const key = await nominate(p.id, boundedRead(file, maxFile), basename(file), details);
    console.log(`Staged for ${p.id} (not selected): ${candidateDir(p.id, key)}`);
    await buildDesk();
  } else if (command === 'import' && arg && !file) {
    const result = await saveReview(JSON.parse(boundedRead(arg, Math.ceil(maxUploads * 4 / 3) + 128 * 1024)));
    console.log(`Imported ${result.status} review for ${result.project}. No catalog files changed.`);
    await buildDesk();
  } else if (['plan', 'apply'].includes(command) && arg && !file) {
    if (command === 'plan') await applyReview(arg, false);
    else {
      const lock = join(work, 'apply.lock');
      mkdirSync(work, { recursive: true });
      writeFileSync(lock, String(process.pid), { flag: 'wx' });
      try { await applyReview(arg, true); } finally { unlinkSync(lock); }
      await buildDesk();
    }
  } else throw new Error('Usage: npm run media:review -- [session [project] | open | queue | suggest <project> <file> ["why" | --details metadata.json] | import <handoff.json> | plan <project> | apply <project>]');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(`media:review: ${error.message}`); process.exitCode = 1; });
}
