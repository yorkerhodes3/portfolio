import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { join, basename } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { root, cache, out, sources, json, info, encode, ffmpeg, digest, save } from './lib.mjs';
import { timeline } from './edit.mjs';
import { installStage } from './art.mjs';
import { installFieldNotesRails } from './field-notes-rails.mjs';
import { sceneKey, loadPicture } from './visuals.mjs';

const fps=24, W=1920, H=1080, segments=join(cache,'segments');
mkdirSync(segments,{recursive:true});
const args=process.argv.slice(2), proof=args.includes('--proof'), plan=args.includes('--plan');
const selected=args.filter(a=>a!=='--proof' && a!=='--plan');
assert.ok(!(proof && plan),'Choose either --proof or --plan');
const cuts=selected.length?selected:['sizzle','epic'];
const b64=(file,type)=>`data:${type};base64,${readFileSync(file).toString('base64')}`;
const fonts=Object.fromEntries([
  ['Display','bebas-neue','bebas-neue-latin-400-normal'],
  ['Text','inter','inter-latin-400-normal'],
  ['Mono','space-mono','space-mono-latin-400-normal'],
].map(([name,pkg,file])=>[name,b64(join(root,'node_modules','@fontsource',pkg,'files',file+'.woff2'),'font/woff2')]));
const archival=join(cache,'sources','bridge','assets','carousel','bridge-underside.jpg');
const picturePaths={archival},moviePaths={},hashes={pictures:{},movies:{}};
const approved=json(join(root,'catalog','snapshot.json')).projects;
for(const id of Object.keys(sources)){
  const s=sources[id],p=approved.find(p=>p.id===s.id && p.repo===s.repo && p.sourceVisibility!=='private');
  assert.ok(p,`No approved public film source for ${id}`);
  const highlightId=s.highlightImage || p.defaultImageId;
  const highlight=p.media[highlightId];
  assert.ok(highlight,`Unknown approved highlight image for ${s.id}: ${s.highlightImage}`);
  const credit=p.images.find(im=>im.id===highlightId).credit;
  const useArchive=id==='bridge' && !s.highlightImage;
  if(!useArchive && (s.highlightImage || highlight.motion))assert.ok(s.attribution.includes(credit),`Add the approved "${credit}" credit for ${s.id}/${highlightId} to sources.json attribution before rendering`);
  const slot={bridge:'bridgeStill',passport:'bookStill',labor:'mapStill'}[id];
  if (slot) picturePaths[slot]=useArchive ? archival : join(root,highlight.motion || highlight.full);
  const file=join(out,'footage',id+'.webm'), receipt=json(join(out,'footage',id+'.json'));
  assert.ok(receipt.passed && receipt.offline && receipt.changedFrames>3 && receipt.revision===sources[id].revision, `No verified demo take for ${id}`);
  hashes.movies[id]=digest(readFileSync(file));
  assert.equal(hashes.movies[id],receipt.sha256,`Take changed since capture: ${id}`);
  moviePaths[id]=file;
}
for(const [id,file] of Object.entries(picturePaths))hashes.pictures[id]=digest(readFileSync(file));
const fingerprint=digest(JSON.stringify([installStage.toString(),installFieldNotesRails.toString(),fonts,W,H,fps,'encode4']));
const segmentFile=(cut,cue,quote)=>join(segments,`${cut}-${cue.id}-${sceneKey(fingerprint,cue,quote,hashes)}.mp4`);
function measure(file){
  const cmd=spawnSync(ffmpeg,['-hide_banner','-nostdin','-i',file,'-vn','-af','loudnorm=I=-16:LRA=10:TP=-2:print_format=json','-f','null','-'],{encoding:'utf8',windowsHide:true});
  if(cmd.error)throw cmd.error;
  if(cmd.status!==0)throw new Error(cmd.stderr);
  const report=cmd.stderr.match(/\{\s*"input_i"[^}]+\}/);
  if(!report)throw new Error('Missing loudness analysis: '+file);
  return JSON.parse(report[0]);
}
const frameBuffer=async(page,cue,frame,quote)=>Buffer.from(await page.evaluate(args=>window.drawFilmFrame(args),{cue,frame,fps,quote}),'base64');

