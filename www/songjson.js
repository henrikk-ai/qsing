/* Låtimport enligt "Song collection import 1.0" (song-import.schema.json).
   Varje låt blir text med ackordraden ovanför textraden, i originalets teckenkolumner.
   rows har en bokstav per rad: h rubrik, c ackord, t text, b tom. Då kan en textrad aldrig förväxlas med en ackordrad. */
(root=>{
const str=v=>typeof v==='string',obj=v=>v&&typeof v==='object'&&!Array.isArray(v),strs=v=>Array.isArray(v)&&v.every(str);
const PCS={C:0,D:2,E:4,F:5,G:7,A:9,B:11,H:11},pc=n=>{const m=/^([A-H])([#b♯♭]?)/i.exec(n.trim());return m?(PCS[m[1].toUpperCase()]+(/[#♯]/.test(m[2])?1:m[2]?-1:0)+12)%12:-1};

/* kontroll mot schemat, med begripliga fel */
function check(s){const e=[];if(!obj(s))return['Låten har fel format'];
  for(const k of['title','artist'])if(!str(s[k])||k==='title'&&!s[k].trim())e.push(k==='title'?'Titel saknas':'Artist saknas');
  for(const k of['difficulty','key','capo'])if(k in s&&!str(s[k]))e.push(`Fältet ${k} har fel format`);
  if('tuning'in s&&!strs(s.tuning))e.push('Fältet tuning har fel format');
  for(const k of['chordsUsed','chordLegend','importWarnings'])if(!strs(s[k]))e.push(`Fältet ${k} saknas eller har fel format`);
  const o=s.source;if(!obj(o)||!/^[a-f0-9]{64}$/.test(o.sha256)||o.format!=='ultimate-guitar-pdf'||!str(o.filename)||!(Number.isInteger(o.pages)&&o.pages>0))e.push('Källuppgifterna saknas eller har fel format');
  if(!Array.isArray(s.sections))e.push('Sektionerna saknas');
  else s.sections.forEach((x,i)=>{const w=`Sektion ${i+1}`;if(!obj(x)||!(x.label===null||str(x.label))||!Array.isArray(x.lines)){e.push(w+' har fel format');return}
    x.lines.forEach((l,n)=>{const r=`${w}, rad ${n+1}`;if(!obj(l)||!['lyric','instrumental','blank'].includes(l.type)||!(Number.isInteger(l.page)&&l.page>0)){e.push(r+' har fel format');return}
      if(l.type==='blank')return;if(!str(l.chordLine)||!Array.isArray(l.chords)||l.type==='lyric'&&!str(l.text)){e.push(r+' saknar text eller ackord');return}
      if(!l.chords.every(c=>obj(c)&&str(c.symbol)&&c.symbol&&Number.isInteger(c.column)&&c.column>=0))e.push(r+' har ett ackord utan giltig kolumn')})});
  return e}

/* lägg symboler på sina kolumner; krockar de flyttas bara nästa ackord så lite som behövs, aldrig texten */
const place=a=>{let out='';const at=[];for(const{column,symbol}of a){const c=out?Math.max(column,out.length+1):column;out=out.padEnd(c)+symbol;at.push(c)}return{line:out,at}};

function convert(s){const text=[],rows=[],warn=[...s.importWarnings];const add=(t,r)=>{text.push(t.replace(/[\r\n]+/g,' '));rows.push(r)};let moved=0;
  for(const x of s.sections){if(x.label!==null&&x.label.trim())add(`[${x.label}]`,'h');
    for(const l of x.lines){if(l.type==='blank'){add('','b');continue}
      if(l.chords.length||l.chordLine.trim()){const cs=[...l.chords].sort((a,b)=>a.column-b.column),fits=cs.length&&cs.every(c=>l.chordLine.startsWith(c.symbol,c.column))&&l.chordLine.trim().split(/\s+/).length===cs.length;
        if(fits||!cs.length)add(l.chordLine.trimEnd(),'c');else{const p=place(cs);if(p.at.some((c,i)=>c!==cs[i].column))moved++;add(p.line,'c')}}
      if(l.type==='lyric')add(l.text.trimEnd(),l.text.trim()?'t':'b')}}
  if(moved)warn.push(`${moved} ackordrader hade ackord som krockade och har fått mellanrum`);
  let tuning='std',tuningText='';if(s.tuning?.length){const want=s.tuning.map(pc)+'',hit=Object.entries(root.QSING_TUN||{}).find(([,t])=>t[1].map(n=>n%12)+''===want);if(hit)tuning=hit[0];else{tuningText=s.tuning.join(' ');warn.push(`Stämningen ${tuningText} finns inte i Qsing. Greppbilderna visas för standardstämning.`)}}
  const cap=s.capo?parseInt((/\d+/.exec(s.capo)||[0])[0],10):0;
  return{title:s.title.trim(),artist:s.artist.trim(),key:s.key||'',capo:cap>0&&cap<12?String(cap):'',level:s.difficulty||'',tuning,tuningText,text:text.join('\n'),rows:rows.join(''),grid:1,sha:s.source.sha256,file:s.source.filename,warn}}

function read(j){if(!obj(j)||!('schemaVersion'in j))throw Error('Filen följer inte låtformatet');if(j.schemaVersion!=='1.0')throw Error(`Formatversion ${j.schemaVersion} stöds inte, bara 1.0`);if(!Array.isArray(j.songs))throw Error('Filen saknar låtar');
  return j.songs.map((s,i)=>{const e=check(s);return e.length?{error:e,title:str(s?.title)&&s.title.trim()||`Låt ${i+1}`,artist:str(s?.artist)?s.artist:''}:{song:convert(s)}})}
root.SongJson={read,check,convert,place};
})(typeof self!=='undefined'?self:globalThis);
