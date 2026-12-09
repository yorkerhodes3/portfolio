# Portfolio style guide: Wayfinder and Field Notes

**Use the same standard of proof, not the same story.** A reader or viewer should be able to answer four questions: Who made this? What did they actually do? What does the evidence *not* establish? What would be worth testing next?

Use **Wayfinder** for portfolio pages, galleries, previews and the illustrated PDF. Use **Field Notes** for research films in the style of *The Missing Line*. They share an editorial voice and type families; they are not the same palette or layout. Frame the project's own interface rather than redesigning it to match the portfolio.

## 1. Start with evidence, not a headline

1. **Identify the project and audience.** Use the stable ID in the [approved snapshot](../catalog/snapshot.json), not a convenient screenshot or the latest branch. Write the decision a particular person is trying to make. "Where should we put the next sound meter?" gives the viewer more to follow than "urban infrastructure innovation."
2. **Make a claim ledger.** For each consequential statement or number, record the project ID, reviewed revision, primary paper/report and section, actual demo/figure, what was observed, and what remains unknown. For a number, keep its units, denominator, date and conditions. Say whether it was measured, reported by someone else, modeled, or proposed. The [film source manifest](../tools/reel/sources.json) is a worked example; match its keys to scene IDs. A paper in a repository is not necessarily peer reviewed.
3. **Get the credit and permission right.** Take roles, dates and contributor credits from the approved record; show student authors as authors and their advisor as advisor. A commit, a public URL or the ability to open a file is not permission to republish every asset in it. Record the asset creator, link, license or specific permission, and any crop, excerpt, speed change or overlay. If a person's face, profile, voice or words are not cleared for this use, leave them out.
4. **Choose the medium the evidence supports.** A paper can support an attributed finding; an approved still can illustrate a design; a recorded action can demonstrate software behavior. None alone establishes field impact. Follow the [drafting rules](./DRAFTING.md) for `design`, `working-demo`, `evaluated-result` and `field-use`. Keep the project's stated limitation in the short cut, not just the extended credits.

**Private-source exception:** A curated public case study may show only its approved copy and images, labeled **Source not yet public**. Do not fetch its implementation, imply a live demo or label it open source. Withdrawal or a private exclusion takes precedence. The [reel preparation step](../tools/reel/prepare.mjs) accepts **public, reviewed projects only**; approval for a case-study page is not approval to feed private material into a film. Never capture a signed-in session, personal messages, private invitations or held-back originals.

