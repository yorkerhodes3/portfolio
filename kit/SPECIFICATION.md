# SPECIFICATION: Portfolio Kit

> **Purpose of this document:** define *what the kit does* precisely enough that two different people (or two different AI agents) would build roughly the same thing.
> **Input:** the approved [CONCEPT-IDEA.md](./CONCEPT-IDEA.md).
> **Output:** the source of truth for `PLAN.md` and `BACKLOG.md`.
> **Rule:** behaviour, data and rules, not implementation details that are not yet decided.

| Field | Value |
| --- | --- |
| Status | `Approved with changes` (owner, 2026-12-20: “Approve the PR from here if possible.”) |
| Concept doc | [CONCEPT-IDEA.md](./CONCEPT-IDEA.md) (approved 2026-12-20) |
| Author | Yorke E. Rhodes III (drafting assistance: GitHub Copilot) |
| Reviewer(s) | Yorke E. Rhodes III |
| Version | **v0.4** |
| Last updated | 2026-12-20 |

---

## 1. Summary

Portfolio Kit lets each project write and check its own `portfolio.json` and `.portfolio/` pictures from its first commit, so it appears in Yorke's portfolio on the next refresh without a separate drafting pass. A project carries a skill for AI agents and runs one check command, locally or on every pull request. The command enforces exactly what the portfolio enforces, plus the presentation rules learned in December. Curation and publication stay with the portfolio: ordering, featured projects, films, withdrawals and the refresh pull request that approves everything.

## 2. Goals and non-goals

**Goals (v0.4 must achieve):**

1. An agent in any public yorkerhodes3 or Ethical-Tech-CoLab repository can produce a passing record using only the skill and the check command, without opening this repository.
2. The check gives the same verdict as the portfolio's refresh on every record, because both use one published schema, vocabulary and rule set.
3. Presentation problems that caused December's rework (titles that wrap, undefined acronyms, edits that withhold a film) are caught before merge.
4. The owner stays in control: role disagreements are flagged, corrections flow back to projects as pull requests, and nothing publishes without the refresh pull request.
5. The three pilots (agentic-ontology, neocloud-supply-os, sovereign-agent-trust-mesh) are published from their own records, replacing their stale November pull requests.

**Non-goals (explicitly not in v0.4):**

1. Moving curation into projects (ordering, featured projects, film commissions, showcase lineups, dispositions).
2. Changing the record format: `schemaVersion` stays `1`.
3. Converting the other 52 existing drafts; that adoption is a later track using the same tools.
4. Private repositories, or reading private code or runtime. Private-source case studies stay curated in this repository.
5. Hosts other than GitHub; an npm package; any hosted service.

## 3. Users and permissions

| Role | Can do | Cannot do |
| --- | --- | --- |
| Visitor | Read the published contract and skill at the portfolio's `/kit/` URLs | Change anything |
| Project agent (GitHub Copilot, Claude Code or OpenAI Codex in a project repository) | Create and update `portfolio.json`, `.portfolio/` pictures and the skill copy; run the check; open a pull request in that project | Publish; change ordering, films, dispositions or the vocabulary; merge |
| Project maintainer (Yorke, a student team or a collaborator) | Review and merge record pull requests in their repository | Publish to the portfolio; approve their own claims of Yorke's role |
| Portfolio owner (Yorke) | Release kit versions; change the vocabulary; approve the refresh pull request; open correction pull requests and temporary overrides; resolve role flags | — |

## 4. User stories

