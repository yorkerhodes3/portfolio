import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const projectCuts = { reel: 73, epic: 158 };
export const caseStudyStills = JSON.parse(readFileSync(new URL('../../config/film-case-studies.json', import.meta.url)));

// A public case-study film is a reading of explicitly cleared published stills.
// Never open a private repository, a draft original, or even an unlisted mirror.
export function filmEvidence(p, siteUrl, clearances = caseStudyStills) {
  const isCase = p.sourceVisibility === 'private', allowed = clearances[p.id];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id) || p.images.length !== 3 ||
    (isCase && (p.source !== 'case-study' || !allowed || Object.keys(allowed).length !== 3))) return null;
  const pictures = [];
  for (const im of p.images) {
    const m = p.media[im.id], stem = `media/${p.id}/${im.id}`;
    if (!/^[a-z0-9-]+$/.test(im.id) || m?.full !== stem+'.webp' || (m.motion && m.motion !== stem+'.motion.webp')) return null;
    if (isCase && (!allowed[im.id] || m.motion || !p.evidence.links.some(e => e.url === new URL(m.full, siteUrl).href))) return null;
    const stillHash = sha256(readFileSync(m.full));
    if (isCase && allowed[im.id] !== stillHash) return null;
    pictures.push({ id: im.id, alt: im.alt, caption: im.caption, credit: im.credit,
      source: isCase ? new URL(m.full, siteUrl).href : im.source, full: m.full, stillHash,
      ...(m.motion ? { motion: m.motion, motionHash: sha256(readFileSync(m.motion)), motionMs: m.motionMs } : {}) });
  }
  const recordURL = new URL(`p/${p.id}/`,siteUrl).href;
  const revision = isCase ? null : p.evidence.links.find(e => e.url.toLowerCase().startsWith(`https://github.com/${p.repo}/commit/`.toLowerCase()) && /\/[0-9a-f]{40}$/i.test(e.url))?.url;
  if (!isCase && !revision) return null;
  return { id:p.id, title:p.title, summary:p.summary, isCase, recordURL, revision, level:p.evidence.level,
    narrative:p.narrative, contribution:p.contribution, references:p.evidence.links.filter(e => !isCase || pictures.some(im => im.source === e.url)),
    pictures:pictures.sort((a,b)=>Number(b.id===p.defaultImageId)-Number(a.id===p.defaultImageId)) };
}
