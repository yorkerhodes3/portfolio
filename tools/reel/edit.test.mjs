import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { here, cache, json, encode, save } from './lib.mjs';
import { timeline } from './edit.mjs';
import { sceneKey, loadPicture } from './visuals.mjs';
import { installStage } from './art.mjs';
import { chromium } from 'playwright-core';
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
