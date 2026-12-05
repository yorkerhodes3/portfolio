// An independent transcript from the final AAC mix, not from the narration text.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sherpa from 'sherpa-onnx-node';
import { out, cache, json, run, encode, digest, save } from './lib.mjs';
import { timeline } from './edit.mjs';

const kit='sherpa-onnx-whisper-base.en',dir=join(cache,'speech-review'),archive=join(dir,kit+'.tar.bz2');
mkdirSync(dir,{recursive:true});
if(!existsSync(archive))run('gh',['release','download','asr-models','--repo','k2-fsa/sherpa-onnx','--pattern',kit+'.tar.bz2','--dir',dir],{stdio:'inherit'});
assert.equal(digest(readFileSync(archive)), '475bc7052ce299c007f6d5d5407ba8601f819a2867f6eecee510ed17df581542');
const model=join(dir,kit);
if(!existsSync(join(model,'base.en-tokens.txt')))run('tar',['-xf',archive,'-C',dir]);
const asr=new sherpa.OfflineRecognizer({featConfig:{sampleRate:16000,featureDim:80},modelConfig:{whisper:{encoder:join(model,'base.en-encoder.int8.onnx'),decoder:join(model,'base.en-decoder.int8.onnx')},tokens:join(model,'base.en-tokens.txt'),numThreads:2,provider:'cpu',debug:0}});
const normalize=s=>s.toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9 ]+/g,' ').trim().split(/\s+/);
function errors(a,b){
  let row=b.map((_,i)=>i+1);row.unshift(0);
  for(let i=0;i<a.length;i++){
    const next=[i+1];
    for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+Number(a[i]!==b[j-1]));
    row=next;
  }
  return row.at(-1);
}
for(const cut of (process.argv.slice(2).length?process.argv.slice(2):['sizzle','epic'])){
  const cues=timeline(cut),audio=json(join(out,cut,'audio.json')),rows=[];
  for(const cue of cues){
    const text=audio.events.filter(e=>e.scene===cue.id&&e.spoken).map(e=>e.spoken).join(' ');
    if(!text)continue;
    const bytes=encode(['-ss',String(cue.start),'-i',join(out,cut,`the-missing-line-${audio.duration}s.mp4`),'-t',String(cue.seconds),'-vn','-ar','16000','-ac','1','-f','f32le','pipe:1']);
    const stream=asr.createStream();stream.acceptWaveform({sampleRate:16000,samples:new Float32Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))});asr.decode(stream);
    const heard=asr.getResult(stream).text.trim(),reference=normalize(text);
    rows.push({scene:cue.id,at:cue.start,expected:text,decoded:heard,wordEdits:errors(reference,normalize(heard)),referenceWords:reference.length});
    console.log(`${cut} ${cue.id}: ${heard}`);
  }
  const wer=rows.reduce((n,r)=>n+r.wordEdits,0)/rows.reduce((n,r)=>n+r.referenceWords,0);
  save(join(out,cut,'speech-review.json'),{model:'Whisper base.en int8, offline',input:'decoded final mix',note:'ASR diagnostic; not substituted for the authored captions. Proper names and numbers may transcribe differently.',wordErrorRate:wer,rows});
  assert.ok(wer<.22 && rows.every(r=>r.decoded.length>0),`Review narration intelligibility: ${Math.round(wer*100)}% word edits`);
}
