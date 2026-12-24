import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, existsSync, readdirSync, statSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { validateRecord } from '../src/lib/validate.mjs';
import { roleFor, roleSummary, tally } from '../src/refresh/roles.mjs';
import { correctionFields, withOverride } from '../kit/owner/correct.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const record = (over = {}) => ({
  schemaVersion: 1, id: 'alpha', title: 'Alpha', repo: 'yorkerhodes3/alpha', summary: 'A test project used to check the refresh rules.',
  kind: 'tool', methodTags: ['applied-ai', 'decision-models'], domainTags: ['global-affairs'],
  contribution: { date: '2026-03-01', role: 'built', credits: [] },
  narrative: { problem: 'A problem statement that is long enough to pass.', decision: 'A decision that mattered here.', tradeoff: 'What the decision costs us.', limitation: 'What is not yet done or known.' },
  evidence: { level: 'working-demo', links: [{ label: 'README', url: 'https://github.com/yorkerhodes3/alpha#readme', date: '2026-03-01' }] },
  links: { source: 'https://github.com/yorkerhodes3/alpha' },
  images: [1, 2, 3].map(n => ({ id: `i${n}`, src: `.portfolio/i${n}.png`, alt: `Picture number ${n} of alpha`, caption: `Caption ${n}`, credit: 'Test fixture' })),
  defaultImageId: 'i2',
  ...over,
});

test('a valid record passes and vocabulary, image and date rules are enforced', () => {
  assert.deepEqual(validateRecord(record()), []);
  assert.match(validateRecord(record({ methodTags: ['quantum'] })).join(), /unknown tag "quantum"/);
  assert.match(validateRecord(record({ defaultImageId: 'nope' })).join(), /defaultImageId/);
  const same = record(); same.images[2].src = same.images[0].src;
  assert.match(validateRecord(same).join(), /three different pictures/);
  assert.match(validateRecord(record({ contribution: { date: '2025-12-31', role: 'built', credits: [] } })).join(), /cutoff/);
  assert.match(validateRecord(record(), { repo: 'yorkerhodes3/other' }).join(), /does not match/);
  assert.ok(validateRecord({ ...record(), images: record().images.slice(0, 2) }).length, 'exactly three images');
  const js = 'javascript:alert(document.domain)';
  assert.ok(validateRecord(record({ links: { source: 'https://github.com/yorkerhodes3/alpha', demo: js } })).length, 'javascript: demo link rejected');
  assert.ok(validateRecord(record({ evidence: { level: 'design', links: [{ label: 'x', url: js, date: '2026-03-01' }] } })).length, 'javascript: evidence link rejected');
});

test('roles follow commit history: only others → Advisor/Prof, ≥80% Yorke → built, otherwise co-built', () => {
  assert.equal(roleFor(new Map([['student', 30]])), 'advisor-prof');
  assert.equal(roleFor(new Map([['yorke', 9], ['upstream', 2]])), 'built');
  assert.equal(roleFor(new Map([['yorke', 27], ['student', 71]])), 'co-built');
  assert.equal(roleFor(new Map()), 'advisor-prof');
  // Plan D-11: AI-agent commits count as Yorke's in his own repositories; other bots never count.
  const commits = [{ login: 'Copilot' }, { login: 'copilot-swe-agent[bot]' }, { name: 'Claude' }, { login: 'dependabot[bot]' }, { login: 'yorkerhodes3' }, { login: 'student' }];
  const own = commits.reduce((m, c) => tally(m, c, 'yorkerhodes3/alpha'), new Map());
  assert.deepEqual(roleSummary(own), { role: 'built', yorke: 1, agents: 3, others: 1 }, '4 of 5 counted commits');
  const colab = commits.reduce((m, c) => tally(m, c, 'Ethical-Tech-CoLab/alpha'), new Map());
  assert.deepEqual(roleSummary(colab), { role: 'co-built', yorke: 1, agents: 0, others: 1 });
  // The kit's adoption and correction commits are not work on the project, even squash-merged.
  const advised = [{ login: 'student' }, { login: 'yorkerhodes3', message: 'Adopt Portfolio Kit\n\nPortfolio-Kit: metadata' }, { login: 'yorkerhodes3', message: 'Adopt (#3)\n\n* Adopt\n\nPortfolio-Kit: metadata\n\n---------\n\nCo-authored-by: x <y>' }];
  assert.deepEqual(roleSummary(advised.reduce((m, c) => tally(m, c, 'Ethical-Tech-CoLab/alpha'), new Map())), { role: 'advisor-prof', yorke: 0, agents: 0, others: 1 });
});

