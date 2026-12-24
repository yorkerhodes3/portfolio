// The repository refresh function (SPECIFICATION FR-01, FR-10, FR-11; kit/SPECIFICATION.md FR-12 to FR-14).
// Rereads every candidate's portfolio.json, validates it, mirrors its pictures, checks demo links and
// writes catalog/snapshot.json, catalog/inventory.json, catalog/checks.json and catalog/refresh-report.md.
// It also reports each record's source, the kit's presentation rules and the project's skill copies,
// recomputes Yorke's role from commit history for review, and applies correction overrides
// (catalog/overrides.json) only while their pull requests are open.
// Nothing is published until the resulting changes are reviewed and merged (PLAN D-05).
//
//   npm run refresh                  full refresh from GitHub
//   npm run refresh -- --offline     rebuild from drafts and the last snapshot only
//   npm run refresh -- --no-links    skip demo link checks (e.g. where *.github.io is unreachable)
//   npm run refresh -- --case-studies  update approved local case studies only; preserve the public inventory
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, normalize } from 'node:path';
import sharp from 'sharp';
import { gh, listOwnerRepos, fileOrNull, pagesUrl } from '../lib/github.mjs';
import { validateRecord } from '../lib/validate.mjs';
import { mirrorPicture } from '../lib/picture.mjs';
import { OWNERS, CUTOFF } from './config.mjs';
import { commitAuthors, roleSummary } from './roles.mjs';
import { REFERENCE_LAYOUT, SKILL_DIRS, SKILL_NAME, presentationProblems } from '../../kit/portfolio-kit.mjs';
import { kitRelease } from '../build/kit-contract.mjs';

const args = new Set(process.argv.slice(2));
const CASE_STUDIES = args.has('--case-studies');
const OFFLINE = args.has('--offline') || CASE_STUDIES;
const LINKS = !args.has('--no-links') && !OFFLINE;
const today = new Date().toISOString().slice(0, 10);
const readJson = (p, fallback) => existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fallback;
const writeJson = (p, v) => {
  const text = JSON.stringify(v, null, 2) + '\n';
  if (!existsSync(p) || readFileSync(p, 'utf8') !== text) writeFileSync(p, text);
};
const sha = s => createHash('sha256').update(s.toLowerCase()).digest('hex');
export const idFor = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const dispositions = readJson('catalog/dispositions.json', { excluded: {}, duplicates: {}, withdrawn: {} });
const hidden = new Set(readJson('catalog/exclusions.json', { sha256: [] }).sha256);
const previous = readJson('catalog/snapshot.json', { projects: [] });
const priorInventory = readJson('catalog/inventory.json', { candidates: [] });
const prevById = new Map(previous.projects.map(p => [p.id, p]));
const checks = readJson('catalog/checks.json', { demos: {} });
checks.roles ||= {};
// Corrections sent to projects (kit/owner/correct.mjs): fields that replace the project's own while the PR is open.
const overrides = readJson('catalog/overrides.json', {});
let overridesChanged = false;
const metrics = readJson('kit/title-metrics.json', null);
const acceptedAcronyms = Object.keys(readJson('config/kit.json', {}).acceptedAcronyms || {});
const text = b => b.toString('utf8').replace(/\r\n/g, '\n');
// Skill copies are compared with the released skill only; without the release tag here, they are not compared.
const releasedSkill = (() => { try { const release = kitRelease(); return release.commit ? text(release.skill) : null; } catch { return null; } })();
const lower = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k.toLowerCase(), v]));
const excluded = lower(dispositions.excluded), duplicates = lower(dispositions.duplicates), withdrawn = lower(dispositions.withdrawn);
const caseStudies = lower(dispositions.caseStudies);
const caseRepos = new Set([...Object.keys(caseStudies), ...previous.projects.filter(p => p.sourceVisibility === 'private').map(p => p.repo.toLowerCase())]);

// Drafts: records awaiting adoption by their source repository (PLAN D-04).
const drafts = new Map();
const draftErrors = new Map(); // directory name (= project id) → problem
for (const dir of existsSync('catalog/projects') ? readdirSync('catalog/projects') : []) {
  const p = join('catalog/projects', dir, 'portfolio.json');
  if (!existsSync(p)) continue;
  try {
    const r = JSON.parse(readFileSync(p, 'utf8'));
    if (typeof r.repo !== 'string') throw new Error('missing "repo"');
    drafts.set(r.repo.toLowerCase(), { record: r, dir: join('catalog/projects', dir) });
  } catch (err) { draftErrors.set(dir, `catalog/projects/${dir}/portfolio.json cannot be read: ${err.message}`); }
}

