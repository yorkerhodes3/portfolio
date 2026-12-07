import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './lib.mjs';

const face = (font,pkg,file)=>`@font-face{font-family:${font};src:url(data:font/woff2;base64,${readFileSync(join(root,'node_modules','@fontsource',pkg,'files',file+'.woff2')).toString('base64')})}`;
export async function setupProjectStage(page) {
  const fonts=face('Display','bebas-neue','bebas-neue-latin-400-normal')+face('Text','inter','inter-latin-400-normal')+face('Mono','space-mono','space-mono-latin-400-normal');
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${fonts}
*{box-sizing:border-box}body{margin:0;width:1920px;height:1080px;background:#11151a;color:#f4efdf;font:36px Text,sans-serif}
.paper{background:#f4efdf;color:#172125}header,footer{position:absolute;left:76px;right:76px;display:flex;align-items:center;justify-content:space-between;gap:40px;font:24px Mono,monospace}
header{top:43px;padding-bottom:24px;border-bottom:2px solid #687375}footer{top:921px;border-top:2px solid #687375;padding-top:21px;font-size:21px}footer span:last-child{text-align:right}
#section{color:#95d7cd}.paper #section{color:#25655f}#counter{white-space:nowrap}main{position:absolute;left:76px;right:76px;top:147px;bottom:188px;display:flex;flex-direction:column;justify-content:center;gap:28px}
body.image main{width:565px}body:not(.image) main{max-width:1530px}#tag{font:30px Mono;color:#c7f65c;text-transform:uppercase}.paper #tag{color:#39674d}
h1,p{margin:0}h1{font:96px/1.03 Display,sans-serif;text-wrap:balance}p{font:43px/1.32 Text;color:#bdc9c7}.paper p{color:#354447}
.image h1{font-size:73px}.image p{font-size:31px}.opening h1{font-size:94px}#rail{position:absolute;left:76px;bottom:44px;width:1768px;height:6px;background:#465157}#rail b{height:6px;display:block;background:#95d7cd}
#mat{position:absolute;left:686px;top:166px;width:1158px;height:675px;background:#20282b;border:2px solid #627276}body:not(.image) #mat{display:none}
</style><header><span>PORTFOLIO &nbsp;/&nbsp; FIELD NOTES</span><span id="section"></span></header>
<div id="mat"></div><main><div id="tag"></div><h1></h1><p></p></main><footer><span id="counter"></span><span id="credit"></span></footer><div id="rail"><b></b></div>`);
  await page.evaluate(async()=>{await Promise.all(['Display','Text','Mono'].map(f=>document.fonts.load('36px '+f)));});
}
export async function projectPlate(page,p,c,cut,index,total) {
  await page.evaluate(({p,c,cut,index,total})=>{
    const set=(selector,text)=>document.querySelector(selector).textContent=text;
    const image=!!c.pic, paper=['decision','evidence','limit','next'].includes(c.id);
    document.body.className=[image?'image':'',paper?'paper':'',c.id].join(' ');
    set('#section',p.isCase?'PUBLIC CASE STUDY  /  SOURCE NOT YET PUBLIC':p.title);
    set('#tag',`${String(index+1).padStart(2,'0')}  /  ${c.label}`);
    set('h1',c.heading);set('main p',c.body);
    set('#counter',`${cut.toUpperCase()}  /  ${cut==='reel'?'1:30':'3:00'}`);
    set('#credit',c.detail || (p.isCase?'Approved public stills only':image?(c.pic.motion?'Recorded view · original speed, then hold':'Approved project still'):p.title));
    document.querySelector('#rail b').style.width=`${100*(index+1)/total}%`;
    const main=document.querySelector('main'), h=document.querySelector('h1'), b=document.querySelector('main p');
    h.style.fontSize=b.style.fontSize='';
    for(let i=0;i<30 && main.scrollHeight>main.clientHeight;i++){h.style.fontSize=(parseFloat(getComputedStyle(h).fontSize)*.96)+'px';b.style.fontSize=(parseFloat(getComputedStyle(b).fontSize)*.96)+'px';}
    for(const sel of ['main','header','footer']){const el=document.querySelector(sel);if(el.scrollWidth>el.clientWidth+1 || sel==='main' && el.scrollHeight>el.clientHeight+1)throw new Error(`Overflow: ${p.id} ${c.id} ${sel}`);}
    if(document.querySelector('footer').getBoundingClientRect().bottom>1023)throw new Error(`Credit overlaps rail: ${p.id} ${c.id}`);
  },{p:{id:p.id,title:p.title,isCase:p.isCase},c,cut,index,total});
  return page.screenshot({type:'png'});
}