test('a correction changes top-level fields only, never the id or repository, and never removes one', () => {
  const before = record();
  assert.deepEqual(correctionFields(before, { ...before, title: 'Alpha Two', $schema: 'x' }), { title: 'Alpha Two' });
  assert.deepEqual(correctionFields(before, { ...before, contribution: { ...before.contribution, role: 'co-built' } }), { contribution: { ...before.contribution, role: 'co-built' } });
  assert.throws(() => correctionFields(before, { ...before, id: 'beta' }), /ids are stable/);
  const { links, ...withoutLinks } = before;
  assert.throws(() => correctionFields(before, withoutLinks), /"links" was removed/);
  assert.deepEqual(Object.keys(withOverride({ $comment: 'c', zeta: {} }, 'alpha', { pr: 'u' })), ['$comment', 'alpha', 'zeta']);
});

test('private-source records require local media, public evidence, and no open-source claim', () => {
  const r = record({
    sourceVisibility: 'private',
    evidence: { level: 'design', links: [{ label: 'Approved screenshot', url: 'https://yorkerhodes3.github.io/portfolio/media/alpha/i1.webp', date: '2026-03-01' }] },
  });
  assert.deepEqual(validateRecord(r), []);
  assert.match(validateRecord({ ...r, methodTags: ['open-source'] }).join(), /must not be tagged open-source/);
  for (const src of ['https://example.com/private.png', '../private.png', '.portfolio/../../private.png']) {
    assert.match(validateRecord({ ...r, images: r.images.map((img, i) => i ? img : { ...img, src }) }).join(), /approved local/);
  }
  assert.match(validateRecord({ ...r, icons: { shareImage: 'https://example.com/private.png' } }).join(), /approved local/);
  assert.match(validateRecord({ ...r, evidence: record().evidence }).join(), /private repository contents/);
});

// Offline refresh fixtures: drafts with local pictures, run in a temporary working directory.
async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'refresh-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const d of ['catalog/projects', 'src']) mkdirSync(join(dir, d), { recursive: true });
  cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true });
  cpSync(join(ROOT, 'kit'), join(dir, 'kit'), { recursive: true }); // the portfolio rules, title metrics and skill live in the kit
  mkdirSync(join(dir, 'config'), { recursive: true });
  cpSync(join(ROOT, 'config/kit.json'), join(dir, 'config/kit.json'));
  cpSync(join(ROOT, 'catalog/schema'), join(dir, 'catalog/schema'), { recursive: true });
  cpSync(join(ROOT, 'catalog/tags.json'), join(dir, 'catalog/tags.json'));
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const hidden = 'yorkerhodes3/secret-thing';
  writeFileSync(join(dir, 'catalog/exclusions.json'), JSON.stringify({ sha256: [createHash('sha256').update(hidden).digest('hex')] }));
  writeFileSync(join(dir, 'catalog/dispositions.json'), JSON.stringify({ excluded: { 'yorkerhodes3/portfolio': 'This portfolio.' }, duplicates: {}, withdrawn: {} }));
  writeFileSync(join(dir, 'catalog/inventory.json'), JSON.stringify({ candidates: ['yorkerhodes3/alpha', 'yorkerhodes3/beta', 'yorkerhodes3/portfolio', hidden].map(repo => ({ repo })) }));
  for (const [id, tags] of [['alpha', ['applied-ai', 'decision-models']], ['beta', ['applied-ai']]]) {
    const d = join(dir, 'catalog/projects', id, '.portfolio');
    mkdirSync(d, { recursive: true });
    for (const n of [1, 2, 3]) await sharp({ create: { width: 800, height: 450, channels: 3, background: { r: 20 * n, g: 12, b: 26 } } }).png().toFile(join(d, `i${n}.png`));
    writeFileSync(join(dir, 'catalog/projects', id, 'portfolio.json'), JSON.stringify(record({ id, title: id, repo: `yorkerhodes3/${id}`, methodTags: tags, links: { source: `https://github.com/yorkerhodes3/${id}` } })));
  }
  const run = (args = ['--offline']) => execFileSync(process.execPath, ['src/refresh/refresh.mjs', ...args], { cwd: dir, encoding: 'utf8' });
  const snap = () => JSON.parse(readFileSync(join(dir, 'catalog/snapshot.json'), 'utf8'));
  return { dir, run, snap };
}

