// Installed in the offline compositor. Coordinates and font sizes are on the
// original 1920 × 1080 Field Notes stage, including when drawing a cropped strip.
export function installFieldNotesRails() {
  window.fieldNotesRails = c => {
    const ink='#11151a',paper='#f4efdf',muted='#a9b5b7',slate='#47585c';
    function line(x,y,X,Y,color,lw=2) {c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=color;c.lineWidth=lw;c.stroke();}
    function dot(x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();}
    function txt(text,x,y,size,color=paper,family='Display',max=Infinity,align='left'){
      c.font=`${size}px ${family}`;c.textAlign=align;c.textBaseline='alphabetic';
      const measured=c.measureText(text).width;
      if(measured>max)c.font=`${size*max/measured}px ${family}`;
      c.fillStyle=color;c.fillText(text,x,y);
    }
    function mono(text,x,y,size=23,color=muted,max){txt(text,x,y,size,color,'Mono',max);}
    function rail(id,tone,light=false,series='THE MISSING LINE'){
      const col=light?slate:muted,fg=light?ink:paper;
      mono('ETHICAL TECH COLAB',76,66,25,fg);
      const divider=358+c.measureText(' ').width;
      line(divider,45,divider,68,col,1.5);
      const prefix='FIELD NOTES   /   ',label=prefix+series;
      c.font='22px Mono';
      if(c.measureText(label).width<=786)mono(label,390,66,22,col);
      else{
        const offset=c.measureText(prefix).width;
        mono(prefix,390,66,22,col);
        mono(series,390+offset,66,22,col,786-offset);
      }
      txt(id,1844,66,23,light?ink:tone,'Mono',635,'right');
      line(76,91,1844,91,light?'#b7b6a9':'#3b464c',1.5);
    }
    function source(tag,credit,accent,light=false){
      line(76,946,1844,946,light?'#aaa99c':'#455057',1.5);
      mono(tag,76,990,22,light?ink:accent,730);
      txt(credit,1844,990,22,light?slate:muted,'Mono',975,'right');
    }
    function ruler(p,accent,light=false){
      const x=76,y=1024,w=1768,color=light?'#596a45':accent;
      const head=x+w*Math.max(0,Math.min(1,p));
      line(x,y,x+w,y,'#465157',2);
      for(let i=0;i<=40;i++){const xx=x+w*i/40;line(xx,y,xx,y+(i%5?6:14),i/40<=p?color:'#657277',1.6);}
      line(x,y,head,y,color,3);dot(head,y,4,color);
    }
    function footer(tag,credit,p,accent,light=false){source(tag,credit,accent,light);ruler(p,accent,light);}
    return {line,dot,txt,mono,rail,source,ruler,footer};
  };
}
