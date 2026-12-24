#!/usr/bin/env node
// Owner command (PLAN D-10, kit/SPECIFICATION.md FR-15): adopts Portfolio Kit in a published project with one
// pull request to its repository. It carries the portfolio's current record (the draft in
// catalog/projects/<id>/) with its pictures, the three skill copies, the check workflow and, where the
// project's site lacks them, a favicon and share image (src/refresh/upstream-prs.mjs layout rules). The
// released kit checks the result in a clone of the project before anything is pushed.
//   node kit/owner/adopt.mjs <id> [--contract <url|dir>] [--no-assets]   prepares and checks .work/adopt/<id>/
//   node kit/owner/adopt.mjs <id> --open [--force]                        also pushes branch portfolio-kit/adopt,
//                                                                         opens the pull request and closes the
//                                                                         project's stale metadata pull request
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CALLER_WORKFLOW, SCHEMA_URL, SKILL_DIRS, SKILL_NAME, exitCode, formatReport } from '../portfolio-kit.mjs';
import { kitRelease } from '../../src/build/kit-contract.mjs';

export const BRANCH = 'portfolio-kit/adopt';
const STALE_BRANCH = 'portfolio/metadata';
// The trailer tells the kit that these commits keep the record current and are not new work on the project.
const TRAILERS = 'Portfolio-Kit: metadata\nCo-authored-by: copilot-swe-agent[bot] <198982749+Copilot@users.noreply.github.com>';

/**
 * The record, its pictures, the skill copies and the check workflow, as [path, bytes] pairs. Pictures kept
 * with the draft move to .portfolio/<image id>.<ext>; nothing else in the record changes, so a published
 * film stays current (a picture's path is not a film input).
 */
export function adoptionFiles({ draft, draftDir, release, template }) {
  const record = { $schema: SCHEMA_URL, ...structuredClone(draft) };
  const pictures = [];
  for (const image of record.images || []) {
    if (!/^\.portfolio\/[^/\\]+$/.test(image.src || '') || !existsSync(join(draftDir, image.src))) continue;
    const target = `.portfolio/${image.id}${extname(image.src).toLowerCase()}`;
    pictures.push([target, readFileSync(join(draftDir, image.src))]);
    image.src = target;
  }
  return {
    record,
    files: [
      ['portfolio.json', Buffer.from(`${JSON.stringify(record, null, 2)}\n`)],
      ...pictures,
      ...SKILL_DIRS.map(dir => [`${dir}/${SKILL_NAME}/SKILL.md`, release.skill]),
      [CALLER_WORKFLOW, template],
    ],
  };
}

const sh = (cmd, args, options = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options }).trim();
const node = (args, options = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', ...options });

function write(root, files) {
  for (const [path, bytes] of files) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), bytes); }
}

function commit(repoDir, files, subject, body) {
  sh('git', ['-C', repoDir, 'add', '--', ...files.map(f => f[0])]);
  sh('git', ['-C', repoDir, 'commit', '-q', '-m', subject, '-m', body, '-m', TRAILERS]);
}

const siteAssets = sitePart => [sitePart.assets.some(a => a[0] === 'favicon.svg') && 'favicon', sitePart.assets.some(a => a[0] === 'og-image.png') && 'share preview'].filter(Boolean).join(' and ');

function pullRequestBody({ p, site, pictures, sitePart, report, film }) {
  const lines = [
    `This keeps this project's [portfolio](${site}p/${p.id}/) record here, with [Portfolio Kit](https://github.com/yorkerhodes3/portfolio/tree/main/kit#readme), so it stays current as the project changes.`,
    '', '**What it adds**',
    `- \`portfolio.json\`: the record the portfolio publishes today, unchanged except that its pictures now live in this repository${pictures.length ? ` (${pictures.map(f => `\`${f}\``).join(', ')})` : ''}.`,
    '- The `portfolio-record` skill in `.github/skills/`, `.claude/skills/` and `.agents/skills/`, so GitHub Copilot, Claude Code and OpenAI Codex know how to keep the record right.',
    `- \`${CALLER_WORKFLOW}\`: the portfolio's own check on pull requests that touch these files (read-only, no secrets).`,
  ];
  if (sitePart.files.length && !sitePart.note) lines.push(`- A ${siteAssets(sitePart)} for the project's site, with its \`<head>\` tags (${sitePart.files.map(f => `\`${f[0]}\``).join(', ')}).`);
  else if (sitePart.files.length) lines.push(`- A generated ${siteAssets(sitePart)} in \`.portfolio/\`. ${sitePart.note}`);
  lines.push('', '**Check** (the released kit, on this branch):', '```text', report, '```', '',
    `**After merging,** the portfolio's next refresh reads this \`portfolio.json\` instead of its own copy${film?.published ? `; the published reel and epic ${film.changes.length ? `will be re-rendered (changed: ${film.changes.join(', ')})` : 'stay current'}` : ''}. These commits carry \`Portfolio-Kit: metadata\`, so they do not count as new work on the project.`);
  return lines.join('\n');
}