| ID | Story | Priority |
| --- | --- | --- |
| US-01 | As a **project agent**, I want instructions on when and how to write the record and pictures, so that the project is portfolio-ready from the start. | Must |
| US-02 | As a **project agent**, I want to draft the record's facts from the repository, so that I do not retype or guess them. | Must |
| US-03 | As a **project agent or maintainer**, I want one command that checks the record against exactly what the portfolio enforces, so that problems are fixed before merge. | Must |
| US-04 | As a **maintainer without a local setup** (for example, a student), I want the check to run on every pull request, so that I can rely on it without installing anything. | Must |
| US-05 | As a **project agent**, I want to be told when the title will wrap on its card, an acronym is undefined, or a change will withhold a commissioned film, so that presentation is right the first time. | Must |
| US-06 | As the **portfolio owner**, I want each project's record status, source and skill version in the refresh report, so that I can see what is adopted and what is out of date. | Must |
| US-07 | As the **portfolio owner**, I want my role recomputed from commit history and disagreements flagged, so that no record overstates or understates my part. | Must |
| US-08 | As the **portfolio owner**, I want to send a correction to a project as a pull request, with a temporary override while it is open, so that the portfolio is right while the project merges. | Must |
| US-09 | As the **portfolio owner**, I want each project's skill copy checked against the published version, so that guidance does not silently age. | Must |
| US-10 | As a **project agent**, I want the check to report the project's filters and sort position, so that I can see where it will appear. | Should |
| US-11 | As a **project author using the startup guide**, I want a portfolio-ready step after the plan is approved, so that the record starts with the project. | Should |
| US-12 | As the **portfolio owner**, I want a favicon and share image proposed to projects that lack them, so that links to each project look right. | Should |
| US-13 | As a **project agent**, I want to preview the card and project page from a local record, so that I can see the result before merging. | Could |

## 5. Functional requirements

