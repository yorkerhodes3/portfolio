import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sherpa from 'sherpa-onnx-node';
import phonemizer from 'piper-phonemize-node';
import { cache, out, digest, json, encode, save } from './lib.mjs';
import { timeline } from './edit.mjs';

const rate = 24000, tau = 2 * Math.PI;
const voiceId = 3;
const modelDir = join(cache, 'voice', 'kitten-nano-en-v0_8-int8');
let narrator;
const f32 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const floats = b => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));

function writeWav(file, frames, channels, get) {
  const size = frames * channels * 2, b = Buffer.allocUnsafe(44 + size);
  b.write('RIFF', 0); b.writeUInt32LE(size + 36, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(channels, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * channels * 2, 28); b.writeUInt16LE(channels * 2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(size, 40);
  for (let i = 0, pos = 44; i < frames; i++) for (let c = 0; c < channels; c++, pos += 2) {
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, get(i, c))) * 32767), pos);
  }
  writeFileSync(file, b);
}

function synth(text) {
  const dir = join(cache, 'speech');
  mkdirSync(dir, { recursive: true });
  const spoken = text.replaceAll('’', "'").replaceAll('Vango', 'Van Go').replaceAll('CoLab', 'Co Lab');
  const key = digest(`kitten-nano-0.8-int8|sherpa-2.0.3|${voiceId}|1.04|v2|${spoken}`);
  const file = join(dir, `${key}.f32`);
  if (existsSync(file)) return floats(readFileSync(file));
  narrator ??= new sherpa.OfflineTts({ model: { kitten: { model: join(modelDir, 'model.int8.onnx'), voices: join(modelDir, 'voices.bin'), tokens: join(modelDir, 'tokens.txt') }, numThreads: 2, provider: 'cpu' }, maxNumSentences: 1 });
  const phonemeCodepoints = phonemizer.phonemize(spoken, narrator.lang || 'en-us').filter(s => s.length);
  assert.ok(phonemeCodepoints.length, `No phonemes: ${text}`);
  const audio = narrator.generate({ text: spoken, generationConfig: new sherpa.GenerationConfig({ phonemeCodepoints, sid: voiceId, speed: 1.04, silenceScale: 0.45 }) });
  assert.equal(audio.sampleRate, rate);
  let first = 0, last = audio.samples.length - 1;
  while (first < last && Math.abs(audio.samples[first]) < 0.008) first++;
  while (last > first && Math.abs(audio.samples[last]) < 0.008) last--;
  const samples = audio.samples.slice(Math.max(0, first - 2400), Math.min(audio.samples.length, last + 3400));
  assert.ok(samples.length > rate * 0.4, `Empty voice cue: ${text}`);
  writeFileSync(file, f32(samples));
  return samples;
}

function stretch(samples, factor) {
  if (factor === 1) return samples;
  return floats(encode(['-f', 'f32le', '-ar', String(rate), '-ac', '1', '-i', 'pipe:0', '-af', `atempo=${factor.toFixed(5)}`, '-f', 'f32le', 'pipe:1'], { input: f32(samples) }));
}
function level(samples) {
  let sum = 0, peak = 0;
  for (const n of samples) { sum += n*n; peak = Math.max(peak, Math.abs(n)); }
  const rms = Math.sqrt(sum / samples.length);
  assert.ok(Number.isFinite(rms) && rms > 0.002 && peak > 0.01, 'Narration/quote contains no usable signal');
  return Math.min(0.90 / peak, 0.155 / rms);
}
const timecode = (t, sep = '.') => {
  const ms = Math.round(t * 1000);
  return `${String(Math.floor(ms/3600000)).padStart(2,'0')}:${String(Math.floor(ms/60000)%60).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}${sep}${String(ms%1000).padStart(3,'0')}`;
};
function wrap(text) {
  const lines = [''];
  for (const word of text.trim().split(/\s+/)) {
    if ((lines.at(-1) + ' ' + word).trim().length > 41 && lines.at(-1)) lines.push(word);
    else lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
  }
  return lines;
}
function captionSegments(start, end, text) {
  // Split a long sentence at balanced word boundaries, so the last word
  // doesn't flash by as a separate cue. Balance the two display lines too.
  function split(sentence) {
    const tokens=sentence.split(/\s+/);
    if(tokens.length<2)throw new Error(`Caption word is too long to display: ${sentence}`);
    return tokens.slice(1).map((_,i)=>{
      const left=tokens.slice(0,i+1).join(' '),right=tokens.slice(i+1).join(' ');
      return {parts:[left,right],cost:Math.abs(left.length-right.length)-(/[,;—:.!?]$/.test(left)?7:0)};
    }).sort((a,b)=>a.cost-b.cost)[0].parts;
  }
  function group(sentence){
    if(wrap(sentence).length<=2)return [sentence];
    return split(sentence).flatMap(group);
  }
  const groups=group(text.trim()),result=[];
  let cursor = start;
  for (const [i,sentence] of groups.entries()) {
    let lines=wrap(sentence);
    if(lines.length===2){
      const balanced=split(sentence);
      if(balanced.every(l=>l.length<=41))lines=balanced;
    }
    lines=lines.join('\n');
    const next = i===groups.length-1 ? end : cursor + (end-start)*(sentence.length+1)/(text.length+1);
    result.push({ start: cursor, end: next, text: lines }); cursor = next;
  }
  return result;
}

