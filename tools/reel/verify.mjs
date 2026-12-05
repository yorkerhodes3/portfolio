import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { timeline } from './edit.mjs';
import { out, sources, json, digest, run, encode, ffprobe, info, save } from './lib.mjs';

for (const cut of (process.argv.slice(2).length ? process.argv.slice(2) : ['sizzle','epic'])) {
  const edit=timeline(cut),duration=edit.at(-1).end,dir=join(out,cut),file=join(dir,`the-missing-line-${duration}s.mp4`);
  const master=json(join(dir,'master.json')),audio=json(join(dir,'audio.json'));
  const detail=JSON.parse(run(ffprobe,['-v','error','-count_frames','-show_streams','-show_chapters','-show_format','-of','json',file]));
  const v=detail.streams.find(s=>s.codec_type==='video'),a=detail.streams.find(s=>s.codec_type==='audio'),sub=detail.streams.find(s=>s.codec_type==='subtitle');
  assert.equal(v.codec_name,'h264');assert.equal(v.pix_fmt,'yuv420p');
  assert.deepEqual([v.width,v.height,v.avg_frame_rate,Number(v.nb_read_frames)],[1920,1080,'24/1',duration*24]);
  assert.equal(a.codec_name,'aac');assert.equal(a.channels,2);assert.equal(Number(a.sample_rate),48000);
  assert.equal(sub.codec_name,'mov_text');assert.equal(sub.tags.language,'eng');
  assert.ok(Math.abs(Number(v.duration)-duration)<.05 && Math.abs(Number(a.duration)-duration)<.06);
  assert.equal(detail.chapters.length,edit.length);
  assert.deepEqual(detail.chapters.map(c=>c.tags.title),edit.map(c=>c.label));
  assert.equal(master.sha256,digest(readFileSync(file)));
  const raw=encode(['-i',join(dir,'narration.wav'),'-f','f32le','-ac','1','-ar',String(audio.rate),'pipe:1']);
  const voice=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
  assert.equal(voice.length,audio.rate*duration);
  const beds=[];
  for (const cue of edit) {
    assert.ok(cue.sources.length && cue.sources.every(s=>Object.hasOwn(sources,s)));
    if(!cue.slot) continue;
    const reserved=audio.events.some(e=>e.reserved===cue.slot);
    if(reserved){
      const bed=voice.subarray(Math.round(cue.start*audio.rate),Math.round(cue.end*audio.rate));
      assert.ok(bed.every(n=>n===0),'Quote bed contains unauthorized speech');
      assert.ok(!audio.captions.some(s=>s.start<cue.end && s.end>cue.start),'Captions over an unfilled interview');
    }
    beds.push({slot:cue.slot,start:cue.start,end:cue.end,empty:reserved});
  }
  for (const [i,s] of audio.captions.entries()){
    assert.ok(s.start>=0 && s.end>s.start && s.end<=duration);
    assert.ok(!i || s.start>=audio.captions[i-1].end-.001);
    assert.ok(s.text.split('\n').length<=2);
    assert.ok(s.end-s.start>=1.0 && s.text.split('\n').every(l=>l.length<=41),`Unreadably short or wide cue: ${s.text}`);
  }
  // Extract real encoded pictures at every scene, including three points within each demo.
  const cards=[],samples=[];
  for(const cue of edit){
    const positions=cue.clip?[.12,.51,.87]:[.53];
    const hashes=[];
    for(const [i,p]of positions.entries()){
      const at=cue.start+p*cue.seconds;
      const png=encode(['-ss',at.toFixed(3),'-i',file,'-frames:v','1','-an','-vf','scale=400:225','-c:v','png','-f','image2pipe','pipe:1']);
      const stats=await sharp(png).stats();
      assert.ok(stats.channels[0].stdev>12,`Blank/flat sample at ${at}`);
      hashes.push(digest(png));samples.push({scene:cue.id,seconds:+at.toFixed(2),image:hashes.at(-1)});
      if(i===Math.floor(positions.length/2))cards.push(png);
    }
    if(cue.clip)assert.equal(new Set(hashes).size,3,`Frozen demo: ${cue.clip}`);
  }
  const width=1216,height=Math.ceil(cards.length/3)*239;
  await sharp({create:{width,height,channels:3,background:'#11151a'}}).composite(cards.map((input,i)=>({input,left:(i%3)*405+3,top:Math.floor(i/3)*239+4}))).png().toFile(join(dir,'contact-sheet.png'));
  const decodedSub=encode(['-i',file,'-map','0:s:0','-f','srt','pipe:1']).toString().replace(/\r/g,'').trim().split(/\n\n+/);
  assert.equal(decodedSub.length,audio.captions.length);
  const clean=text=>text.replace(/<\/?font\b[^>]*>/gi,'').replace(/&amp;/g,'&').trim();
  for(const [i,block] of decodedSub.entries()){
    const lines=block.split('\n');
    assert.equal(clean(lines.slice(2).join('\n')),audio.captions[i].text,`Muxed subtitle mismatch at cue ${i+1}`);
    const stamps=lines[1].match(/\d\d:\d\d:\d\d,\d\d\d/g);
    const sec=s=>{const [h,m,t]=s.replace(',','.').split(':').map(Number);return h*3600+m*60+t;};
    assert.ok(Math.abs(sec(stamps[0])-audio.captions[i].start)<=.002 && Math.abs(sec(stamps[1])-audio.captions[i].end)<=.002,`Muxed timing mismatch at cue ${i+1}`);
  }
  for(const [id,s]of Object.entries(sources)){
    const receipt=json(join(out,'footage',id+'.json')),take=join(out,'footage',id+'.webm');
    assert.equal(receipt.sha256,digest(readFileSync(take)));
    assert.ok(receipt.passed && receipt.revision===s.revision && Number(info(take).format.duration)<60);
  }
  save(join(dir,'quality.json'),{decoded:true,seconds:duration,frames:Number(v.nb_read_frames),resolution:[v.width,v.height],audio:a.codec_name,channels:a.channels,loudnessLUFS:master.loudnessLUFS,truePeakDbTP:master.truePeakDbTP,chapters:detail.chapters.length,captions:audio.captions.length,interviews:beds,samples});
  console.log(`${cut}: decoded all ${v.nb_read_frames} frames, checked sound, subtitles, ${edit.length} chapters, ${beds.length} interview slots and the three original takes`);
}