// Previously approved projects by repository (canonical or alias), and which repository owns each id.
const prevByRepo = new Map();
for (const p of previous.projects) for (const r of [p.repo, ...(p.aliases || [])]) prevByRepo.set(r.toLowerCase(), p);
const isHttp = u => typeof u === 'string' && /^https?:\/\//i.test(u);

// 1. Discover candidates.
const warnings = [];
if (!releasedSkill) warnings.push('No Portfolio Kit release tag in this checkout, so the projects\' skill copies were not compared (fetch the kit-v* tags).');
let candidates = [];
let hiddenCount = CASE_STUDIES ? priorInventory.privateExclusions || 0 : 0;
const failedOwners = new Set();
if (CASE_STUDIES) {
  warnings.push('Case-study-only run: public records, their last inventory date and coverage status are reused without rereading repositories; explicit withdrawals still apply.');
} else if (OFFLINE) {
  candidates = priorInventory.candidates.map(c => ({ full_name: c.repo, offline: true, default_branch: c.branch || 'main', has_pages: !!c.pages, homepage: c.homepage || '' }));
  warnings.push('Offline run: repository listings and upstream records were not reread.');
} else {
  for (const owner of OWNERS) {
    try { candidates.push(...(await listOwnerRepos(owner)).filter(r => r.pushed_at >= CUTOFF || r.created_at >= CUTOFF)); }
    catch (err) { failedOwners.add(owner.toLowerCase()); warnings.push(`Incomplete listing for ${owner}: ${err.message}. Its approved projects are kept unchanged; coverage cannot be called complete.`); }
  }
}
for (const repo of Object.keys(caseStudies)) {
  if (!candidates.some(r => r.full_name.toLowerCase() === repo)) candidates.push({ full_name: repo, default_branch: 'main' });
}
candidates = candidates.filter(r => hidden.has(sha(r.full_name)) ? (hiddenCount += CASE_STUDIES ? 0 : 1, false) : true);

// 2. Resolve, validate and mirror each candidate.
const inventory = CASE_STUDIES ? priorInventory.candidates.filter(c => !caseRepos.has(c.repo.toLowerCase())) : [];
const projects = CASE_STUDIES ? previous.projects.filter(p => !caseRepos.has(p.repo.toLowerCase())) : [];
const report = { new: [], changed: [], unchanged: [], blocked: [], withdrawn: [], pending: [], awaiting: [] };
const rows = new Map(), presentation = [], roleReview = [], corrections = [];

// The state of a correction's pull request: "open", "merged", "closed", or "unknown" offline or on error.
async function correctionState(correction) {
  const m = String(correction.pr || '').match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)$/);
  if (!m) return 'invalid';
  if (OFFLINE) return 'unknown';
  try { const pr = await gh(`repos/${m[1]}/pulls/${m[2]}`); return pr.merged_at ? 'merged' : pr.state === 'open' ? 'open' : 'closed'; }
  catch (err) { warnings.push(`Could not read ${correction.pr}: ${err.message}. Its override still applies.`); return 'unknown'; }
}

// The project's three skill copies against the released skill (FR-12).
async function skillCopies(repo, ref) {
  if (!releasedSkill) return 'unknown';
  const states = await Promise.all(SKILL_DIRS.map(async d => {
    const copy = await fileOrNull(repo, `${d}/${SKILL_NAME}/SKILL.md`, ref);
    return !copy ? 'missing' : text(copy) === releasedSkill ? 'current' : 'outdated';
  }));
  return states.includes('missing') ? 'missing' : states.includes('outdated') ? 'outdated' : 'current';
}

// Yorke's role from commit history, recounted only when the default branch moved (FR-13, D-11).
async function historyRole(repo, branch, ref) {
  const key = repo.toLowerCase();
  if (OFFLINE) return checks.roles[key] || null;
  const head = ref || (await gh(`repos/${repo}/commits/${branch}`)).sha;
  if (checks.roles[key]?.commit === head) return checks.roles[key];
  return (checks.roles[key] = { commit: head, ...roleSummary(await commitAuthors(repo)) });
}