// Original score, synthesized from fundamentals, overtones and a seeded noise source; no sample library.
function score(edit, length, bpm) {
  const left = new Float32Array(length), right = new Float32Array(length);
  let seed = 197903, phase = 0;
  const random = () => { seed = (Math.imul(seed,1664525)+1013904223) >>> 0; return (seed/4294967296)*2-1; };
  const hz = midi => 440 * 2 ** ((midi-69)/12);
  const beat = 60/bpm, end = length/rate;
  const chords = [[50,57,64,65], [46,53,57,62], [48,55,62,67], [43,50,57,60], [50,57,62,65], [53,60,64,69], [48,55,62,64], [45,52,59,62]];
  function note(start, duration, midi, gain, pan, mode) {
    const n = Math.min(Math.floor(duration*rate), length-Math.round(start*rate));
    const off = Math.round(start*rate), f = hz(midi), L = Math.cos((pan+1)*Math.PI/4)*gain, R = Math.sin((pan+1)*Math.PI/4)*gain;
    let theta = phase; phase = (phase + 0.77) % tau;
    for(let i=0;i<n;i++) {
      const t=i/rate, remain=(n-i)/rate; let value;
      if (mode==='pad') {
        const envelope = Math.min(1,t/0.65,remain/0.8);
        value = envelope*(.60*Math.sin(theta)+.21*Math.sin(theta*2.003)+.12*Math.sin(theta*.998)+.07*Math.sin(theta*3))*(.9+.1*Math.sin(t*1.6));
      } else if (mode==='bell') {
        value = Math.min(1,t/.012,remain/.06)*Math.exp(-t*2.8)*(.72*Math.sin(theta)+.19*Math.sin(theta*2)+.09*Math.sin(theta*3.01));
      } else {
        value = Math.min(1,t/.014,remain/.10)*Math.exp(-t*4.4)*(.86*Math.sin(theta+6*(1-Math.exp(-t*22)))+.14*random()*Math.exp(-t*26));
      }
      left[off+i]+=L*value; right[off+i]+=R*value; theta+=tau*f/rate;
    }
  }
  for(let bar=0;bar*4*beat<end;bar++) {
    const start=bar*4*beat, chord=chords[bar%chords.length];
    const scene=edit.find(c=>start>=c.start && start<c.end);
    const slot=scene?.slot, resolve=scene?.id==='return';
    const drive=slot ? .27 : resolve ? .97 : .48+.43*Math.sin(Math.PI*start/end);
    chord.forEach((m,i)=>note(start,4.45*beat,m+(i===0?-12:0),(.090-i*.008)*drive,[-.32,.48,-.56,.2][i],'pad'));
    for(let k=0;k<8;k++) {
      if(slot && k%4!==0) continue;
      note(start+k*beat/2,1.9*beat,chord[[0,2,1,3,0,1,2,3][k]]+(k%3===0?12:0),.10*drive*(k%2?.58:1),k%2?.57:-.4,'bell');
    }
    if(!slot) {
      note(start,.95,31,.26*drive,0,'drum');
      if(bar%2===1) note(start+2.5*beat,.7,38,.17*drive,.22,'drum');
    }
    if(scene?.id.startsWith('passport') && bar%2===0){
      [0,1.5,3].forEach((offset,i)=>note(start+offset*beat,beat*2.8,chord[[2,1,3][i]]+12,.106,[-.48,.37,.12][i],'bell'));
    }
    if(scene?.id.startsWith('labor') || resolve){
      note(start+3*beat,.8,36,.125*drive,-.28,'drum');
      note(start+3.5*beat,.5,43,.095*drive,.38,'drum');
    }
    if(resolve){
      // The question motif returns one octave up over a broader, slower chord.
      chord.slice(1).forEach((m,i)=>note(start+.5*beat,4*beat,m+12,.047,[-.6,.14,.6][i],'pad'));
      [0,1.5,2.5].forEach((offset,i)=>note(start+offset*beat,2.7*beat,chord[[0,2,3][i]]+12,.13,[-.25,.26,.1][i],'bell'));
    }
  }
  // Let the bridge measurement gap breathe; leave both interview handles musically usable.
  for(const cue of edit) {
    for(let i=Math.round(cue.start*rate);i<Math.round(cue.end*rate);i++) {
      const t=i/rate, edge=Math.min(1,t/.8,(end-t)/2.2);
      const rest=cue.id==='bridge-proof' && t-cue.start<.8 ? .35+.65*(t-cue.start)/.8 : 1;
      left[i]*=edge*rest; right[i]*=edge*rest;
    }
  }
  return [left,right];
}

