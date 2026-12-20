# BACKLOG: Portfolio Kit

> **Purpose of this document:** the living, ordered list of work, traceable to the [specification](./SPECIFICATION.md) and ordered by the [plan](./PLAN.md).
> **Rule:** the top of `Now` is always the next thing to pick up.

| Field | Value |
| --- | --- |
| Last groomed | 2026-12-20 |
| Current milestone | M0 → M1 |
| Kit version | **v0.4** (next release `0.4.0`) |

---

## How to read this file

- **ID:** `K-nnn`, never reused. The `K` prefix keeps these apart from the portfolio's own `T-nnn` items in the root [BACKLOG](../BACKLOG.md).
- **Ref:** the spec requirement, story or plan decision the item serves.
- **Size:** `S` (under 1 h), `M` (a few hours), `L` (a day or more; split it).
- **Status:** `todo`, `doing`, `blocked`, `review` or `done`.

---

## 🔥 Now: M0 contract on the live site, then M1 check gives the portfolio's verdict

| ID | Task | Ref | Size | Status | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| K-004 | Build step publishes the contract data under `dist/kit/`: `kit.json` (version `0.4.0`, `schemaVersion` 1, publish date, files with SHA-256, reference layout of 1280 px and 334 px), `tags.json`, `portfolio.schema.json` and `projects.json` (id, repo, title, summary, kind, tags, role group, contribution date, film flag). | FR-01, D-05 | M | review | After `npm run build`, every file in `kit.json` exists and its SHA-256 matches; `projects.json` lists the 56 published projects in the site's default order. |
| K-005 | Serve the schema at its declared `$id` URL. | FR-01 | S | review | `dist/schema/portfolio.schema.json` is byte-identical to `catalog/schema/portfolio.schema.json` (test). |
| K-006 | `kit/README.md` stub: what the kit is, the version v0.4.0, the contract URLs. | FR-01, DoD | S | review | The README links each contract URL and states the version. |
| K-007 | Publish M0 and verify on the live site. | M0 | S | todo | `/portfolio/kit/kit.json`, `/portfolio/kit/tags.json` and `/portfolio/schema/portfolio.schema.json` load in the browser and show `0.4.0`. |
| K-008 | Kit schema validator for the keywords the schema uses (`type`, `required`, `additionalProperties`, `properties`, `items`, length, item and count limits, `pattern`, `enum`, `const`, `uniqueItems`, `format` date and URI, `$ref`), plus a guard test. | FR-05, D-03, D-04 | M | todo | The guard test fails when a copy of the schema gains an unsupported keyword, and passes on the real schema. |
| K-009 | Move the semantic rules (vocabulary, distinct images, default image, cutoff, private-source) into `kit/portfolio-kit.mjs`; [validate.mjs](../src/lib/validate.mjs) imports them. | FR-05, D-03 | M | todo | Existing tests pass unchanged; `npm run validate` output is identical on all 62 records. |
| K-010 | Verdict-equality test: kit and portfolio validators over the 56 published records and at least 12 invalid fixtures, one per rule. | FR-05, D-04 | M | todo | Identical verdicts and messages on every record and fixture; the test runs in the deploy workflow. |
| K-011 | Picture checks from file headers: missing file, duplicate content, unsupported format, long side over 1,600 px (error), file over 250 KB (warning), animation detected. | FR-06, D-07 | M | todo | One fixture per case produces the matching error or warning. |
| K-012 | `check` command: readable report, `--json`, exit codes `0`, `1` and `2`; fetches the contract with a 7-day cache and says when it uses the cache. | FR-10 | M | todo | Each exit code demonstrated; with the network off, a fresh cache is used with a notice and an empty cache exits `2`. |
| K-013 | Zero-dependency proof: run the kit file from a temporary folder with no `node_modules`. | NFR Weight | S | todo | The test passes on Linux CI; Yorke confirms one run on Windows PowerShell. |
| K-014 | M1 demo: check a clone of sovereign-agent-trust-mesh, with its current draft copied in as `portfolio.json`. | M1 | S | todo | The report and exit code are shown in the review PR description. |

## ⏭️ Next: M2 presentation is caught early

| ID | Task | Ref | Size | Notes |
| --- | --- | --- | --- | --- |
| K-020 | Generate `title-metrics.json` (glyph advances and kerning pairs, Bebas Neue 30 px, site letter spacing) in Chrome at build time. | FR-07, D-06 | M | Test every published title against real card layout, within 1 px |
| K-021 | Title-fit rule: at most 334 px. | FR-07 | S | The spec's measured examples are the fixtures |
| K-022 | Acronym rule (title acronyms must appear in the summary) and hype-word rule (DRAFTING.md list). | FR-07 | S | |
| K-023 | The refresh records each picture's source SHA-256 in the snapshot. | FR-08, D-08 | M | Needed before K-024 |
| K-024 | `projects.json` carries the film-evidence fields for filmed projects. | FR-08, D-08 | S | |
| K-025 | Film-staleness warning that names the changed fields. | FR-08 | M | Demo on a filmed pilot |
| K-026 | Report filters and default sort position; warn when `contribution.date` is older than the latest human commit. | FR-09 | M | Position must equal the site's order (test) |

## 🧊 Later: later milestones and out of scope for now

| ID | Task | Ref | Why not now |
| --- | --- | --- | --- |
| K-030 | Write `SKILL.md` (triggers, field, picture and presentation rules, credits, evidence ladder, what projects may not decide, commands, worked example). | FR-02, M3 | After the rules it describes exist (M1–M2) |
| K-031 | `skill` command: three byte-identical copies plus a freshness warning in `check`. | FR-03, M3 | M3 |
| K-032 | `init` command. | FR-04, M3 | M3 |
| K-033 | Fresh-agent dry runs: Copilot CLI (agent), Claude Code and Codex (Yorke). | FR-02, R-03, M3 | M3 |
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

---

## 🐞 Bugs

| ID | Symptom | Steps to reproduce | Severity | Status |
| --- | --- | --- | --- | --- |
| — | None yet | | | |

## ❓ Questions for the reviewer

| ID | Question | Asked | Answered |
| --- | --- | --- | --- |
| — | None open | | |

---

## Grooming checklist (run this weekly)

- [ ] Everything in `Now` is sized `S` or `M` and has acceptance criteria
- [ ] Every item in `Now` traces to a spec requirement, or has been justified
- [ ] Finished work moved to `Done` with its PR number
- [ ] Blocked items have a named person and a date
- [ ] New ideas from the week are in `Later`, not silently in `Now`
- [ ] The top item in `Now` is genuinely the most valuable next thing
