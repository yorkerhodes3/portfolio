// Yorke's role from commit history (CONCEPT §9, SPECIFICATION FR-04; kit PLAN D-11): only other people's
// commits → advisor-prof; Yorke's share ≥ 80% of commits → built; otherwise co-built. Bots are excluded. In
// yorkerhodes3 repositories, commits by AI coding agents count as Yorke's, because they work under his
// direction; elsewhere they are excluded too. The refresh recomputes the role to flag disagreements (FR-13);
// run directly, this writes .work/roles.json for drafting records.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { gh } from '../lib/github.mjs';
import { BOT } from '../../kit/portfolio-kit.mjs';

export const YORKE_LOGINS = new Set(['yorkerhodes3', 'yorhodes']);
export const isYorke = (login, name) => YORKE_LOGINS.has((login || '').toLowerCase()) || /^yorke (e\. )?rhodes/i.test(name || '');
const AGENT = /copilot|claude|codex/i;
// Commits by the kit's owner commands keep a record current; they are not work on the project (kit/owner/project.mjs).
const METADATA = /^Portfolio-Kit:[ \t]*metadata[ \t]*$/mi;

/** Adds one commit to the counts: "yorke", "agents" (counted only in Yorke's own repositories), or a person. */
export function tally(counts, { login = '', name = '', message = '' }, repo) {
  const add = key => counts.set(key, (counts.get(key) || 0) + 1);
  if (METADATA.test(message)) return counts;
  if (BOT.test(login) || BOT.test(name)) {
    if (repo.split('/')[0].toLowerCase() === 'yorkerhodes3' && (AGENT.test(login) || AGENT.test(name))) add('agents');
    return counts;
  }
  add(isYorke(login, name) ? 'yorke' : (login || `name:${name}`));
  return counts;
}

/** Commit counts for a repository's default branch, up to its latest 500 commits. */
export async function commitAuthors(repo) {
  const counts = new Map();
  for (let page = 1; page <= 5; page++) {
    const batch = await gh(`repos/${repo}/commits?per_page=100&page=${page}`);
    for (const c of batch) tally(counts, { login: c.author?.login, name: c.commit?.author?.name, message: c.commit?.message }, repo);
    if (batch.length < 100) break;
  }
  return counts;
}

export function roleFor(counts) {
  const mine = (counts.get('yorke') || 0) + (counts.get('agents') || 0);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (!total || !mine) return 'advisor-prof';
  return mine / total >= 0.8 ? 'built' : 'co-built';
}

/** The counts a role review shows: Yorke's own commits, agents counted as his, and everyone else. */
export function roleSummary(counts) {
  const yorke = counts.get('yorke') || 0, agents = counts.get('agents') || 0;
  const others = [...counts.entries()].filter(([k]) => k !== 'yorke' && k !== 'agents').reduce((n, [, v]) => n + v, 0);
  return { role: roleFor(counts), yorke, agents, others };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = {};
  const files = await readdir('.work/context');
  await Promise.all(files.map(async f => {
    const ctx = JSON.parse(await readFile(`.work/context/${f}`, 'utf8'));
    let counts;
    try { counts = await commitAuthors(ctx.repo); }
    catch (err) { console.warn(`roles: ${ctx.repo} skipped, commit history not read: ${err.message}`); return; }
    const names = new Map(ctx.contributors.map(p => [p.login, p.name]));
    const credits = [];
    for (const [key, n] of counts) {
      if (key === 'yorke' || key === 'agents') continue;
      const login = key.startsWith('name:') ? undefined : key;
      let name = login ? names.get(login) : key.slice(5);
      if (login && !name) { try { name = (await gh(`users/${login}`)).name || login; } catch { name = login; } }
      credits.push({ name, ...(login ? { github: login } : {}), commits: n });
    }
    credits.sort((a, b) => b.commits - a.commits);
    const { role, yorke, agents, others } = roleSummary(counts);
    out[ctx.repo] = { role, yorkeCommits: yorke, agentCommits: agents, humanCommits: yorke + others, credits };
  }));
  await writeFile('.work/roles.json', JSON.stringify(out, null, 2));
  const tallies = Object.values(out).reduce((t, r) => (t[r.role] = (t[r.role] || 0) + 1, t), {});
  console.log('roles:', tallies);
}
