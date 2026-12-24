# Portfolio Kit

**Version v0.4.0** · in development ([plan](./PLAN.md), [backlog](./BACKLOG.md))

Portfolio Kit lets each project write and check its own `portfolio.json` and `.portfolio/` pictures from its first commit, so it appears in [Yorke E. Rhodes III's portfolio](https://yorkerhodes3.github.io/portfolio/) on the next refresh. The portfolio keeps curation and publication: ordering, featured projects, films and the refresh pull request that approves everything.

Read the [concept](./CONCEPT-IDEA.md) and the [specification](./SPECIFICATION.md) for the why and the what.

## The published contract

The portfolio site publishes the rules a project's record must meet. They are always current with this repository's `main` branch.

| File | URL | What it is |
| --- | --- | --- |
| Manifest | <https://yorkerhodes3.github.io/portfolio/kit/kit.json> | Kit version, publish date, the files below with their SHA-256, and the reference card layout |
| Record schema | <https://yorkerhodes3.github.io/portfolio/schema/portfolio.schema.json> | JSON Schema for `portfolio.json` (also at `/kit/portfolio.schema.json`) |
| Vocabulary | <https://yorkerhodes3.github.io/portfolio/kit/tags.json> | The only valid method and domain tags, kinds, roles and evidence levels |
| Published projects | <https://yorkerhodes3.github.io/portfolio/kit/projects.json> | Public facts about each published project, in the site's default order |

## The command

`portfolio-kit.mjs` is a single file that needs only Node.js 20 or later: no `npm install`. Copy it into a project, or run it from a checkout of this repository.

```powershell
node portfolio-kit.mjs check            # checks ./portfolio.json and its pictures
node portfolio-kit.mjs check --json     # the same report as JSON
node portfolio-kit.mjs version
```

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

`init` and `skill` arrive in milestone M3. Adopting the kit in a project will be described here in 10 steps or fewer by the v0.4.0 release (M6).
