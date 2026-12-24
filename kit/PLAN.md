# PLAN: Portfolio Kit

> **Purpose of this document:** decide *how* and *in what order* the specification gets built.
> **Input:** the approved [SPECIFICATION.md](./SPECIFICATION.md).
> **Companion:** [BACKLOG.md](./BACKLOG.md) holds the task list; this plan holds the architecture, milestones, sequence and risks.

| Field | Value |
| --- | --- |
| Status | `Approved` (owner, 2026-12-20: “Approve”) |
| Spec version | v0.4 (approved with changes, 2026-12-20) |
| Kit version | **v0.4** (first release `0.4.0`) |
| Author | Yorke E. Rhodes III (drafting assistance: GitHub Copilot) |
| Reviewer(s) | Yorke E. Rhodes III |
| Last updated | 2026-12-20 |

---

## 1. Approach in one paragraph

Publish the rules first, then build one small file that applies them, then prove it on one real project before widening. The schema and tag list already exist and are already enforced. M0 publishes them at stable URLs, and M1 makes a dependency-free check that gives the same verdicts as the portfolio's own validator, so the riskiest assumption (one rule set, no drift) is tested first. Presentation rules, the skill and the pull-request workflow follow. Sovereign Agent Trust Mesh is the first pilot, because its stale November pull request shows the very title problem the kit prevents. The refresh integration and the remaining pilots close the release. Nothing is published without the existing refresh pull request.

## 2. Technical decisions

