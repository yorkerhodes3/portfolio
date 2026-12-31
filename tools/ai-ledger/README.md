# AI ledger

Builds the portfolio's [AI ledger page](https://yorkerhodes3.github.io/portfolio/ai-ledger/): lines of code and prose that AI models wrote at Yorke's direction since 1 January 2026, what landed in Git, what it cost at list price, and what the method cannot see.

It extends [Usage Calc](https://github.com/Ethical-Tech-CoLab/usage-calc)'s approach (measured beats estimated, list price is not a bill, a missing machine is a floor, not a zero) from *cost* to *lines by model*.

## Three lenses, never added together

| Lens | Source | Measured or inferred |
| --- | --- | --- |
| **Written** | Each assistant's edit telemetry: Copilot CLI `linesAdded`/`linesRemoved` per edit, create and patch call (with the issuing model, including sub-agents); VS Code Copilot Chat edit arguments (created content, replaced strings, patch hunks); Claude Code and Codex transcripts when present | Measured, per machine |
| **Landed** | Every 2026 commit on every branch of the yorkerhodes3 and Ethical-Tech-CoLab repositories, de-duplicated by commit, authored by one of Yorke's identities or by an AI agent under his direction | Measured from GitHub |
| **Attributed** | Landed code and docs assigned to a model by `Co-authored-by` trailer, by agent author, or by joining the commit to the same repository's telemetry in the previous `joinWindowDays`. A trailer that names only "Claude" takes the model with the most output in Claude Code's statistics cache (`~/.claude/stats-cache.json`, which outlives the transcripts) over the same days (basis *Claude statistics*) | Inferred |

Data files, generated output, lockfiles and vendored code are counted but never attributed to a model. Students' and collaborators' commits are excluded even when their trailers name a model.

## Run it

```powershell
# 1. On EVERY machine you code on (Python 3.8+, standard library only):
python tools/ai-ledger/ai_ledger_export.py --out .work/ai-ledger/exports
#    Add --scan-root D:\work for repositories outside C:\Dev, ~/Dev, ~/src, ~/source/repos ...
#    Copy each machine's ai-ledger-export-<machine>-<date>.json into .work/ai-ledger/exports/ here.

# 2. Commit history from GitHub (resumable; cached in .work/ai-ledger/github/):
python tools/ai-ledger/collect_github.py yorkerhodes3 yorkerhodes3 Ethical-Tech-CoLab
python tools/ai-ledger/collect_github.py yorhodes_microsoft yorhodes_microsoft   # Microsoft ledger only
#    It also saves GitHub's Copilot billing reports for those accounts (needs the `user` scope:
#    gh auth refresh -h github.com -s user). Refresh only those with --billing-only.

# 3. Merge, classify and publish the aggregates, then build the site:
python tools/ai-ledger/build_ledger.py
npm run build
```

Sessions are de-duplicated by ID across machines, so re-running an export or copying one twice is harmless. The exporter on another machine needs only this one file; it does not need the repository:

```powershell
curl.exe -O https://raw.githubusercontent.com/yorkerhodes3/portfolio/main/tools/ai-ledger/ai_ledger_export.py
python ai_ledger_export.py
```

Run it **on that machine itself**. A Copilot cloud agent or Codespace asked to run it exports only its own fresh sandbox (no history), not the machine you work on. Move the file back by OneDrive, a USB stick or any private channel, never by committing it: exports name private repositories and local folders, so `.work/` stays Git-ignored in this public repository.

### Receipts from a machine you can't export

A [Usage Calc](https://github.com/Ethical-Tech-CoLab/usage-calc) receipt is a fallback for a machine where the exporter can't run (or whose logs are gone). Copy it into `.work/ai-ledger/receipts/`; it can be a project receipt (`usage-data.json`, schema `copilot-usage/1`) or a per-session `usage-calc export` file (`usage-calc-contribution` or the older `mbd-usage-contribution`). The builder adds that session's requests and list price by model and uses its model mix to attribute the same repository's landed lines on those days (basis *receipt join*). A receipt records no lines, so it never adds to *written*. Sessions already present in an export are skipped, and project receipts already merged across machines (`fleet` set) are refused, so nothing is counted twice. The Manhattan Bridge noise study's committed receipt was the first; its main session ran on the second machine, so now that machine's export is merged the receipt is skipped as measured.

## What stays private

Everything under `.work/ai-ledger/` is Git-ignored: machine exports, receipts, the GitHub cache, `microsoft-ledger.json`/`microsoft-ledger.md` and `review.md` (the names behind every aggregated row). Only `catalog/ai-ledger.json` is published, and `build_ledger.py` refuses to write it if any private repository, local folder or Microsoft-ledger name would appear in it. A repository is named only if it is public and not withdrawn in [catalog/dispositions.json](../../catalog/dispositions.json), or is an approved case study; repositories in [catalog/exclusions.json](../../catalog/exclusions.json) are never named. Exports contain counts only: no prompts, responses, file paths or commit messages. Only model totals and daily counts are read from receipts, never their turn labels. Identity emails appear in [config/ai-ledger.json](../../config/ai-ledger.json) only as SHA-256 prefixes.

## Configuration

[config/ai-ledger.json](../../config/ai-ledger.json): the window start, Yorke's logins and hashed commit emails, the owners that make up each ledger, Microsoft-origin repositories and mirrors (`ledgers.microsoft.repos`), the telemetry join window and the number of machines expected (`expectedMachines`, which drives the "1 of 2 machines" note until every export is merged).

## Counting rules worth knowing

- **Squash merges:** a branch commit whose pull request was squash- or rebase-merged into the default branch is dropped; the merged commit carries its lines and inherits the agent if an agent wrote the branch.
- **Web uploads:** files added with GitHub's *Add files via upload* were written elsewhere, so their lines count as data and are never attributed to a model.
- **Unmerged branches:** pushed commits that never reached the default branch are counted and reported separately.
- **Machine fingerprints don't work here:** commit identities are configured per repository and shared between machines, so the builder does not guess a commit's machine from its author email.

## Known gaps and how to close them

| Gap | Status | Next step |
| --- | --- | --- |
| A second machine | Merged | Both known machines are exported and merged, and the published receipts are skipped as already measured. Copilot-trailed commits with no telemetry are what remains; re-export every machine before each rebuild. |
| Account-wide requests by model | Billed usage | The `user` scope is granted and `collect_github.py` saves GitHub's premium-request and AI-credit reports, but they are empty for yorkerhodes3 and Ethical-Tech-CoLab: the Copilot licence is managed through another organization. Only that organization's owners or billing managers (enterprise reports also need `manage_billing:enterprise`) can export a per-user report, which counts requests, not lines. |
| Claude Code transcripts | Deleted after 30 days | Raise `cleanupPeriodDays` in `~/.claude/settings.json`. The statistics cache survives and names the model behind bare "Claude" trailers, but records no repository or lines. |
| Copilot cloud agent and remote sessions | Model unknown | Commits are counted; their logs are prose summaries without the model or diffs. |
| Cloud-agent session count | Needs an OAuth login | `gh agent-task list -L 1000 --json id,createdAt,pullRequestNumber,repository,state > .work/ai-ledger/aux/agent-tasks.json` refreshes it. Without that file the builder carries the last published counts forward and the page shows the date they were counted to. |
| Inline completions, files written by shell scripts, web-chat paste | Not measurable | Treat *written* as a floor; *landed* still counts the lines. |