A separately commissioned **illustrated public case-study film** may use the already-published record and only the stills individually pinned in the [film clearance list](../config/film-case-studies.json). Keep the source disclosure on screen. No private code, original files or runtime capture is eligible. The [individual film workflow](../tools/reel/README.md#individual-project-films) withholds both cuts when their evidence changes.

## 2. Write a decision the audience can follow

Use this sequence for a project page or a scene: **human question → consequential choice → observable result → limit → next test**. Across projects, those beats can form a theory of change: notice a gap, build something testable, let someone challenge it, then check what happens outside the model. The last step is a proposal until the evidence says otherwise.

| Write this | Not this | Why |
| --- | --- | --- |
| "A guest enters a sample code; VANGO adds a Bura Ceramics stamp. Someone who has the code need not be at the exhibition." | "VANGO verified a museum visit." | The screen proves redemption, not presence, ownership or authenticity. |
| "Four published transit-authority sessions are marked along an illustrative walk. The stretches between them were not measured." | "The CoLab measured noise along the whole route." | Attribute the readings to the measurer; a gap is not a zero. |
| "Change the combining rule and the structural-risk score moves. Restore the rule and the baseline returns." | "The intervention reduced forced labor." | A sensitivity test changes a model, not people's circumstances. |

Write the summary as one plain sentence about the work and who it is for. Use active verbs a camera or reader can verify: *select, compare, record, reset*. Define an acronym before relying on it. A headline can ask a large question; the following sentence should be small enough to check. Use the approved [site identity and bio line](../config/site.json) rather than inventing an institutional endorsement, superlative or testimonial. End with an invitation to inspect the demo or paper, or a specific next measurement.

## 3. Give each surface its own visual rules

### Web, stills and print: Wayfinder

- Use the [CSS tokens](../src/site/css/tokens.css), not project-by-project color values: plum ground (`--bg`, `#120c1a`), raised plum panels (`--card`, `#201630`), light text (`--fg`, `#f3eefb`), lime for actions (`--accent`, `#c8f04b`), violet for emphasis (`--glow`, `#7b5cff`). Use semantic evidence/status badges with text, never color alone. Bebas Neue is for display heads; Space Mono for web body, labels and counts; Inter for longer print text. Use [shared components and responsive rules](../src/site/css/site.css).
- Keep identity and portfolio period together in the header. Use the established framework order and role-first sorting described in the [portfolio README](../README.md). Make units, counts, filter destinations and overlap intelligible. Count distinct projects in a merged row, not the sum of overlapping tags. The footer separates identity, navigation and connections from inventory and source notes.
- Choose **three distinct** gallery views: an overview, an action, and a result or limitation. Set the most explanatory as default (it also prints). Write alt text for *what is visible* and a caption for *why it matters*. Credit the source. Preserve evidence at the edges: featured previews contain the entire image in 16:9; a separate social card is 1200×630. Letterbox rather than cutting off controls, scale, attribution or caveats.
- [Approved animations](./DRAFTING.md#animated-highlights) must work as a still, too. In the [event showcase](../README.md#event-showcase), introduce gallery placeholders with the dark title slide. Give the picture its full column; set the title and explanatory text in Space Mono using `--muted`. Keep captions and attribution on the project page and in the chooser's Gallery credits, not on the placeholder. Preserve alt text and private-source disclosure.
- Cut directly to an edited film's own first frame, even on repeat: no portfolio header, poster or intro slide. Show the full uncropped frame. Keep the film's credits and limits intact; sound and English captions are separate opt-ins. The home page's **Play epic** action names the full-length film and its runtime, not a short excerpt.
- Keep the illustrated portfolio PDF tied to the same snapshot, summaries and credits. The [career PDFs](../src/site/css/paper.css) deliberately use white paper, plum text/rules and a single column; don't give a CV a film title treatment. Check contrast, keyboard focus, text alternatives, mobile width and reduced motion. In print, check embedded pictures/fonts, selectable text, page breaks and working destinations.
- Offer the illustrated portfolio in its original dark format and a separate **light** PDF. The light edition keeps the cover unchanged, uses the shared warm-ivory paper tokens with plum ink for all following pages, and repeats a thin purple top rule and a dark footer with the full portfolio URL on every physical content page, including continued tables. Keep project screenshots at the same scale, with a close-fitting dark frame and near-square corners rather than a wide letterbox. Preserve attribution and evidence; do not recolor the project's own UI. This print-only option does not change the website, career PDFs or films.

### Film: Field Notes

![Four decoded film frames: a dark title beside an archival bridge photograph, the recorded noise exhibit, a light paper frame marking measurement gaps, and the four-step closing argument](./field-notes-reference.webp)

**Left to right, top row then bottom:** title at **0:04**, recorded demo at **0:54**, evidence limit at **1:01**, synthesis at **2:33** in the 180-second reference cut. The board is resized from decoded pictures, not a mockup. Photograph: Jack E. Boucher / National Park Service, [Library of Congress, HAER NY-127-7](https://www.loc.gov/item/ny0980/). Exhibit: Ethical Tech CoLab, [Silencing the Span](https://ethical-tech-colab.github.io/manhattan-bridge-noise-dumbo/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); acoustic sessions: MTA document 138061. Full source and treatment credits are in the [manifest](../tools/reel/sources.json).

| Decision | Reference setting | How to use it in another story |
| --- | --- | --- |
| Ground and ink | Film ink `#11151a`, warm paper `#f4efdf`, muted text `#a9b5b7` on dark, slate `#47585c` on light. | Dark frames introduce people, questions and real interfaces. Cut to paper to inspect evidence or the limit of a claim. Don't apply a tint that changes a demo's data colors. |
| Accents | Lime `#c7f65c` for the film's through-line; aqua `#95d7cd`, lilac `#ccb4f4`, orange `#f5b16b` distinguish field stories 01–03. | One accent per story, paired with its number and a verb. These are chapter identities, **not** good/bad or safe/danger ratings. |
| Type and rails | At 1920×1080: Bebas Neue for display, Inter for explanations and Space Mono for the rails. **ETHICAL TECH COLAB** is followed by a divider and **FIELD NOTES /** the film title. The source and maker credits sit above a 40-division ruler, with a longer mark every fifth tick. | Use the [shared reference drawing](../tools/reel/field-notes-rails.mjs) on every scene of both cuts. The header and footer rules are at y=91 and y=946; the ruler spans x=76–1844 at y=1024. Its dot follows elapsed **scene** time at 24 fps, including on held images. Do not substitute a solid scene-count bar or a player overlay. Check decoded dark and paper frames against the original. |
| Picture and hierarchy | One dominant image, question or interaction. Keep portrait UI upright; contain wide screens in a clear frame. | Start wide enough to understand the UI, move in for the action, then return to context. Don't crop out the baseline or make a simulated result look measured. |
| Motion | Frame-number-driven easing; small staggered type entries, restrained push-ins, short dips to ink (about 0.26 s in / 0.38 s out). Frame zero is a composed poster. | Move when the argument moves. Let results and limitations hold long enough to read. No flash transitions, jitter, fake loaders, or charts animated as if new observations were arriving. |
| Motif | *The Missing Line* uses a broken register line and ruler ticks: a missing observation stays missing. | Choose one visual idea from the new paper. An uncertainty band, passport page or comparison rule can organize a chapter; it must not masquerade as primary evidence. Label redrawn diagrams as **editorial**. |

**Keep:** the distinction between question, demo, evidence and inference; font roles; source rails; contrast; room for credits and quiet. **Change:** the human question, motif, authors, examples, actual UI, and what would count as a useful next test. The reference uses three projects; a film about one project can use several genuinely different decisions. Do not pad it with three versions of the same screenshot.

## 4. Build the reel as an edit, not a slideshow

| Beat | Picture and sound | What the audience learns |
| --- | --- | --- |
| Opening and premise | Composed title, existing cleared image, quiet score; space for an approved speaker. | A human situation and a question, before any technology names. |
| Field introduction | Number, verb, place or context, project name and maker. One sentence. | Whose decision is at stake and why the artifact exists. |
| Recorded demo | Rehearse in a fresh offline guest profile. Record a visible baseline, one input, the changed output, and reset if meaningful. Label archived or condensed playback. | The viewer can point to exactly what happened. Preserve the take, expected vs. actual result, source revision and hash. A failed assertion blocks the take; don't draw a replacement UI. |
| Paper / proof frame | Switch to paper, show the relevant comparison or a credited figure, identify the source and say where the claim stops. | What would require fieldwork, independent validation, permissions, or another measurement. |
| Return, credits, close | Bring the opening motif back; name a next test. Credit researchers, advisors, media and data. Leave space for an approved student or project voice. | A path the audience can question or try, not a victory the film invented. |

**Reference pacing.** The [90-second edit](../tools/reel/edit.mjs) is 5 s opening + 8 s premise + three (14 s demo + 6 s limit) pairs + 10 s return + 7 s close. The 180-second edit gives projects introductions, 18 s demos, longer limitations, a synthesis and credits. It is not the short cut played slowly. Opening/closing interview windows: **0:00–0:05 / 1:23–1:30** (short), **0:00–0:12 / 2:48–3:00** (long). Each cut must make sense on its own.

For an [individual project commission](../config/project-film-edits.json), write the question, design choice, limit and proposed next test for that project. Center the three reviewed views; show recordings at original speed, then hold for reading. If only documents or stills exist, explain what they support instead of implying a live action. The 1:13 Reel follows question → views → limit; the 2:38 Epic additionally explains the decision, trade-off and next test. Keep one extra Space Mono space after **ETHICAL TECH COLAB**, before the divider. Unlike the documentary's paper proof frames, the nine-second project claim card stays on film ink (`#11151a`) for event viewing. Reserve its lower right for the **ETC** QR: deep CoLab purple (`#3b1878`) on muted lavender (`#bdb1d6`), clear of the caveat, source rail and ruler. Leave full attribution in the credits file rather than an end card. Scan the encoded video, not just the artwork, and check its caption timings before publication.

**Sound and access.** Use an original code-composed score, let it duck around actual speech, and leave room for breaths and field evidence. Music is not a recording of the phenomenon. Reference: 88 BPM short, 80 BPM long; free local Kitten stock voice, speaker 3. Use the [audio helper](../tools/reel/audio.mjs) and pronunciation exceptions before changing voices. Shorten a line rather than rush it: the mixer rejects a required tempo above 1.20×. No image generators, cloned voices, invented quotes, or synthetic speech presented as a person's testimony. An alternate narrator or external service is a deliberate production decision, not necessary to reproduce this style.

Keep interview recordings and approvals outside Git. Require an approved file, exact transcript, speaker credit and consent for the intended distribution. Fit the recording with at least 0.2 s to spare. Without it, keep the designed picture and music: **no narration, attribution or quote captions in the reserved window**. English captions follow the spoken words, are balanced across at most two lines of 41 characters, and stay up at least one second. Never use the automatic transcript as the final caption text.

## 5. Start the next project with this brief

Copy this into the working brief or review request. It is **not** a new field in `portfolio.json`. For a single still, fill just the applicable lines.

```text
Deliverable, audience, decision the viewer faces:
Project ID / approved visibility / latest qualifying contribution date:
Reviewed repo + commit / primary paper + section or figure / public demo:
One supported claim / units and conditions / one thing it does not prove:
Makers, student researchers, advisor, asset credits and permitted uses:
Human opening / consequential choice / observable result / next field test:
Shot: baseline -> one action -> expected change -> reset; actual result:
Source of each visual: recorded UI | approved still | labeled editorial diagram:
Motif / chapter number, verb and accent / reason for any style exception:
Deliverable durations / approved voice or empty interview handles:
Verification receipts, reviewer, remaining holds, publication decision:
```

**Worked beat:** For VANGO, start with a visitor who wants to remember a work. In a fresh guest passport, enter the published `BURA01` sample and show the resulting Bura Ceramics stamp. Follow it with a light proof frame: a code can be shared, so this isn't proof of presence. Credit the student researchers and identify the advisor using the [VANGO record](../catalog/projects/vango/portfolio.json). End by asking what a real visitor study could establish. The same sequence works as three gallery captions or as an introduction, take and proof frame; the visual design need not be identical in both media.

## 6. Make it reproducible and review the actual output

Use the [production runbook](../tools/reel/README.md#rebuild-from-the-portfolio-root) for prerequisites, exact commands, environment variables and interview inputs. Use a **fresh output directory** per documentary version; retain the reference edit and its verified receipts. The collection compositor implements *The Missing Line*. The [individual edition](../tools/reel/README.md#individual-project-films) uses commissioned briefs and reviewed galleries, not arbitrary repository URLs:

1. **Preflight:** select eligible records from the snapshot, verify paper, credits, rights and revision, then populate the claim ledger and [source manifest](../tools/reel/sources.json). Withdrawn or private projects, unclear rights or a missing paper are a reason to pause or change scope, not to invent evidence.
2. **Adapt the actual edit:** update [timeline and source keys](../tools/reel/edit.mjs), [camera sizes/actions/assertions](../tools/reel/capture.mjs), [artwork, scenes and on-screen credits](../tools/reel/art.mjs), and [stills, metadata and export names](../tools/reel/render.mjs) together. Update project-specific music cues, [handoff copy/paths](../tools/reel/handoff.mjs), and [edit tests](../tools/reel/edit.test.mjs) when their assumptions change. Changing the manifest alone will not make a new film.
3. **Prepare, rehearse, record:** verify pinned public files and model checksums. Record separate short WebM takes (under a minute each), offline, with no credentials, payments or live writes. Hold the last actual frame when nothing moves. Preserve the receipts and mark partial takes as failed. **If a demo cannot be reproduced, do not call a still a recording.**
4. **Proof before mastering:** generate narration, stems and timed captions, then inspect `layout-proof.png`. Check the action is legible, no caption hides a number or credit, and the limit follows its claim in both cuts. For site/gallery changes, inspect desktop, tablet, and 320 px width, keyboard focus and the print result; use the [site's existing tests](../test/site.test.mjs).
5. **Verify the file, not just the timeline:** the reference masters are 1920×1080, 24 fps, H.264/yuv420p, 48 kHz stereo AAC, English `mov_text` plus VTT/SRT. Check 2,160 / 4,320 decoded frames, chapter order, exact target duration, caption text/timing, silence on the voice stem in empty slots, and source-take hashes. Aim for **−16 LUFS / −2 dBTP**; [mastering](../tools/reel/render.mjs) accepts −18 to −14 LUFS and peaks no higher than −1 dBTP. Inspect the [decoded contact sheet and QC](../tools/reel/verify.mjs); watch the actual interaction, not just three different frame hashes. Play the final MP4 with sound and captions. Listen to names and numbers flagged by [offline speech review](../tools/reel/speech-review.mjs); a low word-error rate isn't an editorial sign-off.
6. **Hand off and maintain:** deliver both masters, poster from frame zero, captions and transcripts, chapter/quote map, raw takes and receipts, separate score/voice/mix, source guide, screening page and editable kit. Keep caches, models, private originals and unapproved takes out of the release. Record what passed, what wasn't tested, and who approved publication. A finished render is **not** permission to post it.

For another session, start with: **“Use the `portfolio-storytelling` repository skill and the style guide. For `<project ID(s)>`, propose one sourced claim, one reproducible action and one limit per project. Show the brief and a proof frame before mastering. Do not publish.”** If the skill isn't available, open this guide directly. When the house style changes, update the shared tokens or film code, this guide, and its reference frame/check together; keep a project-specific exception in that project's brief. Do not depend on a chat transcript, a machine-specific path or an unversioned copy of the guide.
