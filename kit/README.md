# Portfolio Kit

**Version v0.4.0** · in development ([plan](./PLAN.md), [backlog](./BACKLOG.md))

Portfolio Kit lets each project write and check its own `portfolio.json` and `.portfolio/` pictures from its first commit, so it appears in [Yorke E. Rhodes III's portfolio](https://yorkerhodes3.github.io/portfolio/) on the next refresh. The portfolio keeps curation and publication: ordering, featured projects, films and the refresh pull request that approves everything.

Read the [concept](./CONCEPT-IDEA.md) and the [specification](./SPECIFICATION.md) for the why and the what.

## The published contract

The portfolio site publishes the rules a project's record must meet. They are always current with this repository's `main` branch.

| File | URL | What it is |
| --- | --- | --- |
| Manifest | <https://yorkerhodes3.github.io/portfolio/kit/kit.json> | Kit version, publish date, the files below with their SHA-256, the command's URL and SHA-256, the owner's accepted acronyms and the reference card layout |
| Record schema | <https://yorkerhodes3.github.io/portfolio/schema/portfolio.schema.json> | JSON Schema for `portfolio.json` (also at `/kit/portfolio.schema.json`) |
| Vocabulary | <https://yorkerhodes3.github.io/portfolio/kit/tags.json> | The only valid method and domain tags, kinds, roles and evidence levels |
| Published projects | <https://yorkerhodes3.github.io/portfolio/kit/projects.json> | Public facts about each published project, in the site's default order |
| Skill | <https://yorkerhodes3.github.io/portfolio/kit/portfolio-record-skill.md> | The `portfolio-record` agent skill that `skill` installs |
| Command | <https://yorkerhodes3.github.io/portfolio/kit/v0/portfolio-kit.mjs> | The command below. Until the `kit-v0` release tag exists (M4), it is published from `main`. |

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

When the record passes the portfolio's validation, the report adds an **In the portfolio** section: the card title's width, the filters it appears under, its place in the default order, and whether its published reel and epic would be withheld by this change (and which film inputs changed). It warns when `contribution.date` is older than the latest commit by a person, ignoring bots and AI agents.

### For the portfolio owner

After the self-hosted Bebas Neue font or the card title style changes, run `node kit/owner/title-metrics.mjs` to remeasure `kit/title-metrics.json`; a test fails until it matches.

The accepted acronyms live in [config/kit.json](../config/kit.json); keep the skill's list in step (a test checks it). Adopting the kit in a project will be described here in 10 steps or fewer by the v0.4.0 release (M6).
