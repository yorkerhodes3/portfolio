// Shared by the owner commands that open pull requests in a project's repository (adopt.mjs, correct.mjs):
// a clone with the owner's gh login, commits marked as portfolio metadata, and the released kit's check.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { formatReport } from '../portfolio-kit.mjs';
import { kitRelease } from '../../src/build/kit-contract.mjs';

// The trailer tells the kit that these commits keep the record current and are not new work on the project.
export const TRAILERS = 'Portfolio-Kit: metadata\nCo-authored-by: copilot-swe-agent[bot] <198982749+Copilot@users.noreply.github.com>';
// A fresh clone has no credential helper of its own; Git uses the same gh login that cloned it.
const GH_CREDENTIALS = ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential'];

export const sh = (cmd, args, options = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options }).trim();
export const node = (args, options = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', ...options });

/** Clones a project without file history contents; returns its default branch. */
export function cloneProject(repo, dir) {
  sh('gh', ['repo', 'clone', repo, dir, '--', '--filter=blob:none', '-q']);
  return sh('git', ['-C', dir, 'branch', '--show-current']);
}

export function write(root, files) {
  for (const [path, bytes] of files) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), bytes); }
}

export function commit(repoDir, files, subject, body) {
  sh('git', ['-C', repoDir, 'add', '--', ...files.map(f => f[0])]);
  sh('git', ['-C', repoDir, 'commit', '-q', '-m', subject, '-m', body, '-m', TRAILERS]);
}

export function pushBranch(repoDir, branch, { force = false } = {}) {
  sh('git', ['-C', repoDir, ...GH_CREDENTIALS, 'push', '-q', ...(force ? ['--force'] : []), '-u', 'origin', branch]);
}

export const openPullRequests = (repo, branch) => JSON.parse(sh('gh', ['pr', 'list', '-R', repo, '--head', branch, '--state', 'open', '--json', 'number,url']));

/** Runs the released kit's check in a clone, exactly as the project's workflow will; `contract` may be a URL or a folder. */
export function checkWithRelease(repoDir, repo, { contract, work }) {
  const kit = join(work, 'portfolio-kit.mjs');
  writeFileSync(kit, kitRelease().command);
  const checked = node([kit, 'check', '--json', '--repo', repo, ...(contract ? ['--contract', /^https?:\/\//i.test(contract) ? contract : resolve(contract)] : [])], { cwd: repoDir });
  let report;
  try { report = JSON.parse(checked.stdout); } catch { throw new Error(`The check could not run:\n${checked.stdout}${checked.stderr}`); }
  return { report, text: formatReport(report) };
}

/** Reads `<id> [--contract <url|dir>] [--flag ...]` in any order. */
export function parseArgs(argv, usage) {
  const flags = new Set(argv.filter(a => a.startsWith('--')));
  const at = name => argv.indexOf(name);
  const values = {};
  for (const name of ['--contract', '--reason']) if (at(name) >= 0) values[name.slice(2)] = argv[at(name) + 1];
  const taken = new Set(['--contract', '--reason'].map(at).filter(i => i >= 0).map(i => i + 1));
  const id = argv.find((a, i) => !a.startsWith('--') && !taken.has(i));
  if (!id) throw Object.assign(new Error(usage), { usage: true });
  return { id, flags, ...values };
}
