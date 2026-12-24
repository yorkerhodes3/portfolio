# Drafting portfolio.json records

Use the [house style guide](./STYLE-GUIDE.md) for editorial voice, claim boundaries, visual treatment and credit examples. The field rules below are specific to the catalog record.

You are drafting records for Yorke E. Rhodes III's public portfolio. Each record describes an **existing** project; you are summarizing evidence, not marketing it. Write only `catalog/projects/<id>/portfolio.json` and `catalog/projects/<id>/.portfolio/*.webp` for **your assigned ids**. Do not edit anything else, do not commit, do not touch other projects.

## Inputs per project

- `.work/context/<Owner>__<repo>.json`: description, README (first 7,000 chars), contributors, `lastCommit`, `hasPages`, `homepage`, existing image paths, HTML pages.
  If the README is truncated and you need more, read it with `gh api repos/<owner>/<repo>/readme -H 'Accept: application/vnd.github.raw+json'`.
- `.work/roles.json` → `["<Owner>/<repo>"]`: computed `role` and `credits` from commit history (Yorke's accounts are `yorkerhodes3` and `yorhodes`; commits named "Yorke Rhodes III" are his).
- Picture pool `.work/pool/<id>/`:
  - `capture-N.png`: offline screenshots of the project site; `.work/captures.json` → `[id]` says which page (and section) each shows.
  - `repo-N.png` (still) or `repo-N.webp` (animated): images already in the repository; `.work/repo-images.json` → `[id]` gives each one's repository `path`.
- Schema: `catalog/schema/portfolio.schema.json`. Vocabulary: `catalog/tags.json` (only these tags, kinds, roles and evidence levels are valid).

## Fields

| Field | Rule |
| --- | --- |
| `schemaVersion` | `1` |
| `id` | The id you were given. |
| `title` | The product's name as the README presents it, not the repo slug. ≤ 80 chars. |
| `repo` | Canonical `Owner/repo` exactly as given. |
| `aliases` | Only where told (duplicates). |
| `summary` | One plain-language sentence, 20–220 chars: what it is and for whom. No hype words (revolutionary, cutting-edge, powerful, seamless). |
| `kind` | `research` (papers, reports, research knowledge bases), `decision-model` (simulations, risk/scoring models, decision support), `tool` (libraries, utilities, developer tools), `infrastructure` (platforms, self-hosting, proxies, hardware), `application` (end-user apps and interactive experiences). Pick the primary one. |
| `methodTags` | 1–4, each supported by the README: `applied-ai` (AI is used), `agentic-workloads` (agents plan/act/use tools/negotiate), `frontier-models` (explicitly uses or evaluates frontier LLMs such as Claude, GPT, Gemini), `blockchain`, `ethereum` (only if Ethereum, an EVM chain, an ERC or EIP is explicit), `decision-models` (simulation, Monte Carlo, scoring, decision support), `edge-hardware` (self-hosting, bare metal, local GPUs, devices), `open-source` (OSI license in context `license`, or the README states it is open source), `digital-twins` (3D twins or simulated environments), `provenance` (provenance, attestation, verifiable credentials, signatures), `data-visualization` (maps, dashboards or graphs are central). |
| `domainTags` | 1–3 from the domain facet, supported by the README. |
| `contribution.date` | `lastCommit.date` from context. |
| `contribution.role` | The computed role. Never upgrade it. If the README names other people as the project's creators (e.g. "Originally by @X", a student team) and Yorke has commits, use `co-built`; if Yorke has no commits it stays `advisor-prof`. |
| `contribution.roleNote` | Optional, ≤ 200 chars, factual: e.g. "Extends elvarofficial/teardown." or "Fall 2025 cohort project; Yorke advised." Only from evidence. |
| `contribution.credits` | People other than Yorke, from `roles.json` plus anyone the README credits. Clean up: drop non-people ("GitHub CLI", "pages-ai-proxy", "DropBoard", bots); merge a name-only entry with the matching login (e.g. `{ "name": "Melanie MacKew", "github": "mmelanie" }`). Use the person's real name when known, else the login. `role`: "Student researcher" for Ethical Tech CoLab cohort members when the README or context makes that clear, "Original author" for an upstream author, else "Contributor". Never list Yorke. An `advisor-prof` record must have at least one credit. |
| `narrative.problem` | The problem as it exists, from the README, 30–600 chars. |
| `narrative.decision` | One consequential design choice the README evidences (e.g. "runs entirely in the browser on synthetic data", "uses ERC-8004 registries for identity"). |
| `narrative.tradeoff` | What that choice costs or rules out. Reason from the evidence; don't invent. |
| `narrative.limitation` | An honest current limitation: stated status, prototype stage, synthetic or notional data, scope gaps, missing evaluation. |
| `narrative.caveat` | Only when a reader trying the demo must know something: synthetic data, notional/educational content, AI-generated negotiation, not legal advice, etc. ≤ 300 chars. |
| `evidence.level` | `design` (spec/plan/concept only), `working-demo` (runnable code or a working site), `evaluated-result` (the README reports an evaluation of the project's claims with outcomes: tests of those claims, benchmarks, Monte Carlo results or a study; passing unit tests or CI alone show that the code runs, which is `working-demo`), `field-use` (the README documents use with real people, e.g. in a course, summit or by an organization). Choose the highest level the evidence supports. |
| `evidence.links` | At least `{ "label": "Latest commit", "url": lastCommit.url, "date": lastCommit.date }` and `{ "label": "README", "url": "https://github.com/<repo>#readme", "date": lastCommit.date }`. Add reports, papers, results or test docs that exist in the repo as `https://github.com/<repo>/blob/<defaultBranch>/<path>` with the same date. |
| `links.source` | `https://github.com/<repo>` |
| `links.demo` | Only if the README gives a live URL that is not the GitHub Pages site (the refresh adds the Pages URL automatically when `hasPages` is true). Never invent one. |
| `images` | Exactly three distinct pictures; see below. |
| `defaultImageId` | The single most explanatory picture. It is the one printed in the portfolio PDF. |

Never invent users, metrics, deployments, partners, awards, dates or quotes. Prefer the README's own wording for facts. Write in neutral present tense about the project; don't describe Yorke.

## Pictures

1. **Look at every candidate with the `view` tool before choosing.** Skip blank, broken, error, loading or near-duplicate pictures. Captures were made offline: maps may lack basemap tiles and external data may be missing. Choose views that look intact and describe only what is visible.
2. Use pictures that explain different aspects (overview, a key interaction, a result).
3. A `repo-N.png` that is **not** an SVG: use its repository path as `src` (e.g. `"site/og-image.png"`).
   A `capture-N.png`, or a `repo-N.png` from an `.svg`: run
   `node src/build/draft-media.mjs adopt <id> .work/pool/<id>/<file> <imageId>` and use the printed `src` (`.portfolio/<imageId>.webp`).
4. If fewer than three good pictures exist, make document-excerpt cards that quote the README verbatim:
   `node src/build/draft-media.mjs excerpt <id> <imageId> "<Owner display> · <kind label>" "<short heading from README>" "<verbatim sentence(s) from README, ≤ 220 chars>"`
   then `view` the result. Use excerpt cards only to fill gaps, and quote different passages for each.
5. `id`: short, lowercase, descriptive (`graph`, `earth-view`, `report-cover`). `alt`: what is visible, 10–300 chars. `caption`: what it shows and why it matters, 5–300 chars. `credit`: e.g. "Screenshot of the Felementum site", "Image from the felementum repository", "Excerpt from the Felementum README". `source`: "screenshot of site/index.html", "repository file results/x.svg", "README excerpt".

### Animated highlights

A GIF can be **one of the three images**, including the default. Review every frame for rights, privacy, readability, and the actual change it demonstrates. An informative first frame supplies the still used for print, cards, social previews (unless overridden), and reduced motion. If the recording opens on a solid loading frame, the mirror uses the clearer of its middle and final frames for the still and thumbnail; playback keeps the original sequence and timing. Use the normal `src`, alt, caption, and credit fields. Put a public project's GIF at its reviewed repository-relative path, or adopt a reviewed local asset:

```powershell
node src\build\draft-media.mjs adopt <project-id> .work\approved-demo.gif <image-id>
```

Use the printed `.portfolio/<image-id>.webp` in the record. Adoption preserves motion; private-source records may also use an explicitly approved `.portfolio/<image-id>.gif`, never private runtime footage discovered automatically. Refresh and review as usual. The refresh writes a full still, a still thumbnail and, **only for an animation**, a separate `.motion.webp` with the frame delays and loop count. The gallery offers **Show still / Play animation** and honors reduced motion. Nothing animates merely because an unreferenced GIF is present on disk. No real project animation has been manufactured to populate the collection.

### Cowork in the media desk

Ask Copilot to open the **Project autosave** desk. It launches with `npm run media:review -- session` (append a project ID to start there). In that dedicated offline window, edits go straight into **`.work/media-review/reviews/<project-id>.json`**. There is no server, account, Downloads watcher or upload service. Nothing is applied, committed or published while you choose.

1. **Nominate.** Drag PNG, JPEG, GIF or WebP files into a project's tray, or have Copilot stage an explicitly chosen file:
   ```powershell
   npm run media:review -- suggest vango "C:\path\to\passport.gif" "Shows a sample redemption, not a real visit."
   ```
   Instead of the final note, use `--details "C:\path\to\metadata.json"` with optional `note`, `alt`, `caption`, `credit` and `source` strings. Rerun `suggest` with the same image to update its suggestion. Reload the desk after it reports **saved** to see new nominations. Only deliberately supplied files go in the tray. The limit is 16 MiB per candidate and 64 million total frame pixels, with room for a full 30-frame WebP capture up to 1,600 × 1,600.
2. **Compare.** Pick a slot, then **Try in slot**. Use **Play animation / Show still** to inspect motion and its print frame. Choose the default and leave any private note. You can move between projects; each has its own saved draft. No handoff, an omitted slot, or a slot without a pick keeps its existing picture and metadata. An omitted default keeps the current default.
3. **Queue the asset choices.** Review the selected frames, rights and privacy, check the confirmation and click **Approve for batch**. Continue to the next project. Editing an approved selection starts a new draft. You can leave fields blank for Copilot to complete later. Existing descriptions are kept for retained or byte-identical pictures; a new view gets its own candidate metadata or copy grounded in that capture and the project. A missing selected candidate is flagged, never silently replaced.
4. **Collect later.** Tell Copilot when the selections are finished. `npm run media:review -- queue` lists each approved review file, any text still needed, drafts, stale selections and projects that keep their current galleries. Copilot can then `plan <project>` and, **only when requested**, `apply <project>` using the `media:review` command, and rebuild once. Applying a replacement requires complete alt text, caption, credit and source. Inventory dates, unrelated projects and the film files are not updated.

If an old gallery file is missing, the desk first uses remaining approved media or the recorded image in the local project draft. Only if those are unavailable does it read that exact file from the **reviewed public project commit**, without credentials. Recovered previews stay in the ignored `retained/` cache until an explicit apply restores missing gallery files. Private cases can recover only from approved local images. If the original is unavailable or cannot reproduce the expected dimensions/animation, the desk reports it instead of inventing a replacement.

**Portable alternative:** `npm run media:review` still generates `.work/media-review/index.html` for an ordinary browser. That version cannot silently write into your project: use its handoff download only when exchanging files between machines. Copilot can import an existing handoff with `npm run media:review -- import "<handoff.json>"`. Keep it private; it can contain browser-added originals. A stale handoff cannot overwrite a newer gallery or coworker's review.

An upstream-maintained record can receive a review, but must be changed in its source repository. A private-source case study requires its existing owner opt-in and deliberately supplied media. If a picture URL is itself dated evidence, discuss a replacement in a draft and revise the evidence separately; the desk will not silently replace the cited artifact.

### Live capture with Copilot

1. Ask Copilot to queue public project IDs, or start it in the portfolio's VS Code terminal:
   ```powershell
   npm run media:live -- --list
   npm run media:live -- vango manhattan-bridge-noise-dumbo
   ```
   Supplying IDs preserves their order. With no IDs it uses the eligible portfolio order; `--from vango` rotates that queue to start at VANGO. Only approved public HTTPS demo links are eligible. No private case-study runtime, arbitrary URL, signed-in profile, desktop or other application is attached. Use a desktop Chrome/Edge or Playwright Chromium. Set `CHROME_PATH` if the browser isn't found.
2. In the **local control room**, choose **Open project preview**. Navigate the real project in its new guest window/tab. Use public example data; don't sign in, display confidential information or perform live writes. The program does not drive the demo for you.
3. Focus the **project preview**, hold **Alt**, tap **G** for **Grab**, then release Alt. **F8**, the top-row function key, does the same thing (Fn+F8 on some laptops). Each grab keeps the full-resolution PNG and records the next three seconds as **animated WebP**, directly from browser frames with no GIF step. Motion is sampled at 10 frames/second, at the viewport's aspect ratio, up to **1,600 pixels on the longest side**. Smaller viewports are not enlarged. Unchanged frames can share a hold, so the file may have fewer than 30 distinct frames but still loops for exactly 3 seconds. There is no audio. Continue clicking or scrolling during those three seconds. Wait for **Alt+G ready** before grabbing again. The controls and browser chrome are not in the picture. A hidden/closed tab or navigation outside the project during capture discards the pair. For an embedded third-party frame, focus the main project page to use the shortcut.
4. After three **successfully saved pairs** for a project, the control room comes forward. Choose **Capture more** (another group of three), **Next project**, or **Finish session**. Or tell Copilot “more” or “next”: `npm run media:live -- --status <session-id>` reads the last reported state and `npm run media:live -- --answer <session-id> more` (or `next`) answers only that waiting project/checkpoint. No command-line answer takes a picture. You can return to the control room and skip ahead earlier. Close the control room or use Ctrl+C to stop. There is no background screen recording.
5. Completed pairs go into the project's ignored candidate tray, never into a portfolio record. New receipts have `screenshot` and `webp` IDs pointing to `original.png` and `original.webp`, with the project, capture time and page origin/path (without query or fragment). Existing `gif` receipts and their originals remain usable and are not converted; recapture from the demo to get the higher resolution. Copilot can read `status.json` and pair receipts in `.work/media-review/sessions/<session>/`. Reopen the desk at a checkpoint or after finishing, choose **either** member for a slot, and follow the regular handoff and approval steps above.

## Finish

Validate every record: `node src/refresh/validate-cli.mjs catalog/projects/<id>/portfolio.json` must report it valid. Then reply with a table: id, title, role, evidence level, method tags, domain tags, default image, and any doubt a reviewer should check (credits, role, tags). Keep the reply under 400 words.
