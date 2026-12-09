# The Missing Line — production kit

For a new subject, start with the [Field Notes style guide and project brief](../../docs/STYLE-GUIDE.md). This runbook tells you how to produce the files; the guide tells you what the shots should communicate.

Two documentary edits from **the same three public projects**: a 90-second sizzle and a three-minute extended film. The editorial spine is a theory of change, not a claim of measured social impact: **notice the gap → build something testable → invite a challenge → return to the field**. The final question belongs to a person, not the model.

This is optional local tooling. The website serves both reviewed cuts and the shorter excerpts selected for the [event showcase](../../README.md#event-showcase); it does not run a film build or ship models, encoders, stems or an edit kit. No image generation, stock music, cloud speech service or voice cloning is involved. Narration is a stock, free Kitten TTS voice; the instrumental score is synthesized in code. The FFmpeg and model binaries are tools, not redistributable assets of this portfolio.

## Individual project films

In addition to the collection film below, the [commissioned project briefs](../../config/project-film-edits.json) each supply a human question, a consequential choice, a limit and a next test. These are illustrated Field Notes films, not the gallery player exported twice. The short cut presents the question, three reviewed views and the limit. The extended cut adds the decision, trade-off, source record and proposed next test. Both include contributor and picture credits, the stock local narrator, the original procedural score and separate English captions. Short screen recordings play once at recorded speed and then hold; a document or screenshot is never described as a newly recorded interaction.

The individual Reel runs **1:13** and the Epic **2:38**. **Where the claim stops** holds for nine seconds on the same ink ground (`#11151a`) as the dark opening; it ends the Reel and precedes the Epic's next test. There is no separate **Sources and people** card. The source rail and downloadable credits stay intact. The lower-right QR links directly to `colabUrl` in [site.json](../../config/site.json), the same destination as the portfolio footer. Its modules and centered ETC wordmark use the CoLab's **secondary purple** (`#3b1878`) on **muted lavender** (`#bdb1d6`), not white. Use the [Wayfinder colors](../../src/site/css/tokens.css), keep the four-module quiet zone and high error correction, and do not cover functional patterns.

After applying an authorized media review, use the existing local voice/encoder prerequisites below, then:

```powershell
node tools\reel\project-films.mjs render agentic-ontology
node tools\reel\project-films.mjs verify agentic-ontology
node tools\reel\project-films.mjs install agentic-ontology
```

Give more IDs or `--all` for the commissioned set. Rendering uses public gallery mirrors only. The 1920×1080 H.264 masters run at 24 fps with stereo AAC and chapters. Every scene uses [the collection film's own rails](./field-notes-rails.mjs): **ETHICAL TECH COLAB**, the Field Notes running head, a source/credit line, and a ruler whose dot advances on every edit frame and resets at the next scene. The ruler moves even when the approved picture holds. The encoder reuses a lossless ruler strip for an identical timeline; it does not extend or replay the pictured action.

`verify` decodes the position of the dot in every frame and independently scans the first, middle and last frames of the claim card at 640×360. The [edit tests](./edit.test.mjs) also compare the encoded masthead, credits and ruler against the collection Reel on both ink and paper. Working plates, voice and score stay under `.work/reel/project-films/`; `install` copies only the verified cuts, VTTs, credits and build receipt into `media/project-films/<id>/`. The site builds from these files without downloading a voice or rendering a movie. A stale public record or CoLab destination withholds the project films until rebuilt; a changed MP4, credit sheet or caption file fails verification.

Private-source projects are excluded unless the owner has separately commissioned an illustrated public case-study film **and** every intended still is listed by digest in [film-case-studies.json](../../config/film-case-studies.json) and cited in the public case study. This exception has no runtime, network access, private source link or permission to include new footage. Existing collection documentary and project-excerpt restrictions do not change.

## Watch or edit the collection documentary

In the delivery directory, open `screening.html`, or open either MP4 directly. Each cut has a 1920×1080 H.264/AAC master, embedded English captions, VTT/SRT sidecars, a timecoded transcript, chapter markers, a poster from frame zero, narration and music stems, and a cue sheet. `SOURCE-GUIDE.md` gives the project credits and paper URLs. `footage/` contains the three short WebM takes and the scenario script/receipts, so a re-edit does not need a new browser capture.

| Change | Edit or supply |
| --- | --- |
| Words, shot order and duration | [edit.mjs](./edit.mjs). Durations are in seconds; the cut must sum to 90 or 180. Each spoken line is synthesized and timed independently. Overlong narration fails the build instead of being cut off. |
| Evidence and credits | [sources.json](./sources.json). Each project must exist in the reviewed public snapshot, and its approved commit must match. Supply the public paper, actual limitation, and capture entry. No private content feeds this pipeline. |
| Camera actions | [capture.mjs](./capture.mjs). Rehearse, assert real state changes, then record in a new offline profile. Do not fabricate an app response, call a live write API, or substitute a screenshot for a failed interaction. Takes are time-condensed in the movie and labeled accordingly. |
| Typography, framing, palette, motion | [art.mjs](./art.mjs). Composition is in 1920×1080 coordinates and driven by frame number, not wall-clock timers. Existing artwork and screen recordings are distinct from editorial diagrams. |
| Voice, original music, level or pace | [audio.mjs](./audio.mjs). Speech and score are separate WAVs. Quote insertion does not require modifying the compositor or changing runtime. |
| Another film | Copy the edit and source manifest; change the scenario and corresponding scene artwork. The audio mix, frame assembly, captions, loudness check, source verification and handoff helpers are reusable. |

### Interview handles (no fabricated quotes)

The delivered cuts leave the following spaces free of narration. They have a music bed and designed opening/closing picture so they also work as-is.

| Cut | Founder opening | Student close |
| --- | --- | --- |
| Sizzle | 0:00–0:05 | 1:23–1:30 |
| Epic | 0:00–0:12 | 2:48–3:00 |

Point `REEL_QUOTES` at a **local, untracked** JSON document. Example shape (paths are relative to this document; angle-bracket text is a placeholder, not something to render):

```json
{
  "epic": {
    "open": {
      "approved": true,
      "file": "approved-opening.wav",
      "credit": "<approved speaker name>",
      "transcript": "<exact words in the recording>"
    },
    "close": {
      "approved": true,
      "file": "approved-student.wav",
      "credit": "<approved student credit>",
      "transcript": "<exact words in the recording>"
    }
  }
}
```

Supply separate short excerpts under `sizzle` if desired. The mixer rejects unapproved or oversized recordings, does not synthesize quotes, and adds the supplied credit/transcript to captions. Keep at least 0.2 seconds free in the slot. Omit the environment variable to restore the music-only version. Get consent for the actual words, credit and distribution; editing an interview is not permission to imply endorsement.

## Rebuild (from the portfolio root)

Use the repository's Node version, GitHub CLI for public release/source downloads, `tar` with bzip2 support, and desktop Chrome or Playwright Chromium. The nested package lock pins the offline CPU voice runtime and the FFmpeg/FFprobe platform packages; a modern existing FFmpeg may be used by setting `FFMPEG_PATH` and `FFPROBE_PATH`. First install the root dependencies as usual.

```powershell
npm.cmd ci --prefix tools\reel --no-audit --no-fund
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
# Optional; defaults to .work\reel\delivery (ignored):
$env:REEL_OUTPUT = 'C:\path\to\your\film-delivery'
node tools\reel\prepare.mjs
node --test tools\reel\edit.test.mjs
node tools\reel\capture.mjs
node tools\reel\audio.mjs
node tools\reel\render.mjs --proof epic
node tools\reel\render.mjs
node tools\reel\verify.mjs
node tools\reel\speech-review.mjs
node tools\reel\handoff.mjs --zip
```

Check each command's exit code before continuing. `prepare` verifies Git blob IDs and the model archive digest; downloads stay in `.work/reel`. No one needs to log in to a demo. `capture` uses the original projects' standalone builds from their pinned public repositories. `render` caches exact scene/frame segments, assembles the two MP4s and normalizes the finished mix to approximately −16 LUFS, with a −2 dBTP target. One cut can be selected by passing `sizzle` or `epic` to `audio`, `render`, `verify` or `speech-review`. A shot can be retaken with `node tools\reel\capture.mjs passport`. Rebuild the relevant downstream stages after any change.

`verify` reads every encoded frame, checks audio and caption streams, cue text/timestamps, interview silence in the voice stem, duration and chapter count, and makes a sheet of **decoded master frames**. `speech-review` separately transcribes the final stereo mix locally (Whisper base.en) to flag pronunciation or intelligibility problems; use the authored captions, not the ASR transcript, for distribution. Review the frames, transcripts and actual MP4 in a player before public release, especially if you add participant voices.

### Refreshing visuals without rebuilding every scene

For visual-only edits keep the cached segments and the previously verified `footage/` takes, caption, audio and mix files. Set `REEL_OUTPUT` to the delivery directory (or a working copy); do not overwrite an approved release in place. No model download, recording or speech generation is necessary. The first render with the new cache format is cold; later renders reuse matching segments across runs.

1. Approve and refresh the gallery asset in the portfolio first. By default, the film uses the approved default full image for VANGO and the labor index; the bridge uses the credited archival photograph. To select a different gallery image, add `"highlightImage": "<image-id>"` to the corresponding project in [sources.json](./sources.json) and include the image's approved credit in `attribution`. Missing or nonpublic projects and unknown image IDs fail explicitly. Review the new image, caption, claim and on-screen credit together: a picture of a different action may require a new edit, not just an asset swap.
2. The renderer prefers the approved `motion` derivative over the still for a highlight. It decodes GIF/animated WebP into timed frames only for scenes that need rendering and chooses the frame at **edit time**, not on the browser's wall clock. Finite animations hold their last frame after their loops. Keep clips short: if an animation exceeds 96 million decoded pixels at working size, the renderer asks you to shorten or downsize it. Recorded demo chapters still require real capture receipts; a GIF isn't substituted for a failed take.
3. From the root:

   ```powershell
   node tools\reel\render.mjs --plan
   node tools\reel\render.mjs
   node tools\reel\verify.mjs
   ```

   `--plan` lists cache misses for both the sizzle and the epic without starting Chromium or encoding. Add `sizzle` or `epic` to select one. Each scene declares `pictures` and/or `clip` in [edit.mjs](./edit.mjs); its cache key includes the bytes it actually draws, visual timing, speaker credit and shared stage/font settings. An undeclared picture is a render error. For example, replacing the passport highlight changes **premise** in the sizzle and **premise + passport-intro** in the epic; replacing its recorded take changes **passport-demo** in each. Shared art/font changes invalidate all affected cuts. The final container still has to be reassembled and the audio muxed, but unchanged pictures aren't re-encoded.

4. The event player needs no combined video render when you reorder a program. To refresh just one event film, run `node tools\reel\event-excerpts.mjs "<delivery directory>" media vango` after verifying the revised master. This replaces only VANGO's excerpt and captions, and updates the shared credits. List more project IDs if needed, or omit them to export all three. Review the result before the site build. Each excerpt keeps the consecutive demo and proof chapters, with captions retimed to zero. Gallery-only highlights update with the snapshot and approved images instead. Keep the original project's credits and the [source ledger](./sources.json) with the program.

For the homepage **epic**, start with the verified epic master, not the sizzle or its excerpts. Remux without re-encoding: `ffmpeg -i the-missing-line-180s.mp4 -map 0:v:0 -map 0:a:0 -c copy -map_chapters 0 -movflags +faststart epic.mp4`. Use the epic's matching VTT rather than embedding a default subtitle track; the player's Captions control decides when it is shown. Ship those two files and their reviewed credits as described in the [site's epic registration instructions](../../README.md#event-showcase). The opening and closing interview beds remain part of the three minutes.
For the homepage **reel**, remux the verified `the-missing-line-90s.mp4` the same way as `reel.mp4`, beside the epic. Copy the **sizzle's** VTT as `reel.vtt`; do not truncate the epic or borrow its caption timing for the short cut.

### References

- [ShowOff / figureout](https://github.com/All-The-Vibes/ShowOff/tree/b550d5606675ecf79b02420d4f328fa705d57056): source-backed claims, timed cuts, sample actual frames, compare to speech. Referenced, not installed or executed. Its standard 90-second ceiling is why the extended edit uses a local compositor.
- [Kitten TTS](https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8), [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), [Playwright screencasts](https://playwright.dev/docs/api/class-screencast) and [FFmpeg](https://ffmpeg.org/). Voice and speech-review model packs are fetched from the named public release assets. No narration text or recordings are uploaded.
- Research credits, historical photo and data licenses are in [sources.json](./sources.json) and the delivery source guide. Do not relicense the authors' projects, imply peer review where it has not occurred, or present an illustrated route, guest stamp or modeled risk score as a measured improvement.
