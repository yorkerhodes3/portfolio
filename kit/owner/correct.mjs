#!/usr/bin/env node
// Owner command (kit/SPECIFICATION.md FR-14, PLAN D-12): corrects a project's own portfolio record with a pull
// request to the project, and records the corrected fields in catalog/overrides.json so the portfolio is right
// while that pull request is open. The refresh drops the override once it is merged, and flags it if it is
// closed unmerged.
//   node kit/owner/correct.mjs <id>          fetches the project's record to .work/correct/<id>/portfolio.json
//   node kit/owner/correct.mjs <id> --open --reason "…" [--contract <url|dir>] [--force]
//                                            sends the edited record as a pull request and records the override
import { existsSync, readFileSync, rmSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exitCode } from '../portfolio-kit.mjs';
import { checkWithRelease, cloneProject, commit, openPullRequests, parseArgs, pushBranch, sh, write } from './project.mjs';

export const BRANCH = 'portfolio-kit/correct';
const OVERRIDES = 'catalog/overrides.json';

/** The top-level fields an edit changes, with their corrected values. The id and repository never change here. */
export function correctionFields(original, edited) {
  const fields = {};
  for (const key of new Set([...Object.keys(original), ...Object.keys(edited)])) {
    if (key === '$schema' || JSON.stringify(original[key]) === JSON.stringify(edited[key])) continue;
    if (key === 'id' || key === 'repo') throw new Error(`"${key}" cannot be corrected: ids are stable, and a moved repository is the project's change to make.`);
    if (!(key in edited)) throw new Error(`"${key}" was removed; a correction can change a field but not remove it. Ask the project to remove it instead.`);
    fields[key] = edited[key];
  }
  return fields;
}

/** catalog/overrides.json with this correction, keyed and sorted by project id. */
export function withOverride(overrides, id, entry) {
  return Object.fromEntries(Object.entries({ ...overrides, [id]: entry }).sort(([a], [b]) => a.localeCompare(b)));
}

async function main(argv) {
  let args;
  try { args = parseArgs(argv, 'Usage: node kit/owner/correct.mjs <id> [--open --reason "why" [--contract <url|dir>] [--force]]'); }
  catch (err) { console.error(err.message); return 2; }
  const { id, flags, contract, reason } = args;
  const site = JSON.parse(readFileSync('config/site.json', 'utf8')).siteUrl;
  const p = JSON.parse(readFileSync('catalog/snapshot.json', 'utf8')).projects.find(x => x.id === id);
  if (!p) { console.error(`"${id}" is not a published project.`); return 1; }
  if (p.source !== 'upstream') { console.error(`The portfolio publishes ${id} from ${p.source === 'draft' ? `its draft, so edit catalog/projects/${id}/portfolio.json instead` : `a ${p.source}`}; corrections are for projects that keep their own record.`); return 1; }
  const work = resolve('.work/correct', id), repoDir = join(work, 'repo');
  const editable = join(work, 'portfolio.json'), original = join(work, 'original.json');

  if (!flags.has('--open')) {
    rmSync(work, { recursive: true, force: true });
    mkdirSync(work, { recursive: true });
    cloneProject(p.repo, repoDir);
    copyFileSync(join(repoDir, 'portfolio.json'), original);
    copyFileSync(join(repoDir, 'portfolio.json'), editable);
    console.log(`Edit ${editable}, then run:\n  node kit/owner/correct.mjs ${id} --open --reason "what was wrong"`);
    return 0;
  }
  if (!existsSync(editable) || !existsSync(original)) { console.error(`Run node kit/owner/correct.mjs ${id} first, then edit ${editable}.`); return 1; }
  if (!reason) { console.error('Give the project a --reason: one sentence on what was wrong.'); return 1; }
  const before = JSON.parse(readFileSync(original, 'utf8')), edited = JSON.parse(readFileSync(editable, 'utf8'));
  let fields;
  try { fields = correctionFields(before, edited); } catch (err) { console.error(err.message); return 1; }
  if (!Object.keys(fields).length) { console.error(`Nothing differs from the project's record in ${editable}.`); return 1; }

  // Start from the project's current state: if its record moved on, the correction must be redone on top of it.
  rmSync(repoDir, { recursive: true, force: true });
  const base = cloneProject(p.repo, repoDir);
  if (JSON.stringify(JSON.parse(readFileSync(join(repoDir, 'portfolio.json'), 'utf8'))) !== JSON.stringify(before)) {
    console.error(`${p.repo} changed its portfolio.json since you started. Run node kit/owner/correct.mjs ${id} again and redo the edit on the current record.`);
    return 1;
  }
  const open = openPullRequests(p.repo, BRANCH);
  if (open.length && !flags.has('--force')) { console.error(`A correction is already open: ${open[0].url}. Rerun with --force to replace it.`); return 1; }
  // A closed or merged correction leaves its branch behind; replacing it is deliberate.
  const leftover = sh('git', ['-C', repoDir, 'ls-remote', '--heads', 'origin', BRANCH]) !== '';
  if (leftover && !open.length && !flags.has('--force')) { console.error(`${p.repo} still has a ${BRANCH} branch from an earlier correction. Rerun with --force to replace it.`); return 1; }
  sh('git', ['-C', repoDir, 'switch', '-q', '-c', BRANCH]);
  const files = [['portfolio.json', Buffer.from(`${JSON.stringify(edited, null, 2)}\n`)]];
  write(repoDir, files);
  const names = Object.keys(fields).join(', ');
  commit(repoDir, files, `Correct the portfolio record: ${names}`, reason);
  const { report, text } = checkWithRelease(repoDir, p.repo, { contract, work });
  console.log(text);
  if (exitCode(report) !== 0) { console.error('\nThe corrected record does not pass the check, so nothing was pushed.'); return 1; }

  pushBranch(repoDir, BRANCH, { force: leftover });
  const body = [
    `The [portfolio](${site}p/${id}/) shows this project from its \`portfolio.json\`. This corrects **${names}**: ${reason}`,
    '', `Until this is merged, the portfolio shows the corrected ${Object.keys(fields).length === 1 ? 'field' : 'fields'} from its own temporary override. Once it is merged, the next refresh reads them from here and drops the override. If something is wrong, comment or push a fix here; if it is closed without merging, the override stops applying.`,
    '', '**Check** (the released kit, on this branch):', '```text', text, '```',
  ].join('\n');
  const bodyFile = join(work, 'pull-request.md');
  writeFileSync(bodyFile, body);
  const url = open[0]?.url || sh('gh', ['pr', 'create', '-R', p.repo, '--base', base, '--head', BRANCH, '--title', `Correct the portfolio record: ${names}`, '--body-file', bodyFile]);
  if (open[0]) sh('gh', ['pr', 'edit', url, '--body-file', bodyFile]);
  const overrides = existsSync(OVERRIDES) ? JSON.parse(readFileSync(OVERRIDES, 'utf8')) : {};
  writeFileSync(OVERRIDES, `${JSON.stringify(withOverride(overrides, id, { pr: url, opened: new Date().toISOString().slice(0, 10), reason, fields }), null, 2)}\n`);
  console.log(`Correction pull request: ${url}\nRecorded in ${OVERRIDES}: include it in the next refresh pull request so the portfolio shows the correction while ${url} is open.`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, err => { console.error(err.stderr?.toString() || err.stack || err.message); process.exitCode = 1; });
}