test('refresh: distinct counts, exclusions, and an unchanged rerun produces identical content', async t => {
  const f = await fixture(t);
  f.run();
  const first = readFileSync(join(f.dir, 'catalog/snapshot.json'), 'utf8');
  const s = JSON.parse(first);
  assert.equal(s.counts.projects, 2);
  assert.equal(s.counts.byMethod['applied-ai'], 2, 'a tag shared by two projects counts both');
  assert.equal(s.counts.byMethod['decision-models'], 1);
  const inv = JSON.parse(readFileSync(join(f.dir, 'catalog/inventory.json'), 'utf8'));
  assert.equal(inv.privateExclusions, 1);
  assert.ok(!JSON.stringify(inv).includes('secret-thing'), 'hidden repository is never named');
  assert.equal(inv.candidates.find(c => c.repo === 'yorkerhodes3/portfolio').disposition, 'excluded');
  assert.match(readFileSync(join(f.dir, 'catalog/refresh-report.md'), 'utf8'), /No Portfolio Kit release tag in this checkout, so the projects' skill copies were not compared/, 'never compared with an unreleased skill');
  f.run();
  assert.equal(readFileSync(join(f.dir, 'catalog/snapshot.json'), 'utf8'), first, 'rerun without input changes');
});

test('refresh: inventory date advances on a successful online listing, not offline or incomplete runs', async t => {
  const f = await fixture(t);
  writeFileSync(join(f.dir, 'src/lib/github.mjs'), `
    import { existsSync } from 'node:fs';
    export async function listOwnerRepos(owner) {
      if (owner === 'Ethical-Tech-CoLab') {
        if (existsSync('listing-failed')) throw new Error('fixture listing failure');
        return [];
      }
      return ['alpha', 'beta'].map(id => ({
        full_name: 'yorkerhodes3/' + id, default_branch: 'main',
        created_at: '2026-03-01', pushed_at: '2026-03-01',
      }));
    }
    export async function fileOrNull() { return null; }
    export async function gh() { throw new Error('unexpected GitHub call in fixture'); }
    export function pagesUrl(repo) { return 'https://yorkerhodes3.github.io/' + repo.split('/')[1] + '/'; }
  `);
  f.run();
  const before = f.snap();
  const oldDate = '2026-03-01';
  const resetDate = () => writeFileSync(join(f.dir, 'catalog/snapshot.json'), JSON.stringify({ ...f.snap(), inventoryDate: oldDate }));
  resetDate();
  f.run(['--no-links']);
  assert.equal(f.snap().inventoryDate, new Date().toISOString().slice(0, 10), 'successful unchanged inventory gets the refresh date');
  assert.equal(f.snap().complete, true);
  assert.deepEqual(f.snap().projects, before.projects);
  assert.deepEqual(f.snap().counts, before.counts);
  resetDate();
  f.run();
  assert.equal(f.snap().inventoryDate, oldDate, 'offline rebuild does not claim a newer inventory');
  assert.equal(f.snap().complete, false);
  writeFileSync(join(f.dir, 'listing-failed'), '');
  f.run(['--no-links']);
  assert.equal(f.snap().inventoryDate, oldDate, 'partial listing does not claim a newer inventory');
  assert.equal(f.snap().complete, false);
});

test('refresh: approved case studies use local content only, preserve public inventory, and require continued opt-in', async t => {
  const f = await fixture(t);
  f.run();
  const before = f.snap();
  writeFileSync(join(f.dir, 'catalog/snapshot.json'), JSON.stringify({ ...before, complete: true, inventoryDate: '2026-03-01' }));
  const betaPath = join(f.dir, 'catalog/projects/beta/portfolio.json');
  const beta = JSON.parse(readFileSync(betaPath, 'utf8'));
  const curated = {
    ...beta, sourceVisibility: 'private', icons: { shareImage: '.portfolio/i1.png' },
    evidence: { level: 'design', links: [{ label: 'Approved screenshot', url: 'https://example.com/approved.webp', date: '2026-03-01' }] },
  };
  writeFileSync(betaPath, JSON.stringify(curated));
  const decisionsPath = join(f.dir, 'catalog/dispositions.json');
  const decisions = { excluded: {}, duplicates: {}, withdrawn: {}, caseStudies: { 'yorkerhodes3/beta': 'Owner-approved public case study.' } };
  writeFileSync(decisionsPath, JSON.stringify(decisions));
  const inventoryPath = join(f.dir, 'catalog/inventory.json');
  const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
  inventory.candidates.find(c => c.id === 'beta').pages = true;
  writeFileSync(inventoryPath, JSON.stringify(inventory));
  writeFileSync(join(f.dir, 'src/lib/github.mjs'), `
    const forbidden = async () => { throw new Error('Private case-study refresh must not fetch repositories'); };
    export const listOwnerRepos = forbidden, fileOrNull = forbidden, gh = forbidden, pagesUrl = forbidden;
  `);
  f.run(['--case-studies']);
  const after = f.snap();
  assert.deepEqual(after.projects.find(p => p.id === 'alpha'), before.projects.find(p => p.id === 'alpha'));
  assert.equal(after.inventoryDate, '2026-03-01');
  assert.equal(after.complete, true);
  assert.equal(after.counts.projects, 2);
  const published = after.projects.find(p => p.id === 'beta');
  assert.equal(published.source, 'case-study');
  assert.equal(published.sourceVisibility, 'private');
  assert.equal(published.links.demo, undefined, 'no demo inferred from Pages metadata');
  assert.equal(published.sourceCommit, undefined);
  const social = await sharp(join(f.dir, published.socialImage.full)).metadata();
  assert.deepEqual([social.width, social.height], [1200, 630]);
  writeFileSync(betaPath, JSON.stringify({ ...curated, images: curated.images.map((img, i) => i ? img : { ...img, src: 'https://example.com/private.png' }) }));
  f.run(['--case-studies']);
  assert.deepEqual(f.snap().projects.find(p => p.id === 'beta'), published, 'invalid private media keeps the last approved case study');
  writeFileSync(betaPath, JSON.stringify(curated));
  writeFileSync(decisionsPath, JSON.stringify({ ...decisions, caseStudies: {} }));
  f.run(['--case-studies']);
  assert.deepEqual(f.snap().projects.map(p => p.id), ['alpha'], 'removing the opt-in removes the private-source case study');
  writeFileSync(decisionsPath, JSON.stringify(decisions));
  writeFileSync(join(f.dir, 'catalog/exclusions.json'), JSON.stringify({ sha256: [createHash('sha256').update('yorkerhodes3/beta').digest('hex')] }));
  f.run(['--case-studies']);
  assert.deepEqual(f.snap().projects.map(p => p.id), ['alpha'], 'hidden exclusions override the explicit opt-in');
});

test('refresh: a malformed revision keeps the last approved record; a withdrawal removes it', async t => {
  const f = await fixture(t);
  f.run();
  writeFileSync(join(f.dir, 'catalog/projects/alpha/portfolio.json'), JSON.stringify(record({ methodTags: ['not-a-tag'] })));
  f.run();
  const kept = f.snap().projects.find(p => p.id === 'alpha');
  assert.deepEqual(kept.methodTags, ['applied-ai', 'decision-models'], 'previous approved version survives');
  assert.match(readFileSync(join(f.dir, 'catalog/refresh-report.md'), 'utf8'), /alpha[\s\S]*last approved version kept/);
  writeFileSync(join(f.dir, 'catalog/dispositions.json'), JSON.stringify({ excluded: {}, duplicates: {}, withdrawn: { 'yorkerhodes3/alpha': 'owner request' } }));
  f.run();
  assert.equal(f.snap().projects.some(p => p.id === 'alpha'), false);
  assert.equal(f.snap().counts.projects, 1);
});

test('case-study-only refresh withdraws preserved public projects from inventory, counts and checks', async t => {
  const f = await fixture(t);
  f.run();
  const before = f.snap();
  writeFileSync(join(f.dir, 'catalog/checks.json'), JSON.stringify({ demos: { alpha: { status: 'ok' }, beta: { status: 'ok' } } }));
  writeFileSync(join(f.dir, 'catalog/dispositions.json'), JSON.stringify({ excluded: {}, duplicates: {}, withdrawn: { 'yorkerhodes3/alpha': 'owner request' } }));
  f.run(['--case-studies']);
  const after = f.snap();
  assert.deepEqual(after.projects.map(p => p.id), ['beta']);
  assert.equal(after.counts.projects, 1);
  assert.equal(after.inventoryDate, before.inventoryDate);
  assert.equal(after.complete, before.complete);
  assert.deepEqual(after.projects[0], before.projects.find(p => p.id === 'beta'));
  const inventory = JSON.parse(readFileSync(join(f.dir, 'catalog/inventory.json'), 'utf8'));
  assert.equal(inventory.candidates.find(p => p.id === 'alpha').disposition, 'withdrawn');
  assert.deepEqual(JSON.parse(readFileSync(join(f.dir, 'catalog/checks.json'), 'utf8')).demos, { beta: { status: 'ok' } });
  f.run(['--case-studies']);
  assert.deepEqual(f.snap().projects.map(p => p.id), ['beta'], 'withdrawals stay applied on subsequent targeted runs');
});

test('refresh: an unreadable draft or a stolen id never removes or replaces an approved project', async t => {
  const f = await fixture(t);
  f.run();
  const before = f.snap().projects.find(p => p.id === 'alpha');
  writeFileSync(join(f.dir, 'catalog/projects/alpha/portfolio.json'), '{ "not": json');
  f.run();
  assert.deepEqual(f.snap().projects.find(p => p.id === 'alpha'), before, 'syntax error keeps the approved record');
  assert.match(readFileSync(join(f.dir, 'catalog/refresh-report.md'), 'utf8'), /cannot be read/);
  // beta's record claims alpha's id: it is blocked, and alpha stays exactly once.
  writeFileSync(join(f.dir, 'catalog/projects/alpha/portfolio.json'), JSON.stringify(record()));
  const beta = JSON.parse(readFileSync(join(f.dir, 'catalog/projects/beta/portfolio.json'), 'utf8'));
  writeFileSync(join(f.dir, 'catalog/projects/beta/portfolio.json'), JSON.stringify({ ...beta, id: 'alpha' }));
  f.run();
  const ids = f.snap().projects.map(p => p.id);
  assert.deepEqual(ids.filter(i => i === 'alpha').length, 1);
  assert.ok(ids.includes('beta'), 'beta keeps its last approved version');
  assert.match(readFileSync(join(f.dir, 'catalog/refresh-report.md'), 'utf8'), /belongs to yorkerhodes3\/alpha/);
});

test('no privately excluded repository is named anywhere in published or catalog files', () => {
  const hashes = new Set(JSON.parse(readFileSync(join(ROOT, 'catalog/exclusions.json'), 'utf8')).sha256);
  const owners = ['yorkerhodes3', 'ethical-tech-colab'];
  const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const files = ['catalog', 'dist', 'career', 'config', 'README.md', 'PLAN.md', 'BACKLOG.md', 'SPECIFICATION.md', 'CONCEPT-IDEA.md'].map(p => join(ROOT, p)).filter(existsSync)
    .flatMap(p => statSync(p).isDirectory() ? walk(p) : [p]).filter(p => /\.(json|md|html|txt|xml|js|css)$/.test(p));
  for (const file of files) {
    for (const token of new Set(readFileSync(file, 'utf8').toLowerCase().match(/[a-z0-9][a-z0-9._-]{4,}/g) || [])) {
      for (const o of owners) assert.ok(!hashes.has(createHash('sha256').update(`${o}/${token}`).digest('hex')), `${file} names an excluded repository`);
    }
  }
});

test('Wayfinder tokens meet WCAG contrast for text and controls', () => {
  const css = readFileSync(join(ROOT, 'src/site/css/tokens.css'), 'utf8');
  const v = n => css.match(new RegExp(`--${n}:\\s*(#[0-9a-f]{6})`, 'i'))[1];
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const ground of ['bg', 'surface', 'card']) {
    assert.ok(ratio(v('fg'), v(ground)) >= 7, `fg on ${ground}`);
    assert.ok(ratio(v('muted'), v(ground)) >= 4.5, `muted on ${ground}`);
    assert.ok(ratio(v('faint'), v(ground)) >= 4.5, `faint on ${ground}`);
    assert.ok(ratio(v('accent'), v(ground)) >= 4.5, `accent text on ${ground}`);
  }
  assert.ok(ratio(v('accent-ink'), v('accent')) >= 4.5, 'button text on lime');
  assert.ok(ratio(v('secondary'), '#ffffff') >= 7, 'CV plum on white');
});

