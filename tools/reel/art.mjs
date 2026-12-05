// Runs in an offline Chromium page. The camera is a pure function of the edit clock:
// no live network, animation timers, fabricated app screens or random per-frame jitter.
export async function installStage({ fonts, pictures, movies, width, height }) {
  for (const [family, url] of Object.entries(fonts)) {
    const face = new FontFace(family, `url(${url})`);
    document.fonts.add(await face.load());
  }
  const imgs = {}, vids = {}, animations = {};
  async function loadImage(src) {
    const img = new Image(); img.src = src; await img.decode(); return img;
  }
  async function loadVideo(id, src) {
    const v = document.createElement('video'); v.preload = 'auto'; v.muted = true;
    await new Promise((ok,no) => { v.onloadeddata=ok; v.onerror=()=>no(new Error(`Undecodable take: ${id}`)); v.src=src; });
    return v;
  }
  for (const [id, asset] of Object.entries(pictures)) {
    if (asset.frames) {
      let duration = 0;
      const frames = [];
      for (const f of asset.frames) { duration += f.ms; frames.push({ end: duration, img: await loadImage(f.src) }); }
      animations[id] = { frames, duration, loops: asset.loops };
      imgs[id] = frames[0].img;
    } else imgs[id] = await loadImage(asset.src);
  }
  for (const [id, src] of Object.entries(movies)) vids[id] = await loadVideo(id, src);
  let currentPictures;
  function picture(id) {
    if (!currentPictures.includes(id)) throw new Error(`Undeclared scene picture: ${id}`);
    return imgs[id];
  }
  async function seek(v, t) {
    if (Math.abs(v.currentTime-t)>.0009) await new Promise((ok,no)=>{v.onseeked=ok;v.onerror=()=>no(new Error('Seek failed'));v.currentTime=t;});
  }
  const canvas = document.createElement('canvas'); canvas.width=width; canvas.height=height;
  document.body.replaceChildren(canvas);
  const c = canvas.getContext('2d', { alpha:false });
  const W=1920,H=1080,ink='#11151a',paper='#f4efdf',muted='#a9b5b7',slate='#47585c';
  const lime='#c7f65c', lilac='#ccb4f4', orange='#f5b16b', aqua='#95d7cd';
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const ease=x=>1-(1-clamp(x))**3;
  const mix=(a,b,t)=>a+(b-a)*t;
  const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  function line(x,y,X,Y,color,lw=2) {c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=color;c.lineWidth=lw;c.stroke();}
  function dot(x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();}
  function txt(text,x,y,size,color=paper,family='Display',max=Infinity,align='left'){
    c.font=`${size}px ${family}`; c.textAlign=align; c.textBaseline='alphabetic';
    const measured=c.measureText(text).width;
    if(measured>max)c.font=`${size*max/measured}px ${family}`;
    c.fillStyle=color; c.fillText(text,x,y);
  }
  function mono(text,x,y,size=23,color=muted,max){txt(text,x,y,size,color,'Mono',max);}
  function para(text,x,y,max,size=34,color=paper,leading=1.31){
    c.font=`${size}px Text`;let row='';
    for(const word of text.split(' ')){
      if(row && c.measureText(row+' '+word).width>max){txt(row,x,y,size,color,'Text');row=word;y+=size*leading;}
      else row+=(row?' ':'')+word;
    }
    if(row)txt(row,x,y,size,color,'Text');
    return y+size*leading;
  }
  function blocks(lines,x,y,size,color,max,step=size*.89,t=2){
    for(let i=0;i<lines.length;i++){
      const k=ease((t+.12-i*.12)/.65);
      c.save();c.globalAlpha*=.22+.78*k;
      txt(lines[i],x+24*(1-k),y+i*step+(1-k)*18,size,color,'Display',max);c.restore();
    }
  }
  function photo(img,x,y,w,h,zoom=1,px=.5,py=.5,contain=false){
    const iw=img.videoWidth||img.naturalWidth,ih=img.videoHeight||img.naturalHeight;
    const scale=(contain?Math.min(w/iw,h/ih):Math.max(w/iw,h/ih))*zoom;
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.drawImage(img,x+(w-iw*scale)*px,y+(h-ih*scale)*py,iw*scale,ih*scale);c.restore();
  }
  function grid(x,y,w,h,color,step=62){
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
    for(let xx=x;xx<=x+w;xx+=step)line(xx,y,xx,y+h,color,1);
    for(let yy=y;yy<=y+h;yy+=step)line(x,yy,x+w,yy,color,1);
    c.restore();
  }
  function border(x,y,w,h,color){c.strokeStyle=color;c.lineWidth=2;c.strokeRect(x,y,w,h);}
  function ticks(x,y,w,p,accent){
    line(x,y,x+w,y,'#465157',2);
    for(let i=0;i<=40;i++){const xx=x+w*i/40;line(xx,y,xx,y+(i%5?6:14),i/40<=p?accent:'#657277',1.6);}
    line(x,y,x+w*clamp(p),y,accent,3);dot(x+w*clamp(p),y,4,accent);
  }
  function rail(id,p,tone,light=false){
    const col=light?slate:muted, fg=light?ink:paper;
    mono('ETHICAL TECH COLAB',76,66,25,fg);
    line(358,45,358,68,col,1.5);
    mono('FIELD NOTES   /   THE MISSING LINE',390,66,22,col);
    txt(id,1844,66,23,light?ink:tone,'Mono',635,'right');
    line(76,91,1844,91,light?'#b7b6a9':'#3b464c',1.5);
  }
  function footer(tag,credit,p,accent,light=false){
    const col=light?slate:muted;
    line(76,946,1844,946,light?'#aaa99c':'#455057',1.5);
    mono(tag,76,990,22,light?ink:accent,730);
    txt(credit,1844,990,22,col,'Mono',975,'right');ticks(76,1024,1768,p,light?'#596a45':accent);
  }
  function field(p,t,accent=lime) {
    grid(0,0,W,H,'rgba(172,199,192,.055)',80);
    // A register line, used throughout the film, breaks rather than interpolating a missing reading.
    const y=802,x=76,w=1768;
    for(let i=0;i<84;i++){
      const xx=x+i*w/83,amp=6+47*Math.abs(Math.sin(.16*i+t*.22))*Math.exp(-(((i-25)/20)**2));
      if(i>42&&i<56)continue;
      line(xx,y-amp,xx,y+amp,i/83<p?accent:'#364049',2);
    }
  }
  function opening(cue,t,p,quote){
    rect(0,0,W,H,ink);grid(0,94,1050,850,'#1d252b',74);
    const x=1095;photo(picture('archival'),x,93,749,824,1.04+.035*p,.48,.30);
    c.save();c.globalAlpha=.12;rect(x,93,749,824,'#92b3ab');c.restore();
    rect(x,93,8,824,lime);rail('RESEARCH FILM    /    01',p,lime);
    mono('A CITY  /  A GALLERY  /  A MODEL',79,193,25,lime);
    blocks(['THE','MISSING','LINE'],74,391,189,paper,960,152,t);
    line(82,757,395+190*p,757,lime,5);line(489+190*p,757,959,757,'#495557',2);
    para(quote?quote.voice:'Three research stories. One decision at a time.',80,855,934,35,paper);
    footer('HAER NY-127-7  /  LIBRARY OF CONGRESS','Jack E. Boucher · National Park Service',p,lime);
  }
  function premise(t,p){
    rect(0,0,W,H,ink);field(p,t,aqua);rail('PROLOGUE    /    THE QUESTION',p,aqua);
    mono('01     A SOUND',78,181,23,aqua);mono('02     A VISIT',685,181,23,lilac);mono('03     A SCORE',1286,181,23,orange);
    const cards=[[picture('bridgeStill'),.35],[picture('bookStill'),.45],[picture('mapStill'),.5]];
    for(let i=0;i<3;i++){
      const x=76+i*600;
      const beat=clamp(1-Math.abs(p*3.35-i-.35)),accent=[aqua,lilac,orange][i];
      photo(cards[i][0],x,215,568,286,1.01+.04*p+.025*beat,.5,cards[i][1]);
      c.save();c.globalAlpha=.24*(1-beat);rect(x,215,568,286,ink);c.restore();
      border(x,215,568,286,'#53605e');rect(x,215,568,4,accent);
      rect(x,511,568*clamp(p*3.35-i),4,accent);
    }
    blocks(['WHAT GETS LEFT OUT?'],76,704,145,paper,1760,124,t);
    mono('A gap in the record is a question, not an answer.',78,889,31,muted,1690);
    footer('THREE RESEARCH RECORDS   /   ONE THROUGH-LINE','Portfolio images · source guide accompanies both cuts',p,aqua);
  }
  const projects={
    bridge:{n:'01',color:aqua,verb:'NOTICE',name:'Silencing the Span',short:'Brooklyn / Rail noise',card:['LISTEN TO','THE GAPS.'],fact:'Four published measurement sessions along an illustrative walk.',limit:'Not a continuous sound survey.',credit:'Yorke E. Rhodes III',ref:'IDEA-CONCEPT · MTA document 138061'},
    passport:{n:'02',color:lilac,verb:'REMEMBER',name:'VANGO / Art Passport',short:'The gallery / Art & memory',card:['A VISIT','YOU KEEP.'],fact:'A sample code becomes a dated entry in a guest passport.',limit:'A stamp is not proof of presence or title.',credit:'Melanie MacKew · Carolina Moron | Advisor: Yorke E. Rhodes III',ref:'VANGO paper · §§1, 4, 10'},
    labor:{n:'03',color:orange,verb:'CHALLENGE',name:'Forced Labor Structural Risk Index',short:'The index / Labor rights',card:['QUESTION','THE SCORE.'],fact:'A different combining rule can give a different structural-risk score.',limit:'Conditions, not prevalence.',credit:'Carolina Moron · aml1045, contributor | Advisor: Yorke E. Rhodes III',ref:'FLSRI paper · §§1.2–1.4, 1.8'},
  };
  function intro(key,t,p){
    const a=projects[key];rect(0,0,W,H,ink);rail(`${a.n}   /   ${a.verb}`,p,a.color);
    const image=picture({bridge:'bridgeStill',passport:'bookStill',labor:'mapStill'}[key]);
    const x=key==='passport'?1080:1000;
    if(key==='labor'){
      rect(x,140,1844-x,735,'#242c30');
      photo(image,x,165,1844-x,575,1,.5,.5,true);
      mono(`PORTFOLIO ${animations.mapStill?'ANIMATION':'STILL'}   /   COUNTRY-LEVEL MODEL`,x+29,830,21,a.color,1844-x-58);
    }else photo(image,x,140,1844-x,735,1.02+.055*p,.49,.45);
    border(x,140,1844-x,735,'#566063');
    rect(76,150,13,32,a.color);mono(`FIELD ${a.n}   /   ${a.short.toUpperCase()}`,107,177,23,a.color,810);
    blocks(a.card,71,410,160,paper,x-132,145,t);
    para(a.fact,79,711,x-176,35,muted);
    mono(a.name,79,874,25,a.color,x-140);
    footer('PAPER   /   '+a.ref,a.credit,p,a.color);
  }
  function demo(key,t,p){
    const a=projects[key],v=vids[key];rect(0,0,W,H,ink);grid(0,95,W,840,'#1d2529',64);
    rail(`TAKE ${a.n}   /   RECORDED DEMO`,p,a.color);
    if(key==='passport'){
      const x=1080,y=125,w=735,h=781;
      rect(x,y,w,h,'#292a36');grid(x,y,w,h,'#373544',45);
      photo(v,x,y,w,h,1,.5,.5,true);border(x,y,w,h,'#706777');
      mono('GUEST MODE   /   SAMPLE CODE',78,190,26,a.color);
      blocks(['A CODE.','A PAGE.','A MEMORY.'],75,370,145,paper,950,122,t);
      para('The demo collects a sample Bura Ceramics stamp. No account. No claim of ownership.',79,705,840,39,muted);
      mono('VANGO   /   STUDENT RESEARCH PROTOTYPE',80,885,23,a.color,935);
    } else {
      // Cut in to the actual interface for the central action, then pull back for its limitation.
      const focus=ease((p-.28)/.07)*(1-ease((p-.68)/.07));
      const x=75,y=207,w=1330+435*focus,h=700;
      txt(a.name.toUpperCase(),74,172,67,paper,'Display',1700);
      const sx=1452;c.save();c.globalAlpha=1-focus;mono('READ THE FRAME',sx,260,23,a.color);
      const lines=key==='bridge'?['FOUR','SESSIONS.']:['ONE','WHAT-IF.'];
      blocks(lines,sx,411,98,paper,396,83,t);
      const fy=para(a.fact,sx,563,374,31,paper);
      line(sx,fy+8,sx+338,fy+8,'#556162',1.5);para(a.limit,sx,fy+62,374,28,a.color);c.restore();
      rect(x,y,w,h,'#273035');photo(v,x,y,w,h,1+.23*focus,.47,.42,true);border(x,y,w,h,'#8e9994');
    }
    footer(`ARCHIVED INTERFACE ${a.n}   /   PLAYBACK CONDENSED`,a.credit,p,a.color);
  }
  function proof(key,t,p){
    const a=projects[key],x=76;
    rect(0,0,W,H,paper);grid(75,130,1770,765,'#e1ddcf',63);rail(`PAPER ${a.n}   /   LIMIT OF THE CLAIM`,p,a.color,true);
    if(key==='bridge'){
      mono('FROM THE PUBLISHED RECORD',x,179,25,slate);
      blocks(['WHERE WOULD YOU','PUT THE NEXT METER?'],71,327,130,ink,1760,115,t);
      const sx=103,sy=689,span=1702;
      rect(sx,sy-84,span,96,'#e4dfd1');line(sx,sy,sx+span,sy,slate,3);
      for(const n of [0,500,1000,1482]){const xx=sx+span*n/1482;line(xx,sy,xx,sy+15,slate);txt(n.toLocaleString('en-US')+' m',xx,sy+53,26,slate,'Mono',220,n===1482?'right':'left');}
      [207,225,394,770].forEach((m,i)=>{const xx=sx+span*m/1482,h=(41+22*(i%2))*ease((t-.46*i)/.75);line(xx,sy,xx,sy-h,'#255a52',5);dot(xx,sy-h,8,'#255a52');});
      para('Four sessions, placed approximately along a modeled 1,482 m walk. The gaps have not been measured.',x,846,1700,36,ink);
    } else if(key==='passport'){
      mono('DISTINCTION   /   ATTENDANCE AND EVIDENCE',x,176,25,slate);
      blocks(['A KEEPSAKE.','NOT A DEED.'],71,375,153,ink,1135,133,t);
      para('A guest can keep the stamp. Anyone with the code can also enter it. A visitor study would be a different kind of evidence.',79,675,1065,39,slate);
      c.save();c.translate(1528,513);c.rotate(-.064+.018*p);rect(-250,-254,500,508,'#56334a');border(-224,-228,448,456,'#e4b0bd');
      for(let i=-221;i<236;i+=38){dot(i,-253,8,paper);dot(i,253,8,paper);}
      txt('FIELD NOTE / 02',0,-139,24,paper,'Mono',396,'center');txt('ENCOUNTER',0,1,78,paper,'Display',405,'center');line(-151,33,151,33,'#f1c8bb',3);txt('RECORDED',0,129,77,'#f1c8bb','Display',388,'center');c.restore();
      mono('EDITORIAL DIAGRAM  /  NOT A CREDENTIAL',1215,867,19,slate,604);
    } else {
      mono('TWO CONDITIONS   /   ONE INDEX',x,180,25,slate);
      blocks(['THE SCORE MOVED.','DID A LIFE CHANGE?'],71,333,131,ink,1720,117,t);
      const w=720,y=625;
      for(const [i,label] of ['Recruitment vulnerability','Unchecked exploitation'].entries()){
        const xx=i===0?79:1058;rect(xx,y-73,w,134,'#e4ded0');rect(xx,y-73,8,134,'#a7542a');
        txt(i?'E':'R',xx+25,y+29,82,'#87441f');txt(label,xx+106,y+5,38,ink,'Text',576);
      }
      txt('×',930,y+20,84,slate,'Text',110,'center');
      para('Changing a model is not an intervention. The published index describes structural conditions, not how many people are exploited.',x,833,1680,36,ink);
    }
    footer('SOURCE   /   '+a.ref,a.credit,p,a.color,true);
  }
  function returning(t,p){
    rect(0,0,W,H,ink);rail('SYNTHESIS   /   THEORY OF CHANGE',p,lime);
    mono('PROPOSED PATH   /   NOT A MEASURED SOCIAL OUTCOME',77,173,24,lime);
    blocks(['TAKE THE TEST','BACK OUTSIDE.'],72,347,141,paper,1740,118,t);
    const steps=[['01','NOTICE','Name a gap.'],['02','BUILD','Make it testable.'],['03','CHALLENGE','Expose the choice.'],['04','CHECK AGAIN','Measure in context.']];
    steps.forEach(([n,head,sub],i)=>{
      const x=76+i*452,active=p*4.3>=i;const col=active?lime:'#9aa5a3';
      line(x,624,x+420,624,active?'#8ca948':'#455056',3);
      dot(x+6,624,6,col);mono(n,x,690,28,col);
      txt(head,x,779,69,active?paper:muted,'Display',410);para(sub,x,838,420,29,muted);
    });
    footer('EVIDENCE → PROTOTYPE → CHALLENGE → FIELD TEST','Ethical Tech CoLab / three research projects',p,lime);
  }
  function credits(t,p){
    rect(0,0,W,H,paper);rail('CREDITS    /    READ THE RESEARCH',p,ink,true);
    blocks(['BEHIND THE EVIDENCE'],73,265,123,ink,1740,107,t);
    const rows=[
      ['01','Silencing the Span','Yorke E. Rhodes III','Pre-proposal study · MTA readings, not a CoLab field survey'],
      ['02','VANGO / Art Passport','Melanie MacKew and Carolina Moron','Student research · advisor: Yorke E. Rhodes III'],
      ['03','Forced Labor Structural Risk Index','Carolina Moron; contributor: aml1045','Student research · advisor: Yorke E. Rhodes III'],
    ];
    rows.forEach(([num,name,people,line2],i)=>{
      const y=360+i*175;line(78,y-34,1842,y-34,'#b5b5a8',2);mono(num,80,y+24,31,slate);
      txt(name,178,y+29,56,ink,'Display',750);txt(people,965,y+22,36,ink,'Text',850);
      txt(line2,966,y+78,25,slate,'Text',862);
    });
    footer('ORIGINAL SCORE   /   STOCK SYNTHETIC NARRATOR','Paper links, footage revisions and limitations in the source guide',p,ink,true);
  }
  function closing(cue,t,p,quote){
    rect(0,0,W,H,ink);grid(0,92,W,848,'#1f292b',80);rail('CODA   /   AN OPEN QUESTION',p,lime);
    mono(quote?quote.voice.toUpperCase():'ETHICAL TECH COLAB   /   NEXT FIELD TEST',78,213,28,lime);
    blocks(['WHAT WOULD','YOU TEST NEXT?'],73,447,174,paper,1680,157,t);
    const span=mix(790,1400,ease(p));line(78,701,span,701,lime,5);dot(span,701,8,lime);
    para('Open a demo. Change one assumption. Read the paper alongside it.',80,819,1680,44,paper);
    mono('yorkerhodes3.github.io/portfolio',80,890,31,muted);
    footer('THE MISSING LINE    /    END','Research films · Ethical Tech CoLab',p,lime);
  }
  window.drawFilmFrame = async ({cue,frame,fps,quote})=>{
    const t=frame/fps,p=clamp(t/cue.seconds),key=cue.id.split('-')[0];
    currentPictures = cue.pictures || [];
    for (const id of currentPictures) {
      const a = animations[id];
      if (!a) continue;
      const ms = t * 1000;
      const frame = a.loops && ms >= a.duration * a.loops ? a.frames.at(-1) : a.frames.find(f => ms % a.duration < f.end);
      imgs[id] = frame.img;
    }
    if(cue.clip){
      const v=vids[cue.clip],goal=.16+p*(v.duration-.37);
      await seek(v, goal);
    }
    c.setTransform(width/W,0,0,height/H,0,0);
    if(cue.id==='opening')opening(cue,t,p,quote);
    else if(cue.id==='premise')premise(t,p);
    else if(cue.id.endsWith('-intro'))intro(key,t,p);
    else if(cue.clip)demo(key,t,p);
    else if(cue.id.endsWith('-proof'))proof(key,t,p);
    else if(cue.id==='return')returning(t,p);
    else if(cue.id==='credits')credits(t,p);
    else if(cue.id==='closing')closing(cue,t,p,quote);
    else throw new Error('No art direction for '+cue.id);
    // Brief dips to ink at a cut, without a flash or a blank frame-zero poster.
    const edge=Math.max(cue.id==='opening'?0:clamp(1-t/.26),clamp(1-(cue.seconds-t)/.38));
    if(edge>0){c.save();c.globalAlpha=.78*edge;rect(0,0,W,H,ink);c.restore();}
    return canvas.toDataURL('image/jpeg',.92).split(',')[1];
  };
}
