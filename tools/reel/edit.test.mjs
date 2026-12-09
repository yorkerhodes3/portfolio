import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { here, cache, root, json, encode, save } from './lib.mjs';
import { timeline } from './edit.mjs';
import { sceneKey, loadPicture } from './visuals.mjs';
import { installStage } from './art.mjs';
import { installFieldNotesRails } from './field-notes-rails.mjs';
import { chromium } from 'playwright-core';
import jsQR from 'jsqr';
import sharp from 'sharp';

test('both editorial cuts have distinct, unvoiced handles and all three demo/paper pairs',()=>{
  for(const [cut,seconds,heads,tails] of [['sizzle',90,5,7],['epic',180,12,12]]){
    const edit=timeline(cut);
    assert.deepEqual([edit[0].start,edit[0].end,edit[0].slot,edit[0].lines.length],[0,heads,'open',0]);
    assert.deepEqual([edit.at(-1).start,edit.at(-1).end,edit.at(-1).slot,edit.at(-1).lines.length],[seconds-tails,seconds,'close',0]);
    for(const id of ['bridge','passport','labor']){
      assert.ok(edit.some(c=>c.clip===id && c.sources.includes(id)));
      assert.ok(edit.some(c=>c.id===`${id}-proof` && c.lines.length>0));
    }
  }
});