test('refresh: a renamed repository keeps its project when its record lists the old name, and an alias never takes another project', async t => {
  const f = await fixture(t);
  f.run();
  const state = { repos: ['alpha-next', 'beta'], files: {}, api: {} };
  const github = () => {
    writeFileSync(join(f.dir, 'github.json'), JSON.stringify(state));
    writeFileSync(join(f.dir, 'src/lib/github.mjs'), `
      import { readFileSync } from 'node:fs';
      const state = () => JSON.parse(readFileSync('github.json', 'utf8'));
      export async function listOwnerRepos(owner) {
        return owner === 'yorkerhodes3' ? state().repos.map(id => ({ full_name: 'yorkerhodes3/' + id, default_branch: 'main', created_at: '2026-03-01', pushed_at: '2026-03-01' })) : [];
      }
      export async function fileOrNull(repo, path) {
        const f = state().files[repo + ':' + path];
        return f == null ? null : f.startsWith('file:') ? readFileSync(f.slice(5)) : Buffer.from(f);
      }
      export async function gh(path) {
        const s = state();
        if (path in s.api) return s.api[path];
        throw new Error('unexpected GitHub call: ' + path);
      }
      export function pagesUrl(repo) { return 'https://yorkerhodes3.github.io/' + repo.split('/')[1] + '/'; }
    `);
  };
  const draft = id => join(f.dir, 'catalog/projects', id, 'portfolio.json');
  const alpha = JSON.parse(readFileSync(draft('alpha'), 'utf8'));

  // The owner's draft says alpha moved: the project keeps its id, page and history under the new name.
  writeFileSync(draft('alpha'), JSON.stringify({ ...alpha, title: 'Alpha Next', repo: 'yorkerhodes3/alpha-next', aliases: ['yorkerhodes3/alpha'], links: { source: 'https://github.com/yorkerhodes3/alpha-next' } }));
  github();
  f.run(['--no-links']);
  const moved = f.snap().projects.find(p => p.id === 'alpha');
  assert.deepEqual([moved.repo, moved.title, moved.aliases], ['yorkerhodes3/alpha-next', 'Alpha Next', ['yorkerhodes3/alpha']]);
  assert.equal(f.snap().counts.projects, 2);

  // A record cannot take a listed project's id by naming its repository as an alias.
  mkdirSync(join(f.dir, 'catalog/projects/gamma'));
  cpSync(join(f.dir, 'catalog/projects/beta/.portfolio'), join(f.dir, 'catalog/projects/gamma/.portfolio'), { recursive: true });
  const beta = JSON.parse(readFileSync(draft('beta'), 'utf8'));
  writeFileSync(draft('gamma'), JSON.stringify({ ...beta, repo: 'yorkerhodes3/gamma', aliases: ['yorkerhodes3/beta'], links: { source: 'https://github.com/yorkerhodes3/gamma' } }));
  state.repos.push('gamma');
  github();
  f.run(['--no-links']);
  assert.equal(f.snap().projects.find(p => p.id === 'beta').repo, 'yorkerhodes3/beta');
  assert.match(readFileSync(join(f.dir, 'catalog/refresh-report.md'), 'utf8'), /yorkerhodes3\/gamma\*\*: id "beta" belongs to yorkerhodes3\/beta/);
  rmSync(join(f.dir, 'catalog/projects/gamma'), { recursive: true });

  // A project's own record needs GitHub to confirm the move: the old name must redirect to it.
  const delta = { ...alpha, title: 'Alpha Delta', repo: 'yorkerhodes3/delta', aliases: ['yorkerhodes3/alpha-next'], links: { source: 'https://github.com/yorkerhodes3/delta' } };
  state.repos = ['beta', 'delta'];
  state.files['yorkerhodes3/delta:portfolio.json'] = JSON.stringify(delta);
  for (const n of [1, 2, 3]) state.files[`yorkerhodes3/delta:.portfolio/i${n}.png`] = `file:${join(f.dir, `catalog/projects/alpha/.portfolio/i${n}.png`)}`;
  state.api['repos/yorkerhodes3/delta/commits/main'] = { sha: 'd1' };
  state.api['repos/yorkerhodes3/alpha-next'] = { full_name: 'yorkerhodes3/somewhere-else' };
  github();
  f.run(['--no-links']);
  assert.match(readFileSync(join(f.dir, 'catalog/refresh-report.md'), 'utf8'), /yorkerhodes3\/delta\*\*: id "alpha" belongs to yorkerhodes3\/alpha-next/, 'no redirect, no claim');
  state.api['repos/yorkerhodes3/alpha-next'] = { full_name: 'yorkerhodes3/delta' };
  github();
  f.run(['--no-links']);
  assert.deepEqual([f.snap().projects.find(p => p.id === 'alpha').repo, f.snap().projects.find(p => p.id === 'alpha').source], ['yorkerhodes3/delta', 'upstream']);
});

