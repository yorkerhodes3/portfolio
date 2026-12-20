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

`portfolio-kit.mjs` is a single file that needs only Node.js 20 or later:

```powershell
node kit/portfolio-kit.mjs version
```

`check`, `init` and `skill` arrive in milestones M1 to M3. Adopting the kit in a project will be described here in 10 steps or fewer by the v0.4.0 release (M6).
