# Yorke E. Rhodes III · Portfolio

> I make complex decisions testable, from what an AI agent can share to where a model helps predict outcomes, to where a 3rd party risk can break a company.

**Live site:** [https://yorkerhodes3.github.io/portfolio/][home] · [Browse the work][work] by method, domain or type. The portfolio covers publicly visible open-source work and explicitly approved case studies since January 2026 across [yorkerhodes3](https://github.com/yorkerhodes3) and [Ethical-Tech-CoLab](https://github.com/Ethical-Tech-CoLab). Private source code and unapproved proprietary material are not published.

**[PDF downloads][downloads]:** [Full illustrated portfolio (dark)][portfolio-pdf] · [Light portfolio][portfolio-light-pdf] · [CV][cv-pdf] · [Full Bio][full-bio-pdf] · [Speaker Bio][speaker-bio-pdf].

The project follows the Ethical Tech CoLab [project-startup-guide](https://github.com/Ethical-Tech-CoLab/project-startup-guide): [CONCEPT-IDEA](CONCEPT-IDEA.md) → [SPECIFICATION](SPECIFICATION.md) → [PLAN](PLAN.md) → [BACKLOG](BACKLOG.md), each reviewed before building. The visual style is [Wayfinder](https://yorkerhodes3.github.io/agentic-ontology/style-guide.html)'s default CoLab theme.

**Starting a new project story?** Use the [portfolio style guide][style-guide] for the evidence brief, Wayfinder page conventions, Field Notes film language, reference frames and review checklist. Future agent sessions can start with the [portfolio-storytelling skill](.github/skills/portfolio-storytelling/SKILL.md).

## Feature directory: public URLs

The portfolio and showcase links open the live site. **Alt+G capture and the candidate review page run locally:** their public links open instructions, not a hosted app. Unapproved captures, picks and review notes stay off the public site.

| Feature / capability | Public URL(s) | How to use it |
| --- | --- | --- |
| Portfolio home | [https://yorkerhodes3.github.io/portfolio/][home] | Start here for featured projects, films and downloads. |
| Framework and project finder | [Five lenses][framework] · [Browse all work][work] · [Digital twins filter][digital-twins] | Filter by method, domain or type; share the resulting URL with its sort and grouping. |
| Project galleries and case studies | [Williamsburg Bridge gallery][bridge-gallery] · [DTSF case study][dtsf] | Browse approved pictures, credits and evidence. The DTSF page is public; its source code is not. |
| Event showcase | [https://yorkerhodes3.github.io/portfolio/showcase/][chooser] · [Start the full portfolio loop][all-loop] | Open **Build a program link** to choose a lineup, or use the loop link for an event screen. |
| Single, range or custom showcase | [One gallery][single-gallery] · [Items 2–5][range-loop] · [VANGO then Williamsburg Bridge][mixed-loop] | Ranges are one-based and inclusive. Use project IDs to keep a lineup stable if the catalog order changes. |
| Short project reels | [Films-only loop][films-loop] · [Silencing the Span][span-reel] · [VANGO][vango-reel] · [Labor risk index][labor-reel] | Play the 20-second excerpts. Sound and English captions start off; toggle either in the lower menu. |
| Individual project films | [All project Reels][project-reels] · [All project Epics][project-epics] · [Agentic Ontology Reel][ontology-reel] · [Agentic Ontology Epic][ontology-epic] | Each commissioned project has its own 1:13 Reel and 2:38 Epic, also linked from its project page. |
| Full portfolio reel | [Play *The Missing Line* (1:30)][sizzle] · [MP4][sizzle-mp4] · [English captions (VTT)][sizzle-vtt] | Watch the complete short cut, including its opening and closing. |
| Full-length epic | [Play *The Missing Line* (3:00)][epic] · [MP4][epic-mp4] · [English captions (VTT)][epic-vtt] | Watch the complete film rather than the short-reel loop. |
| Showcase credits | [Gallery credits][gallery-credits] · [Short-reel credits][reel-credits] · [Epic credits][epic-credits] | Expand **Gallery credits** in the chooser, or open the film credit sheets directly. |
| PDF downloads | [Downloads section][downloads] · [Dark portfolio][portfolio-pdf] · [Light portfolio][portfolio-light-pdf] · [CV][cv-pdf] · [Full Bio][full-bio-pdf] · [Speaker Bio][speaker-bio-pdf] | Open or save any of the five PDFs. |
| AI ledger | [AI ledger page][ai-ledger] · [Data (JSON)][ai-ledger-json] | Lines written by each AI model in 2026, commits landed, list-price cost and the gaps the method cannot see. [tools/ai-ledger](tools/ai-ledger/README.md) rebuilds it. |
| Live capture (**Alt+G** or **F8**) | [Capture instructions][capture-guide] · [Control room source][capture-source] | **Local only.** Run `npm run media:live -- --from vango`. Each grab saves a full-resolution PNG and three seconds of animated WebP, up to 1,600 px on the long side. |
| Candidate review page (**Media desk**) | [Review and approval instructions][desk-guide] · [Page template][desk-template] | **Local only.** Ask Copilot to open the project autosave desk (`npm run media:review -- session`). Compare candidates and **Approve for batch**; no downloads or manual imports. |
| Offline event kit | [Packing and playback instructions][offline-kit] | **Local export.** Run `npm run build`, then `npm run showcase:pack`. Extract the ZIP and open `showcase/index.html` without Wi-Fi. |
| Film production and incremental refresh | [Production kit][production-kit] | **Local tools.** Create the 90-second sizzle and three-minute epic, or re-render just the scenes affected by a changed picture or take. |
| Storytelling and share previews | [House style guide][style-guide] · [Portfolio social preview][social-preview] | Use the evidence brief and visual references when preparing project pages, previews, PDFs and films. |
| Approved catalog and evidence review | [Approved snapshot][snapshot] · [Project review table][catalog-review] · [Refresh report][refresh-report] | Inspect published roles, credits and inventory decisions. This is separate from the private candidate review page. |
| Maintainer workflows | [Refresh catalog][refresh-action] · [Build and deploy][deploy-action] · [Upstream metadata PR tool][upstream-tool] | Anyone can read the runs. Dispatching a workflow or pushing a proposal branch requires write access. |

## How it works

```text
each project repo: portfolio.json ──┐
(or a draft in catalog/projects/)   ├─► npm run refresh ─► review PR ─► merge ─► build + PDFs ─► GitHub Pages
career/career.json, config/site.json ┘     (validate, mirror pictures, check links, report)
```

- **Each project describes itself** in a `portfolio.json` at its repository root: summary, type, method and domain tags, Yorke's role and the credits, a decision and its trade-off, a known limitation, dated evidence, and three pictures with a default. See the [Williamsburg Bridge project gallery][bridge-gallery] for an example. The contract is [catalog/schema/portfolio.schema.json](catalog/schema/portfolio.schema.json); valid tags are in [catalog/tags.json](catalog/tags.json).
- Until a repository adopts its record, the refresh reads the draft in `catalog/projects/<id>/` and reports it as *pending upstream*. Projects adopt it with [Portfolio Kit](kit/README.md). The refresh report then lists, per project:
  - the record's source and check;
  - its copies of the agent skill;
  - whether the draft here is superseded;
  - where Yorke's role from commit history disagrees with the record (published as written, flagged for review);
  - temporary corrections from [catalog/overrides.json](catalog/overrides.json), which apply only while their pull requests are open.
- **Private-source case studies are explicit exceptions, not private-repository discovery.** An owner-approved `caseStudies` entry in [catalog/dispositions.json](catalog/dispositions.json) opts in a curated record with `sourceVisibility: "private"`. Refresh reads only that local record and its approved `.portfolio/` images, never the private repository. It does not infer a demo, publish private evidence links, tag the implementation as open source, or propose metadata upstream. Hidden exclusions and withdrawals still take precedence; removing the opt-in removes the private-source case study.
- The [DTSF case study][dtsf] is one such exception: Built, contribution dated July 15, 2026, with owner-confirmed attribution and three approved screenshots. Its Efficacy Lab capture compares twin against twin, not a live service; its AI Fix capture has no configured agent. Source buttons are replaced with **Source not yet public** in the site and PDF.
- **Nothing publishes without review.** The refresh proposes changes to the [catalog snapshot][snapshot] and writes a [refresh report][refresh-report]; merging the PR is approval. Invalid records never replace an approved one, and withdrawals apply even if a repository is unreachable.
- Visitors read the approved snapshot; the site makes no GitHub calls, uses no tracking and needs no account.
- The [five-lens dashboard][framework] and the [full portfolio PDF][portfolio-pdf] read Volume, Depth, Domains, Methods, then Type. Featured projects use 16:9 previews that show the whole screenshot without cropping.
- **Two portfolio print formats:** the original [dark edition][portfolio-pdf] keeps its existing URL and design. The [light edition][portfolio-light-pdf] uses the same content and unchanged dark cover, followed by warm ivory cardstock-style pages, plum ink and dark numbered footers on every content page. The website and career PDFs retain their existing styling. Run `npm run build`, `npm run pdf`, and `npm run check:pdf` to produce and verify both editions; `dist/print/portfolio-light.html` is the editable-render preview.
- The header places the portfolio title and cutoff beneath the name. The footer follows the CoLab site's identity / Navigate / Connect structure, with a separate copyright/inventory strip and provenance notes.
- Framework summaries combine Blockchain and Ethereum using distinct projects matching either tag, not the sum of overlapping counts. The combined bar selects both method tags. Teams & collaboration and Creative media & games are omitted from the Domains summary. Project tags and detailed filters remain intact; the PDF uses the same summary rules.
- Volume shows distinct projects, demo links and owner totals. There is no monthly graph: records date the latest contribution, not the project's start. Depth combines Built and Co-built and omits roles with zero projects; individual project credits retain the original role.
- Project lists put Built/Co-built work first, then Advisor/Prof work, in both the site and exports. The default order is newest contribution first within these role groups, plus any curated placements in [config/project-order.json](config/project-order.json); title sorting ignores those placements. Ordering applies to filtered and grouped results. Try the [Digital twins filter][digital-twins] for a shareable example.
- **Inventory date:** `catalog/snapshot.json` supplies `inventoryDate` everywhere the portfolio says “inventory as of,” and for the full portfolio PDF's edition. `npm run refresh` sets it to the current UTC date after successfully listing both public source accounts, even if project content is unchanged. Offline and incomplete runs retain the previous date and mark coverage incomplete. Rebuilding alone does not advance it; CV and bio edition dates remain tied to the approved career record.

## Common tasks

| Task | How |
| --- | --- |
| **Refresh the catalog** | Open the [Refresh catalog workflow][refresh-action] and choose **Run workflow**. It opens a PR with the report; review and merge. Locally: `npm run refresh` (add `--no-links` where `*.github.io` is unreachable). |
| Update approved case studies and apply withdrawals | `node src/refresh/refresh.mjs --case-studies` rereads approved local case studies and applies explicit withdrawals to the snapshot, inventory, counts and demo checks, preserving other public records, their inventory date, and coverage status without repository fetches. Review and publish the resulting diff. Original DTSF PNGs stay local and ignored; only referenced WebP derivatives are built. |
| Change the bio line | Edit `bioLine` in [config/site.json](config/site.json). It feeds the dashboard, share images, CV and bios. Rerun `node src/build/brand-assets.mjs` to update the [portfolio social preview][social-preview]. |
| Change featured projects | Edit `featured.projects` in [config/site.json](config/site.json) with up to three distinct approved project IDs, or set `featured.enabled` to `false` to hide the strip. |
| Adjust the default order | Edit `placeAfter` in [config/project-order.json](config/project-order.json): each anchor project ID lists the projects to show directly after it. Placements apply only within the anchor's role group. |
| Change a project's tags or text | Edit its `portfolio.json` (in the project repo once adopted, otherwise `catalog/projects/<id>/`), then refresh. `npm run validate` checks drafts. |
| Correct a role or credit | Same as above; the [project review table][catalog-review] lists every claim. |
| Exclude or withdraw a project | Add it to `excluded` or `withdrawn` in [catalog/dispositions.json](catalog/dispositions.json) with a neutral reason, then refresh. A repository that must not be named goes in [catalog/exclusions.json](catalog/exclusions.json) as the SHA-256 of `owner/repo` in lowercase. |
| Update the CV or bios | Edit [career/career.json](career/career.json). The originals behind it stay in the Git-ignored `private/` folder and are never committed. |
| Propose records, favicons and share images upstream | Run the [upstream metadata PR tool][upstream-tool] with `npm run upstream:open` from a machine signed in with `gh auth login`. It opens (or updates) one PR per repository on branch `portfolio/metadata`. `npm run upstream` is a dry run that writes each plan to `.work/upstream/<id>/plan.json`. Sites whose Pages build can't be safely patched get the images in `.portfolio/` and a note in the PR. |
| Review every claim at once | `npm run review` regenerates the [project review table][catalog-review] from the [approved snapshot][snapshot] and [catalog/review-notes.json](catalog/review-notes.json). |
| Refresh the AI ledger | Run `python tools/ai-ledger/ai_ledger_export.py --out .work/ai-ledger/exports` on **every** machine and copy the files here, then `python tools/ai-ledger/collect_github.py yorkerhodes3 yorkerhodes3 Ethical-Tech-CoLab`, `python tools/ai-ledger/build_ledger.py` and `npm run build`. Raw inputs and the separate Microsoft ledger stay in the Git-ignored `.work/ai-ledger/`; see [tools/ai-ledger/README.md](tools/ai-ledger/README.md). |
| Add pictures for a new project | `node src/refresh/gather-context.mjs owner/repo`, `npm run capture -- <id>` and `node src/build/draft-media.mjs adopt …` following [docs/DRAFTING.md](docs/DRAFTING.md). |
| Select replacement screenshots and GIFs with Copilot | Follow the [Media desk review and approval guide][desk-guide]. In the **Project autosave** window, drafts and approvals go directly to `.work/media-review/reviews/<project-id>.json`. Unselected slots keep their old artwork. The [page template][desk-template] is public; your queue is not. |
| Capture screenshots and motion together in real time | Follow the [live capture guide][capture-guide] to launch the local control room with `npm run media:live -- --from vango`. In the guest demo, press **Alt+G** or **F8** for a full-resolution PNG plus the **next 3 seconds** as animated WebP, up to 1,600 px on the long side. After three pairs choose **Capture more** or **Next project**. [View the control room source][capture-source]. |

### CV editing

The CV's experience, education, skills and both bios are in [career/career.json](career/career.json). Shared identity, the headline and bio line come from [config/site.json](config/site.json); layout lives in [the print renderer](src/build/print.mjs) and [paper styles](src/site/css/paper.css). Rebuild with `npm run build`, then `npm run pdf` and `npm run check:pdf`; no catalog refresh is needed for career-only changes.

- Omit graduation dates from the public education record and rendered CV. Keep employment dates and exact titles aligned with a current LinkedIn export; do not infer promotions or silently change dates.
- Use concise, action-led accomplishment bullets. Include at least one verified outcome or scale metric per group of three bullets within a role. Where dollar values would misrepresent the work, use an owner-confirmed qualitative outcome instead: Microsoft Traceability addresses brand exposure from trade-compliance risk, not an invented dollar saving. Do not count dates, product names, regulatory scope numbers or company rankings as business-impact metrics, and never invent numbers to meet the cadence.
- Preserve attribution and measurement limits: the Microsoft team's platform **uncovered $50 million in hidden costs**; this is not a claim of personally delivering $50 million in realized savings.
- Titles, role dates and the scope of descriptions were cross-checked against the signed-in [LinkedIn Experience section](https://www.linkedin.com/in/yorkerhodes/details/experience/) on December 8, 2026. Preserve source units: OnDemand Research reached 100,000 unique views per month, not a separately verified visitor count. LinkedIn groups the COO role under XL Marketing - Zeta Interactive; its Inc. 500 recognition names Ward Media.
- The owner confirmed on December 8, 2026 that NYU graduating cohorts develop AI-forward compliance, regulation and global-affairs skills and the lab's public open-source portfolio exceeds 53 projects. Credit the student researchers and their public portfolios. This lab-wide count is not derived from this portfolio's date-filtered inventory.

These are resume conventions, not new legal requirements for 2026. [AARP's resume guidance](https://www.aarp.org/work/job-search/writing-winning-resume/) supports omitting education dates, emphasizing accomplishments and tailoring keywords to the target job. For applications, consider a separate targeted two-page resume emphasizing the most recent 10–15 years; retain this portfolio's fuller CV rather than deleting its approved career history.

## Event showcase

On the [portfolio home page][home], choose [Play epic: *The Missing Line* (3:00)][epic] for the full film. The [MP4][epic-mp4], [English captions (VTT)][epic-vtt] and [epic credits][epic-credits] are also available separately.
For the shorter program, choose [Play reel: *The Missing Line* (1:30)][sizzle]. It has its own [MP4][sizzle-mp4] and [English captions][sizzle-vtt]; both cuts share the same research and project credits.

Open the [event showcase][chooser] to choose a program. **Event view** on a project page opens a single-project loop, like the [Williamsburg Bridge gallery highlight][single-gallery]. Films fill the viewport without cropping: no portfolio header, placeholder image or title slide, including between films and on repeat. Only gallery highlights use the dark portfolio title slide.

**On a projector or second monitor:** move the browser window to that display first, start the program, then use **Full screen** in the showcase controls. This makes the whole page fullscreen, including gallery slides, captions and controls. The player keeps the same video element across film cuts. If you fullscreen only the video, the player returns to the page when it needs to show an HTML gallery or error; use page fullscreen for a mixed program. Playback fits the available viewport without a page scrollbar; the chooser remains scrollable. Black bars on a non-16:9 display are intentional. If a TV still cuts off the edges with no browser scrollbar, check its *Fit to screen* or *Just Scan* setting rather than zooming or cropping the film.

The [full portfolio loop][all-loop] plays the individual 73-second Reel for each approved film project, falling back to the gallery only where no film was commissioned. Play [all project Reels][project-reels] or [all project Epics][project-epics], or use a project page's **Play reel** and **Play epic** links, for example [Wayfinder's Reel][ontology-reel] and [Wayfinder's Epic][ontology-epic]. The 2:38 Epic adds the design decision, evidence, trade-off and a proposed next test. Both cuts show a deep-purple **ETC** QR on muted lavender for the [Ethical Tech CoLab website](https://ethical-tech-colab.github.io/website/) on the dark, nine-second **Where the claim stops** card. Full attribution remains available through **Film credits** rather than a closing slide.

Documentation and case-study stills are labeled as such. The DTSF pair uses **only** the three owner-cleared stills already published in the public case study; it is not a recording of private software.

For a venue without Wi-Fi, build once (`npm run build`), copy the **whole `dist` folder** to the display computer and open `showcase/index.html` in a browser. For a smaller handoff, run `npm run showcase:pack` after building (uses the bundled `tar` on Windows/macOS, or `bsdtar` on Linux). Extract `.work/portfolio-event.zip` before opening the page. Both versions include the player, its referenced media, credits and captions.

Use **Build a program link** in the [chooser][chooser], or open one of these examples directly:

| Showcase URL query (click to play) | Program |
| --- | --- |
| [`?reels=all&autoplay=1`][all-loop] | Start every approved project in current portfolio order. Without a query, the chooser offers the same lineup. |
| [`?reels=films`][films-loop] | The three original 20-second documentary excerpts. |
| [`?reels=project-reels`][project-reels] / [`?reels=project-epics`][project-epics] | Individual project films in portfolio order. Use `reel:<project-id>` or `epic:<project-id>` to mix individual cuts with other items. |
| [`?reels=epic:the-missing-line`][epic] | The full 3:00 epic, not an excerpt. Epics are separate from the project count, positions and short-film loop. |
| [`?reels=reel:the-missing-line`][sizzle] | The full 1:30 reel. Like the epic, it can be mixed into an explicit program without changing numbered project positions. |
| [`?reels=2-5&autoplay=1`][range-loop] | Positions 2 through 5 inclusive, numbered from 1. Use IDs if the selection needs to survive catalog reordering. |
| [`?reels=vango`][vango-reel] | Start VANGO's film directly and repeat it without a title slide. |
| [`?reels=vango,williamsburg-bridge-3d&autoplay=1`][mixed-loop] | Play VANGO's film, then the Williamsburg Bridge gallery, and repeat. IDs, positions and ranges can be mixed. Repeats are deduplicated at their first occurrence. |
| [`?reels=vango,manhattan-bridge-noise-dumbo,forced-labor-structural-risk-index&autoplay=1`](https://yorkerhodes3.github.io/portfolio/showcase/?reels=vango,manhattan-bridge-noise-dumbo,forced-labor-structural-risk-index&autoplay=1) | A curated film loop in this order; starts muted without the setup screen. |

The three 20-second excerpts from *The Missing Line* are [Silencing the Span][span-reel], [VANGO / Art Passport][vango-reel] and the [Forced Labor Structural Risk Index][labor-reel]. Each includes the action and its caveat; the [short-reel credits][reel-credits] identify the research, images and sound.

Projects without a commissioned film use a **Gallery highlight**: three uncropped pictures paired with the project's summary, decision and limitation in muted blue monospace. Existing bare project-ID links still open their original gallery or 20-second excerpt. Each gallery picture holds for at least 6.5 seconds, or a full animation cycle if longer. The slides keep alt text and the private-source disclosure, without displaying a caption or attribution line. Image captions and contributor credits remain on the project pages and under [Gallery credits][gallery-credits] in the chooser, including offline. An unknown ID or invalid range shows an error rather than silently playing a different lineup.

For the event: open the program link, or use **Start showcase** from the chooser. Sound and English captions start **off**. Move the pointer, tap, or use the keyboard to reveal the lower menu; **Sound** and **Captions** are independent and their settings carry across films and loops until you start a new program. **Full screen** hides the browser chrome (browsers require a gesture); if the browser blocks playback, use **Resume**. Use Previous/Next or the arrow keys to navigate, Pause/Resume to hold, and Escape to exit fullscreen. Reduced motion removes gallery fades and uses still gallery images. A missing or stalled item is reported and skipped for this run. If none can play, the player stops and offers Retry. Turn off the display computer's sleep timer before leaving it unattended.

To add a reviewed event film, put `reel.mp4` (H.264/AAC) and UTF-8 `captions.vtt` in `media/<project-id>/` and list that public project in [config/showcase.json](config/showcase.json). The build packages only those two named files for projects in the approved snapshot; a listed project with missing files fails the build. Withdrawn/unlisted projects aren't shown. See [animated assets](docs/DRAFTING.md#animated-highlights) and [incremental film refresh](tools/reel/README.md#refreshing-visuals-without-rebuilding-every-scene).

For a full-length epic, put the reviewed `epic.mp4`, its own `captions.vtt` and `credits.txt` in `media/epics/<id>/`. Add its ID, title, runtime in seconds and **all contributing public project IDs** to `epics` in the same config. This creates the two Play links and includes the film in the offline kit. If any source is withdrawn or becomes private, the site build omits the epic's links and files.
For a companion reel from the same projects, add `reelSeconds` to that definition. Put `reel.mp4` and the short cut's `reel.vtt` beside the epic; both cuts use the same withdrawal check and credits.

## Local development

The optional [CoLab film production kit][production-kit] renders the 90-second sizzle and three-minute epic from pinned public demos. It is separate from the website build. To take the finished player to a venue, use the [offline event kit instructions][offline-kit].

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

- **Deployment status.** Check [Build and deploy][deploy-action] after pushing to `main`. If a run shows *Action required*, approve it in the Actions tab.
- **Refresh PRs** need *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests*. Add a `PORTFOLIO_READ_TOKEN` secret only if the default token's rate limit is reached.
- **GitHub social previews** have no API; upload a project's `og-image.png` under its *Settings → General → Social preview*.

## Credits and licenses

Code: Apache-2.0. Fonts: Bebas Neue, Space Mono and Inter under the SIL Open Font License (license files ship in `dist/assets/fonts/`). Project pictures belong to their projects and are credited on each page; student work is credited to the students.

[home]: https://yorkerhodes3.github.io/portfolio/
[portfolio-light-pdf]: https://yorkerhodes3.github.io/portfolio/downloads/yorke-rhodes-portfolio-light.pdf
[framework]: https://yorkerhodes3.github.io/portfolio/#framework
[work]: https://yorkerhodes3.github.io/portfolio/#work
[digital-twins]: https://yorkerhodes3.github.io/portfolio/?m=digital-twins#work
[bridge-gallery]: https://yorkerhodes3.github.io/portfolio/p/williamsburg-bridge-3d/
[dtsf]: https://yorkerhodes3.github.io/portfolio/p/dtsf/
[chooser]: https://yorkerhodes3.github.io/portfolio/showcase/
[ai-ledger]: https://yorkerhodes3.github.io/portfolio/ai-ledger/
[ai-ledger-json]: https://yorkerhodes3.github.io/portfolio/ai-ledger/ai-ledger.json
[all-loop]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=all&autoplay=1
[single-gallery]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=williamsburg-bridge-3d&autoplay=1
[range-loop]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=2-5&autoplay=1
[mixed-loop]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=vango,williamsburg-bridge-3d&autoplay=1
[films-loop]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=films
[span-reel]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=manhattan-bridge-noise-dumbo
[vango-reel]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=vango
[labor-reel]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=forced-labor-structural-risk-index
[epic]: https://yorkerhodes3.github.io/portfolio/showcase/index.html?reels=epic:the-missing-line
[sizzle]: https://yorkerhodes3.github.io/portfolio/showcase/index.html?reels=reel:the-missing-line
[sizzle-mp4]: https://yorkerhodes3.github.io/portfolio/media/epics/the-missing-line/reel.mp4
[sizzle-vtt]: https://yorkerhodes3.github.io/portfolio/media/epics/the-missing-line/reel.vtt
[project-reels]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=project-reels
[project-epics]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=project-epics
[ontology-reel]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=reel:agentic-ontology
[ontology-epic]: https://yorkerhodes3.github.io/portfolio/showcase/?reels=epic:agentic-ontology
[epic-mp4]: https://yorkerhodes3.github.io/portfolio/media/epics/the-missing-line/epic.mp4
[epic-vtt]: https://yorkerhodes3.github.io/portfolio/media/epics/the-missing-line/captions.vtt
[gallery-credits]: https://yorkerhodes3.github.io/portfolio/showcase/#gallery-credits
[reel-credits]: https://yorkerhodes3.github.io/portfolio/media/field-notes-credits.txt
[epic-credits]: https://yorkerhodes3.github.io/portfolio/media/epics/the-missing-line/credits.txt
[downloads]: https://yorkerhodes3.github.io/portfolio/#downloads
[portfolio-pdf]: https://yorkerhodes3.github.io/portfolio/downloads/yorke-rhodes-portfolio.pdf
[cv-pdf]: https://yorkerhodes3.github.io/portfolio/downloads/yorke-rhodes-cv.pdf
[full-bio-pdf]: https://yorkerhodes3.github.io/portfolio/downloads/yorke-rhodes-full-bio.pdf
[speaker-bio-pdf]: https://yorkerhodes3.github.io/portfolio/downloads/yorke-rhodes-speaker-bio.pdf
[capture-guide]: https://github.com/yorkerhodes3/portfolio/blob/main/docs/DRAFTING.md#live-capture-with-copilot
[capture-source]: https://github.com/yorkerhodes3/portfolio/blob/main/tools/media-review/live.mjs
[desk-guide]: https://github.com/yorkerhodes3/portfolio/blob/main/docs/DRAFTING.md#cowork-in-the-media-desk
[desk-template]: https://github.com/yorkerhodes3/portfolio/blob/main/tools/media-review/desk.html
[offline-kit]: https://github.com/yorkerhodes3/portfolio/blob/main/README.md#event-showcase
[production-kit]: https://github.com/yorkerhodes3/portfolio/blob/main/tools/reel/README.md
[style-guide]: https://github.com/yorkerhodes3/portfolio/blob/main/docs/STYLE-GUIDE.md
[social-preview]: https://yorkerhodes3.github.io/portfolio/assets/brand/og.png
[snapshot]: https://github.com/yorkerhodes3/portfolio/blob/main/catalog/snapshot.json
[catalog-review]: https://github.com/yorkerhodes3/portfolio/blob/main/catalog/REVIEW.md
[refresh-report]: https://github.com/yorkerhodes3/portfolio/blob/main/catalog/refresh-report.md
[refresh-action]: https://github.com/yorkerhodes3/portfolio/actions/workflows/refresh.yml
[deploy-action]: https://github.com/yorkerhodes3/portfolio/actions/workflows/deploy.yml
[upstream-tool]: https://github.com/yorkerhodes3/portfolio/blob/main/src/refresh/upstream-prs.mjs