test('individual MP4s match the published Missing Line masthead, source rail and moving ruler on ink and paper',()=>{
  const dir=join(root,'media','project-films','agentic-ontology'), reference=join(root,'media','epics','the-missing-line','reel.mp4');
  const receipt=json(join(dir,'film.json'));
  const frame=(file,seconds)=>encode(['-ss',String(seconds),'-i',file,'-an','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
  function match(ref,actual,[left,top,width,height],label) {
    let union=0,intersection=0,error=0;
    for(let y=top;y<top+height;y++)for(let x=left;x<left+width;x++){
      const i=3*(1920*y+x);
      const ink=b=>Math.abs(.2126*(b[i]-b[0])+.7152*(b[i+1]-b[1])+.0722*(b[i+2]-b[2]))>32;
      const a=ink(ref),b=ink(actual);
      if(a||b){union++;intersection+=Number(a&&b);for(let k=0;k<3;k++)error+=Math.abs(ref[i+k]-actual[i+k]);}
    }
    assert.ok(union>100 && intersection/union>.90 && error/(3*union)<13,
      `${label}: foreground overlap ${(intersection/union).toFixed(3)}, mean RGB difference ${(error/(3*union)).toFixed(2)}`);
  }
  for(const [scene,original] of [['opening','opening'],['limit','opening'],['decision','bridge-proof']]){
    const ref=timeline('sizzle').find(c=>c.id===original);
    for(const fraction of [.25,.75]){
      const referenceFrame=frame(reference,ref.start+fraction*ref.seconds);
      for(const cut of scene==='decision'?['epic']:['reel','epic']){
        const c=receipt.cuts[cut].chapters.find(c=>c.id===scene);
        const actual=frame(join(dir,cut+'.mp4'),c.start+fraction*(c.end-c.start)), label=`${cut}/${scene}/${fraction}`;
        match(referenceFrame,actual,[68,38,510,42],label+' brand, divider and Field Notes');
        match(referenceFrame,actual,[68,1016,1784,28],label+' ticks, colored line and playhead');
        if(scene==='decision'){
          match(referenceFrame,actual,[72,962,152,38],label+' source label');
          match(referenceFrame,actual,[1530,962,320,38],label+' right-aligned maker credit');
        }
      }
    }
  }
  const longTitle=frame(join(root,'media','project-films','forced-labor-structural-risk-index','reel.mp4'),1.25);
  match(frame(reference,1.25),longTitle,[386,38,192,42],'a long project title must not shrink FIELD NOTES');
});

test('the shortened claim chapter alone carries the purple ETC code, with no closing credits chapter',()=>{
  const dir=join(root,'media','project-films','dtsf'),receipt=json(join(dir,'film.json')),url=json(join(root,'config','site.json')).colabUrl;
  assert.equal(receipt.claimUrl,url);
  const sample=(file,t)=>encode(['-ss',String(t),'-i',file,'-an','-frames:v','1','-vf','scale=640:360:flags=area,format=rgba','-f','rawvideo','pipe:1']);
  const decode=buf=>jsQR(new Uint8ClampedArray(buf.buffer,buf.byteOffset,buf.byteLength),640,360,{inversionAttempts:'dontInvert'});
  for(const [cut,seconds] of [['reel',73],['epic',158]]){
    const {chapters}=receipt.cuts[cut],limit=chapters.find(c=>c.id==='limit'),file=join(dir,cut+'.mp4');
    assert.equal(chapters.at(-1).end,seconds);assert(!chapters.some(c=>c.id==='credits'));
    assert.equal(limit.end-limit.start,9);assert.equal(chapters.at(-1).id,cut==='reel'?'limit':'next');
    assert.equal(decode(sample(file,limit.start-.5)),null);
    if(cut==='epic')assert.equal(decode(sample(file,limit.end+.5)),null);
    const pixels=sample(file,limit.start+4.5),code=decode(pixels),opening=sample(file,1);
    assert.equal(code?.data,url);
    const pixel=(buf,x,y)=>Array.from(buf.subarray(4*(640*Math.round(y)+Math.round(x)),4*(640*Math.round(y)+Math.round(x))+3));
    const near=(a,b,tolerance)=>a.every((v,i)=>Math.abs(v-b[i])<=tolerance);
    const ground=pixel(pixels,5,40);
    assert(near(ground,[17,21,26],8) && near(ground,pixel(opening,5,40),4),'claim card should share the dark film ground');
    const {topLeftCorner:tl,bottomRightCorner:br}=code.location;
    const cx=(tl.x+br.x)/2,cy=(tl.y+br.y)/2;
    const unit=(br.x-tl.x)/(17+4*code.version),finder=code.location.topLeftFinderPattern;
    assert(near(pixel(pixels,finder.x,finder.y),[59,24,120],14),'finder uses the deep CoLab purple');
    assert(near(pixel(pixels,tl.x-2*unit,finder.y),[189,177,214],14),'quiet zone is muted lavender, not white');
    const purple=(x,y)=>near(pixel(pixels,x,y),[59,24,120],32);
    let letters=0;
    for(let y=Math.round(cy)-6;y<=Math.round(cy)+6;y++)for(let x=Math.round(cx)-10;x<=Math.round(cx)+10;x++)if(purple(x,y))letters++;
    assert(letters>12,'the centered ETC lettering remains visible after encoding');
    const header=encode(['-ss','1','-i',file,'-an','-frames:v','1','-vf','crop=82:28:308:42,format=gray','-f','rawvideo','pipe:1']);
    const marked=x=>Array.from({length:28},(_,y)=>header[y*82+x]>80).some(Boolean);
    const columns=Array.from({length:82},(_,x)=>x).filter(marked).map(x=>308+x);
    const lastLetter=columns.filter(x=>x<354).at(-1),divider=columns.find(x=>x>=354);
    assert(lastLetter && divider>=372 && divider<=374 && divider-lastLetter>=21,'expected one extra Space Mono space before the masthead divider');
  }
});

test('replacing one reviewed visual or take invalidates just the scenes that draw it in either cut',()=>{
  const before = { pictures: { archival:'a',bridgeStill:'b',bookStill:'c',mapStill:'d' }, movies: {bridge:'e',passport:'f',labor:'g'} };
  const swap = (cut, changed) => timeline(cut).filter(c=>sceneKey('stage',c,null,before)!==sceneKey('stage',c,null,changed)).map(c=>c.id);
  const picture = { ...before,pictures:{ ...before.pictures,bookStill:'new moving picture' } };
  assert.deepEqual(swap('sizzle',picture),['premise']);
  assert.deepEqual(swap('epic',picture),['premise','passport-intro']);
  const take = { ...before,movies:{ ...before.movies,labor:'recaptured' } };
  for(const cut of ['sizzle','epic'])assert.deepEqual(swap(cut,take),['labor-demo']);
  const cue=timeline('epic')[0];
  assert.notEqual(sceneKey('stage',cue,null,before),sceneKey('stage',cue,{voice:'Approved name'},before));
  assert.throws(()=>sceneKey('stage',{...cue,pictures:['missing']},null,before),/Unknown visual/);
});

test('GIF highlight frames in the film follow the edit clock, including deterministic backward seeks',async t=>{
  mkdirSync(cache,{recursive:true});const tmp=mkdtempSync(join(cache,'visual-test-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const frames=await Promise.all(['#ff0000','#0000ff'].map(background=>sharp({create:{width:32,height:32,channels:3,background}}).png().toBuffer()));
  const gif=await sharp(frames,{join:{animated:true}}).gif({delay:[250,250],loop:0}).toBuffer();
  const filename=join(tmp,'approved.gif');writeFileSync(filename,gif);
  const motion=await loadPicture(filename);
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    const page=await browser.newPage({offline:true});
    await page.evaluate(installFieldNotesRails);
    await page.evaluate(installStage,{fonts:{},pictures:{bookStill:motion},movies:{},width:960,height:540});
    const cue=timeline('epic').find(c=>c.id==='passport-intro');
    async function pixel(frame){
      await page.evaluate(data=>window.drawFilmFrame(data),{cue,frame,fps:24});
      return page.locator('canvas').evaluate(el=>Array.from(el.getContext('2d').getImageData(700,270,1,1).data));
    }
    const a=await pixel(3),b=await pixel(9);
    assert.ok(a[0]>a[2]&&b[2]>b[0], 'both different GIF states reach the encoded canvas');
    assert.ok((await pixel(3)).every((n,i)=>Math.abs(n-a[i])<=2),'backward seek returns to the same frame (allow YUV-to-RGB rounding)');
  }finally{await browser.close();}
});

test('quote pickup refuses unapproved or overlong audio and captions an explicitly approved insert', t=>{
  const model=join(cache,'voice','kitten-nano-en-v0_8-int8','model.int8.onnx');
  if(!existsSync(model)){t.skip('Run prepare.mjs for the audio integration test');return;}
  mkdirSync(cache,{recursive:true});
  const tmp=mkdtempSync(join(cache,'edit-test-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const spec=join(tmp,'quotes.json'),file='alignment-tone.wav';
  const sample=seconds=>encode(['-f','lavfi','-i',`sine=frequency=300:duration=${seconds}`,'-c:a','pcm_s16le',join(tmp,file)]);
  const manifest=approved=>save(spec,{sizzle:{open:{approved,file,credit:'Audio QA',transcript:'Alignment tone.'}}});
  const mix=()=>spawnSync(process.execPath,[join(here,'audio.mjs'),'sizzle'],{encoding:'utf8',env:{...process.env,REEL_QUOTES:spec,REEL_OUTPUT:tmp}});
  sample(1.5);manifest(false);let result=mix();assert.notEqual(result.status,0);assert.match(result.stderr,/approved audio and transcript required/);
  sample(6.5);manifest(true);result=mix();assert.notEqual(result.status,0);assert.match(result.stderr,/exceeds its reserved duration/);
  sample(1.5);result=mix();assert.equal(result.status,0,result.stderr);
  const audio=json(join(tmp,'sizzle','audio.json')),event=audio.events[0];
  assert.deepEqual([event.scene,event.voice,event.spoken],['opening','Audio QA','Alignment tone.']);
  assert.ok(event.start>=0 && event.end<=5);
  assert.match(readFileSync(join(tmp,'sizzle','captions.vtt'),'utf8'),/Audio QA: Alignment tone/);
  assert.ok(audio.events.some(e=>e.reserved==='close' && e.voice===null));
});