async function main(argv) {
  const flags = new Set(argv.filter(a => a.startsWith('--')));
  const contractAt = argv.indexOf('--contract');
  const contract = contractAt >= 0 ? argv[contractAt + 1] : null;
  const id = argv.find((a, i) => !a.startsWith('--') && !(contractAt >= 0 && i === contractAt + 1));
  if (!id) { console.error('Usage: node kit/owner/adopt.mjs <id> [--contract <url|dir>] [--no-assets] [--open [--force]]'); return 2; }
  const snapshot = JSON.parse(readFileSync('catalog/snapshot.json', 'utf8'));
  const site = JSON.parse(readFileSync('config/site.json', 'utf8')).siteUrl;
  const p = snapshot.projects.find(x => x.id === id);
  if (!p) { console.error(`"${id}" is not a published project.`); return 1; }
  if (p.sourceVisibility === 'private' || p.source !== 'draft') { console.error(`${id} is ${p.source === 'draft' ? 'private' : `published from a ${p.source}`}; only public projects published from a draft adopt the kit.`); return 1; }
  const draftDir = join('catalog/projects', id);
  const work = resolve('.work/adopt', id), repoDir = join(work, 'repo');
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  sh('gh', ['repo', 'clone', p.repo, repoDir, '--', '--filter=blob:none', '-q']);
  const base = sh('git', ['-C', repoDir, 'branch', '--show-current']);
  const open = JSON.parse(sh('gh', ['pr', 'list', '-R', p.repo, '--head', BRANCH, '--state', 'open', '--json', 'number,url']));
  if (open.length && !flags.has('--force')) { console.error(`An adoption pull request is already open: ${open[0].url}. Rerun with --force to replace its branch.`); return 1; }
  if (existsSync(join(repoDir, 'portfolio.json'))) { console.error(`${p.repo} already has a portfolio.json, but the portfolio publishes its own draft; reconcile them by hand.`); return 1; }
  sh('git', ['-C', repoDir, 'switch', '-q', '-c', BRANCH]);

  const release = kitRelease();
  const { files } = adoptionFiles({ draft: JSON.parse(readFileSync(join(draftDir, 'portfolio.json'), 'utf8')), draftDir, release, template: readFileSync('kit/templates/portfolio.yml') });
  write(repoDir, files);
  commit(repoDir, files, 'Adopt Portfolio Kit', `Adds this project's portfolio record (portfolio.json and its pictures in .portfolio/), the portfolio-record agent skill for GitHub Copilot, Claude Code and OpenAI Codex, and a check that runs on pull requests touching them. The record is the one ${site}p/${id}/ publishes today.`);

  let sitePart = { files: [], assets: [], note: null };
  if (!flags.has('--no-assets')) {
    for (const args of [['src/refresh/gather-context.mjs', p.repo], ['src/build/project-assets.mjs', id]]) {
      const r = node(args, { stdio: 'inherit' });
      if (r.status !== 0) { console.error(`${args[0]} failed; nothing was pushed. Rerun with --no-assets to adopt without site assets.`); return 1; }
    }
    const { sitePlan } = await import('../../src/refresh/upstream-prs.mjs');
    sitePart = await sitePlan(p, JSON.parse(readFileSync(join('.work/upstream', id, 'needs.json'), 'utf8')));
    if (sitePart.files.length) {
      write(repoDir, sitePart.files);
      commit(repoDir, sitePart.files, `Add a ${siteAssets(sitePart)} for the project site`, `Generated by the portfolio from this project's record, so links to the site show the project.${sitePart.note ? ` ${sitePart.note}` : ''}`);
    }
  }

  // The released kit checks the branch exactly as the project's workflow will.
  const kit = join(work, 'portfolio-kit.mjs');
  writeFileSync(kit, release.command);
  const checked = node([kit, 'check', '--json', '--repo', p.repo, ...(contract ? ['--contract', /^https?:\/\//i.test(contract) ? contract : resolve(contract)] : [])], { cwd: repoDir });
  let report;
  try { report = JSON.parse(checked.stdout); } catch { console.error(`The check could not run:\n${checked.stdout}${checked.stderr}`); return 1; }
  const text = formatReport(report);
  writeFileSync(join(work, 'check.txt'), `${text}\n`);
  const pictures = files.map(f => f[0]).filter(f => f.startsWith('.portfolio/'));
  writeFileSync(join(work, 'plan.json'), `${JSON.stringify({ id, repo: p.repo, branch: BRANCH, base, release: { ref: release.ref, commit: release.commit }, files: [...files, ...sitePart.files].map(f => f[0]), siteNote: sitePart.note, verdict: report.verdict, film: report.portfolio?.film || null }, null, 2)}\n`);
  console.log(text);
  if (exitCode(report) !== 0) { console.error(`\nThe adoption of ${id} does not pass the check, so nothing was pushed. The branch is in ${repoDir}.`); return 1; }
  if (!flags.has('--open')) { console.log(`\nPrepared ${BRANCH} in ${repoDir} (${files.length + sitePart.files.length} files). Rerun with --open to push it and open the pull request.`); return 0; }

  // A fresh clone has no credential helper of its own; push with the same gh login that cloned it.
  sh('git', ['-C', repoDir, '-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', 'push', '-q', ...(flags.has('--force') ? ['--force'] : []), '-u', 'origin', BRANCH]);
  const bodyFile = join(work, 'pull-request.md');
  writeFileSync(bodyFile, pullRequestBody({ p, site, pictures, sitePart, report: text, film: report.portfolio?.film }));
  const url = open[0]?.url || sh('gh', ['pr', 'create', '-R', p.repo, '--base', base, '--head', BRANCH, '--title', 'Adopt Portfolio Kit: keep the portfolio record here', '--body-file', bodyFile]);
  if (open[0]) sh('gh', ['pr', 'edit', open[0].url, '--body-file', bodyFile]);
  for (const stale of JSON.parse(sh('gh', ['pr', 'list', '-R', p.repo, '--head', STALE_BRANCH, '--state', 'open', '--json', 'number,url']))) {
    sh('gh', ['pr', 'close', stale.url, '--comment', `Replaced by ${url}, which adopts Portfolio Kit: the same record kept up to date here, its agent skill, and a check on pull requests.`]);
    console.log(`Closed the stale pull request ${stale.url}.`);
  }
  console.log(`Adoption pull request: ${url}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, err => { console.error(err.stderr?.toString() || err.stack || err.message); process.exitCode = 1; });
}