// An online refresh against a scripted GitHub: state in github.json, so a test can change it between runs.
function scriptedGitHub(dir, state) {
  writeFileSync(join(dir, 'github.json'), JSON.stringify(state));
  writeFileSync(join(dir, 'src/lib/github.mjs'), `
    import { readFileSync } from 'node:fs';
    const state = () => JSON.parse(readFileSync('github.json', 'utf8'));
    export async function listOwnerRepos(owner) {
      return owner === 'yorkerhodes3' ? ['alpha', 'beta'].map(id => ({ full_name: 'yorkerhodes3/' + id, default_branch: 'main', created_at: '2026-03-01', pushed_at: '2026-03-01' })) : [];
    }
    export async function fileOrNull(repo, path) {
      const f = state().files[repo + ':' + path];
      return f == null ? null : f.startsWith('file:') ? readFileSync(f.slice(5)) : Buffer.from(f);
    }
    export async function gh(path) {
      const s = state();
      if (!(path in s.api)) throw new Error('unexpected GitHub call: ' + path);
      (s.calls ||= []).push(path);
      return s.api[path];
    }
    export function pagesUrl(repo) { return 'https://yorkerhodes3.github.io/' + repo.split('/')[1] + '/'; }
  `);
}

test('refresh reports each record\'s source, check, skill copies and superseded draft, flags role disagreements, and applies corrections only while their pull request is open', async t => {
  const f = await fixture(t);
  const skill = readFileSync(join(ROOT, 'kit/skill/portfolio-record/SKILL.md'), 'utf8');
  // Skill copies are compared with the released skill: the fixture releases its kit.
  const git = args => execFileSync('git', ['-C', f.dir, '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], { stdio: 'pipe' });
  git(['init', '-q']); git(['add', 'kit']); git(['commit', '-q', '-m', 'kit']); git(['tag', 'kit-v0']);
  const upstream = record({ title: 'Alpha' });
  const state = {
    files: {
      'yorkerhodes3/alpha:portfolio.json': JSON.stringify(upstream),
      ...Object.fromEntries([1, 2, 3].map(n => [`yorkerhodes3/alpha:.portfolio/i${n}.png`, `file:${join(f.dir, `catalog/projects/alpha/.portfolio/i${n}.png`)}`])),
      ...Object.fromEntries(['.github', '.claude', '.agents'].map(d => [`yorkerhodes3/alpha:${d}/skills/portfolio-record/SKILL.md`, skill.replace(/\n/g, d === '.claude' ? '\r\n' : '\n')])),
    },
    api: {
      'repos/yorkerhodes3/alpha/commits/main': { sha: 'a1' },
      'repos/yorkerhodes3/alpha/commits?per_page=100&page=1': [{ author: { login: 'student' } }, { author: { login: 'student' } }, { author: { login: 'student' } }, { author: { login: 'dependabot[bot]' } }],
      'repos/yorkerhodes3/beta/commits/main': { sha: 'b1' },
      'repos/yorkerhodes3/beta/commits?per_page=100&page=1': [{ author: { login: 'Copilot' } }, { author: { login: 'Copilot' } }, { author: { login: 'yorkerhodes3' } }, { commit: { author: { name: 'Claude' } } }],
      'repos/yorkerhodes3/alpha/pulls/7': { state: 'open', merged_at: null },
    },
  };
  scriptedGitHub(f.dir, state);
  const beta = JSON.parse(readFileSync(join(f.dir, 'catalog/projects/beta/portfolio.json'), 'utf8'));
  writeFileSync(join(f.dir, 'catalog/projects/beta/portfolio.json'), JSON.stringify({ ...beta, summary: 'A seamless test project used to check the refresh rules.' }));
  writeFileSync(join(f.dir, 'catalog/overrides.json'), JSON.stringify({ $comment: 'fixture', alpha: { pr: 'https://github.com/yorkerhodes3/alpha/pull/7', fields: { title: 'Alpha Corrected' } } }));
  const reportText = () => readFileSync(join(f.dir, 'catalog/refresh-report.md'), 'utf8');
  const roles = () => JSON.parse(readFileSync(join(f.dir, 'catalog/checks.json'), 'utf8')).roles;

  f.run(['--no-links']);
  const alpha = f.snap().projects.find(p => p.id === 'alpha');
  assert.equal(alpha.title, 'Alpha Corrected', 'the correction shows while its pull request is open');
  assert.equal(alpha.contribution.role, 'built', 'the record is published as written');
  let md = reportText();
  assert.match(md, /\| alpha \| override \| pass \| current \| superseded \|/, 'a CRLF skill copy is still current');
  assert.match(md, /\| beta \| draft \| pass · 1 presentation \| — \| — \|/);
  assert.match(md, /- beta: \/summary uses the hype word "seamless"/, 'presentation problems are reported, not blocking');
  assert.match(md, /\| alpha \| built \| advisor-prof \| 0 \| 0 \| 3 \|/, 'role disagreement with the counts');
  assert.doesNotMatch(md, /\| beta \| built \|/, 'agent commits count as Yorke\'s: beta is built, as its record says');
  assert.match(md, /- alpha: title from the correction while https:\/\/github\.com\/yorkerhodes3\/alpha\/pull\/7 is open\./);
  assert.deepEqual(roles()['yorkerhodes3/alpha'], { commit: 'a1', role: 'advisor-prof', yorke: 0, agents: 0, others: 3 });
  assert.deepEqual(roles()['yorkerhodes3/beta'], { commit: 'b1', role: 'built', yorke: 1, agents: 3, others: 0 });

  // Unchanged branches reuse the counts, without reading commit history again.
  delete state.api['repos/yorkerhodes3/alpha/commits?per_page=100&page=1'];
  delete state.api['repos/yorkerhodes3/beta/commits?per_page=100&page=1'];
  scriptedGitHub(f.dir, state);
  f.run(['--no-links']);
  assert.doesNotMatch(reportText(), /Role not recomputed/);
  assert.match(reportText(), /\| alpha \| built \| advisor-prof \| 0 \| 0 \| 3 \|/);

  // Merged: the project's record carries the fix, and the override is dropped.
  state.api['repos/yorkerhodes3/alpha/pulls/7'] = { state: 'closed', merged_at: '2026-12-25T00:00:00Z' };
  state.files['yorkerhodes3/alpha:portfolio.json'] = JSON.stringify({ ...upstream, title: 'Alpha Corrected' });
  delete state.files['yorkerhodes3/alpha:.agents/skills/portfolio-record/SKILL.md'];
  scriptedGitHub(f.dir, state);
  f.run(['--no-links']);
  assert.equal(f.snap().projects.find(p => p.id === 'alpha').title, 'Alpha Corrected');
  assert.deepEqual(JSON.parse(readFileSync(join(f.dir, 'catalog/overrides.json'), 'utf8')), { $comment: 'fixture' });
  md = reportText();
  assert.match(md, /\| alpha \| upstream \| pass \| missing \| superseded \|/);
  assert.match(md, /- alpha: dropped, because https:\/\/github\.com\/yorkerhodes3\/alpha\/pull\/7 was merged/);

  // Closed without merging: the override stops applying and is flagged.
  state.api['repos/yorkerhodes3/alpha/pulls/8'] = { state: 'closed', merged_at: null };
  scriptedGitHub(f.dir, state);
  writeFileSync(join(f.dir, 'catalog/overrides.json'), JSON.stringify({ alpha: { pr: 'https://github.com/yorkerhodes3/alpha/pull/8', fields: { title: 'Alpha Wrong' } } }));
  f.run(['--no-links']);
  assert.equal(f.snap().projects.find(p => p.id === 'alpha').title, 'Alpha Corrected');
  assert.match(reportText(), /- alpha: \*\*expired\*\*\. https:\/\/github\.com\/yorkerhodes3\/alpha\/pull\/8 was closed without merging, so the override no longer applies\./);
  assert.ok(JSON.parse(readFileSync(join(f.dir, 'catalog/overrides.json'), 'utf8')).alpha, 'an expired override stays until the owner removes it');
});
