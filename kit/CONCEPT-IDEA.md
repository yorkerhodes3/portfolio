# CONCEPT-IDEA: Portfolio Kit

> **Purpose of this document:** capture *what* should exist and *why it matters* before deciding *how* to build it.
> **Written by:** Yorke E. Rhodes III with GitHub Copilot as drafting assistant, following the [project startup guide](https://github.com/Ethical-Tech-CoLab/project-startup-guide).
> **Reviewed by:** a human, before `SPECIFICATION.md` is drafted.

| Field | Value |
| --- | --- |
| Status | `Approved` (owner, 2026-12-20: “Approve the markdown as is; I've reviewed it carefully.”) |
| Version | **v0.4** |
| Author | Yorke E. Rhodes III (drafting assistance: GitHub Copilot) |
| Reviewer(s) | Yorke E. Rhodes III |
| Created | 2026-12-20 |
| Last updated | 2026-12-20 |

---

## 1. One-sentence pitch

> **Portfolio Kit** helps **the people and AI agents building Yorke's projects** keep **each project's portfolio record and presentation pictures correct from its first commit**, so **the project appears in the portfolio on the next refresh without a separate drafting and clean-up pass**.

## 2. The problem

Today a project enters the portfolio *after* it is built, and the portfolio repository does the describing for it.

- **Records are written retroactively, in the wrong place.** 55 of the 56 published records are drafts inside this repository (`catalog/projects/<id>/`, `source: draft` in the [snapshot](../catalog/snapshot.json)). They were reconstructed from READMEs, commit history and offline screenshots using [DRAFTING.md](../docs/DRAFTING.md). None is maintained in its own repository, although the refresh already prefers a root `portfolio.json` when one exists.
- **The route back to the projects has stalled.** Twelve metadata pull requests opened in yorkerhodes3 repositories on 2026-11-26 are still open ([BACKLOG](../BACKLOG.md) T-064), and they are now out of date: for example, `sovereign-agent-trust-mesh#2` still says “Sovereign Agent Trust Mesh (SATM)”. The 49 Ethical-Tech-CoLab pull requests were never opened because the agent token is not authorized for that organization (T-065).
- **Fixing presentation late is expensive.** In December, 17 titles had to be shortened to fit one card line. Acronyms then moved into summaries to stay defined, which ran into the 220-character summary limit. The edits made 16 commissioned project films stale: about 19 minutes of re-rendering and 134 MB of replacement video. A check at authoring time would have caught all of this.
- **The know-how is scattered and only usable from here.** The rules live in this repository's [schema](../catalog/schema/portfolio.schema.json), [vocabulary](../catalog/tags.json), [validator](../src/lib/validate.mjs), [drafting guide](../docs/DRAFTING.md) and [style guide](../docs/STYLE-GUIDE.md). Supporting knowledge sits in hand-verified site layouts for favicons and share images (17 layouts and 5 manual exceptions in [upstream-prs.mjs](../src/refresh/upstream-prs.mjs)), the media desk and the film tooling. Using any of it requires cloning this repository and its heavy dependencies (Sharp, Playwright/Chrome, Ajv). The schema declares a public URL, `https://yorkerhodes3.github.io/portfolio/schema/portfolio.schema.json`, that is not actually published.
- **New work waits.** A new repository found by the refresh is listed as *awaiting confirmation* until someone drafts its record by hand. Students in CoLab repositories get no guidance on credits, evidence levels or the limits of a claim until a reviewer corrects them.

**How it is handled now:** Copilot sessions in this repository, project by project, followed by a review table ([catalog/REVIEW.md](../catalog/REVIEW.md)) and corrections. **Cost:** hours per batch, stale upstream pull requests, re-rendered films, and records that drift from the projects they describe.

## 3. Who it is for

| Audience | What they care about | How they'd find us |
| --- | --- | --- |
| Primary: Yorke, building his own projects with AI agents (yorkerhodes3) | New work shows up correctly without a second writing pass; no late rework | The startup guide step and the skill in each repository |
| Primary reader of the skill: AI coding agents (Copilot, Claude) working in a project repository | Clear, checkable rules: what to write, when to update it, how to verify it | `.github/skills/` in the repository, plus a check command |
| Secondary: CoLab student teams and collaborators (Ethical-Tech-CoLab) | Accurate credit for their work; knowing what they may claim | The same skill and the pull-request check |
| Decides: Yorke, as portfolio owner | Nothing is published without his approval; the public record stays honest | The refresh report and pull request in this repository |

## 4. The idea

A small, versioned kit that moves *authoring* of the record to the project, while *curation and publication* stay in the portfolio.

1. **A skill for agents (`portfolio-record`).** A `SKILL.md` that a project carries. It tells an agent when to create and update `portfolio.json` and the `.portfolio/` pictures (when the project starts, at each milestone, before a release). It also tells the agent how to write them, using the rules distilled from the drafting and style guides and from December's lessons. Titles fit one card line, acronyms are defined in the summary, and the gallery has three distinct views with a default that prints. Credits and roles are recorded honestly, evidence levels are never inflated, and every claim stays within what its evidence shows.
2. **A check command (`portfolio-kit check`).** It validates the record against the *published* schema and vocabulary, so it cannot drift from what the portfolio enforces. It also runs presentation checks and reports what the portfolio would do with the record: which filters it lands in, where it sorts, whether its title wraps, and whether a change would withhold a commissioned film. Helpers: `init` drafts a record from the repository's own facts (README title, dates, contributors, Pages URL); `assets` makes a favicon and 1200×630 share image; `preview` shows the card and project page as the portfolio will render them.
3. **A pull-request check.** A reusable GitHub workflow that a project calls in a few lines, so every change to `portfolio.json` or `.portfolio/` is checked before merge.
4. **Portfolio-side support.** This site publishes the schema, vocabulary and kit version at stable URLs. The refresh reports each project's record status. The project startup guide gains a “portfolio-ready” step, so a record is added with evidence level `design` once the plan is approved, and is upgraded as milestones land.

**A day in the life (happy path):**

1. Yorke approves a new project's `PLAN.md`. The agent, following the skill, runs `init`, fills in the summary and narrative, and sets evidence to `design`.
2. Each milestone, the agent updates `contribution.date`, captures three distinct views into `.portfolio/`, raises the evidence level only when the README shows it, and runs `check` until it passes.
3. The pull-request check passes and Yorke merges. On the next refresh the project appears in the portfolio, sourced from its own repository; no draft is written here.

## 5. What success looks like

Targets are proposals for the reviewer to confirm.

| Signal | How we measure it | Target | By when |
| --- | --- | --- | --- |
| New projects arrive ready | In-scope repositories created after kit release that reach the snapshot with a valid root `portfolio.json` and no new `catalog/projects/` draft | 100% | 2027-03-31 |
| Records live with their projects | Published records with `source: upstream` (today 0) | ≥ 12 | 2027-01-31 |
| Late presentation fixes disappear | Title, summary or picture edits made in this repository for kit-managed projects after publication (17 titles in December) | 0 per month | 2027-03-31 |
| Onboarding is quick | Human minutes from `init` to a merged, passing record, timed on 3 pilot projects | ≤ 15 min each | 2027-01-31 |

## 6. Explicitly out of scope (for now)

- Not moving **curation** into projects. Ordering (`config/project-order.json`), featured projects, film commissions, showcase lineups, exclusions and withdrawals stay with the portfolio owner.
- Not publishing automatically. The refresh pull request remains the approval step.
- Not writing narrative claims without a human. `init` drafts facts only; agents draft text for review.
- Not reading private code or runtime. Private-source case studies keep their existing owner opt-in and approved local media.
- Not converting the 55 existing drafts in v0.4. Adoption can use the kit later as a separate track.
- Not supporting hosts other than GitHub or Pages layouts beyond those already verified.
- Not publishing to the npm registry, and not running a hosted service.

## 7. Constraints and realities

- **Time:** Yorke part-time with AI agents. Pilot on 3 projects before rollout.
- **Money:** free tiers only (GitHub Actions and Pages on public repositories).
- **Skills:** Node.js and static web. Students may not have Node installed, so the pull-request check must work without a local setup.
- **Rules:** this repository and the project repositories are public, so no secrets and no private names. Pull requests in Ethical-Tech-CoLab repositories need an authorized account. Workflows triggered by an agent's push wait for Yorke's approval. Windows/PowerShell is the primary environment.
- **Weight:** the check must stay light; project repositories should not inherit Chrome or native image libraries just to validate JSON.

## 8. Alternatives considered

| Option | Why not (yet) |
| --- | --- |
| Status quo: draft every record in this repository | Retroactive, drifts from the project, and the cost grows with every project |
| Keep opening one-off metadata pull requests ([upstream-prs.mjs](../src/refresh/upstream-prs.mjs)) | One-time snapshot; nothing keeps the record current afterwards, and the twelve are stale |
| Copy `DRAFTING.md` into each repository | Copies drift; no validation |
| A GitHub template repository | Helps only brand-new repositories; no ongoing check |
| Add it only to the project startup guide | The guide is general-purpose for students; the schema and vocabulary are specific to this portfolio |
| Publish an npm package | Release and maintenance overhead not yet justified; revisit if other portfolios adopt it |

## 9. Open questions

- [ ] **Q1 Home.** Should the kit live in this repository (`kit/`, published with the site), in a separate repository such as `Ethical-Tech-CoLab/portfolio-kit`, or inside the project startup guide? *Proposed: this repository, because the schema and vocabulary must change in lockstep with the renderer.*
- [ ] **Q2 Skill distribution.** Should the skill be copied into each repository (`.github/skills/portfolio-record/`), installed once per machine, or both? How does a project learn its copy is out of date?
- [ ] **Q3 Roles.** Should the portfolio keep trusting the role and credits in a project's record, or recompute the role from commit history ([roles.mjs](../src/refresh/roles.mjs)) and flag disagreements?
- [ ] **Q4 Corrections.** When the portfolio owner corrects a project's record, does the fix go to the project as a pull request, or is a portfolio-side override allowed?
- [ ] **Q5 CoLab access.** Who opens and merges pull requests in Ethical-Tech-CoLab repositories (T-065)?
- [ ] **Q6 Assets.** Do favicons and share images get generated in the project (heavier tooling) or proposed by the portfolio's CI?
- [ ] **Q7 Card fit.** Measure whether a title fits on one line with the real font metrics, or use a character limit?

## 10. Assumptions

- 🔴 Maintainers, including students, will merge and maintain the record. If not, portfolio-side drafts remain necessary.
- 🔴 One published schema and vocabulary can serve both the kit and the portfolio without drift. If the kit needs its own copy, rules diverge.
- 🟡 Copilot reads repository skills from `.github/skills/`, as this repository's [portfolio-storytelling skill](../.github/skills/portfolio-storytelling/SKILL.md) does; Claude Code may need a different location.
- 🟡 The refresh keeps preferring a root `portfolio.json` over a draft. This is already true in [refresh.mjs](../src/refresh/refresh.mjs).
- 🟢 GitHub Pages can serve the schema and vocabulary at stable URLs alongside the site.

---

## Appendix: what the kit would codify

| Learned in this repository | Source today | Kit component |
| --- | --- | --- |
| Record fields, lengths, controlled tags, kinds, roles, evidence levels | [schema](../catalog/schema/portfolio.schema.json), [tags.json](../catalog/tags.json), [validate.mjs](../src/lib/validate.mjs) | Published schema and vocabulary; `check` |
| Plain summary, no hype words, claims bounded by evidence, credits and roles | [DRAFTING.md](../docs/DRAFTING.md), [STYLE-GUIDE.md](../docs/STYLE-GUIDE.md) | Skill |
| Three distinct views, default prints, alt describes and caption explains, GIF first frame informative | DRAFTING.md “Pictures”, PLAN D-11 | Skill; `check` |
| Title fits one card line; acronyms defined in the summary | December presentation changes | `check` presentation rules |
| `contribution.date` sets sort position; curated placements are portfolio-only | [project-order.js](../src/site/js/project-order.js), [project-order.json](../config/project-order.json) | Skill; `check` reports sort position |
| Title, summary or picture changes withhold a commissioned film until re-rendered | [project-film.mjs](../src/lib/project-film.mjs) | `check` warning |
| Favicon and share image, with the matching `<head>` tags per site layout | [project-assets.mjs](../src/build/project-assets.mjs), [upstream-prs.mjs](../src/refresh/upstream-prs.mjs) | `assets` |
| Private-source case studies need owner opt-in and local, approved media only | [validate.mjs](../src/lib/validate.mjs), `catalog/dispositions.json` | Skill; `check` |

---

## Reviewer sign-off

Reviewer: fill this in. Do **not** proceed to specification until the boxes are checked.

- [x] The problem is real and clearly stated, independent of the solution
- [x] The audience is specific (not "everyone")
- [x] Success criteria are measurable
- [x] Out-of-scope list is honest and meaningfully limits v1
- [x] Risky assumptions are identified
- [x] Open questions are captured, not hidden

**Verdict:** `Approved`

**Reviewer notes:**

> Approved as written, 2026-12-20, by Yorke E. Rhodes III. Open questions Q1–Q7 are resolved in `SPECIFICATION.md`.