| ID | Requirement | Story | Acceptance criteria |
| --- | --- | --- | --- |
| FR-01 | The portfolio build shall publish the kit contract at `<site>/kit/`: `kit.json` (manifest), `portfolio.schema.json`, `tags.json`, `projects.json`, `title-metrics.json`, the skill and the check command. The schema shall also be served at its declared `$id` URL. | US-03, US-09 | After a build, every manifest URL resolves and is byte-identical to its source in this repository; `https://yorkerhodes3.github.io/portfolio/schema/portfolio.schema.json` resolves. |
| FR-02 | The skill shall tell an agent **when** to act: when the plan is approved, at each milestone, before a release, on a rename, and when a demo or evidence level changes. It shall tell the agent **how**: field rules from DRAFTING.md, claim and credit rules from STYLE-GUIDE.md, picture rules, presentation rules, and the evidence ladder. It shall also state what the project may **not** decide (ordering, films, publication). | US-01 | Every DRAFTING.md field rule and every row of the concept's appendix maps to a section of the skill. In a fresh agent session on a pilot repository, the agent produces a passing record using only the skill and the check. |
| FR-03 | `portfolio-kit skill` shall install or update one skill, `portfolio-record`, in the folder each agent reads: `.github/skills/` (GitHub Copilot), `.claude/skills/` (Claude Code) and `.agents/skills/` (OpenAI Codex). All three copies are byte-identical [Agent Skills](https://agentskills.io/specification) `SKILL.md` files with a header carrying the kit version and source URL. | US-09 | Installing writes all three copies of the published version. Editing or deleting any copy, then running `check`, warns and names the copy and the published version. Rerunning `skill` restores all three. |
| FR-04 | `portfolio-kit init` shall create `portfolio.json` from repository facts: `id` from the repository name, `repo`, the title from the README's first heading (else the repository name), `contribution.date` from the latest human commit, credits from Git authors other than Yorke's identities, `links.source`, and `evidence.level: design`. Narrative and pictures are left as marked placeholders. It shall never overwrite an existing record. | US-02 | In a repository without a record, `init` creates one, and `check` then fails only on the placeholders. A second `init` refuses and changes nothing. |
| FR-05 | `portfolio-kit check` shall validate the record against the published schema and vocabulary, and apply the same additional rules as the portfolio's validator (distinct images, default among them, cutoff date, private-source rules). | US-03 | A test in this repository runs both the check and the refresh validator over all 56 published records and a fixture set of invalid records; their verdicts and messages agree on every one. |
| FR-06 | The check shall verify pictures: each `src` exists (repository-relative path) or is an `https` URL; the three images are distinct by content; formats are WebP, PNG, JPEG or GIF; and the long side is at most 1,600 px (a warning above 250 KB). | US-03 | Fixtures with a missing file, a duplicate picture, an unsupported format or an oversized picture each produce the matching error or warning. |
| FR-07 | The check shall fail when the title does not fit on one card line at the reference layout (see §8). It shall also fail when an acronym in the title does not appear in the summary, or when the summary contains a listed hype word. | US-05 | Measured at the reference layout (334 px): “3D Agentic Evacuation Simulation” (350 px), “DTSF - Digital Twin Systems Framework” (410 px) and “Sovereign Agent Trust Mesh (SATM)” (369 px) fail; “Agentic Evacuation Simulation” (319 px) and “Digital Twin Systems Factory” (307 px) pass. “Evacuation Inform Index (EII)” fits (303 px) but fails until its summary contains `EII`. |
| FR-08 | When the project has a commissioned film and its title, summary or pictures differ from the published values, the check shall warn that its films will be withheld until re-rendered, naming the changed fields. | US-05 | On a pilot with a film, changing the title produces the warning; restoring it clears the warning. |
| FR-09 | The check shall report the project's filter labels (methods, domains, type), its role group and its default sort position among published projects, and warn when `contribution.date` is older than the latest human commit. | US-10 | A pilot's report lists its labels and a position consistent with the live site's default order. A backdated date produces the warning. |
| FR-10 | The check shall print a readable report, or JSON with `--json`, and exit `0` (pass, warnings allowed), `1` (errors) or `2` (could not check). Without network, it uses the last cached contract no older than 7 days and says so; otherwise it exits `2` and never reports a pass. | US-03 | Each exit code is demonstrated. Disconnecting the network uses the cache with a notice; an empty cache exits `2`. |
| FR-11 | A reusable workflow in this repository shall let a project run the check on pull requests touching `portfolio.json`, `.portfolio/` or the skill copy, by adding one workflow file of at most 12 lines. It needs no secrets, has read-only permissions, and writes the report to the job summary. | US-04 | On a pilot, a pull request with a wrapping title fails with the report in the summary; the fix passes. A fork pull request also runs. |
| FR-12 | The refresh report shall show, per project: record source (`upstream`, `draft` or `override`), check verdict, skill copy (`current`, `outdated` or `missing`), and whether a draft here has been superseded by the project's record. | US-06, US-09 | After the pilots merge, each shows `upstream`, `pass` and `current`, and its old draft is listed as superseded. |
| FR-13 | The refresh shall recompute Yorke's role from commit history (the existing rule in [roles.mjs](../src/refresh/roles.mjs), with agent commits in yorkerhodes3 repositories counted as his; see §8) and, when it disagrees with the record, publish the record as written and flag it for owner review with the commit counts. | US-07 | A fixture whose record says `built` while commit history yields `advisor-prof` is published as `built` and appears under “Role to review” with both values and the counts. |
| FR-14 | `portfolio-kit correct <id>` (run in this repository by the owner) shall open or update a pull request in the project with the corrected record. While that pull request is open, a matching entry in `catalog/overrides.json` replaces only the listed fields. Once it is merged the override is dropped; if it is closed unmerged the override stops applying and is flagged. | US-08 | The override shows on the site while the PR is open; after the merge the refresh shows source `upstream` with the fix and no override. After a close-without-merge, the report flags the expired override and the project's own text is published. |
| FR-15 | Favicons and share images shall be generated in this repository from the project's published record and proposed to the project in its own pull request, using the existing site-layout rules. | US-12 | A pilot without a share image receives a PR adding it and the `<head>` tags; one that already has assets receives none. |
| FR-16 | The project startup guide shall gain a short, optional “portfolio-ready” step after plan approval that links to the kit. | US-11 | A merged pull request in Ethical-Tech-CoLab/project-startup-guide; the step is marked optional and points to the published skill. |
| FR-17 | A preview page under `<site>/kit/preview/` shall render the card and project page from a record and pictures the user selects locally, using the site's styles, without uploading anything. | US-13 | Selecting a pilot's files shows the same card as the live site; network logs show no upload. |

## 6. Interfaces

The kit has no app screens; its interfaces are a command, a workflow, a skill and reports.

### 6.1 `portfolio-kit` command

- **Purpose:** draft, check and maintain a project's record from the project's own working tree.
- **Commands:** `init`, `check [--json]`, `skill`, `version`. Owner-only, run in this repository: `correct <id>`, `assets <id>`.
- **Report:** the kit version and contract date; errors (each with the field, the rule and a fix); warnings; then the consequences (filters, sort position, film status, source).
- **Empty state:** no `portfolio.json`, so the check exits `1` with “No record. Run `portfolio-kit init`.”
- **Error state:** the contract is unreachable and there is no fresh cache, so the check exits `2` with the URL tried. Otherwise each problem is reported with the field path and the rule it breaks.

### 6.2 Pull-request check

- **Purpose:** the same check on every relevant pull request, with no local setup.
- **Key elements:** a pass or fail status, with the full report in the job summary.
- **Empty state:** a pull request that touches none of the watched paths does not run.
- **Error state:** the contract is unreachable, so the job fails as “could not check” (exit `2`), never as a pass.

### 6.3 Skill (`portfolio-record`)

- **Purpose:** the rules an agent follows, readable by people too. One skill, written to the three folders GitHub Copilot, Claude Code and OpenAI Codex read.
- **Key elements:** when to act; field rules; picture rules; presentation rules; credits and roles; the evidence ladder; what the project may not decide; the commands; a worked example.
- **Outdated state:** the check warns and names the published version.

### 6.4 Refresh report additions

- **Key elements:** a table of source, verdict and skill copy per project; a “Role to review” list; active and expired overrides; drafts superseded by a project's own record.
- **Empty state:** with no kit-managed projects yet, the table says so instead of listing 56 drafts as problems.

## 7. Data model

### Entity: project record (`portfolio.json`)

Unchanged: [schema v1](../catalog/schema/portfolio.schema.json), with the vocabulary in [tags.json](../catalog/tags.json). The optional `$schema` property may point to the published schema URL.

### Entity: skill copy (`SKILL.md` in `.github/skills/portfolio-record/`, `.claude/skills/portfolio-record/` and `.agents/skills/portfolio-record/`)

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| name | string | yes | `portfolio-record`; matches the folder name, as the Agent Skills standard requires |
| description | string | yes | When an agent should load it |
| kitVersion | string | yes | For example `0.4.0`; compared with `kit.json` |
| source | URL | yes | The published skill URL |

### Entity: kit manifest (`kit.json`)

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| version | string | yes | Kit version, starting at `0.4.0` |
| schemaVersion | integer | yes | `1` |
| published | date | yes | The build date of the contract |
| files | map of name → URL and SHA-256 | yes | Schema, vocabulary, projects, title metrics, skill and check command |
| referenceLayout | object | yes | Viewport width, card title width in pixels, font and size (see §8) |

### Entity: published projects (`projects.json`)

Public facts only, derived from the approved snapshot, one entry per project.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| id, repo | string | yes | |
| title, summary | string | yes | As published |
| imageDigests | list of SHA-256 | yes | For the film-staleness warning |
| roleGroup, contributionDate | string | yes | For the sort position |
| hasFilm | boolean | yes | A commissioned project film is published |

The default order's curated placements ship with this list, so the position the check reports matches the site.

### Entity: title metrics (`title-metrics.json`)

Glyph advance widths of the card title font (Bebas Neue, uppercase, with the site's letter spacing), generated from the self-hosted font file at build time.

### Entity: override (`catalog/overrides.json`)

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| id | string | yes | Project ID |
| fields | object | yes | Only the record fields being corrected |
| pr | URL | yes | The correction pull request in the project |
| reason | string | yes | Neutral, public |
| since | date | yes | |

**Relationships:** an override belongs to one project and one open correction pull request. A project has at most one override.

**Retention / deletion:** an override is removed when its pull request merges and stops applying when it closes unmerged. Drafts superseded by a project's own record are kept for audit until the owner deletes them; they are no longer published.

## 8. Business rules and edge cases

- **Reference layout for card fit:** a 1280 px wide window, three cards per row, card title width 334 px, Bebas Neue 30 px, uppercase, with the site's letter spacing. A title fits when its measured width is at most 334 px. Narrower windows may wrap; that is responsive behaviour, not an error.
- **Presentation rules apply to projects, not to the refresh:** FR-07 failures block a project's pull request, but the refresh lists them as warnings and does not unpublish anything.
- **Acronym rule:** a token of two or more consecutive capital letters in the title must also appear in the summary, unless the owner lists it as an accepted acronym in `config/kit.json`, published in `kit.json` (Q-04: AI, OS, GBV and VANGO). Acronyms elsewhere are not checked in v0.4.
- **Both a project record and a draft here:** the project's record wins (today's refresh behaviour); the draft is reported as superseded.
- **Override and a later project change:** the override applies only to its listed fields while its pull request is open; all other fields come from the project.
- **Agent commits and role:** in repositories owned by yorkerhodes3, commits authored by AI agents count toward Yorke's role, because the agents work under his direction. Elsewhere, agent and bot commits stay excluded (today's rule). The disagreement flag shows the counts so the owner can judge; nothing is changed automatically.
- **Unknown tag:** the check fails and says the vocabulary is owner-controlled; adding a tag is a pull request to this repository.
- **Repository outside the scanned owners**, or created before the 2026 cutoff with no 2026 work: the check passes the record but warns that the portfolio will not list it.
- **Renamed or transferred repository:** `id` never changes; `repo` must match the new location or list the old one in `aliases`, as today. The refresh lets a record keep the published project of an alias only when that old name is no longer listed and either the draft here says so or GitHub redirects the old name to the new one, so an alias can never take another project's id.
- **Private repository:** the kit does not support it. The check refuses `sourceVisibility: private` and points to the case-study process.
- **Contract unavailable:** see FR-10. The workflow never reports a pass without a contract.
- **Limits:** three pictures; long side ≤ 1,600 px; a warning above 250 KB; summary 20–220 characters; title ≤ 80 characters and one card line.
- **Removed contributor:** credits are text in the record. Removing a person is an ordinary correction, through the project or a correction pull request.