async function segment(page,cut,cue,quote,file) {
  const frames=cue.seconds*fps;
  if(existsSync(file)){
    assert.equal(Number(info(file).streams[0].nb_frames),frames,'Incomplete cached segment');
    return file;
  }
  const temp=file+'.partial.mp4';
  const proc=spawn(ffmpeg,['-y','-hide_banner','-loglevel','error','-f','image2pipe','-framerate',String(fps),'-c:v','mjpeg','-i','pipe:0','-an','-vf','scale=out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-crf','18','-preset','veryfast','-threads','4','-g',String(fps*2),'-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-video_track_timescale','24000',temp],{stdio:['pipe','ignore','pipe'],windowsHide:true});
  const done=once(proc,'close'); let stderr='',pipeError;
  proc.stderr.on('data',b=>{stderr+=b.toString();});proc.stdin.on('error',e=>{pipeError=e;});
  try {
    for(let f=0;f<frames;f+=4){
      const batch=await page.evaluate(async({cue,f,count,fps,quote})=>{
        const result=[];
        for(let n=0;n<count;n++)result.push(await window.drawFilmFrame({cue,frame:f+n,fps,quote}));
        return result;
      },{cue,f,count:Math.min(4,frames-f),fps,quote});
      for(const image of batch){
        if(pipeError)throw pipeError;
        if(!proc.stdin.write(Buffer.from(image,'base64')))await once(proc.stdin,'drain');
      }
    }
    proc.stdin.end();
    const [code]=await done;
    if(code!==0)throw new Error(`Encoder failed for ${cue.id}: ${stderr}`);
  } finally {if(proc.exitCode===null)proc.kill();}
  assert.equal(Number(info(temp).streams[0].nb_frames),frames,`Wrong frame count for ${cue.id}`);
  renameSync(temp,file);
  console.log(`${cut} / ${cue.id}  ${frames} frames`);
  return file;
}
function metadata(edit){
  const safe=s=>s.replace(/[\\;=#\n]/g,m=>'\\'+m);
  return [';FFMETADATA1','title=The Missing Line','artist=Ethical Tech CoLab portfolio','comment=Recorded public project interfaces; stock synthetic narrator and original procedural score. See the accompanying source guide.',...edit.flatMap(c=>['[CHAPTER]','TIMEBASE=1/1000',`START=${Math.round(c.start*1000)}`,`END=${Math.round(c.end*1000)}`,`title=${safe(c.label)}`])].join('\n');
}

let browser;
try{
  for(const cut of cuts){
    const edit=timeline(cut),dir=join(out,cut), duration=edit.at(-1).end;
    mkdirSync(dir,{recursive:true});
    const sound=proof && !existsSync(join(dir,'audio.json'))?{events:[]}:json(join(dir,'audio.json'));
    const quote=cue=>cue.slot?sound.events.find(e=>e.scene===cue.id&&e.spoken):undefined;
    const parts=edit.map(cue=>segmentFile(cut,cue,quote(cue)));
    const needed=edit.filter((cue,i)=>proof || !existsSync(parts[i]));
    console.log(`${cut}: ${needed.length}/${edit.length} scenes to ${proof?'proof':'render'}${needed.length?': '+needed.map(c=>c.id).join(', '):' (reuse all)'}`);
    if(plan)continue;
    let page;
    if(needed.length){
      const pictures={},movies={};
      for(const id of new Set(needed.flatMap(c=>c.pictures||[])))pictures[id]=await loadPicture(picturePaths[id]);
      for(const id of new Set(needed.filter(c=>c.clip).map(c=>c.clip)))movies[id]=b64(moviePaths[id],'video/webm');
      browser??=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
      page=await browser.newPage({viewport:{width:W,height:H},offline:true});
      await page.setContent('<!doctype html><meta charset="utf-8"><title>Film compositor</title><body style="margin:0;background:#11151a"></body>');
      await page.evaluate(installFieldNotesRails);
      await page.evaluate(installStage,{fonts,pictures,movies,width:W,height:H});
    }
    if(proof){
      const tiles=[];
      for(const [i,cue]of edit.entries()){
        const buf=await frameBuffer(page,cue,Math.floor(cue.seconds*fps*.58),quote(cue));
        tiles.push({input:await sharp(buf).resize(420,236).png().toBuffer(),left:(i%3)*424,top:Math.floor(i/3)*240});
      }
      await sharp({create:{width:1272,height:Math.ceil(edit.length/3)*240,channels:3,background:'#11151a'}}).composite(tiles).png().toFile(join(dir,'layout-proof.png'));
      await page.close();console.log(`${cut}: layout proof ready`);continue;
    }
    assert.equal(sound.duration,duration);
    for(const [i,cue] of edit.entries())await segment(page,cut,cue,quote(cue),parts[i]);
    await page?.close();
    const list=join(segments,`${cut}.ffconcat`),meta=join(dir,'chapters.ffmeta');
    writeFileSync(list,'ffconcat version 1.0\n'+parts.map(f=>`file '${basename(f)}'`).join('\n')+'\n');
    writeFileSync(meta,metadata(edit));
    const levels=measure(join(dir,'mix.wav'));
    const filter=`loudnorm=I=-16:LRA=10:TP=-2:measured_I=${levels.input_i}:measured_TP=${levels.input_tp}:measured_LRA=${levels.input_lra}:measured_thresh=${levels.input_thresh}:offset=${levels.target_offset}:linear=true`;
    const output=join(dir,`the-missing-line-${duration}s.mp4`);
    encode(['-f','concat','-safe','0','-i',basename(list),'-i',join(dir,'mix.wav'),'-f','srt','-i',join(dir,'captions.srt'),'-f','ffmetadata','-i',meta,'-map','0:v:0','-map','1:a:0','-map','2:s:0','-map_metadata','3','-map_chapters','3','-c:v','copy','-af',filter,'-c:a','aac','-b:a','192k','-ar','48000','-c:s','mov_text','-metadata:s:s:0','language=eng','-disposition:s:0','0','-movflags','+faststart','-t',String(duration),output],{cwd:segments});
    encode(['-i',output,'-frames:v','1','-q:v','2',join(dir,'poster.jpg')]);
    const m=info(output);assert.ok(Math.abs(Number(m.format.duration)-duration)<.06);
    assert.equal(Number(m.streams.find(s=>s.codec_type==='video').nb_frames),duration*fps);
    const final=measure(output);
    assert.ok(Number(final.input_i)>=-18 && Number(final.input_i)<=-14 && Number(final.input_tp)<=-1, `Audio QC failed: ${JSON.stringify(final)}`);
    save(join(dir,'master.json'),{title:'The Missing Line',cut,seconds:duration,fps,width:W,height:H,frames:duration*fps,voice:sound.narrator,loudnessLUFS:Number(final.input_i),truePeakDbTP:Number(final.input_tp),sha256:digest(readFileSync(output)),chapters:edit.map(({id,label,start,end,sources,slot})=>({id,label,start,end,sources,...(slot?{interview:slot}:{})}))});
    console.log(`${output}  ${final.input_i} LUFS / ${final.input_tp} dBTP`);
  }
}finally{await browser?.close();}
