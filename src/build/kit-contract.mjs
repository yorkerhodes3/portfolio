// Publishes the Portfolio Kit contract with the site (kit/SPECIFICATION.md FR-01): the data a project's
// `portfolio-kit check` reads, always live from main, and the released command and skill (PLAN D-05).
// Output: dist/kit/ and the schema at its $id URL.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KIT_VERSION, SCHEMA_VERSION, REFERENCE_LAYOUT } from '../../kit/portfolio-kit.mjs';
import { OWNERS, CUTOFF } from '../refresh/config.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const roleGroup = role => ['built', 'co-built'].includes(role) ? 'builder' : role === 'advisor-prof' ? 'advisor-prof' : 'other';

// The record fields a project film's evidence is built from (src/lib/project-film.mjs). Changing any of
// them withholds the reel and epic until they are re-rendered; the kit's check warns before that happens.
const filmInputs = p => ({
  repo: p.repo, title: p.title, summary: p.summary, narrative: p.narrative, contribution: p.contribution, evidence: p.evidence,
  defaultImageId: p.defaultImageId,
  images: p.images.map(im => ({ ...im, ...(p.media[im.id]?.sourceSha256 ? { sourceSha256: p.media[im.id].sourceSha256 } : {}) })),
});

/** Public facts per published project, in the site's default order. */
export function publishedProjects(projects, filmIds) {
  return projects.map(p => ({
    id: p.id, repo: p.repo, ...(p.aliases?.length ? { aliases: p.aliases } : {}), sourceVisibility: p.sourceVisibility || 'public',
    title: p.title, summary: p.summary, kind: p.kind, methodTags: p.methodTags, domainTags: p.domainTags,
    role: p.contribution.role, roleGroup: roleGroup(p.contribution.role), contributionDate: p.contribution.date,
    hasFilm: filmIds.has(p.id),
    ...(filmIds.has(p.id) ? { film: filmInputs(p) } : {}),
  }));
}

export const RELEASE_TAG = `kit-v${KIT_VERSION.split('.')[0]}`;
const COMMAND = 'kit/portfolio-kit.mjs', SKILL = 'kit/skill/portfolio-record/SKILL.md';

const versionOf = command => command.toString('utf8').match(/^export const KIT_VERSION = '([^']+)'/m)?.[1];
const workingTree = (cwd = '.') => {
  const command = readFileSync(join(cwd, COMMAND));
  return { ref: 'working tree', commit: null, version: versionOf(command) || KIT_VERSION, command, skill: readFileSync(join(cwd, SKILL)) };
};

/**
 * Every released command and skill, one per kit-v<major> tag that kit/owner/release.mjs moves, oldest major
 * first, so a merge to main changes nothing for projects until the owner releases, and a new major never
 * removes the old one. Only before the first release do they come from this working tree.
 */
export function kitReleases({ cwd = '.' } = {}) {
  const git = args => execFileSync('git', ['-C', cwd, ...args], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  let refs = [];
  try { refs = git(['for-each-ref', '--format=%(refname)', 'refs/tags/kit-v*']).toString().trim().split('\n').filter(Boolean); } catch { /* not a Git checkout */ }
  const releases = refs.map(ref => ref.replace('refs/tags/', '')).filter(tag => /^kit-v\d+$/.test(tag)).map(tag => {
    const commit = git(['rev-parse', `refs/tags/${tag}^{commit}`]).toString().trim();
    const command = git(['show', `${commit}:${COMMAND}`]);
    return { ref: tag, major: Number(tag.slice(5)), commit, version: versionOf(command), command, skill: git(['show', `${commit}:${SKILL}`]) };
  }).sort((a, b) => a.major - b.major);
  return releases.length ? releases : [workingTree(cwd)];
}

/** The newest release: what the site publishes as the skill and the manifest's command. */
export const kitRelease = options => kitReleases(options).at(-1);

export function writeKitContract({ dist, siteUrl, projects, filmIds, published, placeAfter = {}, releases = [workingTree()] }) {
  const release = releases.at(-1);
  const schema = readFileSync('catalog/schema/portfolio.schema.json');
  const files = {
    'portfolio.schema.json': schema,
    'tags.json': readFileSync('catalog/tags.json'),
    'projects.json': Buffer.from(`${JSON.stringify({ published, placeAfter, projects: publishedProjects(projects, filmIds) }, null, 2)}\n`),
    // Card-title font metrics, measured in Chrome by kit/owner/title-metrics.mjs.
    'title-metrics.json': readFileSync('kit/title-metrics.json'),
    // The released portfolio-record skill, which projects copy into .github/skills, .claude/skills and .agents/skills.
    'portfolio-record-skill.md': release.skill,
  };
  mkdirSync(join(dist, 'kit'), { recursive: true });
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(dist, 'kit', name), bytes);
  // Each released command, at /kit/v<major>/ like its tag; projects download the one their skill names.
  const channels = {};
  for (const r of releases) {
    const channel = `v${r.version.split('.')[0]}`;
    mkdirSync(join(dist, 'kit', channel), { recursive: true });
    writeFileSync(join(dist, 'kit', channel, 'portfolio-kit.mjs'), r.command);
    channels[channel] = { url: new URL(`kit/${channel}/portfolio-kit.mjs`, siteUrl).href, sha256: sha256(r.command), version: r.version, ref: r.ref, ...(r.commit ? { commit: r.commit } : {}) };
  }
  // The schema's declared $id must resolve too.
  mkdirSync(join(dist, 'schema'), { recursive: true });
  writeFileSync(join(dist, 'schema', 'portfolio.schema.json'), schema);
  const manifest = {
    name: 'portfolio-kit', version: release.version, schemaVersion: SCHEMA_VERSION, published,
    cutoff: CUTOFF, owners: OWNERS,
    acceptedAcronyms: JSON.parse(readFileSync('config/kit.json', 'utf8')).acceptedAcronyms,
    schema: new URL('schema/portfolio.schema.json', siteUrl).href,
    files: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, { url: new URL(`kit/${name}`, siteUrl).href, sha256: sha256(bytes) }])),
    command: (({ version, ...latest }) => latest)(channels[`v${release.version.split('.')[0]}`]),
    channels,
    referenceLayout: REFERENCE_LAYOUT,
  };
  writeFileSync(join(dist, 'kit', 'kit.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}