## 9. Non-functional requirements

| Category | Requirement |
| --- | --- |
| Weight | The check is a single file that runs on Node 20 or later with no `npm install`, on Windows PowerShell, macOS and Linux. |
| Performance | A local check finishes in under 5 seconds after the contract is cached; the pull-request job in under 1 minute. |
| Consistency | The verdict-equality test (FR-05) runs in this repository's CI and blocks publication if it fails. |
| Versioning | Kit versions follow SemVer from `0.4.0`, and the version is visible in `kit.json`, the skill header and every report. Contract URLs are stable within `schemaVersion: 1`; a future schema change publishes both versions during a transition. |
| Privacy | The check reads only the project's working tree and the public contract, and uploads nothing. Records and reports contain no email addresses. |
| Security | No secrets; the workflow uses read-only permissions. Correction and asset pull requests are opened only by the owner's command. |
| Accessibility | The skill requires meaningful alt text and captions; the preview page (FR-17) meets the site's existing WCAG 2.1 AA checks. |
| Cost | Free tiers only: GitHub Actions and Pages for public repositories. |
| Availability | Best effort (static hosting); the check's 7-day cache covers short outages. |

## 10. External dependencies

| Service | Used for | Account needed | Cost | Fallback if unavailable |
| --- | --- | --- | --- | --- |
| GitHub Pages (this site) | Hosting the contract and skill | No (to read) | Free | 7-day cache; otherwise the check exits `2` |
| GitHub Actions | Pull-request check in projects | No extra | Free (public) | Run the check locally |
| GitHub API | Refresh, role recomputation, correction and asset pull requests | Yes. **Yorke will authorize the agent for Ethical-Tech-CoLab**; pilots are yorkerhodes3 only. | Free | The owner runs the commands with his own login |
| Node.js 20+ | Running the check locally | No | Free | Pull-request check only |

