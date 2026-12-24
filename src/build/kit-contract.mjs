// Publishes the Portfolio Kit contract with the site (kit/SPECIFICATION.md FR-01): the data a project's
// `portfolio-kit check` reads, always live from main. Output: dist/kit/ and the schema at its $id URL.
import { createHash } from 'node:crypto';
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
    id: p.id, repo: p.repo, sourceVisibility: p.sourceVisibility || 'public',
    title: p.title, summary: p.summary, kind: p.kind, methodTags: p.methodTags, domainTags: p.domainTags,
    role: p.contribution.role, roleGroup: roleGroup(p.contribution.role), contributionDate: p.contribution.date,
    hasFilm: filmIds.has(p.id),
    ...(filmIds.has(p.id) ? { film: filmInputs(p) } : {}),
  }));
}

export function writeKitContract({ dist, siteUrl, projects, filmIds, published, placeAfter = {} }) {
  const schema = readFileSync('catalog/schema/portfolio.schema.json');
  const files = {
    'portfolio.schema.json': schema,
    'tags.json': readFileSync('catalog/tags.json'),
    'projects.json': Buffer.from(`${JSON.stringify({ published, placeAfter, projects: publishedProjects(projects, filmIds) }, null, 2)}\n`),
    // Card-title font metrics, measured in Chrome by kit/owner/title-metrics.mjs.
    'title-metrics.json': readFileSync('kit/title-metrics.json'),
  };
  mkdirSync(join(dist, 'kit'), { recursive: true });
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(dist, 'kit', name), bytes);
  // The schema's declared $id must resolve too.
  mkdirSync(join(dist, 'schema'), { recursive: true });
  writeFileSync(join(dist, 'schema', 'portfolio.schema.json'), schema);
  const manifest = {
    name: 'portfolio-kit', version: KIT_VERSION, schemaVersion: SCHEMA_VERSION, published,
    cutoff: CUTOFF, owners: OWNERS,
    schema: new URL('schema/portfolio.schema.json', siteUrl).href,
    files: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, { url: new URL(`kit/${name}`, siteUrl).href, sha256: sha256(bytes) }])),
    referenceLayout: REFERENCE_LAYOUT,
  };
  writeFileSync(join(dist, 'kit', 'kit.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}