export { rate, writeWav, synth, stretch, level, timecode, captionSegments, score };

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) for (const cut of (process.argv.slice(2).length ? process.argv.slice(2) : ['sizzle','epic'])) {
  const edit = timeline(cut), duration = edit.at(-1).end, dir = join(out, cut);
  mkdirSync(dir, { recursive: true });
  const voice = new Float32Array(duration * rate), subs = [], events = [];
  const quotesFile = process.env.REEL_QUOTES;
  const quotes = quotesFile ? json(resolve(quotesFile))[cut] || {} : {};
  for (const key of Object.keys(quotes)) assert.ok(['open','close'].includes(key), `Unknown interview slot: ${key}`);
  for (const cue of edit) {
    const q = cue.slot && quotes[cue.slot];
    if (q) {
      assert.ok(q.approved === true && q.credit?.trim() && q.transcript?.trim() && q.file, `${cue.slot}: attributed, approved audio and transcript required`);
      const samples = floats(encode(['-i',resolve(dirname(resolve(quotesFile)),q.file),'-vn','-ar',String(rate),'-ac','1','-f','f32le','pipe:1']));
      assert.ok(samples.length/rate <= cue.seconds-.2, `${cue.slot}: recording exceeds its reserved duration; edit it first`);
      const gain=level(samples), start=cue.start+.1;
      for(let i=0;i<samples.length;i++) voice[Math.round(start*rate)+i]=samples[i]*gain;
      subs.push(...captionSegments(start,start+samples.length/rate,`${q.credit}: ${q.transcript}`));
      events.push({ scene: cue.id, start, end: start+samples.length/rate, voice:q.credit, file:basename(q.file), spoken:q.transcript });
      continue;
    }
    if (cue.slot) { events.push({ scene:cue.id, start:cue.start, end:cue.end, reserved:cue.slot, voice:null }); continue; }
    const phrases = cue.lines.map(synth), raw = phrases.reduce((n,p)=>n+p.length/rate,0);
    const gap = .29, lead = .58, usable = cue.seconds - lead - .50 - (phrases.length-1)*gap;
    const tempo = Math.max(1,raw/usable);
    assert.ok(tempo <= 1.20, `${cut}/${cue.id}: narration needs ${tempo.toFixed(2)}x. Shorten the copy; speech will not be clipped.`);
    let cursor = Math.round((cue.start+lead)*rate);
    for(let j=0;j<phrases.length;j++) {
      const a=stretch(phrases[j],tempo), gain=level(a), start=cursor/rate, end=(cursor+a.length)/rate;
      assert.ok(end <= cue.end-.12, `${cue.id}: voice overruns scene`);
      for(let i=0;i<a.length;i++) voice[cursor+i]=a[i]*gain;
      subs.push(...captionSegments(start,end,cue.lines[j]));
      events.push({scene:cue.id,start,end,voice:`Kitten Nano stock voice ${voiceId}`,spoken:cue.lines[j]});
      cursor += a.length + Math.round(gap*rate);
    }
    console.log(`${cut}/${cue.id}: ${raw.toFixed(1)}s speech in ${cue.seconds}s; tempo ${tempo.toFixed(2)}`);
  }
  const [l,r] = score(edit, voice.length, cut==='epic'?80:88);
  writeWav(join(dir,'narration.wav'),voice.length,1,i=>voice[i]);
  writeWav(join(dir,'score.wav'),voice.length,2,(i,ch)=>(ch?r:l)[i]);
  // Attack/release around actual spoken cues, never an abrupt scene-wide mute.
  const gain = new Float32Array(voice.length).fill(1);
  for(const e of events.filter(e=>e.spoken)) {
    for(let i=Math.max(0,Math.floor((e.start-.24)*rate));i<Math.min(gain.length,Math.ceil((e.end+.45)*rate));i++) {
      const t=i/rate, depth=Math.max(0,Math.min(1,(t-e.start+.24)/.24,(e.end+.45-t)/.45));
      gain[i]=Math.min(gain[i],1-.64*depth);
    }
  }
  writeWav(join(dir,'mix.wav'),voice.length,2,(i,ch)=>.86*voice[i]+(ch?r:l)[i]*gain[i]*.95);
  const cueText=(s,sep)=>`${timecode(s.start,sep)} --> ${timecode(s.end,sep)}\n${s.text}`;
  writeFileSync(join(dir,'captions.vtt'),'WEBVTT\n\n'+subs.map(s=>cueText(s,'.')).join('\n\n')+'\n');
  writeFileSync(join(dir,'captions.srt'),subs.map((s,i)=>`${i+1}\n${cueText(s,',')}`).join('\n\n')+'\n');
  save(join(dir,'audio.json'), { rate,duration,narrator:'Kitten TTS Nano 0.8 int8 · offline, stock synthetic voice 3',events,captions:subs });
}