## 11. Definition of done (for v0.4)

- [ ] All `Must` stories implemented and demonstrated on the three pilots
- [ ] The pilots' stale November pull requests are closed and replaced; their records are merged, and the refresh shows source `upstream`
- [ ] Contract published at `<site>/kit/`; the schema resolves at its `$id`; the verdict-equality test passes in CI
- [ ] `kit/README.md` explains adopting the kit in a project in 10 steps or fewer, and the version (v0.4.x) is visible
- [ ] No secrets in this repository or in any pilot repository
- [ ] A fresh agent session on a pilot, given only the skill, produces a passing record

## 12. Decisions from the concept review

| Concept question | Decision (owner, 2026-12-20) |
| --- | --- |
| Q1 Home | This repository, in `kit/`, published with the site |
| Q2 Skill distribution | Copied into each project's `.github/skills/`; the check warns when the copy is out of date |
| Q3 Roles | Trust the record; the refresh recomputes the role and flags disagreements for review (FR-13) |
| Q4 Corrections | A pull request to the project; a temporary override only while it is open (FR-14) |
| Q5 CoLab access | Yorke will authorize the agent for Ethical-Tech-CoLab; Yorke or the student team merges |
| Q6 Assets | *Proposed:* generated in this repository and proposed to projects (FR-15), keeping projects light |
| Q7 Card fit | *Proposed:* measured with the title font's real metrics at the reference layout (§8) |
| OQ-03 Agents | One skill for GitHub Copilot, Claude Code and OpenAI Codex, copied to each one's folder (FR-03) |
| OQ-04 Agent commits | In yorkerhodes3 repositories, agent commits count toward Yorke's role (§8) |
| Pilots | agentic-ontology, neocloud-supply-os, sovereign-agent-trust-mesh |

