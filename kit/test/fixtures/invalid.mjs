// Invalid variants of record.json, one per rule the portfolio enforces (kit/BACKLOG K-010).
// Each mutates a deep copy; the verdict-equality test runs both validators over every variant.
const long = n => 'x'.repeat(n);

export const INVALID = [
  // Schema rules
  ['missing required property', r => { delete r.title; }],
  ['additional property', r => { r.tagline = 'Not in the schema'; }],
  ['wrong type', r => { r.title = 5; }],
  ['root is not an object', () => ['not', 'a', 'record']],
  ['summary too short', r => { r.summary = 'Too short.'; }],
  ['title too long', r => { r.title = long(81); }],
  ['id pattern', r => { r.id = 'Example Field Notes'; }],
  ['schemaVersion const', r => { r.schemaVersion = 2; }],
  ['sourceVisibility enum', r => { r.sourceVisibility = 'internal'; }],
  ['too few images', r => { r.images.pop(); }],
  ['too many images', r => { r.images.push({ ...r.images[0], id: 'extra', src: '.portfolio/extra.webp' }); }],
  ['duplicate method tags', r => { r.methodTags = ['applied-ai', 'open-source', 'applied-ai']; }],
  ['duplicate credits', r => { r.contribution.credits.push({ ...r.contribution.credits[0] }); }],
  ['impossible date', r => { r.contribution.date = '2026-02-30'; }],
  ['URL that is not a URI', r => { r.links.source = 'https://github.com/yorkerhodes3/example field notes'; }],
  ['URL without http(s)', r => { r.links.demo = 'ftp://example.org/demo'; }],
  ['brand colour via $ref', r => { r.brand = { bg: '#12' }; }],
  ['nested item too short', r => { r.images[1].alt = 'Too short'; }],
  ['nested additional property', r => { r.contribution.credits[0].email = 'student@example.org'; }],
  ['invalid item and duplicate in one array', r => { r.methodTags = ['applied-ai', 1, 'applied-ai']; }],
  ['invalid items and duplicates in object arrays', r => { r.contribution.credits = [{}, {}]; r.aliases = ['bad', 'bad']; }],
  ['several schema problems at once', r => { delete r.summary; r.extra = true; r.kind = 3; r.images[0].caption = 'x'; r.evidence.links[0].date = 'yesterday'; }],
  // Portfolio rules (after the schema passes)
  ['unknown method tag', r => { r.methodTags.push('quantum'); }],
  ['unknown domain tag', r => { r.domainTags = ['space']; }],
  ['unknown kind', r => { r.kind = 'game'; }],
  ['unknown role', r => { r.contribution.role = 'sponsor'; }],
  ['unknown evidence level', r => { r.evidence.level = 'deployed'; }],
  ['built-in property names are not vocabulary', r => { r.kind = 'constructor'; r.methodTags = ['toString']; r.domainTags = ['__proto__']; r.contribution.role = 'hasOwnProperty'; r.evidence.level = 'valueOf'; }],
  ['duplicate image ids', r => { r.images[2].id = r.images[1].id; }],
  ['duplicate picture paths', r => { r.images[2].src = r.images[1].src; }],
  ['default picture not among the three', r => { r.defaultImageId = 'hero'; }],
  ['repository mismatch', r => { r.repo = 'yorkerhodes3/someone-else'; }],
  ['before the cutoff', r => { r.contribution.date = '2025-12-31'; }],
  ['private and open-source', r => { r.sourceVisibility = 'private'; r.images.forEach(i => { i.src = `.portfolio/${i.id}.webp`; }); }],
  ['private with a remote picture', r => { r.sourceVisibility = 'private'; r.methodTags = ['applied-ai']; r.images[0].src = 'https://example.org/overview.webp'; }],
  ['private with a remote share image', r => { r.sourceVisibility = 'private'; r.methodTags = ['applied-ai']; r.images.forEach(i => { i.src = `.portfolio/${i.id}.webp`; }); r.icons = { shareImage: 'https://example.org/share.png' }; }],
  ['private with repository evidence', r => { r.sourceVisibility = 'private'; r.methodTags = ['applied-ai']; r.images.forEach(i => { i.src = `.portfolio/${i.id}.webp`; }); }],
];

/** The repository each variant is read from; the repository-mismatch rule only applies when one is known. */
export const READ_FROM = 'yorkerhodes3/example-field-notes';
