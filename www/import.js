/* Läser in låtblad (PDF, bild, text) och lägger tillbaka ackorden i rätt kolumn ovanför texten. Allt körs på enheten. */
self.Import=(()=>{
/* ocr/ innehåller tesseract.js 5.1.1 (Apache-2.0), språkdata och pdf.js 3.11.174 (Apache-2.0) */
const loaded={},js=u=>loaded[u]??=new Promise((ok,no)=>{const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=()=>{delete loaded[u];no(Error('Kunde inte ladda '+u))};document.head.append(s)});
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1]||0;
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:Math.max(1,Math.round(w)),height:Math.max(1,Math.round(h))});
const CH='[A-H][#b]?(?:maj|min|dim|aug|sus|add|m|M|\\+|°|\\d|#|b)*(?:\\/[A-H][#b]?)?',isCh=t=>new RegExp(`^\\(?${CH}\\)?$`).test(t);
/* vanliga felläsningar i ackordrader */
const fixCh=t=>{t=t.replace(/^([A-H])\1$/i,(m,a)=>a.toUpperCase()).replace(/^[\[(]0$/,'C');if(isCh(t)||/^x\d+$|^\|+$/i.test(t))return t;let s=t.replace(/[.,;:'"`´‘’“”_*]/g,'').replace(/^6/,'G').replace(/^8/,'B').replace(/^(?:€|\(|¢|c)(?=$|\/|[a-z#\d])/,'C').replace(/^0/,'D').replace(/[|\\Il](?=[A-H][#b]?$)/,'/').replace(/\/6$/,'/G').replace(/\/8$/,'/B').replace(/\/0$/,'/D').replace(/\/(?:€|c)$/,'/C').replace(/5us|sus?z|sUs/i,'sus').replace(/sus[zZ]/,'sus2').replace(/rn|nn/,'m').replace(/^([A-H])f/,'$1#').replace(/add[gq]/,'add9').replace(/m[T?]$/,'m7').replace(/^f(?=$|\/|[a-z])/,'F');return isCh(s)?s:t};

/* ord med läge -> rader med rätt mellanrum */
function layout(words,forced){
  words=words.filter(w=>w.t.trim()).flatMap(w=>{const m=new RegExp(`^(${CH})(${CH})$`).exec(w.t);if(!m||isCh(w.t)||/^([A-H])\1$/i.test(w.t))return[w];const k=(w.x1-w.x0)/(w.t.length+1);return[{...w,t:m[1],x1:w.x0+k*m[1].length},{...w,t:m[2],x0:w.x1-k*m[2].length}]});if(!words.length)return[];
  const cw=forced||med(words.filter(w=>w.t.length>3).map(w=>(w.x1-w.x0)/(w.t.length-.15)))||med(words.map(w=>(w.x1-w.x0)/w.t.length)),left=Math.min(...words.map(w=>w.x0)),lh=med(words.map(w=>w.y1-w.y0));
  words.sort((a,b)=>a.y-b.y);const rows=[];for(const w of words){const r=rows.at(-1);if(r&&Math.abs(w.y-r.y)<lh*.6){r.w.push(w);r.y=r.w.reduce((s,q)=>s+q.y,0)/r.w.length}else rows.push({y:w.y,w:[w]})}
  const gap=med(rows.slice(1).map((r,i)=>r.y-rows[i].y)),out=[];
  rows.forEach((r,i)=>{if(i&&r.y-rows[i-1].y>gap*1.6)out.push('');r.w.sort((a,b)=>a.x0-b.x0);let ts=r.w.map(w=>w.t);const f=ts.map(fixCh),n=f.filter(isCh).length,chord=n&&f.every(t=>isCh(t)||/^(x\d+|\d+x|\|+|-+|N\.?C\.?)$/i.test(t))||n>=3&&n/f.length>=.75;if(chord)ts=f;
    let s='';r.w.forEach((w,k)=>{const c=Math.max(0,Math.round((w.x0-left)/cw));if(chord||!k)s=s.padEnd(Math.max(c,k?s.length+1:0));else s+=w.x0-r.w[k-1].x1>cw*2.2?' '.repeat(Math.max(1,c-s.length)):' ';s+=ts[k]});out.push(s.trimEnd())});
  return out}
const tidy=L=>L.filter(l=>!/^\s*page\s+\d+(\s*(\/|of)\s*\d+)?\s*$/i.test(l)&&!/ultimate-guitar\.com/i.test(l)).map(l=>/^\s*[\[({|Il][^\]]{2,24}[\])}|]\s*$/.test(l)&&/^\s*.?\s*(intro|vers|verse|chorus|refr|bridge|brygg|stick|solo|outro|pre|inter|instr|ref|coda|slut|ending|hook|break)/i.test(l)?'['+l.trim().replace(/^[\[({|Il](?=[A-Z])|[\])}|]$/g,'').trim()+']':l);
const titleOf=t=>{const m=/^(.+?)\s+(?:chords|tabs?|bass|ukulele|official)\b.*?\bby\s+(.+)$/i.exec(t.replace(/\s+/g,' ').trim());return m?{title:m[1].trim(),artist:m[2].replace(/\s+[^\p{L}\d\s]+.*$|\s+\S{1,2}$/u,'').trim()}:null};

/* bildanalys: rubriklinje och spalter */
function segment(cv){const w=cv.width,h=cv.height,d=cv.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data,ink=(x,y)=>{const i=(y*w+x)*4;return d[i]*.3+d[i+1]*.59+d[i+2]*.11<150},soft=(x,y)=>{const i=(y*w+x)*4;return d[i]<228};
  let top=0;for(let y=0;y<h*.2;y++){let run=0,best=0;for(let x=0;x<w;x+=2){if(soft(x,y)){run+=2;if(run>best)best=run}else run=0}if(best>w*.6)top=y+3}
  const col=new Uint16Array(w);for(let x=0;x<w;x++){let n=0;for(let y=top+4;y<h;y+=2)if(ink(x,y))n++;col[x]=n}
  const lim=h*.0015;let a=0;while(a<w&&col[a]<=lim)a++;let b=w-1;while(b>a&&col[b]<=lim)b--;
  const cols=[];let s=a;for(let x=a;x<=b;x++){if(col[x]<=lim){let e=x;while(e<=b&&col[e]<=lim)e++;if(e-x>w*.022&&x-s>w*.18&&b-e>w*.1){cols.push([s,x]);s=e}x=e}}cols.push([s,b]);
  return{top,cols:cols.map(([x,y])=>[Math.max(0,x-12),Math.min(w,y+12)])}}
const crop=(cv,x,y,w,h,pad=0)=>{const c=canvas(w+pad*2,h+pad*2),g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(cv,x,y,w,h,pad,pad,w,h);return c};

let worker;async function ocr(say){if(worker)return worker;say('Hämtar textläsaren');await js('ocr/tesseract.min.js');
  /* Språkdata ligger som egna filer bredvid sidan, så inget hämtas från andra sajter under läsningen. */
  const own=f=>new URL(f,document.baseURI).href,src=`importScripts(${['ocr/eng.js','ocr/swe.js'].map(f=>JSON.stringify(own(f)))});
const D=self.OCR_DATA,F=self.fetch;self.fetch=(u,o)=>{const m=/\\/(eng|swe)\\.traineddata/.exec(String(u?.url||u));if(!m)return F(u,o);const b=Uint8Array.from(atob(D[m[1]]),c=>c.charCodeAt(0));delete D[m[1]];return Promise.resolve(new Response(b))};
importScripts(${JSON.stringify(own('ocr/worker.min.js'))});`,blob=p=>URL.createObjectURL(new Blob(p,{type:'text/javascript'})),nat=self.IMPORT_BUNDLE||self.Capacitor?.isNativePlatform?.();
  /* I iPhone-appen läggs allt i arbetstråden direkt, så att den inte behöver hämta appens egna filer. */
  let url,core=own('ocr/core.js');if(nat){const[a,b,c,d]=await Promise.all(['ocr/eng.js','ocr/swe.js','ocr/worker.min.js','ocr/core.js'].map(f=>fetch(f).then(r=>r.text())));const L=src.split('\n');L.shift();L.pop();url=blob([a,'\n',b,'\n',L.join('\n'),'\n',c]);core=blob([d])+'#.js'}else url=blob([src]);
  let say2=null;const w=await Tesseract.createWorker(['eng','swe'],1,{workerPath:url,workerBlobURL:false,corePath:core,langPath:'https://lang.invalid',cacheMethod:'none',logger:m=>{if(m.status==='recognizing text')say2?.(m.progress)}});
  w.onsay=f=>{say2=f};worker=w;return worker}
const wordsOf=r=>r.data.words.map(w=>({t:w.text,x0:w.bbox.x0,x1:w.bbox.x1,y0:w.bbox.y0,y1:w.bbox.y1,y:(w.baseline?.y0??w.bbox.y1),conf:w.confidence}));

async function readImage(cv,say){const T=await ocr(say),sg=segment(cv),lines=[];let meta=null;
  T.onsay(p=>say('Läser texten',p));
  if(sg.top>20){await T.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:''});meta=titleOf((await T.recognize(crop(cv,0,0,cv.width*.9,sg.top-6))).data.text)}
  for(const[a,b]of sg.cols){await T.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1',tessedit_char_whitelist:''});
    const c=crop(cv,a,sg.top+4,b-a,cv.height-sg.top-4,20);let ws=wordsOf(await T.recognize(c));
    if(lines.length&&lines.at(-1))lines.push('');lines.push(...layout(ws))}
  return{lines,meta}}

/* sha-256, för att känna igen samma fil igen */
async function sha(buf){const u=new Uint8Array(buf);if(self.crypto?.subtle)try{return[...new Uint8Array(await crypto.subtle.digest('SHA-256',u))].map(x=>x.toString(16).padStart(2,'0')).join('')}catch{}
  const K=[],H=[];for(let n=2;K.length<64;n++){let q=1;for(let d=2;d*d<=n;d++)if(n%d===0){q=0;break}if(q){const f=x=>(x-Math.floor(x))*2**32|0;if(H.length<8)H.push(f(n**.5));K.push(f(n**(1/3)))}}
  const L=u.length,m=new Uint8Array((L+72>>6)<<6);m.set(u);m[L]=128;const v=new DataView(m.buffer);v.setUint32(m.length-8,Math.floor(L/2**29));v.setUint32(m.length-4,L*8>>>0);const w=new Int32Array(64),R=(x,n)=>x>>>n|x<<32-n;
  for(let o=0;o<m.length;o+=64){for(let i=0;i<16;i++)w[i]=v.getInt32(o+i*4);for(let i=16;i<64;i++){const a=w[i-15],b=w[i-2];w[i]=w[i-16]+(R(a,7)^R(a,18)^a>>>3)+w[i-7]+(R(b,17)^R(b,19)^b>>>10)|0}
    let[a,b,c,d,e,f,g,h]=H;for(let i=0;i<64;i++){const t=h+(R(e,6)^R(e,11)^R(e,25))+(e&f^~e&g)+K[i]+w[i]|0,s=(R(a,2)^R(a,13)^R(a,22))+(a&b^a&c^b&c)|0;h=g;g=f;f=e;e=d+t|0;d=c;c=b;b=a;a=t+s|0}[a,b,c,d,e,f,g,h].forEach((x,i)=>{H[i]=H[i]+x|0})}
  return H.map(x=>(x>>>0).toString(16).padStart(8,'0')).join('')}

/* Låtblad med riktig text i fast teckenbredd: samma regler som convert_ug_pdf.py. Fet stil är ackord, normal stil är text.
   Ger null om bladet ser annorlunda ut, då används den allmänna läsningen. */
async function readGrid(doc,file){const rows=[],warn=new Set(),meta={},legend=[];
  for(let n=1;n<=doc.numPages;n++){const pg=await doc.getPage(n);await pg.getOperatorList();const tc=await pg.getTextContent({disableCombineTextItems:true}),H=pg.getViewport({scale:1}).height;
    const its=tc.items.filter(i=>i.str).map(i=>{let nm='',bd=false;try{const f=pg.commonObjs.get(i.fontName);nm=f?.name||'';bd=!!(f?.bold||f?.black)}catch{}const size=Math.hypot(i.transform[2],i.transform[3]);return{t:i.str.replace(/[\u2215\u2044]/g,'/'),x:i.transform[4],y:H-i.transform[5],w:i.width,size,mono:/Roboto\s*Mono/i.test(nm),bold:bd||/bold/i.test(nm)}});
    if(n===1){const lines=[];for(const i of its.filter(i=>!i.mono).sort((a,b)=>a.y-b.y||a.x-b.x)){const l=lines.at(-1);if(l&&Math.abs(l.y-i.y)<1.5&&l.size===i.size)l.t+=(i.x-l.end>i.size*.18&&!/\s$/.test(l.t)&&!/^\s/.test(i.t)?' ':'')+i.t,l.end=i.x+i.w;else lines.push({...i,end:i.x+i.w})}
      const hd=lines.map(l=>l.t.normalize('NFKC').replace(/\s+/g,' ').trim()).filter(Boolean),k=hd.findIndex(t=>/\sChords by\b/i.test(t));if(k<0)return null;const m=/^(.*?)\s+Chords by\s*(.*)$/i.exec(hd[k]);meta.title=m[1];meta.artist=m[2]||hd[k+1]||'';if(!meta.title||!meta.artist)return null;
      for(const t of hd)for(const[a,b]of[['Difficulty','difficulty'],['Tuning','tuning'],['Key','key'],['Capo','capo']])if(t.startsWith(a+':')){const v=t.slice(a.length+1).trim();if(v)meta[b]=b==='tuning'?v.split(/\s+/):v}
      for(const i of its)if(i.mono&&i.bold&&i.size<10.5&&isCh(i.t.trim())&&!legend.includes(i.t.trim()))legend.push(i.t.trim())}
    const mono=its.filter(i=>i.mono&&i.size>=10.5);if(!mono.length)return null;
    const pitch=med(mono.filter(i=>i.t.length>2&&i.w).map(i=>i.w/i.t.length))||med(mono.map(i=>i.size))*.6,vis=mono.filter(i=>i.t.trim()),x0=Math.min(...vis.map(i=>i.x+(i.t.length-i.t.trimStart().length)*pitch),...mono.filter(i=>i.w).map(i=>i.x)),by=[];
    for(const i of mono){let b=by.find(b=>Math.abs(b.y-i.y)<.6);if(!b)by.push(b={y:i.y,a:[]});b.a.push(i)}
    for(const{a}of by.sort((p,q)=>p.y-q.y)){const c=[],bold=[];for(const i of a)[...i.t].forEach((ch,k)=>{if(!ch.trim())return;const x=(i.x-x0)/pitch+k,q=Math.round(x);if(Math.abs(x-q)>.25)warn.add(`Sida ${n}: något tecken ligger utanför rutnätet`);c[q]=ch;bold[q]=i.bold});
      const t=Array.from(c,x=>x||' ').join(''),any=bold.some(Boolean),tk=t.trim().split(/\s+/),mark=x=>/^(\|+|\|?:|:\|?|[-–%\/.*]|\(?x?\d+x?\)?|N\.?C\.?)$/i.test(x);
      /* ackordrad: allt i fet stil, eller bara ackord, taktstreck och upprepningstecken */
      const all=Array.from(c).every((x,q)=>!x||bold[q])||any&&tk.every(x=>isCh(x)||mark(x))&&tk.some(isCh);
      rows.push({k:!t?'blank':/^\s*\[[^\]]+\]\s*$/.test(t)&&!any?'section':all?'chords':'lyrics',t,n})}}
  const sections=[];let s=null;const add=l=>{if(!s)sections.push(s={label:null,lines:[]});s.lines.push(l)},cr=r=>({chordLine:r.t,chords:[...r.t.matchAll(/\S+/g)].map(m=>({symbol:m[0],column:m.index}))});
  for(let i=0;i<rows.length;i++){const r=rows[i],q=rows[i+1];if(r.k==='section')sections.push(s={label:r.t.trim().slice(1,-1),lines:[]});else if(r.k==='chords'){if(q?.k==='lyrics'){add({type:'lyric',text:q.t,...cr(r),page:q.n});i++}else add({type:'instrumental',...cr(r),page:r.n})}
    else if(r.k==='lyrics')add({type:'lyric',text:r.t,chordLine:'',chords:[],page:r.n});else if(s)add({type:'blank',page:r.n})}
  if(!rows.some(r=>r.k==='chords'))return null;
  return{...meta,source:{format:'ultimate-guitar-pdf',filename:file.name.normalize('NFC'),pages:doc.numPages,sha256:''},chordLegend:legend,chordsUsed:[],importWarnings:[...warn],sections}}

async function readPdf(file,say){say('Öppnar PDF');await js('ocr/pdf.min.js');await js('ocr/pdf.worker.min.js');
  const buf=await file.arrayBuffer(),id=await sha(buf),doc=await pdfjsLib.getDocument({data:buf,isEvalSupported:false}).promise;
  let g=null;try{g=self.SongJson&&await readGrid(doc,file)}catch(e){console.warn(e)}if(g){g.source.sha256=id;return{song:SongJson.convert(g),raw:g}}let lines=[],meta=null;
  for(let n=1;n<=doc.numPages;n++){const pg=await doc.getPage(n),tc=await pg.getTextContent(),vp=pg.getViewport({scale:1});let r;const its=tc.items.filter(i=>i.str.trim());
    if(its.reduce((s,i)=>s+i.str.length,0)>40){const ws=[];for(const i of its){const cw=i.width/i.str.length,y=vp.height-i.transform[5],h=Math.abs(i.transform[3])||10;for(const m of i.str.matchAll(/\S+/g))ws.push({t:m[0],x0:i.transform[4]+m.index*cw,x1:i.transform[4]+(m.index+m[0].length)*cw,y0:y-h,y1:y,y})}
      const mid=ws.filter(w=>w.x0<vp.width*.5&&w.x1>vp.width*.5).length,two=mid<=2&&ws.filter(w=>w.x0>vp.width*.5).length>ws.length*.15;r={lines:two?[...layout(ws.filter(w=>w.x0<vp.width*.5)),'',...layout(ws.filter(w=>w.x0>=vp.width*.5))]:layout(ws)};const t=r.lines.slice(0,3).findIndex(l=>titleOf(l));if(t>=0){r.meta=titleOf(r.lines[t]);r.lines.splice(0,t+1)}}
    else{const vs=pg.getViewport({scale:Math.min(4,2600/vp.width)}),cv=canvas(vs.width,vs.height);await pg.render({canvasContext:cv.getContext('2d'),viewport:vs}).promise;r=await readImage(cv,(m,p)=>say(doc.numPages>1?`${m}, sida ${n} av ${doc.numPages}`:m,p))}
    meta??=r.meta;if(lines.length)lines.push('');lines.push(...r.lines)}
  return{lines,meta,sha:id}}

async function read(file,say=()=>{}){let r;
  if(/pdf$/i.test(file.type)||/\.pdf$/i.test(file.name))r=await readPdf(file,say);
  else if(/^image\//.test(file.type)){say('Öppnar bilden');const b=await createImageBitmap(file,{imageOrientation:'from-image'}),k=Math.min(3,2400/b.width),cv=canvas(b.width*k,b.height*k);cv.getContext('2d').drawImage(b,0,0,cv.width,cv.height);r=await readImage(cv,say)}
  else return{text:await file.text(),meta:null};
  if(r.song)return{text:r.song.text,song:r.song,raw:r.raw,meta:{title:r.song.title,artist:r.song.artist},sha:r.song.sha};
  const L=tidy(r.lines);while(L.length&&!L[0])L.shift();return{text:L.join('\n').replace(/\n{3,}/g,'\n\n').trim(),meta:r.meta,sha:r.sha,scanned:!!worker}}
return{read,sha}})();
