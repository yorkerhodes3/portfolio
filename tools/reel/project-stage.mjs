import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './lib.mjs';
import { installFieldNotesRails } from './field-notes-rails.mjs';
import { projectReference } from './project-story.mjs';

export const filmFps=24, rulerTop=1016, rulerHeight=32;
function railStyle(c) {
  const paper=['decision','evidence','limit','next'].includes(c.id);
  const tone=({'question':'#95d7cd','view-1':'#95d7cd','view-2':'#ccb4f4','view-3':'#f5b16b'})[c.id] || '#c7f65c';
  return {paper,tone};
}
function railCopy(p,c,cut,index) {
  const n=String(index+1).padStart(2,'0'), label=c.label.toUpperCase();
  const section=p.isCase?'CASE STUDY   /   SOURCE NOT YET PUBLIC':c.id==='limit'?`PAPER ${n}   /   LIMIT OF THE CLAIM`:`${cut.toUpperCase()} ${n}   /   ${label}`;
  const series=(p.title.length<=42?p.title:p.id.replaceAll('-',' ')).toUpperCase();
  let tag='SOURCE   /   '+(c.pic ? (c.pic.motion?'RECORDED INTERFACE':'APPROVED STILL') :
    (c.id==='evidence' || c.id==='credits') ? c.detail : projectReference(p).label);
  const others=p.contribution.credits.map(person=>person.name), owner='Yorke E. Rhodes III';
  const people=p.contribution.role==='advisor-prof'?[...others,owner+', advisor']:[owner,...others];
  let credit=c.pic?.credit || (people.join(' · ').length<=76?people.join(' · '):`${people[0]} and collaborators · See project credits`);
  // Keep the license and archival attribution when a composite has two credit lines.
  if(c.pic && credit.length>82 && credit.includes('; ')){
    const split=credit.indexOf('; ');tag=credit.slice(0,split);credit=credit.slice(split+2);
  }
  return {section,series,tag,credit};
}

const face = (font,pkg,file)=>`@font-face{font-family:${font};src:url(data:font/woff2;base64,${readFileSync(join(root,'node_modules','@fontsource',pkg,'files',file+'.woff2')).toString('base64')})}`;
export async function setupProjectStage(page) {
  const fonts=face('Display','bebas-neue','bebas-neue-latin-400-normal')+face('Text','inter','inter-latin-400-normal')+face('Mono','space-mono','space-mono-latin-400-normal');
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${fonts}
*{box-sizing:border-box}body{margin:0;width:1920px;height:1080px;background:#11151a;color:#f4efdf;font:36px Text,sans-serif}
.paper{background:#f4efdf;color:#172125}canvas{position:absolute;inset:0;pointer-events:none}
main{position:absolute;left:76px;right:76px;top:147px;bottom:188px;display:flex;flex-direction:column;justify-content:center;gap:28px}
body.image main{width:565px}body:not(.image) main{max-width:1530px}#tag{font:30px Mono;color:#c7f65c;text-transform:uppercase}.paper #tag{color:#39674d}
h1,p{margin:0}h1{font:96px/1.03 Display,sans-serif;text-wrap:balance}p{font:43px/1.32 Text;color:#bdc9c7}.paper p{color:#354447}
.image h1{font-size:73px}.image p{font-size:31px}.opening h1{font-size:94px}
#mat{position:absolute;left:686px;top:166px;width:1158px;height:675px;background:#20282b;border:2px solid #627276}body:not(.image) #mat{display:none}
</style><canvas width="1920" height="1080"></canvas><div id="mat"></div><main><div id="tag"></div><h1></h1><p></p></main>`);
  await page.evaluate(installFieldNotesRails);
  await page.evaluate(async()=>{await Promise.all(['Display','Text','Mono'].map(f=>document.fonts.load('36px '+f)));});
}
export async function projectPlate(page,p,c,cut,index) {
  await page.evaluate(({id,c,index,style,copy})=>{
    const set=(selector,text)=>document.querySelector(selector).textContent=text;
    const image=!!c.pic, {paper,tone}=style;
    document.body.className=[image?'image':'',paper?'paper':'',c.id].join(' ');
    set('#tag',`${String(index+1).padStart(2,'0')}  /  ${c.label}`);
    set('h1',c.heading);set('main p',c.body);
    const ctx=document.querySelector('canvas').getContext('2d',{alpha:false});
    ctx.fillStyle=paper?'#f4efdf':'#11151a';ctx.fillRect(0,0,1920,1080);
    const rails=window.fieldNotesRails(ctx);
    rails.rail(copy.section,tone,paper,copy.series);
    rails.footer(copy.tag,copy.credit,0,tone,paper);
    const main=document.querySelector('main'), h=document.querySelector('h1'), b=document.querySelector('main p');
    h.style.fontSize=b.style.fontSize='';
    for(let i=0;i<30 && main.scrollHeight>main.clientHeight;i++){h.style.fontSize=(parseFloat(getComputedStyle(h).fontSize)*.96)+'px';b.style.fontSize=(parseFloat(getComputedStyle(b).fontSize)*.96)+'px';}
    if(main.scrollWidth>main.clientWidth+1 || main.scrollHeight>main.clientHeight+1)throw new Error(`Overflow: ${id} ${c.id} main`);
  },{id:p.id,c,index,style:railStyle(c),copy:railCopy(p,c,cut,index)});
  return page.screenshot({type:'png'});
}

export const rulerTimeline=edit=>edit.map(c=>({frames:c.seconds*filmFps,...railStyle(c)}));
export async function rulerImages(page,timeline) {
  const images=[];
  for(const cue of timeline){
    const frames=await page.evaluate(({cue,top,height})=>{
      const strip=document.createElement('canvas');strip.width=1920;strip.height=height;
      const ctx=strip.getContext('2d',{alpha:false}),rails=window.fieldNotesRails(ctx);
      ctx.translate(0,-top);
      return Array.from({length:cue.frames},(_,frame)=>{
        ctx.fillStyle=cue.paper?'#f4efdf':'#11151a';ctx.fillRect(0,top,strip.width,height);
        rails.ruler(frame/cue.frames,cue.tone,cue.paper);
        return strip.toDataURL('image/png').split(',')[1];
      });
    },{cue,top:rulerTop,height:rulerHeight});
    images.push(...frames.map(image=>Buffer.from(image,'base64')));
  }
  return Buffer.concat(images);
}
