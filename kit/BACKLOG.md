# BACKLOG: Portfolio Kit

> **Purpose of this document:** the living, ordered list of work, traceable to the [specification](./SPECIFICATION.md) and ordered by the [plan](./PLAN.md).
> **Rule:** the top of `Now` is always the next thing to pick up.

| Field | Value |
| --- | --- |
| Last groomed | 2026-12-24 |
| Current milestone | M4 (pilot run approval) and M5 (in review) |
| Kit version | **v0.4** (next release `0.4.0`) |

---

## How to read this file

- **ID:** `K-nnn`, never reused. The `K` prefix keeps these apart from the portfolio's own `T-nnn` items in the root [BACKLOG](../BACKLOG.md).
- **Ref:** the spec requirement, story or plan decision the item serves.
- **Size:** `S` (under 1 h), `M` (a few hours), `L` (a day or more; split it).
- **Status:** `todo`, `doing`, `blocked`, `review` or `done`.

---

## 🔥 Now: M4 first pilot pull request, M5 the refresh knows the kit

| ID | Task | Ref | Size | Status | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| K-042 | Pilot 1: sovereign-agent-trust-mesh adoption PR; close stale #2. | M4 | M | review | yorkerhodes3/sovereign-agent-trust-mesh#3 opened by `adopt.mjs --open`, which closed #2. The released kit passed it locally (1 warning, film unchanged); its Portfolio record run and the red demo in draft yorkerhodes3/sovereign-agent-trust-mesh#4 await run approval. |
| K-050 | Refresh report table: source, check, skill copy, superseded draft; the kit's presentation rules reported, never blocking. | FR-12 | M | review | A fixture shows `upstream`/`override`, `pass`, `current` (a CRLF copy too), `missing` and `superseded`. The real pilots follow once yorkerhodes3/sovereign-agent-trust-mesh#3 merges. |
| K-051 | Role recompute with agent commits counted in yorkerhodes3 repositories; cached by the default branch's latest commit in `catalog/checks.json`. | FR-13, D-11 | M | review | A record saying `built` whose history yields `advisor-prof` is published as `built` and listed under Role to review with the counts; an unchanged branch is not reread. A GitHub error only adds a warning. |
| K-052 | `catalog/overrides.json` and `kit/owner/correct.mjs`. | FR-14, D-12 | M | review | On a fixture: applied while the pull request is open, dropped once merged, flagged once closed unmerged. Overrides on draft-published projects are ignored and reported. |
| K-036 | Fresh-agent dry runs in Claude Code and Codex. | FR-02, R-03 | S | todo (Yorke, Q-05) | Each harness picks up the skill and reaches a passing `check`. |

## ⏭️ Next: M6 v0.4.0 released