async function readImage(src, { repo, sha: ref, dir, source }) {
  if (source === 'case-study') return readFileSync(join(dir, src));
  if (/^https:\/\//.test(src)) { const r = await fetch(src); if (!r.ok) throw new Error(`${r.status} for ${src}`); return Buffer.from(await r.arrayBuffer()); }
  const rel = normalize(src).replace(/^(\.\.(\/|$))+/, '');
  if (source === 'draft' && existsSync(join(dir, rel))) return readFileSync(join(dir, rel));
  if (OFFLINE) throw new Error(`offline: cannot read ${src} from ${repo}`);
  const buf = await fileOrNull(repo, rel.split('\\').join('/'), ref);
  if (!buf) throw new Error(`${src} not found in ${repo}`);
  return buf;
}

// Whether GitHub redirects a former repository name to this repository (a rename or transfer).
async function movedTo(alias, repo) {
  if (OFFLINE) return false;
  try { return (await gh(`repos/${alias}`)).full_name.toLowerCase() === repo.toLowerCase(); } catch { return false; }
}

// Reads and encodes all three pictures before writing any, so a failure never leaves media half-replaced.
async function mirror(record, ctx) {
  const media = {}, writes = [];
  let socialImage;
  for (const img of record.images) {
    const buf = await readImage(img.src, ctx);
    const picture = await mirrorPicture(record.id, img.id, buf);
    // The source file's digest lets a project's kit check tell when a picture behind a film changed.
    media[img.id] = { ...picture.media, sourceSha256: createHash('sha256').update(buf).digest('hex') };
    writes.push(...picture.files);
  }
  if (ctx.source === 'case-study' && record.icons?.shareImage) {
    const buf = await readImage(record.icons.shareImage, ctx);
    const full = `media/${record.id}/social-preview.webp`;
    writes.push([join('media', record.id, 'social-preview.webp'), await sharp(buf).resize(1200, 630, { fit: 'contain', background: '#120c1a' }).webp({ quality: 84 }).toBuffer()]);
    socialImage = { full, width: 1200, height: 630 };
  }
  return { media, socialImage, commit: () => { mkdirSync(join('media', record.id), { recursive: true }); for (const [p, b] of writes) if (!existsSync(p) || !readFileSync(p).equals(b)) writeFileSync(p, b); } };
}

for (const r of candidates.sort((a, b) => a.full_name.localeCompare(b.full_name))) {
  const repo = r.full_name, key = repo.toLowerCase();
  const entry = { repo, id: idFor(repo.split('/')[1]) };
  if (excluded[key]) { inventory.push({ ...entry, disposition: 'excluded', reason: excluded[key] }); continue; }
  if (duplicates[key]) { inventory.push({ ...entry, disposition: 'duplicate', reason: `Same project as ${duplicates[key]}.` }); continue; }

  let prev = prevByRepo.get(key);
  let record, source, ref, problems = [], dir;
  const draftError = draftErrors.get(prev?.id) || draftErrors.get(entry.id);
  if (draftError) problems.push(draftError);
  try {
    const upstream = OFFLINE || caseStudies[key] ? null : await fileOrNull(repo, 'portfolio.json');
    if (upstream) {
      source = 'upstream';
      ref = (await gh(`repos/${repo}/commits/${r.default_branch}`)).sha;
      try { record = JSON.parse(upstream.toString('utf8')); } catch (err) { problems.push(`portfolio.json is not valid JSON: ${err.message}`); }
    } else if (drafts.get(key)) {
      source = caseStudies[key] ? 'case-study' : 'draft'; record = drafts.get(key).record; dir = drafts.get(key).dir;
    }
  } catch (err) {
    problems.push(`could not read the repository: ${err.message}`);
  }
  // A renamed or moved repository keeps its project when its record lists the old name in aliases, that name is
  // no longer listed, and either the draft here says so (the owner's word) or GitHub redirects the old name here.
  if (!prev && Array.isArray(record?.aliases)) {
    for (const alias of record.aliases) {
      const old = prevByRepo.get(String(alias).toLowerCase());
      if (!old || candidates.some(c => c.full_name.toLowerCase() === String(alias).toLowerCase())) continue;
      if (source === 'draft' || await movedTo(alias, repo)) { prev = old; break; }
    }
  }
  if (!record && !problems.length) {
    if (prev && !withdrawn[key] && !withdrawn[prev.id]) {
      // An approved project only leaves the catalog by an explicit withdrawal, never because a file went missing.
      report.blocked.push({ repo, problems: [OFFLINE ? 'offline: the record lives in the repository and was not reread' : 'no portfolio.json found in the repository or catalog/projects'], kept: true });
      projects.push(prev);
      inventory.push({ ...entry, id: prev.id, disposition: 'included', reason: 'Last approved version kept; no record found this run.' });
      continue;
    }
    inventory.push({ ...entry, disposition: 'awaiting confirmation', reason: 'No portfolio.json yet.' });
    report.awaiting.push(repo);
    continue;
  }
  // A correction replaces the listed fields of the project's own record while its pull request is open (FR-14).
  let overridden = null;
  const correctionId = record?.id || prev?.id;
  const correction = record && correctionId && overrides[correctionId];
  if (correction) {
    const state = await correctionState(correction);
    if (source !== 'upstream') corrections.push(`${correctionId}: ignored, because the portfolio publishes its draft; edit catalog/projects/${correctionId}/portfolio.json instead.`);
    else if (state === 'open' || state === 'unknown') {
      overridden = Object.keys(correction.fields || {});
      record = { ...record, ...correction.fields };
      corrections.push(`${correctionId}: ${overridden.join(', ')} from the correction while ${correction.pr} is ${state === 'open' ? 'open' : 'assumed open (not checked)'}.`);
    } else if (state === 'merged') {
      delete overrides[correctionId]; overridesChanged = true;
      corrections.push(`${correctionId}: dropped, because ${correction.pr} was merged; the project's record carries the fix.`);
    } else corrections.push(`${correctionId}: **expired**. ${state === 'invalid' ? `"${correction.pr}" is not a pull request URL` : `${correction.pr} was closed without merging`}, so the override no longer applies. Remove it from catalog/overrides.json, or send the correction again.`);
  }
  if (record) problems.push(...validateRecord(record, { repo }));
  if (record?.sourceVisibility === 'private' && !caseStudies[key]) problems.push('Private-source case studies require explicit owner inclusion in dispositions.caseStudies');
  if (caseStudies[key] && record && record.sourceVisibility !== 'private') problems.push('A curated private-source case study must declare sourceVisibility: private');
  const id = record?.id || prev?.id || entry.id;
  if (withdrawn[key] || withdrawn[id]) { inventory.push({ ...entry, id, disposition: 'withdrawn', reason: 'Withdrawn by the owner.' }); if (prevById.has(id)) report.withdrawn.push(id); continue; }
  const owner = prevById.get(id);
  if (owner && owner !== prev) problems.push(`id "${id}" belongs to ${owner.repo}`);
  else if (projects.some(p => p.id === id)) problems.push(`id "${id}" is already used by another project`);
  if (prev && record && record.id !== prev.id) problems.push(`id changed from "${prev.id}" to "${record.id}"; ids are stable`);
  if (record?.links && !isHttp(record.links.source)) problems.push('/links/source must be an http(s) URL');

  let media, socialImage;
  if (!problems.length) {
    try { const m = await mirror(record, { repo, sha: ref, dir, source }); m.commit(); media = m.media; socialImage = m.socialImage; }
    catch (err) { problems.push(`picture could not be read: ${err.message}`); }
  }
  if (problems.length) {
    const keep = prev && !projects.some(p => p.id === prev.id);
    report.blocked.push({ repo, problems, kept: !!keep });
    if (keep) rows.set(prev.id, { source: prev.source, check: 'blocked; last approved version kept', skill: '—', draft: '—' });
    if (keep) projects.push(prev);
    inventory.push({ ...entry, id, disposition: prev ? 'included' : 'awaiting confirmation', reason: prev ? 'Last approved version kept; latest revision is invalid.' : 'Record is invalid.', source });
    continue;
  }
  const demo = record.links.demo || (source === 'case-study' ? undefined : r.has_pages ? pagesUrl(repo) : (isHttp(r.homepage) ? r.homepage : undefined));
  const project = { ...record, links: { ...record.links, ...(demo ? { demo } : {}) }, source, ...(source === 'case-study' ? {} : ref ? { sourceCommit: ref } : prev?.sourceCommit ? { sourceCommit: prev.sourceCommit } : {}), media, ...(socialImage ? { socialImage } : {}) };
  if (source === 'draft') report.pending.push(id);
  if (!prev) report.new.push(id);
  else if (JSON.stringify(stripVolatile(prev)) !== JSON.stringify(stripVolatile(project))) report.changed.push(id);
  else report.unchanged.push(id);
  projects.push(project);
  const shown = metrics ? presentationProblems(record, { metrics, layout: REFERENCE_LAYOUT, acceptedAcronyms }).errors : [];
  presentation.push(...shown.map(message => `${id}: ${message}`));
  let skill = '—';
  if (source === 'upstream') { try { skill = await skillCopies(repo, ref); } catch (err) { skill = 'unknown'; warnings.push(`Skill copies of ${repo} not read: ${err.message}`); } }
  rows.set(id, { source: overridden ? 'override' : source, check: shown.length ? `pass · ${shown.length} presentation` : 'pass', skill, draft: source === 'upstream' && drafts.has(key) ? 'superseded' : '—' });
  if (source !== 'case-study') {
    try {
      const history = await historyRole(repo, r.default_branch, ref);
      if (history && record.contribution.role !== 'directed' && history.role !== record.contribution.role) roleReview.push({ id, record: record.contribution.role, ...history });
    } catch (err) { warnings.push(`Role not recomputed for ${repo}: ${err.message}`); }
  }
  inventory.push({ ...entry, id, disposition: 'included', source, ...(source === 'case-study' ? {} : { ...(r.has_pages ? { pages: true } : {}), ...(r.homepage ? { homepage: r.homepage } : {}), branch: r.default_branch }) });
}
function stripVolatile(p) { const { sourceCommit, ...rest } = p; return rest; }

// Withdrawals apply even when the source cannot be reached.
for (const [key] of Object.entries(withdrawn)) {
  const gone = previous.projects.find(p => p.repo.toLowerCase() === key || p.id === key);
  if (gone && !report.withdrawn.includes(gone.id)) report.withdrawn.push(gone.id);
  for (const entry of inventory) {
    if (entry.repo.toLowerCase() !== key && entry.id !== key && (!gone || entry.id !== gone.id)) continue;
    entry.disposition = 'withdrawn';
    entry.reason = 'Withdrawn by the owner.';
  }
}
// A failed owner listing keeps that owner's approved projects unchanged.
for (const p of previous.projects) {
  if (!failedOwners.has(p.repo.split('/')[0].toLowerCase()) || projects.some(x => x.id === p.id)) continue;
  projects.push(p);
  report.blocked.push({ repo: p.repo, problems: ['owner listing failed'], kept: true });
}
const kept = projects.filter(p => !report.withdrawn.includes(p.id) && (p.sourceVisibility !== 'private' || (caseStudies[p.repo.toLowerCase()] && !hidden.has(sha(p.repo)) && !excluded[p.repo.toLowerCase()] && !duplicates[p.repo.toLowerCase()]))).sort((a, b) => a.id.localeCompare(b.id));

// 3. Demo link checks, kept apart from content so unchanged reruns produce no content diff.
if (LINKS) {
  await Promise.all(kept.filter(p => p.links.demo).map(async p => {
    const prior = checks.demos[p.id] || {};
    let status, http;
    try {
      const res = await fetch(p.links.demo, { redirect: 'follow', signal: AbortSignal.timeout(15000) });
      http = res.status; status = res.ok ? 'ok' : 'failed';
    } catch (err) { status = 'unreachable'; }
    if (status === 'unreachable') { checks.demos[p.id] = { ...prior, url: p.links.demo, lastAttempt: today, lastAttemptResult: 'network unreachable from the refresh machine' }; return; }
    checks.demos[p.id] = { url: p.links.demo, status, http, checked: today, ...(status === 'ok' ? { lastOk: today } : prior.lastOk ? { lastOk: prior.lastOk } : {}), failures: status === 'ok' ? 0 : (prior.failures || 0) + 1 };
  }));
}
for (const id of Object.keys(checks.demos)) if (!kept.some(p => p.id === id)) delete checks.demos[id];
if (!CASE_STUDIES) for (const key of Object.keys(checks.roles)) if (!kept.some(p => p.repo.toLowerCase() === key)) delete checks.roles[key];

// 4. Derived counts (FR-02): distinct projects, overlapping tags are not additive.
const count = (fn) => kept.reduce((m, p) => { for (const k of [].concat(fn(p))) m[k] = (m[k] || 0) + 1; return m; }, {});
const counts = {
  projects: kept.length,
  withDemo: kept.filter(p => p.links.demo).length,
  byOwner: count(p => p.repo.split('/')[0]),
  byMonth: count(p => p.contribution.date.slice(0, 7)),
  byKind: count(p => p.kind), byRole: count(p => p.contribution.role), byEvidence: count(p => p.evidence.level),
  byMethod: count(p => p.methodTags), byDomain: count(p => p.domainTags),
};
const complete = CASE_STUDIES ? previous.complete === true : !OFFLINE && failedOwners.size === 0;
const snapshot = { schemaVersion: 1, inventoryDate: (complete && !CASE_STUDIES) || !previous.inventoryDate ? today : previous.inventoryDate, cutoff: CUTOFF, owners: OWNERS, complete, counts, projects: kept };

writeJson('catalog/snapshot.json', snapshot);
writeJson('catalog/inventory.json', { $comment: 'Every candidate and its disposition. Public: reasons are neutral.', privateExclusions: hiddenCount, candidates: inventory });
writeJson('catalog/checks.json', checks);
if (overridesChanged) writeJson('catalog/overrides.json', overrides);

const list = (xs) => xs.length ? xs.map(x => `- ${typeof x === 'string' ? x : `**${x.repo}**${x.kept ? ' (last approved version kept)' : ''}: ${x.problems.join('; ')}`}`).join('\n') : '- none';
const demoLines = kept.filter(p => p.links.demo).map(p => { const c = checks.demos[p.id]; return `| ${p.id} | ${c?.status || 'not checked'} | ${c?.checked || '—'} | ${c?.lastAttemptResult && c.lastAttempt > (c.checked || '') ? `${c.lastAttempt}: ${c.lastAttemptResult}` : ''} |`; });
const recordRows = kept.map(p => { const row = rows.get(p.id) || { source: p.source, check: 'not reread', skill: '—', draft: '—' }; return `| ${p.id} | ${row.source} | ${row.check} | ${row.skill} | ${row.draft} |`; });
const roleRows = roleReview.map(x => `| ${x.id} | ${x.record} | ${x.role} | ${x.yorke} | ${x.agents} | ${x.others} |`);
const kit = `## Records

Source: the project's own record (\`upstream\`), this repository's draft (\`draft\`), or the project's record with a correction (\`override\`). Check: the portfolio's validation; the kit's presentation rules are only reported here. Skill: the project's three copies of the portfolio-record skill against the released one. A draft here is superseded once the project publishes its own record.

| Project | Source | Check | Skill | Draft here |
| --- | --- | --- | --- | --- |
${recordRows.join('\n')}

## Presentation (reported, never blocking)

${list(presentation)}

## Role to review

${roleRows.length ? `Each record is published as written. The commit-history role counts AI-agent commits as Yorke's in yorkerhodes3 repositories.

| Project | Record | Commit history | Yorke's commits | Agent commits | Others' commits |
| --- | --- | --- | --- | --- | --- |
${roleRows.join('\n')}` : '- none'}

## Corrections

${list(corrections)}

`;
const md = `# Refresh report

Run ${today}${CASE_STUDIES ? ' (approved local case studies only)' : OFFLINE ? ' (offline)' : ''}. Review this with the snapshot diff; merging the PR publishes it.

| Included | New | Changed | Unchanged | Blocked | Withdrawn | Awaiting a record | Pending upstream adoption | Private exclusions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ${kept.length} | ${report.new.length} | ${report.changed.length} | ${report.unchanged.length} | ${report.blocked.length} | ${report.withdrawn.length} | ${report.awaiting.length} | ${report.pending.length} | ${hiddenCount} |

${warnings.length ? `## Warnings\n\n${warnings.map(w => `- ${w}`).join('\n')}\n\n` : ''}## New\n\n${list(report.new)}\n\n## Changed\n\n${list(report.changed)}\n\n## Blocked\n\n${list(report.blocked)}\n\n## Withdrawn\n\n${list(report.withdrawn)}\n\n## Awaiting a record\n\n${list(report.awaiting)}\n\n## Pending upstream adoption (read from catalog/projects)\n\n${list(report.pending)}\n\n## Demo checks\n\n| Project | Status | Checked | Last attempt |\n| --- | --- | --- | --- |\n${demoLines.join('\n')}\n\n${kit.trimEnd()}\n`;
writeFileSync('catalog/refresh-report.md', md);
console.log(`refresh: ${kept.length} included · ${report.new.length} new · ${report.changed.length} changed · ${report.blocked.length} blocked · ${report.awaiting.length} awaiting · ${report.withdrawn.length} withdrawn${warnings.length ? ` · ${warnings.length} warning(s)` : ''}`);
if (report.blocked.length) process.exitCode = 0;