## 13. Open questions carried forward

| ID | Question | Owner | Needed by |
| --- | --- | --- | --- |
| OQ-01 | Is the 1280 px, three-card layout the right reference for “one line”, or should a narrower window also hold? Two measured options are under review. | Yorke | PLAN |
| OQ-02 | Do projects call the workflow at `@main` (always current) or a moving `kit-v0` tag (stable until a release)? Impact explained for review. | Yorke | PLAN |
| OQ-05 | What happens to the other nine stale November pull requests? To be decided together, one by one. | Yorke | PLAN |

---

## Reviewer sign-off

- [x] Every `Must` story has at least one functional requirement
- [x] Every functional requirement has testable acceptance criteria
- [x] The data model covers everything the interfaces display
- [x] Empty states, error states, and edge cases are specified
- [x] Non-functional requirements are realistic for the time and budget available
- [x] Nothing here contradicts the approved `CONCEPT-IDEA.md`
- [x] Scope still fits the stated constraints; if not, say what gets cut

**Verdict:** `Approved with changes`

**Reviewer notes:**

> Approved 2026-12-20 by Yorke E. Rhodes III, with these changes: one skill for GitHub Copilot, Claude Code and OpenAI Codex (FR-03); agent commits in his own repositories count toward his role (§8). OQ-01, OQ-02 and OQ-05 are decided in the plan review.