| # | Decision | Chosen option | Why | Alternatives rejected |
| --- | --- | --- | --- | --- |
| D-01 | Home | `kit/` in this repository; contract served by this site (spec Q1) | Schema, vocabulary and renderer change together | Separate repository; the startup guide |
| D-02 | Check command form | One ES-module file, `portfolio-kit.mjs`: a CLI when run, a library when imported. Node 20+, standard library only. | Runs anywhere with Node, no `npm install`; the portfolio can import the same rules | npm package (release overhead); a binary (platform builds) |
| D-03 | Rule sharing | The portfolio's [validate.mjs](../src/lib/validate.mjs) keeps Ajv for the schema and imports the semantic rules from `portfolio-kit.mjs`. The kit validates the schema with its own small validator for the keywords the schema uses. | One source for semantic rules; Ajv stays the reference | Ajv in projects (dependency); two hand-maintained rule sets (drift) |
| D-04 | Drift guard | A test runs both validators over all published records and the fixtures, and asserts identical verdicts. A second test fails if the schema gains a keyword the kit validator does not support. | Tests the riskiest assumption in CI on every change | Manual review |
| D-05 | Versions (spec OQ-02) | A moving `kit-v0` tag. The reusable workflow and the published check code come from the tag; the data (schema, tags, projects, title metrics) is always live from `main`. Breaking changes go to `kit-v1`. | Projects change only when the owner releases, but new tags work at once | `@main` (every merge hits every project immediately) |
| D-06 | Card fit (spec OQ-01, option A) | Title width measured from Bebas Neue glyph advances and kerning pairs at 30 px with the site's letter spacing; limit **334 px** (1280 px window and wider). *Amended in M2:* `kit/owner/title-metrics.mjs` measures the self-hosted font in Chrome and the table is committed as `kit/title-metrics.json`, rather than regenerated on every build. Tests fail if the font changes or any character or title drifts from real cards by more than 1 px. | Exact enough to match the browser without shipping a font engine; a committed table keeps the published contract stable and the build free of a browser | Character limit (inaccurate); a font parser in projects (weight); measuring at build time (contract changes with every Chrome update) |
| D-07 | Picture checks | Read dimensions and animation from file headers (PNG, JPEG, GIF, WebP) and hash content with `node:crypto` | No native image library in projects | Sharp (native dependency) |
| D-08 | Film-staleness check | `projects.json` publishes, per filmed project, the fields its film evidence covers (title, summary, narrative, credits, evidence, picture text) and each picture's source SHA-256. The refresh starts recording source hashes. | Matches the actual film receipt rule, not just title and summary | Warning on every filmed project; title-only comparison |
| D-09 | Skill distribution (spec Q2, OQ-03) | One source, `kit/skill/portfolio-record/SKILL.md`, copied byte-for-byte to `.github/skills/`, `.claude/skills/` and `.agents/skills/` in each project | One standard file read by GitHub Copilot, Claude Code and OpenAI Codex | Separate copies per agent |
| D-10 | Adoption vehicle | An owner command, `kit/owner/adopt.mjs <id>`, opens one pull request per project. It carries the current record, pictures, the three skill copies, the 12-line workflow caller and, where missing, a favicon and share image (existing [upstream-prs.mjs](../src/refresh/upstream-prs.mjs) layout rules). | Reuses verified code; one review per project | Separate PRs per part |
| D-11 | Role recompute (spec Q3, OQ-04) | Count commit authors as [roles.mjs](../src/refresh/roles.mjs) does. In yorkerhodes3 repositories, commits by AI coding agents (Copilot, Claude, Codex) count as Yorke's; other bots stay excluded. Counts are cached by the latest commit SHA. | Agents work under Yorke's direction in his own repositories; caching keeps API calls low | Ignoring agents (under-counts Yorke's own work) |
| D-12 | Corrections (spec Q4) | `catalog/overrides.json`, applied by the refresh only while its correction PR is open; `kit/owner/correct.mjs <id>` opens that PR | Portfolio is right immediately; the fix lives in the project | Permanent overrides |
| D-13 | Testing | `node:test`, in `test/kit.test.mjs` with fixtures under `kit/test/fixtures/`. It runs in the existing deploy workflow, so a failing kit test blocks publication. | Uses the existing CI gate | A separate workflow |

## 3. Architecture

```text
 this repository (yorkerhodes3/portfolio)                       a project repository
 ┌───────────────────────────────────────────┐                ┌───────────────────────────────────┐
 │ catalog/schema, catalog/tags.json,        │  build         │ portfolio.json, .portfolio/*.webp │
 │ catalog/snapshot.json ───────────────────────────▶ site /kit/ (data, live from main)          │
 │ kit/portfolio-kit.mjs, kit/skill/  ──tag kit-v0──▶ site /kit/v0/ (code, from tag)             │
 │ .github/workflows/portfolio-record.yml ◀── uses: …@kit-v0 ─── .github/workflows/portfolio.yml │
 │ src/lib/validate.mjs ── imports rules ──▶ │                │ .github|.claude|.agents/skills/   │
 │ refresh: source, verdict, skill copy,     │ ◀── reads ──── │   portfolio-record/SKILL.md       │
 │   role flag, overrides                    │                └───────────────────────────────────┘
 │ kit/owner/adopt.mjs, correct.mjs ── open pull requests ──▶ (owner review and merge)          │
 └───────────────────────────────────────────┘
```

| Component | Responsibility | Notes |
| --- | --- | --- |
| Contract publisher (build step) | Writes `/kit/kit.json`, `tags.json`, `projects.json`, `title-metrics.json`, `portfolio.schema.json`; copies the schema to its `$id` URL; writes `/kit/v0/` from the `kit-v0` tag | The deploy checkout fetches tags |
| `portfolio-kit.mjs` | `check`, `init`, `skill`, `version`; exports the rule functions | Single file, standard library only |
| Skill (`SKILL.md`) | Rules and triggers for agents | Agent Skills standard; `name: portfolio-record` |
| Reusable workflow | Checks out the project; runs the check from `kit-v0`; writes the job summary | `on: workflow_call`, read-only permissions |
| Refresh additions | Report table, role recompute, overrides, picture source hashes | Existing [refresh.mjs](../src/refresh/refresh.mjs) |
| Owner commands | `adopt`, `correct`, `release` | Run in this repository with the owner's `gh` login |

## 4. Repository layout

```text
kit/
├─ CONCEPT-IDEA.md  SPECIFICATION.md  PLAN.md  BACKLOG.md
├─ README.md                      adopting the kit in a project, in 10 steps or fewer
├─ portfolio-kit.mjs              the check command and shared rules
├─ skill/portfolio-record/SKILL.md
├─ templates/portfolio.yml        the 12-line workflow a project adds
├─ owner/adopt.mjs  correct.mjs  release.mjs
└─ test/fixtures/                 valid and invalid records, pictures
.github/workflows/portfolio-record.yml   reusable workflow (workflow_call)
catalog/overrides.json                   temporary corrections (empty to start)
test/kit.test.mjs
```

## 5. Milestones

| # | Milestone | Demonstrable outcome | Covers | Target date |
| --- | --- | --- | --- | --- |
| M0 | Contract on the live site | `…/portfolio/kit/kit.json`, `tags.json` and the schema at its `$id` URL open in a browser and show v0.4.0 | FR-01 (data part) | 2026-12-22 |
| M1 | Check gives the portfolio's verdict | Run in a clone of a pilot, the check prints a report and exit code; the verdict-equality test passes in CI over 56 records and the fixtures | US-03; FR-05, FR-06, FR-10 | 2026-12-29 |
| M2 | Presentation is caught early | The spec's measured titles pass and fail as listed; a filmed pilot's title edit warns; filters and sort position are reported | US-05, US-10; FR-07, FR-08, FR-09 | 2027-01-04 |
| M3 | An agent can do it alone | `skill` writes three identical copies; `init` drafts a record. A fresh agent session in a pilot clone produces a passing record using only the skill. | US-01, US-02, US-09; FR-02, FR-03, FR-04 | 2027-01-08 |
| M4 | First pilot pull request | `kit-v0` tagged. Sovereign Agent Trust Mesh has an adoption PR with a green check (record, skills, workflow, share assets); a deliberately wrapping title turns it red; stale PR #2 is closed. | US-04, US-12; FR-11, FR-15 | 2027-01-13 |
| M5 | Refresh knows the kit | The refresh report shows source, verdict and skill copy per project, a role-review list, and an override round trip on a fixture | US-06, US-07, US-08; FR-12, FR-13, FR-14 | 2027-01-20 |
| M6 | v0.4.0 released | All three pilots merged and published from their own records; `kit/README.md` and the version visible; a startup-guide pull request adds the portfolio-ready step; definition of done met | All `Must`; US-11, FR-16; DoD | 2027-01-27 |
| M7 | Rollout to yorkerhodes3 | At least 12 records published with source `upstream` (spec success signal) | Concept §5 | 2027-01-31 |

## 6. Sequence and dependencies

```text
M0 ──> M1 ──> M2 ──> M3 ──> M4 ──> M6 ──> M7
                      └────> M5 ──┘
```

- M1 needs M0: the check reads the published contract.
- M2 needs M1 (report format) and the picture source hashes from the refresh (D-08).
- M4 needs M3: the adoption PR carries the skill and `init` output.
- M5 can run alongside M4; M6 needs both.
- **Owner actions:** approving each agent-triggered deploy run (every milestone), merging pilot PRs (M4–M6), and authorizing the agent for Ethical-Tech-CoLab (by 2027-01-20) for the startup-guide step (FR-16).

## 7. Environments and deployment

| Environment | URL | Deployed from | Who can deploy |
| --- | --- | --- | --- |
| Local (portfolio) | `npm run build && npm run preview` → http://localhost:4173/kit/ | working copy | anyone |
| Local (project) | `node portfolio-kit.mjs check` in the project folder | the downloaded file | anyone |
| Contract data | https://yorkerhodes3.github.io/portfolio/kit/ | `main`, via the existing deploy workflow | Yorke (merge plus run approval) |
| Check code | https://yorkerhodes3.github.io/portfolio/kit/v0/ and `…@kit-v0` | the `kit-v0` tag | Yorke (`kit/owner/release.mjs`) |

**Release steps:** merge to `main` and let its build-and-deploy run (which runs every test) pass; run `node kit/owner/release.mjs --push`. It refuses unless that run passed, moves `kit-v0`, pushes the tag and starts a deploy; approve that run so `/kit/v0/` follows the tag. *Amended in M4:* the published skill also comes from the tag, because it describes the released command; the contract data stays live from `main`.

## 8. Quality bar

- **Definition of ready:** a backlog item names its spec requirement and has acceptance criteria.
- **Definition of done (per item):** acceptance criteria demonstrated; tests added where behaviour is new; `npm test`, `npm run build` and `npm run check:pdf` pass; merged; visible on the live site where applicable.
- **Testing:** automated for rules, verdict equality, title metrics against real browser layout, picture headers and workflow behaviour on fixtures. Manual for the fresh-agent dry runs (Copilot CLI by the agent; Claude Code and Codex by Yorke) and the pilot PRs.
- **Review:** every change goes through a pull request, which the agent merges at Yorke's instruction; documents are reviewed against the startup guide's checklist.

## 9. Risks

| # | Risk | Likelihood | Impact | Mitigation | Trigger to act |
| --- | --- | --- | --- | --- | --- |
| R-01 | Kit validator and Ajv disagree | M | H | Verdict-equality and supported-keyword tests (D-04) | Any test failure, or a schema edit |
| R-02 | Title metrics disagree with the browser (kerning, rounding) | M | M | Test every published title against real layout, ±1 px | A difference over 1 px |
| R-03 | An agent harness ignores the skill | M | H | Fresh-session dry run per harness in M3 | A dry run produces no record or a failing one |
| R-04 | Pilot PRs wait to be merged (concept assumption 🔴) | L | H | Pilots are Yorke's own repositories | A PR open more than 7 days |
| R-05 | Deploy approvals slow every milestone | H | M | Batch changes per milestone; one push per milestone | More than 2 approvals per milestone |
| R-06 | Pages caching serves an old contract for up to 10 minutes | M | L | The check prints the contract's publish date; release notes say to wait 10 minutes | A report with an older contract date than expected |
| R-07 | Commit-history calls hit API limits | L | M | Cache counts by latest commit SHA (D-11) | Rate-limit errors in the refresh |
| R-08 | Scope creep (preview, CoLab rollout, 52 drafts) | H | M | Anything new goes to the backlog's Later section | A new idea arrives mid-milestone |

**Riskiest assumption and when it is tested:** one rule set with no drift (concept 🔴 2). It is tested first, in M1, by the verdict-equality test.

## 10. Rough effort and schedule

Hours are agent work plus Yorke's review time, multiplied by 1.5.

| Milestone | Estimated effort | Calendar |
| --- | --- | --- |
| M0 | 3 h | 21–22 Dec |
| M1 | 9 h | 23–29 Dec |
| M2 | 9 h | 30 Dec–4 Jan |
| M3 | 8 h | 5–8 Jan |
| M4 | 9 h | 9–13 Jan |
| M5 | 12 h | 9–20 Jan (parallel to M4) |
| M6 | 6 h | 21–27 Jan |
| M7 | 6 h | 28–31 Jan |

## 11. What we will do if we run out of time

1. Cut the preview page (FR-17, already *Could*).
2. Defer the startup-guide step (FR-16) until CoLab access is authorized.
3. Report filters only, without sort position (FR-09).
4. Replace `correct.mjs` with a documented manual step: edit `overrides.json` and open the PR by hand (FR-14 behaviour kept).
5. Ship v0.4.0 with two pilots if the third PR is not merged; it follows in M7.

Never cut: verdict equality, the title and acronym rules, the skill in three folders, the pull-request check, the role flag.

---

## Decisions recorded from the specification review

| Question | Decision (owner, 2026-12-20) |
| --- | --- |
| OQ-01 Card width | Option A: one line at 1280 px and wider (334 px title box); no current titles change |
| OQ-02 Version | A moving `kit-v0` tag; projects change only when the owner releases |
| OQ-03 Agents | One skill for GitHub Copilot, Claude Code and OpenAI Codex |
| OQ-04 Agent commits | Count toward Yorke's role in yorkerhodes3 repositories |
| OQ-05 Stale PRs | The nine non-pilot November PRs were closed on 2026-12-20 with a note; each project gets a fresh adoption PR. The three pilot PRs close as their replacements open. |

---

## Reviewer sign-off

- [x] Every milestone ends in something demonstrable
- [x] Every `Must` story from the spec appears in at least one milestone
- [x] Technical decisions include reasons, not just choices
- [x] Dependencies and blockers are identified with dates
- [x] Risks have mitigations that are actually actionable
- [x] The schedule is plausible for the stated hours per week
- [x] The "run out of time" cut list exists

**Verdict:** `Approved`

**Reviewer notes:**

> Approved 2026-12-20 by Yorke E. Rhodes III. Work starts with K-004.
