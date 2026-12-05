import { writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { out, here, root, sources, sourceUrl, esc, json, run } from './lib.mjs';
import { timeline } from './edit.mjs';

const clock=n=>`${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}`;
const entries=Object.entries(sources);
const bibliography=entries.map(([id,s])=>`### ${s.title}

${s.credit}.

- [Reviewed portfolio record](https://yorkerhodes3.github.io/portfolio/p/${s.id}/) · [primary paper/report](${sourceUrl(s,s.paper)}) · [demo](${s.demo}) · [exact recorded build](${sourceUrl(s,s.entry)}).
- **What we show:** ${s.claim}
- **Where the claim stops:** ${s.limit}
- **Picture credit and treatment:** ${s.attribution}
- **Recorded interaction:** ${json(join(out,'footage',id+'.json')).actual.join(' ')}
`).join('\n');
const chapters=cut=>timeline(cut).map(c=>`| ${clock(c.start)}–${clock(c.end)} | ${c.label} | ${c.slot?'Reserved interview bed; see audio sheet':c.sources.map(k=>sources[k].title).join('; ')} |`).join('\n');
let guide=`# The Missing Line

**Ethical Tech CoLab · two research films · rough mix ready for interviews.**

A person hears a train, remembers an artwork, or reads a score. In each case a record can illuminate a decision without settling it. The editorial theory of change is **notice a gap → make a test → invite challenge → check what actually changed in the field**. This is a proposed path to better decisions, not a claim that the projects have already delivered better social outcomes.

## Edit decisions

**90-second sizzle** · a complete, stand-alone cut. The result and caveat are paired in each project beat.

| Time | Chapter | Evidence / use |
| --- | --- | --- |
${chapters('sizzle')}

**Three-minute epic** · a longer cut with the same spine, more context, and a credit sequence.

| Time | Chapter | Evidence / use |
| --- | --- | --- |
${chapters('epic')}

## Sources and public credits

${bibliography}
The editorial four-point walk graphic places sessions approximately at 207, 225, 394 and 770 metres, as the project's Noise Canyon exhibit does. The 1,482 m walk is **modeled**, not an observed person's route. The original graphic simplifies the published exhibit; the cream grid is not an acoustic heat map. VANGO's sample redemption is not evidence of physical attendance. The index sequence shows a change to an assumption and a reset, not a country-level intervention.

## Sound, rights and production

No image generators, external music, cloned voices, fabricated student statements, private invitations, or private project assets were used. Narration is new editorial text synthesized locally with [Kitten TTS Nano 0.8 int8](https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8), via [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), stock speaker 3. No ElevenLabs credentials were required or used. The music is a new stereo instrumental synthesized in code, not field audio. Typeface assets are the portfolio's Bebas Neue, Space Mono and Inter (SIL Open Font License).

All demo shots are real Chromium screencasts of the authors' pinned offline builds. The camera frames the action, condenses elapsed time and adds editorial labels; it does not draw substitute interfaces. Sources and pictures retain their existing rights. Keep the researcher and data credits with any excerpts. The film does not imply that a subject or institution endorsed it.

[All-The-Vibes/ShowOff](https://github.com/All-The-Vibes/ShowOff/tree/b550d5606675ecf79b02420d4f328fa705d57056) was a **workflow reference**, not an installed plugin: its /showoff evidence-before-render approach informed the claim ledger; its /figureout frame-and-transcript approach informed encoded-frame sampling and independent local speech checks. No online video analysis or generative media backend was used.

## Interview inserts

Use a short approved founder recording at the **opening**, and an approved student recording at the **close**, or swap speakers. Suggested interview prompts (not quotations): *What did the existing record miss?* / *What would make you revise your interpretation?* No one is credited with saying either line. Preserve consent and confirm the spelling and attribution for any recording used.
`;
for(const cut of ['sizzle','epic']){
  const dir=join(out,cut), m=json(join(dir,'master.json')),q=json(join(dir,'quality.json')),a=json(join(dir,'audio.json'));
  const speech=existsSync(join(dir,'speech-review.json'))?json(join(dir,'speech-review.json')):null;
  const text=timeline(cut).map(c=>{
    const lines=a.events.filter(e=>e.scene===c.id&&e.spoken);
    return `${clock(c.start)}–${clock(c.end)}  ${c.label}\n${lines.length?lines.map(e=>e.spoken).join(' '):'[Music only. Interview slot unfilled.]'}`;
  }).join('\n\n');
  writeFileSync(join(dir,'transcript.txt'),`THE MISSING LINE  /  ${m.seconds}s\n\n${text}\n`);
  guide+=`\n**${cut}:** ${q.interviews.map(s=>`${s.slot}: ${clock(s.start)}–${clock(s.end)} (${s.empty?'no speech':'approved insert present'})`).join('; ')}. Master: ${m.width}×${m.height}, ${m.fps} fps, ${m.frames} decoded frames, ${m.loudnessLUFS} LUFS, ${m.truePeakDbTP} dBTP. English captions are embedded and supplied as VTT/SRT; dry voice, score and premaster WAV files are alongside the video.${speech?` Independent offline Whisper diagnostic: ${(100*speech.wordErrorRate).toFixed(1)}% word edits against script (proper nouns can differ).`:''}\n`;
}
writeFileSync(join(out,'SOURCE-GUIDE.md'),guide);
const section=(cut,title)=>{
  const m=json(join(out,cut,'master.json'));
  return `<section><h2>${title}</h2><video controls preload="metadata" playsinline poster="${cut}/poster.jpg"><source src="${cut}/the-missing-line-${m.seconds}s.mp4" type="video/mp4"><track kind="captions" srclang="en" label="English" src="${cut}/captions.vtt"></video><p><a href="${cut}/the-missing-line-${m.seconds}s.mp4">Master MP4</a> · <a href="${cut}/transcript.txt">Timecoded transcript</a> · <a href="${cut}/captions.srt">Captions</a> · <a href="${cut}/contact-sheet.png">Encoded frame check</a></p></section>`;
};
writeFileSync(join(out,'screening.html'),`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The Missing Line — screening room</title><style>html{color-scheme:dark;background:#11151a;color:#f4efdf;font:17px/1.55 system-ui}body{max-width:1100px;margin:4vh auto;padding:0 5vw 4vh}h1{font-size:clamp(2.8rem,8vw,6rem);margin:0;line-height:1.05}h2{margin:1.6em 0 .3em}small,a{color:#c7f65c}video{display:block;width:100%;height:auto;background:#11151a}li{margin:.6em 0}</style><main><small>ETHICAL TECH COLAB / FIELD NOTES</small><h1>The Missing Line</h1><p>A walk under a bridge. A stamp in a book. A number that changes when you touch its assumptions.</p>${section('sizzle','01 / The 90-second sizzle')}${section('epic','02 / The three-minute epic')}<h2>Read the research</h2><ul>${entries.map(([,s])=>`<li><a href="${esc(s.read)}">${esc(s.title)}</a> — ${esc(s.credit)}</li>`).join('')}</ul><p><a href="SOURCE-GUIDE.md">Production notes, source ledger, limitations and interview handles</a></p></main></html>`);
console.log('Wrote offline screening page, cue sheets, transcripts and source/attribution guide.');
if(process.argv.includes('--zip')){
  const bundle=join(out,'the-missing-line-edit-kit.zip');
  const media=['screening.html','SOURCE-GUIDE.md','footage'];
  for(const cut of ['sizzle','epic']){
    for(const name of readdirSync(join(out,cut))) {
      if(/\.(?:mp4|wav|srt|vtt|txt|ffmeta|json|jpg)$/.test(name)||name==='contact-sheet.png')media.push(join(cut,name));
    }
  }
  const tools=readdirSync(here,{withFileTypes:true}).filter(e=>e.isFile()&&/\.(?:mjs|md|json)$/.test(e.name)).map(e=>join('tools','reel',e.name));
  run('tar',['-a','-cf',bundle,'-C',out,...media,'-C',root,...tools]);
  const files=run('tar',['-tf',bundle],{encoding:'utf8'}).trim().split('\n').map(p=>p.replace(/\\/g,'/').trim());
  for(const necessary of ['screening.html','SOURCE-GUIDE.md','sizzle/the-missing-line-90s.mp4','epic/the-missing-line-180s.mp4','tools/reel/package-lock.json','footage/bridge.webm']){
    if(!files.includes(necessary))throw new Error(`Incomplete edit kit: ${necessary}`);
  }
  if(files.some(p=>p.includes('node_modules')||p.startsWith('.work')||p.endsWith('.onnx')))throw new Error('Unexpected tool cache in edit kit');
  console.log(`Edit kit: ${files.length} entries · ${bundle}`);
}
