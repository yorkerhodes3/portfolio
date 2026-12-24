# BACKLOG: Portfolio Kit

> **Purpose of this document:** the living, ordered list of work, traceable to the [specification](./SPECIFICATION.md) and ordered by the [plan](./PLAN.md).
> **Rule:** the top of `Now` is always the next thing to pick up.

| Field | Value |
| --- | --- |
| Last groomed | 2026-12-24 |
| Current milestone | M2 (in review) → M3 |
| Kit version | **v0.4** (next release `0.4.0`) |

---

## How to read this file

- **ID:** `K-nnn`, never reused. The `K` prefix keeps these apart from the portfolio's own `T-nnn` items in the root [BACKLOG](../BACKLOG.md).
- **Ref:** the spec requirement, story or plan decision the item serves.
- **Size:** `S` (under 1 h), `M` (a few hours), `L` (a day or more; split it).
- **Status:** `todo`, `doing`, `blocked`, `review` or `done`.

---

## 🔥 Now: M2 presentation is caught early (in review)

| ID | Task | Ref | Size | Status | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| K-020 | `title-metrics.json`: glyph advances and kerning pairs of Bebas Neue at 30 px with the site's letter spacing, measured in Chrome (plan D-06, amended). | FR-07, D-06 | M | review | Every measured character within 0.1 px and every published, example and seeded near-limit title within 1 px of real cards; the one-line verdict matches the browser. |
| K-021 | Title-fit rule: at most 334 px. | FR-07 | S | review | The specification's measured examples pass and fail as listed. |
| K-022 | Acronym and hype-word rules. | FR-07 | S | review | "Evacuation Inform Index (EII)" fails until its summary contains EII; a hype word fails. |
| K-023 | The refresh records each picture's source SHA-256 in the snapshot. | FR-08, D-08 | M | review | 159 of 168 published pictures fingerprinted; the three bridge projects whose pictures live in their repositories get theirs on the next online refresh. |
| K-024 | `projects.json` carries the film inputs of filmed projects and the curated placements. | FR-08, FR-09, D-08 | S | review | 52 filmed projects published with their film inputs. |
| K-025 | Film-staleness warning naming the changed inputs. | FR-08 | M | review | For 12 filmed projects, each named change agrees with the real film receipt, and changes outside the film report none. |
| K-026 | Filters, default-order position, and a warning when `contribution.date` is older than the latest commit by a person. | FR-09 | M | review | The kit's order equals the site's for shuffled inputs; bots and AI agents are ignored. |

## ⏭️ Next: M3 an agent can do it alone

| ID | Task | Ref | Size | Notes |
| --- | --- | --- | --- | --- |
| K-030 | Write `SKILL.md` (triggers, field, picture and presentation rules, credits, evidence ladder, what projects may not decide, commands, worked example). | FR-02 | M | Grounded in DRAFTING.md and STYLE-GUIDE.md |
| K-031 | `skill` command: three byte-identical copies plus a freshness warning in `check`. | FR-03 | M | `.github/skills`, `.claude/skills`, `.agents/skills` |
| K-032 | `init` command. | FR-04 | M | Never overwrites a record |
| K-033 | Fresh-agent dry runs: Copilot CLI (agent), Claude Code and Codex (Yorke). | FR-02, R-03 | M | |

## 🧊 Later: later milestones and out of scope for now

| ID | Task | Ref | Why not now |
| --- | --- | --- | --- |
| K-040 | Reusable workflow plus the 12-line caller template; `release.mjs` moves `kit-v0`. | FR-11, D-05, M4 | M4 |
| K-041 | `adopt.mjs`: adoption PR with the record, pictures, skills, workflow and missing share assets. | FR-15, D-10, M4 | M4 |
| K-042 | Pilot 1: sovereign-agent-trust-mesh adoption PR; close stale #2. | M4 | M4 |
| K-050 | Refresh report table: source, verdict, skill copy, superseded drafts. | FR-12, M5 | M5 |
| K-051 | Role recompute with agent commits counted in yorkerhodes3 repositories; cached by commit SHA. | FR-13, D-11, M5 | M5 |
| K-052 | `overrides.json` and `correct.mjs`. | FR-14, D-12, M5 | M5 |
| K-060 | Pilots 2 and 3: neocloud-supply-os (close #2), agentic-ontology (close #6). | M6 | M6 |
| K-061 | Complete `kit/README.md` (adoption in 10 steps or fewer); release `0.4.0`. | DoD, M6 | M6 |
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

---

## 🐞 Bugs

| ID | Symptom | Steps to reproduce | Severity | Status |
| --- | --- | --- | --- | --- |
| — | None yet | | | |

## ❓ Questions for the reviewer

| ID | Question | Asked | Answered |
| --- | --- | --- | --- |
| Q-01 | Please run `node kit/portfolio-kit.mjs check kit/test/fixtures/record.json` once in Windows PowerShell and confirm it prints a report (K-013). It should fail only because the example's three pictures are not in the repository. | 2026-12-24 | |
| Q-02 | The 1,600 px long-side rule (FR-06) is stricter than the portfolio's mirror, which only limits width. Turnstone's `capture-mat` (1440×2037) would need resizing when it adopts the kit; nothing changes for published pages. | 2026-12-24 | |
| Q-03 | A project's reel and epic are withheld whenever any film input changes, and `contribution.date` is one of them, although no film shows the date. So the update the check recommends (K-026) holds back the film until it is re-rendered, with no visible difference. Should the date stop counting as a film input? That would mean re-binding the 52 existing films once. | 2026-12-24 | |
| Q-04 | Four published titles fail the new acronym rule: Ethical AI Proxy (AI), GBV Patterns, Neocloud Supply OS and VANGO. The refresh will only report them (M5). Neocloud is a pilot: at adoption its summary will need "OS", for example "operating system (OS)". Fix the other three now, or at adoption? | 2026-12-24 | |

---

## Grooming checklist (run this weekly)

- [ ] Everything in `Now` is sized `S` or `M` and has acceptance criteria
- [ ] Every item in `Now` traces to a spec requirement, or has been justified
- [ ] Finished work moved to `Done` with its PR number
- [ ] Blocked items have a named person and a date
- [ ] New ideas from the week are in `Later`, not silently in `Now`
- [ ] The top item in `Now` is genuinely the most valuable next thing
