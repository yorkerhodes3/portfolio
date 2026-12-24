#!/usr/bin/env node
// Owner command (PLAN D-05): releases Portfolio Kit by moving the kit-v<major> tag to main, once main's
// build-and-deploy run (which runs every test) has passed. Projects' check workflows and the site's
// /kit/v<major>/ command and skill follow the tag; the contract data is always live from main.
//   node kit/owner/release.mjs          shows what would be released
//   node kit/owner/release.mjs --push   moves and pushes the tag, then starts a deploy so /kit/v0/ follows it
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { KIT_VERSION } from '../portfolio-kit.mjs';
import { RELEASE_TAG } from '../../src/build/kit-contract.mjs';

// What projects get from a release; anything else on main reaches them without one.
export const RELEASED = ['kit/portfolio-kit.mjs', 'kit/skill/portfolio-record/SKILL.md', '.github/workflows/portfolio-record.yml'];

/** Why main cannot be released yet, if anything; `ci` is main's latest push run of the deploy workflow. */
export function releaseProblems({ branch, clean, head, originMain, ci }) {
  const short = sha => String(sha).slice(0, 7);
  const problems = [];
  if (branch !== 'main') problems.push(`Switch to main (this checkout is on ${branch}).`);
  if (!clean) problems.push('Commit or stash the local changes first.');
  if (head !== originMain) problems.push(`Local main (${short(head)}) differs from origin/main (${short(originMain)}); pull or push first.`);
  else if (!ci) problems.push(`No build-and-deploy run for ${short(head)} yet; wait for it.`);
  else if (ci.status !== 'completed') problems.push(`The build-and-deploy run for ${short(head)} is ${ci.status}; wait for it to pass: ${ci.url}`);
  else if (ci.conclusion !== 'success') problems.push(`The build-and-deploy run for ${short(head)} ended "${ci.conclusion}", so nothing is released: ${ci.url}`);
  return problems;
}

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

async function main(argv) {
  const push = argv.includes('--push');
  run('git', ['fetch', '-q', 'origin', 'main']);
  try { run('git', ['fetch', '-q', '--force', 'origin', `+refs/tags/${RELEASE_TAG}:refs/tags/${RELEASE_TAG}`]); } catch { /* not released yet */ }
  const head = run('git', ['rev-parse', 'HEAD']);
  const state = {
    branch: run('git', ['branch', '--show-current']),
    clean: run('git', ['status', '--porcelain']) === '',
    head,
    originMain: run('git', ['rev-parse', 'origin/main']),
    ci: JSON.parse(run('gh', ['run', 'list', '--workflow', 'deploy.yml', '--commit', head, '--event', 'push', '--limit', '1', '--json', 'status,conclusion,url']) || '[]')[0],
  };
  const problems = releaseProblems(state);
  if (problems.length) { for (const p of problems) console.error(`x ${p}`); return 1; }
  let current = null;
  try { current = run('git', ['rev-parse', '--verify', '-q', `refs/tags/${RELEASE_TAG}^{commit}`]); } catch { /* first release */ }
  if (current === head) { console.log(`${RELEASE_TAG} is already at ${head.slice(0, 7)}; nothing to release.`); return 0; }
  const changes = current ? run('git', ['diff', '--stat', current, head, '--', ...RELEASED]) : 'first release';
  console.log(`Portfolio Kit ${KIT_VERSION}: ${RELEASE_TAG} ${current ? `${current.slice(0, 7)} → ` : ''}${head.slice(0, 7)}\n${changes || 'The command, skill and workflow are unchanged; only the tag moves.'}`);
  if (!push) { console.log('\nDry run. Rerun with --push to move the tag.'); return 0; }
  run('git', ['tag', '--force', '--annotate', RELEASE_TAG, '--message', `Portfolio Kit ${KIT_VERSION}`, head]);
  run('git', ['push', '--force', 'origin', `refs/tags/${RELEASE_TAG}`]);
  run('gh', ['workflow', 'run', 'deploy.yml', '--ref', 'main']);
  console.log(`\nMoved ${RELEASE_TAG} to ${head.slice(0, 7)} and started a deploy so /kit/${RELEASE_TAG.slice(4)}/ follows it. If GitHub holds the run, approve it under Actions.`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, err => { console.error(err.stderr?.toString() || err.message); process.exitCode = 1; });
}