| ID | Task | Ref | Size | Notes |
| --- | --- | --- | --- | --- |
| K-060 | Pilots 2 and 3: neocloud-supply-os (close #2), agentic-ontology (close #6). | M6 | M |  |
| K-061 | Complete `kit/README.md` (adoption in 10 steps or fewer); release `0.4.0`. | DoD, M6 | M |  |

## 🧊 Later: later milestones and out of scope for now

| ID | Task | Ref | Why not now |
| --- | --- | --- | --- |
| K-070 | Roll out to the remaining yorkerhodes3 projects (at least 12 published from their own records). | Concept §5, M7 | M7 |
| K-080 | Preview page. | FR-17 | *Could*; first to cut |
| K-081 | Roll out to Ethical-Tech-CoLab projects. | Concept | After v0.4.0 and CoLab access |
| K-082 | Adopt the remaining existing drafts. | Spec non-goal 3 | Separate track after v0.4.0 |

## ⛔ Blocked

| ID | Task | Blocked by | Since | Who can unblock |
| --- | --- | --- | --- | --- |
| K-062 | Startup-guide pull request adding the optional portfolio-ready step. | Agent access to Ethical-Tech-CoLab (spec Q5) | 2026-12-20 | Yorke, by 2027-01-20 |

## ✅ Done

| ID | Task | Ref | Completed | PR |
| --- | --- | --- | --- | --- |
| K-001 | Concept approved | CONCEPT-IDEA | 2026-12-20 | #4 |
| K-002 | Specification approved with changes | SPECIFICATION | 2026-12-20 | #5 |
| K-003 | The nine non-pilot November metadata PRs closed with a note | OQ-05 | 2026-12-20 | bare-metal-jacket#7, crowddeck#1, ethical-ai-field-guide#1, nyu-violet-lab-preview#1, pageturn-book#1, quest-payments#23, race-condition-mod#44, teardown-3D#2, webpage-note#3 |
| K-004 | Build step publishes the contract data under `dist/kit/` | FR-01, D-05 | 2026-12-20 | #7 |
| K-005 | Schema served at its declared `$id` URL | FR-01 | 2026-12-20 | #7 |
| K-006 | `kit/README.md` stub with the contract URLs and version | FR-01, DoD | 2026-12-20 | #7 |
| K-007 | M0 verified on the live site: `kit.json` shows 0.4.0, every file matches its digest, the schema resolves at its `$id` | M0 | 2026-12-24 | #7 |
| K-008 | Kit schema validator with an unsupported-keyword guard | FR-05, D-03, D-04 | 2026-12-24 | #9 |
| K-009 | Portfolio rules moved into the kit; `validate.mjs` imports them | FR-05, D-03 | 2026-12-24 | #9 |
| K-010 | Verdict equality on 62 drafts, 37 invalid variants and 3,000 seeded random variants | FR-05, D-04 | 2026-12-24 | #9 |
| K-011 | Picture checks from file headers | FR-06, D-07 | 2026-12-24 | #9 |
| K-012 | `check` command with exit codes 0, 1 and 2 and a 7-day cache | FR-10 | 2026-12-24 | #9 |
| K-013 | Zero-dependency proof (Linux CI; Windows run pending Q-01) | NFR Weight | 2026-12-24 | #9 |
| K-014 | M1 demo on a clone of sovereign-agent-trust-mesh: PASS with one size warning | M1 | 2026-12-24 | #9 |
| K-020 | `title-metrics.json`: glyph advances and kerning pairs of Bebas Neue at 30 px with the site's letter spacing, measured in Chrome (plan D-06, amended) | FR-07, D-06 | 2026-12-24 | #10 |
| K-021 | Title-fit rule: at most 334 px | FR-07 | 2026-12-24 | #10 |
| K-022 | Acronym and hype-word rules | FR-07 | 2026-12-24 | #10 |
| K-023 | The refresh records each picture's source SHA-256 in the snapshot | FR-08, D-08 | 2026-12-24 | #10 |
| K-024 | `projects.json` carries the film inputs of filmed projects and the curated placements | FR-08, FR-09, D-08 | 2026-12-24 | #10 |
| K-025 | Film-staleness warning naming the changed inputs | FR-08 | 2026-12-24 | #10 |
| K-026 | Filters, default-order position, and a warning when `contribution.date` is older than the latest commit by a person | FR-09 | 2026-12-24 | #10 |
| K-027 | Owner-accepted acronyms (AI, OS, GBV, VANGO) in `config/kit.json`, published in the manifest and accepted by the acronym rule | FR-07, Q-04 | 2026-12-24 | #11 |
| K-030 | Write `SKILL.md`: triggers, field, picture and presentation rules, credits, evidence ladder, what projects may not decide, commands, worked example | FR-02 | 2026-12-24 | #11 |
| K-031 | `skill` command: three byte-identical copies plus a freshness warning in `check` | FR-03 | 2026-12-24 | #11 |
| K-032 | `init` command | FR-04 | 2026-12-24 | #11 |
| K-033 | Fresh-agent dry run with Copilot: `concert-crowd-sim` from `init` to PASS using only the skill; its critique folded into the skill | FR-02, R-03 | 2026-12-24 | #11 |
| K-034 | The site serves the skill in the contract and the command at `/kit/v0/portfolio-kit.mjs`, with its SHA-256 in `kit.json` | FR-01, D-05 | 2026-12-24 | #11 |
| K-035 | M3 verified on the live site: `kit.json` lists the accepted acronyms, the skill and the command, and both served files match their digests | M3 | 2026-12-24 | #11 |
| K-040 | Reusable workflow plus the 11-line caller template; `release.mjs` moves `kit-v0`, and `/kit/v0/` and the published skill are then built from the tag | FR-11, D-05 | 2026-12-24 | #13 |
| K-041 | `adopt.mjs`: adoption PR with the record, pictures, skills, workflow and missing share assets | FR-15, D-10 | 2026-12-24 | #13 |
| K-043 | The latest-work date ignores merges, record-only commits and commits marked `Portfolio-Kit: metadata`, so an adoption or a share image does not count as new work | FR-09, Q-03 | 2026-12-24 | #13 |
| K-044 | In GitHub Actions, `check` annotates `portfolio.json` with each error and warning and writes the report to the job summary | FR-11 | 2026-12-24 | #13 |
| K-046 | First release: `kit-v0` at 972dfa7; the live `kit.json` names the tag and commit, and the served command matches its digest | D-05 | 2026-12-24 | #13 |
| K-045 | `adopt.mjs --open` pushes with the `gh` login that cloned the project (found on the first real adoption) | FR-15 | 2026-12-24 | #14 |

---

## 🐞 Bugs

| ID | Symptom | Steps to reproduce | Severity | Status |
| --- | --- | --- | --- | --- |
| — | None yet | | | |

## ❓ Questions for the reviewer

| ID | Question | Asked | Answered |
| --- | --- | --- | --- |
| Q-01 | Please run `node kit/portfolio-kit.mjs check kit/test/fixtures/record.json` once in Windows PowerShell and confirm it prints a report (K-013). It should fail only because the example's three pictures are not in the repository. | 2026-12-24 | |
| Q-02 | The 1,600 px long-side rule (FR-06) is stricter than the portfolio's mirror, which only limits width. Turnstone's `capture-mat` (1440×2037) would need resizing when it adopts the kit; nothing changes for published pages. | 2026-12-24 | Noted; resize at adoption. |
| Q-03 | A project's reel and epic are withheld whenever any film input changes, and `contribution.date` is one of them, although no film shows the date. So the update the check recommends (K-026) holds back the film until it is re-rendered, with no visible difference. Should the date stop counting as a film input? That would mean re-binding the 52 existing films once. | 2026-12-24 | 2026-12-24: do not re-bind them at once. The date stays a film input, and each project's films are re-rendered when it adopts the kit (K-041). |
| Q-04 | Four published titles fail the new acronym rule: Ethical AI Proxy (AI), GBV Patterns, Neocloud Supply OS and VANGO. The refresh will only report them (M5). Neocloud is a pilot: at adoption its summary will need "OS", for example "operating system (OS)". Fix the other three now, or at adoption? | 2026-12-24 | 2026-12-24: all four are accepted exceptions (K-027), so no summary changes. |
| Q-05 | Please open a clone of a project without a record, for example `concert-crowd-sim`, in Claude Code and in Codex after installing the skill (`node portfolio-kit.mjs skill`), and ask: "Add this project to my portfolio." Does each pick up the skill and reach a passing `check` (K-033)? | 2026-12-24 | |
| Q-06 | The dry run showed that "the README reports tests" made any project with unit tests look like an `evaluated-result`. The skill now says that passing unit tests or CI alone are `working-demo`, and that `evaluated-result` needs an evaluation of the project's claims with outcomes. Is that the line you want? | 2026-12-24 | 2026-12-24: yes, as long as it is documented. It is in the skill and in [DRAFTING.md](../docs/DRAFTING.md). Published records keep their level until their project adopts the kit (K-041). |

---

## Grooming checklist (run this weekly)

- [ ] Everything in `Now` is sized `S` or `M` and has acceptance criteria
- [ ] Every item in `Now` traces to a spec requirement, or has been justified
- [ ] Finished work moved to `Done` with its PR number
- [ ] Blocked items have a named person and a date
- [ ] New ideas from the week are in `Later`, not silently in `Now`
- [ ] The top item in `Now` is genuinely the most valuable next thing
