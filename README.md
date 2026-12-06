# Yorke E. Rhodes III · Portfolio

> I make complex decisions testable, from what an AI agent can share to where a model helps predict outcomes, to where a 3rd party risk can break a company.

**Live site:** <https://yorkerhodes3.github.io/portfolio/> · Publicly visible open-source work and explicitly approved public case studies since January 2026 across [yorkerhodes3](https://github.com/yorkerhodes3) and [Ethical-Tech-CoLab](https://github.com/Ethical-Tech-CoLab), filterable by method, domain and type, with four PDF downloads: the full illustrated portfolio, a traditional CV, a Full Bio and a Speaker Bio. Private source code and unapproved proprietary material are not published.

The project follows the Ethical Tech CoLab [project-startup-guide](https://github.com/Ethical-Tech-CoLab/project-startup-guide): [CONCEPT-IDEA](CONCEPT-IDEA.md) → [SPECIFICATION](SPECIFICATION.md) → [PLAN](PLAN.md) → [BACKLOG](BACKLOG.md), each reviewed before building. The visual style is [Wayfinder](https://yorkerhodes3.github.io/agentic-ontology/style-guide.html)'s default CoLab theme.

**Starting a new project story?** Use the [portfolio style guide](docs/STYLE-GUIDE.md) for the evidence brief, Wayfinder page conventions, Field Notes film language, reference frames and review checklist. Future agent sessions can start with the [portfolio-storytelling skill](.github/skills/portfolio-storytelling/SKILL.md).

## How it works

```text
each project repo: portfolio.json ──┐
(or a draft in catalog/projects/)   ├─► npm run refresh ─► review PR ─► merge ─► build + PDFs ─► GitHub Pages
career/career.json, config/site.json ┘     (validate, mirror pictures, check links, report)
```

- **Each project describes itself** in a `portfolio.json` at its repository root: summary, type, method and domain tags, Yorke's role and the credits, a decision and its trade-off, a known limitation, dated evidence, and three pictures with a default. The contract is [catalog/schema/portfolio.schema.json](catalog/schema/portfolio.schema.json); valid tags are in [catalog/tags.json](catalog/tags.json).
- Until a repository adopts its record, the refresh reads the draft in `catalog/projects/<id>/` and reports it as *pending upstream*.
- **Private-source case studies are explicit exceptions, not private-repository discovery.** An owner-approved `caseStudies` entry in [catalog/dispositions.json](catalog/dispositions.json) opts in a curated record with `sourceVisibility: "private"`. Refresh reads only that local record and its approved `.portfolio/` images, never the private repository. It does not infer a demo, publish private evidence links, tag the implementation as open source, or propose metadata upstream. Hidden exclusions and withdrawals still take precedence; removing the opt-in removes the private-source case study.
- DTSF is such a case study: Built, contribution dated July 15, 2026, with owner-confirmed attribution and three approved screenshots. Its Efficacy Lab capture compares twin against twin, not a live service; its AI Fix capture has no configured agent. Source buttons are replaced with **Source not yet public** in the site and PDF.
- **Nothing publishes without review.** The refresh writes `catalog/snapshot.json` and [catalog/refresh-report.md](catalog/refresh-report.md); merging the PR is approval. Invalid records never replace an approved one, and withdrawals apply even if a repository is unreachable.
- Visitors read the approved snapshot; the site makes no GitHub calls, uses no tracking and needs no account.
- The framework reads Volume, Depth, Domains, Methods, then Type on the dashboard and in the full portfolio PDF. Featured projects use 16:9 previews that show the whole screenshot without cropping.
- The header places the portfolio title and cutoff beneath the name. The footer follows the CoLab site's identity / Navigate / Connect structure, with a separate copyright/inventory strip and provenance notes.
- Framework summaries combine Blockchain and Ethereum using distinct projects matching either tag, not the sum of overlapping counts. The combined bar selects both method tags. Teams & collaboration and Creative media & games are omitted from the Domains summary. Project tags and detailed filters remain intact; the PDF uses the same summary rules.
- Volume shows distinct projects, demo links and owner totals. There is no monthly graph: records date the latest contribution, not the project's start. Depth combines Built and Co-built and omits roles with zero projects; individual project credits retain the original role.
- Project lists put Built/Co-built work first, then Advisor/Prof work, in both the site and exports. Date or title sorting applies within these role groups, including filtered and grouped results.
- **Inventory date:** `catalog/snapshot.json` supplies `inventoryDate` everywhere the portfolio says “inventory as of,” and for the full portfolio PDF's edition. `npm run refresh` sets it to the current UTC date after successfully listing both public source accounts, even if project content is unchanged. Offline and incomplete runs retain the previous date and mark coverage incomplete. Rebuilding alone does not advance it; CV and bio edition dates remain tied to the approved career record.

## Common tasks

| Task | How |
| --- | --- |
| **Refresh the catalog** | GitHub → Actions → **Refresh catalog** → Run workflow. It opens a PR with the report; review and merge. Locally: `npm run refresh` (add `--no-links` where `*.github.io` is unreachable). |
| Update approved case studies and apply withdrawals | `node src/refresh/refresh.mjs --case-studies` rereads approved local case studies and applies explicit withdrawals to the snapshot, inventory, counts and demo checks, preserving other public records, their inventory date, and coverage status without repository fetches. Review and publish the resulting diff. Original DTSF PNGs stay local and ignored; only referenced WebP derivatives are built. |
| Change the bio line | Edit `bioLine` in [config/site.json](config/site.json). It feeds the dashboard, share images, CV and bios. Rerun `node src/build/brand-assets.mjs` to update the site's share image. |
| Change featured projects | Edit `featured.projects` in [config/site.json](config/site.json) with up to three distinct approved project IDs, or set `featured.enabled` to `false` to hide the strip. |
| Change a project's tags or text | Edit its `portfolio.json` (in the project repo once adopted, otherwise `catalog/projects/<id>/`), then refresh. `npm run validate` checks drafts. |
| Correct a role or credit | Same as above; [catalog/REVIEW.md](catalog/REVIEW.md) lists every claim in one table. |
| Exclude or withdraw a project | Add it to `excluded` or `withdrawn` in [catalog/dispositions.json](catalog/dispositions.json) with a neutral reason, then refresh. A repository that must not be named goes in [catalog/exclusions.json](catalog/exclusions.json) as the SHA-256 of `owner/repo` in lowercase. |
| Update the CV or bios | Edit [career/career.json](career/career.json). The originals behind it stay in the Git-ignored `private/` folder and are never committed. |
| Propose records, favicons and share images upstream | `npm run upstream:open` from a machine signed in with `gh auth login`. It opens (or updates) one PR per repository on branch `portfolio/metadata`. `npm run upstream` is a dry run that writes each plan to `.work/upstream/<id>/plan.json`. Sites whose Pages build can't be safely patched get the images in `.portfolio/` and a note in the PR. |
| Review every claim at once | `npm run review` regenerates [catalog/REVIEW.md](catalog/REVIEW.md) from the snapshot and [catalog/review-notes.json](catalog/review-notes.json). |
| Add pictures for a new project | `node src/refresh/gather-context.mjs owner/repo`, `npm run capture -- <id>` and `node src/build/draft-media.mjs adopt …` following [docs/DRAFTING.md](docs/DRAFTING.md). |
| Select replacement screenshots and GIFs with Copilot | `npm run media:review` builds a private, offline **Media desk**. Open `.work/media-review/index.html`, compare candidates against the three current slots, set a default, and export a draft or approved handoff. See the [cowork workflow](docs/DRAFTING.md#cowork-in-the-media-desk). |
| Capture screenshots and motion together in real time | Run `npm run media:live -- --from vango` for a portfolio queue starting at VANGO, or supply project IDs in your desired order. In the guest demo, press **Alt+G** or **F8**: one full-resolution PNG plus the **next 3 seconds** as a looping animated WebP, up to 1,600 px on the long side. After three pairs choose **Capture more** or **Next project**. See [live capture](docs/DRAFTING.md#live-capture-with-copilot). |

## Event showcase

Use **Play epic: The Missing Line (3:00)** on the portfolio home page to play the full-length film in one click. **Event showcase** opens the program chooser; **Event view** opens an individual project. Films fill the viewport without cropping: no portfolio header, placeholder image or title slide, including between films and on repeat. Only gallery highlights use the dark portfolio title slide. For a venue without Wi-Fi, build once (`npm run build`), copy the **whole `dist` folder** to the display computer and open `showcase/index.html` in a browser. The chooser also has the epic, its credits and optional English captions. It works at `/portfolio/showcase/` when the site is served.

For a smaller handoff, run `npm run showcase:pack` after building (uses the bundled `tar` on Windows/macOS, or `bsdtar` on Linux). It writes `.work/portfolio-event.zip` with just the player, its assets and credits. Extract it before opening the page; **Build a program link** on the setup screen creates the same URL selections below.

| Append to the showcase URL | Program |
| --- | --- |
| `?reels=all` (or no query) | Every approved project in current portfolio order. |
| `?reels=films` | Only projects with an edited event film. |
| `?reels=epic:the-missing-line` | The full 3:00 epic, not an excerpt. Epics are separate from the project count, positions and short-film loop. |
| `?reels=2-5` | Positions 2 through 5 inclusive, numbered from 1. Use IDs if the selection needs to survive catalog reordering. |
| `?reels=vango` | Start VANGO's film directly and repeat it without a title slide. |
| `?reels=vango,manhattan-bridge-noise-dumbo,forced-labor-structural-risk-index&autoplay=1` | A curated film loop in this order; starts muted without the setup screen. IDs, positions and ranges can be mixed. Repeats are deduplicated at their first occurrence. |

There are three 20-second captioned excerpts from *The Missing Line*: bridge, passport, and labor index. Both the actual action and its caveat are included. Other projects use a **Gallery highlight** placeholder: three uncropped pictures paired with the project's summary, decision and limitation in muted blue monospace. Each holds for at least 6.5 seconds, or a full animation cycle if longer. The slides keep alt text and the private-source disclosure, without displaying a caption or attribution line. Image captions and contributor credits remain on the project pages and under **Gallery credits** in the chooser, including offline. An unknown ID or invalid range shows an error rather than silently playing a different lineup.

For the event: open the program link, or use **Start showcase** from the chooser. Sound and English captions start **off**. Move the pointer, tap, or use the keyboard to reveal the lower menu; **Sound** and **Captions** are independent and their settings carry across films and loops until you start a new program. **Full screen** hides the browser chrome (browsers require a gesture); if the browser blocks playback, use **Resume**. Use Previous/Next or the arrow keys to navigate, Pause/Resume to hold, and Escape to exit fullscreen. Reduced motion removes gallery fades and uses still gallery images. A missing or stalled item is reported and skipped for this run. If none can play, the player stops and offers Retry. Turn off the display computer's sleep timer before leaving it unattended.

To add a reviewed event film, put `reel.mp4` (H.264/AAC) and UTF-8 `captions.vtt` in `media/<project-id>/` and list that public project in [config/showcase.json](config/showcase.json). The build packages only those two named files for projects in the approved snapshot; a listed project with missing files fails the build. Withdrawn/unlisted projects aren't shown. See [animated assets](docs/DRAFTING.md#animated-highlights) and [incremental film refresh](tools/reel/README.md#refreshing-visuals-without-rebuilding-every-scene).

For a full-length epic, put the reviewed `epic.mp4`, its own `captions.vtt` and `credits.txt` in `media/epics/<id>/`. Add its ID, title, runtime in seconds and **all contributing public project IDs** to `epics` in the same config. This creates the two Play links and includes the film in the offline kit. If any source is withdrawn or becomes private, the site build omits the epic's links and files.

## Local development

The optional [CoLab film production kit](./tools/reel/README.md) renders two evidence-grounded research films from pinned public demos. It is separate from the website build.

```bash
nvm use                 # Node 20+
npm ci
npm run build           # dist/ from the approved snapshot
npm run pdf             # the four PDFs (uses Chrome; set CHROME_PATH if needed)
npm run check:pdf
npm test
npm run preview         # http://127.0.0.1:4173/
```

## Notes for the owner

- **Actions approval.** Runs triggered by agent pushes show *Action required* until approved in the Actions tab. Runs from your own merges start normally.
- **Refresh PRs** need *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests*. Add a `PORTFOLIO_READ_TOKEN` secret only if the default token's rate limit is reached.
- **GitHub social previews** have no API; upload a project's `og-image.png` under its *Settings → General → Social preview*.

## Credits and licenses

Code: Apache-2.0. Fonts: Bebas Neue, Space Mono and Inter under the SIL Open Font License (license files ship in `dist/assets/fonts/`). Project pictures belong to their projects and are credited on each page; student work is credited to the students.
