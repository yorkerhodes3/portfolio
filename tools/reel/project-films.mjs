// Render only explicitly commissioned project edits from their already-public gallery mirrors.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { chromePath } from '../../src/build/capture.mjs';
import { filmEvidence, projectCuts, sha256 } from '../../src/lib/project-film.mjs';
import { briefs, projectCredits, projectStory } from './project-story.mjs';
import { filmFps, projectPlate, rulerImages, rulerTimeline, rulerTop, setupProjectStage } from './project-stage.mjs';
import { cache, encode, ffprobe, info, json, root, run, save } from './lib.mjs';
import { rate, writeWav, synth, stretch, level, timecode, captionSegments, score } from './audio.mjs';

const output=join(cache,'project-films'), source=json(join(root,'catalog/snapshot.json')).projects, site=json(join(root,'config/site.json'));
const [action,...ids]=process.argv.slice(2);
assert(['render','verify','install'].includes(action) && ids.length,'Usage: node tools/reel/project-films.mjs render|verify|install <project-id ... | --all>');
const targets=ids.length===1 && ids[0]==='--all'?Object.keys(briefs):ids;
assert(new Set(targets).size===targets.length && targets.every(id=>Object.hasOwn(briefs,id)),'Unknown or repeated project film ID');
const files=['reel.mp4','reel.vtt','epic.mp4','epic.vtt','credits.txt'];
const hash=file=>sha256(readFileSync(file));
const toolHash=sha256(['project-films.mjs','project-story.mjs','project-stage.mjs','field-notes-rails.mjs','audio.mjs','package-lock.json'].map(f=>hash(new URL(f,import.meta.url))).join(''));
const art=(p,cut)=>projectStory(p,cut);
const storyKey=p=>sha256(JSON.stringify([p,briefs[p.id],projectCuts,site.colabUrl,toolHash]));
function prepareBed(cut,edit) {
  const duration=projectCuts[cut],bpm=cut==='reel'?88:80;
  const beats=edit.map(({id,start,end})=>({id,start,end,...(id==='opening'?{slot:'open'}:{})}));
  const key=sha256(JSON.stringify([rate,bpm,beats,score.toString()])).slice(0,20);
  const file=join(output,`${cut}-score-${key}.wav`);
  if(!existsSync(file)){
    const [l,r]=score(beats,duration*rate,bpm),temp=file+`.${process.pid}.tmp`;
    try {
      writeWav(temp,duration*rate,2,(i,ch)=>(ch?r:l)[i]);
      if(!existsSync(file))renameSync(temp,file);
    } finally {if(existsSync(temp))unlinkSync(temp);}
  }
  return file;
}
function audio(dir,cut,edit) {
  const duration=projectCuts[cut], voice=new Float32Array(duration*rate), subs=[];
  for(const c of edit.filter(c=>c.speech)){
    const raw=synth(c.speech), speed=Math.max(1,raw.length/rate/(c.seconds-1.6));
    assert(speed<=1.2,`${cut}/${c.id} needs ${speed.toFixed(2)}x speech: ${c.speech}`);
    const s=stretch(raw,speed), gain=level(s), start=c.start+.65;
    assert(start+s.length/rate<c.end-.25,`Speech overruns ${c.id}`);
    for(let i=0,offset=Math.round(start*rate);i<s.length;i++)voice[offset+i]=s[i]*gain;
    subs.push(...captionSegments(start,start+s.length/rate,c.speech));
  }
  writeWav(join(dir,cut+'-voice.wav'),voice.length,1,i=>voice[i]);
  writeFileSync(join(dir,cut+'.vtt'),'WEBVTT\n\n'+subs.map(c=>`${timecode(c.start)} --> ${timecode(c.end)}\n${c.text}`).join('\n\n')+'\n');
  return subs;
}
const imageRect={left:688,top:168,width:1154,height:671};
const plateJpeg={quality:92,chromaSubsampling:'4:2:0'};
async function composite(plate,bytes,page,file) {
  const {left,top,width,height}=imageRect;
  const input=await sharp(bytes,{page,pages:1}).resize(width,height,{fit:'contain',background:'#20282b'}).flatten({background:'#20282b'}).jpeg({quality:93}).toBuffer();
  await sharp(plate).composite([{input,left,top}]).jpeg(plateJpeg).toFile(file);
}
async function frames(page,p,cut,edit,dir) {
  const sequence=[], add=(file,ms)=>sequence.push({file:basename(file),ms});
  for(const [i,c] of edit.entries()){
    const plate=await projectPlate(page,p,c,cut,i), file=(n=0)=>join(dir,`${cut}-${i}-${n}.jpg`);
    if(!c.pic){await sharp(plate).jpeg(plateJpeg).toFile(file());add(file(),c.seconds*1000);continue;}
    if(!c.pic.motion || c.id==='opening'){
      await composite(plate,readFileSync(c.pic.full),0,file());add(file(),c.seconds*1000);continue;
    }
    const bytes=readFileSync(c.pic.motion), meta=await sharp(bytes).metadata();
    assert(meta.pages>1 && meta.delay?.length===meta.pages && meta.delay.every(n=>n>0),c.pic.id);
    const ms=meta.delay.reduce((a,b)=>a+b,0);assert(ms<=c.seconds*1000 && ms===c.pic.motionMs);
    for(let n=0;n<meta.pages;n++){
      await composite(plate,bytes,n,file(n));
      add(file(n),meta.delay[n]+(n===meta.pages-1?c.seconds*1000-ms:0));
    }
  }
  assert.equal(sequence.reduce((n,f)=>n+f.ms,0),projectCuts[cut]*1000);
  // Time the approved pictures independently of the 24 fps editorial ruler.
  sequence.at(-1).ms-=40;sequence.push({...sequence.at(-1),ms:40});
  const list=join(dir,cut+'.ffconcat');
  writeFileSync(list,'ffconcat version 1.0\n'+sequence.map(f=>`file '${f.file}'\nduration ${(f.ms/1000).toFixed(3)}`).join('\n')+'\n');
  return list;
}
async function rulerTrack(page,edit) {
  const timeline=rulerTimeline(edit), key=sha256(JSON.stringify([toolHash,timeline])).slice(0,20);
  const file=join(output,`ruler-${key}.nut`);
  if(!existsSync(file)){
    const temp=file+`.${process.pid}.nut`;
    try {
      encode(['-f','image2pipe','-framerate',String(filmFps),'-c:v','png','-i','pipe:0','-an','-c:v','ffv1','-pix_fmt','bgr0','-threads','1',temp],
        {input:await rulerImages(page,timeline)});
      if(!existsSync(file))renameSync(temp,file);
    } finally {if(existsSync(temp))unlinkSync(temp);}
  }
  return file;
}
function master(dir,cut,edit,list,ruler,bed) {
  const seconds=projectCuts[cut], meta=join(dir,cut+'.ffmeta');
  writeFileSync(meta,';FFMETADATA1\n'+edit.map(c=>`[CHAPTER]\nTIMEBASE=1/1000\nSTART=${c.start*1000}\nEND=${c.end*1000}\ntitle=${c.label}`).join('\n')+'\n');
  const mix='[1:a]pan=stereo|c0=c0|c1=c0,volume=1.15[voice];[2:a]volume=0.36[bed];[voice][bed]amix=inputs=2,loudnorm=I=-16:LRA=10:TP=-2[a]';
  const video=`[0:v]fps=${filmFps},scale=out_color_matrix=bt709,format=yuv420p[body];[4:v]settb=1/${filmFps},setpts=N,scale=out_color_matrix=bt709,format=yuv420p[strip];[body][strip]overlay=0:${rulerTop}:shortest=1[v]`;
  encode(['-f','concat','-safe','0','-i',basename(list),'-i',join(dir,cut+'-voice.wav'),'-i',bed,'-f','ffmetadata','-i',meta,'-i',ruler,
    '-filter_complex_threads','2','-filter_complex',video+';'+mix,'-map','[v]','-map','[a]','-map_metadata','3','-map_chapters','3','-t',String(seconds),
    '-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-bf','0','-threads','3',
    '-force_key_frames',edit.map(c=>c.start).join(','),'-video_track_timescale','24000','-c:a','aac','-b:a','80k','-ar','48000','-movflags','+faststart',join(dir,cut+'.mp4')],{cwd:dir});
}
function verifyCut(dir,cut,edit) {
  const file=join(dir,cut+'.mp4'), detail=JSON.parse(run(ffprobe,['-v','error','-show_streams','-show_chapters','-of','json',file]));
  const v=detail.streams.find(s=>s.codec_type==='video'),a=detail.streams.find(s=>s.codec_type==='audio');
  assert.deepEqual([v.codec_name,v.width,v.height,v.pix_fmt,a.codec_name,a.channels,a.sample_rate],['h264',1920,1080,'yuv420p','aac',2,'48000']);
  assert(Math.abs(Number(v.duration)-projectCuts[cut])<=.045 && Math.abs(Number(a.duration)-projectCuts[cut])<=.065,`${cut} durations ${v.duration}, ${a.duration}`);
  assert.equal(v.avg_frame_rate,`${filmFps}/1`);assert.equal(Number(v.nb_frames),projectCuts[cut]*filmFps);
  // The head is the only ink above the ruler baseline. Decode that scanline
  // in every frame, including long holds, and check its actual chapter clock.
  const scan=encode(['-i',file,'-an','-vf','crop=1792:2:64:1020,scale=896:1:flags=area,format=gray','-vsync','0','-f','rawvideo','pipe:1']);
  const decodedFrames=scan.length/896;
  assert.equal(decodedFrames,projectCuts[cut]*filmFps);
  for(const c of edit)for(let f=0;f<c.seconds*filmFps;f++){
    const row=(c.start*filmFps+f)*896,bg=scan[row];let peak=0,at=0;
    for(let x=0;x<896;x++){const contrast=Math.abs(scan[row+x]-bg);if(contrast>peak){peak=contrast;at=x;}}
    const expected=76+1768*f/(c.seconds*filmFps);
    assert(peak>25 && Math.abs(65+2*at-expected)<6,`${cut}/${c.id} frame ${f}: expected ruler head at ${expected.toFixed(1)}, got ${65+2*at} (contrast ${peak})`);
  }
  assert.deepEqual(detail.chapters.map(c=>[c.tags.title,Number(c.start_time),Number(c.end_time)]),edit.map(c=>[c.label,c.start,c.end]));
  const claim=edit.find(c=>c.id==='limit'), claimFrames=claim.seconds*filmFps;
  const samples=[0,Math.floor(claimFrames/2),claimFrames-1],w=640,h=360,frameBytes=w*h*4;
  const qrFrames=encode(['-ss',String(claim.start),'-i',file,'-an','-vf',`select='${samples.map(n=>`eq(n,${n})`).join('+')}',scale=${w}:${h}:flags=area,format=rgba`,
    '-vsync','0','-frames:v',String(samples.length),'-f','rawvideo','pipe:1']);
  assert.equal(qrFrames.length,frameBytes*samples.length);
  for(const [i,n] of samples.entries()){
    const data=new Uint8ClampedArray(qrFrames.buffer,qrFrames.byteOffset+i*frameBytes,frameBytes);
    const qr=jsQR(data,w,h,{inversionAttempts:'dontInvert'});
    assert.equal(qr?.data,site.colabUrl,`${cut}: unreadable or incorrect claim QR on frame ${n}`);
    const {topLeftCorner,bottomRightCorner,topLeftFinderPattern:finder}=qr.location;
    assert(topLeftCorner.x>w*.7 && topLeftCorner.y>h*.45 && bottomRightCorner.x<w*.97 && bottomRightCorner.y<h*.85,`${cut}: QR is outside the lower-right content area`);
    const checkColor=(x,y,rgb,label)=>{
      const start=4*(w*Math.round(y)+Math.round(x));
      assert(rgb.every((value,k)=>Math.abs(data[start+k]-value)<=14),`${cut}: incorrect ${label} on claim frame ${n}`);
    };
    const module=(bottomRightCorner.x-topLeftCorner.x)/(17+4*qr.version);
    checkColor(5,40,[17,21,26],'film ground');
    checkColor(finder.x,finder.y,[59,24,120],'CoLab purple');
    checkColor(topLeftCorner.x-2*module,finder.y,[189,177,214],'QR quiet zone');
  }
  const cues=readFileSync(join(dir,cut+'.vtt'),'utf8').trim().split(/\n\n+/).slice(1);
  const plain=cues.map(s=>s.split('\n').slice(1).join(' ')).join(' ');
  assert.equal(plain,edit.filter(c=>c.speech).map(c=>c.speech).join(' ').replace(/\s+/g,' '),'Captions must match this edit');
  const cueTime=s=>s.split(':').reduce((n,x)=>n*60+Number(x),0);
  let end=0;
  for(const block of cues){
    const [range,...lines]=block.split('\n'),[start,stop]=range.split(' --> ').map(cueTime);
    assert(start>=end-.001 && stop>start && stop<=projectCuts[cut] && lines.length<=2 && lines.every(l=>l.length<=41),block);end=stop;
  }
  // Decode the final audio, rather than assuming a muxed track contains narration.
  const pcm=encode(['-i',file,'-vn','-ar','8000','-ac','1','-f','s16le','pipe:1']);
  for(const c of edit.filter(c=>c.speech)){let power=0,count=0;for(let i=Math.ceil((c.start+1)*8000)*2;i<(c.start+3)*16000;i+=2){power+=(pcm.readInt16LE(i)/32768)**2;count++;}assert(power/count>.0001,`Silent scene ${cut}/${c.id}`);}
  return {seconds:projectCuts[cut],decodedFrames,captions:cues.length,chapters:edit.map(c=>({id:c.id,start:c.start,end:c.end}))};
}
mkdirSync(output,{recursive:true});
let browser,page;
try{
  for(const id of targets){
    const rec=source.find(p=>p.id===id);assert(rec,`Not in public portfolio: ${id}`);
    const p=filmEvidence(rec,site.siteUrl);assert(p,`Uncleared or unavailable film evidence: ${id}`);
    const dir=join(output,id), receipt=join(dir,'film.json'), key=storyKey(p);mkdirSync(dir,{recursive:true});
    const valid=existsSync(receipt) && json(receipt).key===key && files.every(f=>existsSync(join(dir,f)) && json(receipt).files[f]===hash(join(dir,f)));
    if(action==='render' && !valid){
      if(!browser){browser=await chromium.launch({executablePath:chromePath()});page=await browser.newPage({offline:true,viewport:{width:1920,height:1080}});await setupProjectStage(page,site.colabUrl);}
      writeFileSync(join(dir,'credits.txt'),projectCredits(p));
      const cuts={};
      for(const cut of Object.keys(projectCuts)){
        const edit=art(p,cut),bed=prepareBed(cut,edit);
        audio(dir,cut,edit);
        const list=await frames(page,p,cut,edit,dir);master(dir,cut,edit,list,await rulerTrack(page,edit),bed);cuts[cut]=verifyCut(dir,cut,edit);
      }
      save(receipt,{id,key,evidence:sha256(JSON.stringify(p)),caseStudy:p.isCase,claimUrl:site.colabUrl,cuts,files:Object.fromEntries(files.map(f=>[f,hash(join(dir,f))]))});
      console.log(`${id}: mastered and decoded ${projectCuts.reel}s reel + ${projectCuts.epic}s epic; CoLab QR verified`);
    }else{
      assert(valid,`Project films are absent or stale: ${id}. Render first.`);
      if(action==='verify'){for(const cut of Object.keys(projectCuts))verifyCut(dir,cut,art(p,cut));}
      if(action==='install'){
        const dest=join(root,'media','project-films',id);mkdirSync(dest,{recursive:true});
        for(const f of [...files,'film.json'])copyFileSync(join(dir,f),join(dest,f));
      }
      console.log(`${id}: ${action==='render'?'reused verified cuts':action}`);
    }
  }
}finally{await browser?.close();}
