# Portfolio Kit

**Version v0.4.0** · in development ([plan](./PLAN.md), [backlog](./BACKLOG.md))

Portfolio Kit lets each project write and check its own `portfolio.json` and `.portfolio/` pictures from its first commit, so it appears in [Yorke E. Rhodes III's portfolio](https://yorkerhodes3.github.io/portfolio/) on the next refresh. The portfolio keeps curation and publication: ordering, featured projects, films and the refresh pull request that approves everything.

Read the [concept](./CONCEPT-IDEA.md) and the [specification](./SPECIFICATION.md) for the why and the what.

## The published contract

The portfolio site publishes the rules a project's record must meet. The data is always current with this repository's `main` branch; the command and the skill are the released ones (see [Releases](#releases)).

| File | URL | What it is |
| --- | --- | --- |
| Manifest | <https://yorkerhodes3.github.io/portfolio/kit/kit.json> | Kit version, publish date, the files below with their SHA-256, the command's URL and SHA-256, the owner's accepted acronyms and the reference card layout |
| Record schema | <https://yorkerhodes3.github.io/portfolio/schema/portfolio.schema.json> | JSON Schema for `portfolio.json` (also at `/kit/portfolio.schema.json`) |
| Vocabulary | <https://yorkerhodes3.github.io/portfolio/kit/tags.json> | The only valid method and domain tags, kinds, roles and evidence levels |
| Published projects | <https://yorkerhodes3.github.io/portfolio/kit/projects.json> | Public facts about each published project, in the site's default order |
| Skill | <https://yorkerhodes3.github.io/portfolio/kit/portfolio-record-skill.md> | The released `portfolio-record` agent skill that `skill` installs |
| Command | <https://yorkerhodes3.github.io/portfolio/kit/v0/portfolio-kit.mjs> | The released command below; `kit.json` names its tag and commit |

## The command

`portfolio-kit.mjs` is a single file that needs only Node.js 20 or later: no `npm install`. Download it from the URL above each time, or run it from a checkout of this repository.

```powershell
Invoke-WebRequest https://yorkerhodes3.github.io/portfolio/kit/v0/portfolio-kit.mjs -OutFile "$env:TEMP\portfolio-kit.mjs"
node "$env:TEMP\portfolio-kit.mjs" init     # drafts ./portfolio.json from the repository
node "$env:TEMP\portfolio-kit.mjs" skill    # installs the agent skill in three folders
node "$env:TEMP\portfolio-kit.mjs" check    # checks ./portfolio.json and its pictures (--json for JSON)
node "$env:TEMP\portfolio-kit.mjs" version
```

`init` fills what the repository can tell: id, title (the README's first level-one heading), repository, the latest commit by a person, Yorke's role, other contributors (with their GitHub login when they committed from a no-reply address; `.mailmap` applies), and the README and latest-commit links. Everything else is a `TODO` that `check` reports as an error. In a shallow clone, or when Git cannot read the history, the role, contributors and date are left as `TODO`s too. It never overwrites a record. It also refuses a repository the portfolio already shows, because a published project adopts the kit through the owner's adoption pull request (M4).

`skill` installs the [`portfolio-record` skill](./skill/portfolio-record/SKILL.md) in `.github/skills/`, `.claude/skills/` and `.agents/skills/`, where GitHub Copilot, Claude Code and OpenAI Codex find it. `check` warns, naming the copy and the published version, when one is missing or differs.

`check` reads the published contract above and applies exactly the rules the portfolio's refresh applies, with the same messages. It also checks the pictures: each one exists in the repository (or is an `https` URL), is WebP, PNG, JPEG or GIF, has a long side of at most 1,600 px, and differs from the other two. A picture over 250 KB is a warning. Each error comes with a suggested fix.

| Exit code | Meaning |
| --- | --- |
| `0` | Pass. Warnings may be listed. |
| `1` | Errors to fix before the portfolio can publish the record. |
| `2` | Could not check: the contract was unreachable with no cached copy under 7 days old, or this kit is too old for the published schema. Never reported as a pass. |

| Option | Use |
| --- | --- |
| `--contract <url or path>` | Another contract, such as a local `dist/kit` folder after `npm run build`. Also `PORTFOLIO_KIT_CONTRACT`. |
| `--repo <owner/name>` | The repository the record is read from. In GitHub Actions, `GITHUB_REPOSITORY` is used. Otherwise the checkout's `origin` remote is compared, as a warning only. |

The contract is cached in `%LOCALAPPDATA%\portfolio-kit\cache` on Windows or `~/.cache/portfolio-kit` elsewhere (`PORTFOLIO_KIT_CACHE` to change it). An example of a valid record is [test/fixtures/record.json](./test/fixtures/record.json).

### Presentation rules and what the portfolio will do

`check` also applies rules that keep a record presentable. They block a project's pull request; the portfolio's own refresh only reports them.

- **Title fits one card line:** at most 334 px in the card font (Bebas Neue, 30 px, uppercase), as in windows 1,280 px and wider. Widths come from the published `title-metrics.json`, measured in Chrome and checked against real cards to within 1 px.
- **Acronyms are defined:** an all-capital word of two or more letters in the title, such as "EII", must also appear in the summary. The owner's accepted acronyms (AI, OS, GBV and VANGO, from [config/kit.json](../config/kit.json)) are exempt.
- **No hype words** in the summary: revolutionary, cutting-edge, powerful, seamless.

The latest commit by a person is the latest one that changes the project itself: merges, commits that only change the record, its pictures, the skill or the check workflow, and commits with a `Portfolio-Kit: metadata` trailer don't count, so keeping the record current never moves a project up the portfolio.

When the record passes the portfolio's validation, the report adds an **In the portfolio** section: the card title's width, the filters it appears under, its place in the default order, and whether its published reel and epic would be withheld by this change (and which film inputs changed). It warns when `contribution.date` is older than the latest commit by a person, ignoring bots and AI agents.

## Checking pull requests

A project adds [templates/portfolio.yml](./templates/portfolio.yml) as `.github/workflows/portfolio.yml` (11 lines). On every pull request that touches `portfolio.json`, `.portfolio/`, a skill copy or the workflow itself, it calls [the reusable workflow](../.github/workflows/portfolio-record.yml) at the `kit-v0` tag, which runs the released `check`. Errors and warnings appear as annotations on the pull request and the full report in the job summary; exit `1` or `2` fails the run. It needs no secrets and only reads the repository.

## For the portfolio owner

### Adopting the kit in a published project

`node kit/owner/adopt.mjs <id>` clones the project and prepares one branch, `portfolio-kit/adopt`, with two commits marked `Portfolio-Kit: metadata`:

1. the portfolio's current record for the project, with its pictures renamed to `.portfolio/<picture id>.<ext>` (nothing else in the record changes, so a published film stays current), the three skill copies and the check workflow;
2. where the project's site lacks them, a favicon and a share image with their `<head>` tags, placed by the [upstream layout rules](../src/refresh/upstream-prs.mjs).

The released kit then checks the branch. With `--open`, and only if it passes, the command pushes the branch, opens the pull request with the report, and closes the project's stale `portfolio/metadata` pull request. `--contract dist/kit` checks against a local build; `--no-assets` skips the site assets; `--force` replaces an open adoption branch.

### What the refresh reports

The refresh report ([catalog/refresh-report.md](../catalog/refresh-report.md)) has a row per project with:
- its source: `upstream` for the project's own record, `draft` for one kept here, or `override`;
- the portfolio's check. The kit's presentation rules are listed separately and never block publication.
- the state of the project's three skill copies against the released skill (from the `kit-v*` tag, which the refresh workflow fetches; without it, they aren't compared);
- whether a draft here is superseded.

**Role to review** lists records whose role disagrees with commit history, with the counts. AI-agent commits count as Yorke's in yorkerhodes3 repositories, and commits marked `Portfolio-Kit: metadata` don't count at all. Records are published as written. Counts are cached in `catalog/checks.json` by the default branch's latest commit.

### Correcting a project's record

`node kit/owner/correct.mjs <id>` fetches the record of a project that keeps its own to `.work/correct/<id>/portfolio.json`. Edit it, then run `node kit/owner/correct.mjs <id> --open --reason "what was wrong"`. That command:
1. checks the edit with the released kit;
2. opens a pull request in the project;
3. records the changed top-level fields in [catalog/overrides.json](../catalog/overrides.json). Include that file in the next refresh pull request.

The refresh applies those fields while the correction is open. It drops the entry once the project merges it. If the project closes it unmerged, the refresh stops applying the entry and flags it as expired. The id and repository can't be corrected, and fields can't be removed. Projects still published from a draft are corrected by editing their draft in `catalog/projects/`.

### Releases

Projects run the command, skill and workflow at the moving `kit-v0` tag (PLAN D-05), so merging to `main` changes nothing for them until a release. After main's build-and-deploy run has passed, `node kit/owner/release.mjs` shows what would change for projects, and `--push` moves the tag and starts a deploy so `/kit/v0/` and the published skill follow it. Approve that run if GitHub holds it. Each released major keeps its own `/kit/v<major>/` command, so a breaking `kit-v1` never removes what `kit-v0` projects download; the published skill is the newest release's.

### Font metrics and accepted acronyms

After the self-hosted Bebas Neue font or the card title style changes, run `node kit/owner/title-metrics.mjs` to remeasure `kit/title-metrics.json`; a test fails until it matches.

The accepted acronyms live in [config/kit.json](../config/kit.json); keep the skill's list in step (a test checks it). A ten-step adoption guide for projects without a published record arrives with the v0.4.0 release (M6).
