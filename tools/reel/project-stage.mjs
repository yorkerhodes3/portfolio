import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { encode as encodeQr, QrCodeDataType } from 'uqr';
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
    c.id==='evidence' ? c.detail : projectReference(p).label);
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
export async function setupProjectStage(page,colabUrl) {
  const fonts=face('Display','bebas-neue','bebas-neue-latin-400-normal')+face('Text','inter','inter-latin-400-normal')+face('Mono','space-mono','space-mono-latin-400-normal');
  const {size,data,types}=encodeQr(colabUrl,{ecc:'H',border:4});
  const badge={x:(size-11)/2,y:(size-7)/2,w:11,h:7};
  // The centered wordmark may replace data modules, never a finder, timing or alignment pattern.
  for(const row of types.slice(badge.y,badge.y+badge.h)){
    if(row.slice(badge.x,badge.x+badge.w).some(t=>t!==QrCodeDataType.Data))throw new Error('ETC mark overlaps a functional QR pattern.');
  }
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${fonts}
*{box-sizing:border-box}body{margin:0;width:1920px;height:1080px;background:#11151a;color:#f4efdf;font:36px Text,sans-serif}
.paper{background:#f4efdf;color:#172125}#rails{position:absolute;inset:0;pointer-events:none}
main{position:absolute;left:76px;right:76px;top:147px;bottom:188px;display:flex;flex-direction:column;justify-content:center;gap:28px}
body.image main{width:565px}body:not(.image) main{max-width:1530px}#tag{font:30px Mono;color:#c7f65c;text-transform:uppercase}.paper #tag{color:#39674d}
h1,p{margin:0}h1{font:96px/1.03 Display,sans-serif;text-wrap:balance}p{font:43px/1.32 Text;color:#bdc9c7}.paper p{color:#354447}
.image h1{font-size:73px}.image p{font-size:31px}.opening h1{font-size:94px}
#mat{position:absolute;left:686px;top:166px;width:1158px;height:675px;background:#20282b;border:2px solid #627276}body:not(.image) #mat{display:none}
body.limit main{right:480px}#lab-code{position:absolute;right:76px;bottom:170px;margin:0;text-align:center;color:#47585c;font:22px Mono,monospace}
#lab-code canvas{display:block;margin:0 auto 10px}body:not(.limit) #lab-code{display:none}
</style><canvas id="rails" width="1920" height="1080"></canvas><div id="mat"></div><main><div id="tag"></div><h1></h1><p></p></main>
<figure id="lab-code"><canvas aria-label="QR code for the Ethical Tech CoLab website"></canvas><figcaption>VISIT ETHICAL TECH COLAB</figcaption></figure>`);
  await page.evaluate(installFieldNotesRails);
  await page.evaluate(async({data,badge})=>{
    await Promise.all(['Display','Text','Mono'].map(f=>document.fonts.load('36px '+f)));
    const canvas=document.querySelector('#lab-code canvas'),unit=7;
    canvas.width=canvas.height=data.length*unit;
    const ctx=canvas.getContext('2d',{alpha:false}),purple='#5b21b6'; // Dark violet in the CoLab's official ETC icon.
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle=purple;
    data.forEach((row,y)=>row.forEach((dark,x)=>{if(dark)ctx.fillRect(x*unit,y*unit,unit,unit);}));
    ctx.fillStyle='#fff';ctx.fillRect(badge.x*unit,badge.y*unit,badge.w*unit,badge.h*unit);
    ctx.fillStyle=purple;ctx.font='800 31px Arial, Helvetica, sans-serif';ctx.textAlign='center';
    const m=ctx.measureText('ETC');
    ctx.fillText('ETC',canvas.width/2,(canvas.height+m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
  },{data,badge});
}
export async function projectPlate(page,p,c,cut,index) {
  await page.evaluate(({id,c,index,style,copy})=>{
    const set=(selector,text)=>document.querySelector(selector).textContent=text;
    const image=!!c.pic, {paper,tone}=style;
    document.body.className=[image?'image':'',paper?'paper':'',c.id].join(' ');
    set('#tag',`${String(index+1).padStart(2,'0')}  /  ${c.label}`);
    set('h1',c.heading);set('main p',c.body);
    const ctx=document.querySelector('#rails').getContext('2d',{alpha:false});
    ctx.fillStyle=paper?'#f4efdf':'#11151a';ctx.fillRect(0,0,1920,1080);
    const rails=window.fieldNotesRails(ctx);
    rails.rail(copy.section,tone,paper,copy.series);
    rails.footer(copy.tag,copy.credit,0,tone,paper);
    const main=document.querySelector('main'), h=document.querySelector('h1'), b=document.querySelector('main p');
    h.style.fontSize=b.style.fontSize='';
    for(let i=0;i<30 && main.scrollHeight>main.clientHeight;i++){h.style.fontSize=(parseFloat(getComputedStyle(h).fontSize)*.96)+'px';b.style.fontSize=(parseFloat(getComputedStyle(b).fontSize)*.96)+'px';}
    if(main.scrollWidth>main.clientWidth+1 || main.scrollHeight>main.clientHeight+1)throw new Error(`Overflow: ${id} ${c.id} main`);
    if(c.id==='limit'){
      const qr=document.querySelector('#lab-code').getBoundingClientRect();
      if(qr.left<=main.getBoundingClientRect().right || qr.bottom>=946)throw new Error(`QR overlaps claim copy or credits: ${id}`);
    }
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
