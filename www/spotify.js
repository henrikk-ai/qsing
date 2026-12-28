/* Spotify via Web API, inloggning med PKCE (ingen hemlig nyckel). Ljudet spelas av Spotify-appen, Qsing är fjärrkontroll.
   Inloggningen sparas bara på enheten och följer inte med i säkerhetskopian. */
(root=>{
const REDIR='qsing-spotify://callback',SCOPE='user-read-playback-state user-modify-playback-state',KEY='qsing.spotify';
let t=null;try{t=JSON.parse(localStorage.getItem(KEY))}catch{}
const keep=x=>{t=x;try{x?localStorage.setItem(KEY,JSON.stringify(x)):localStorage.removeItem(KEY)}catch{}};
const url64=u=>btoa(String.fromCharCode(...u)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const err=(code,m)=>Object.assign(Error(m||code),{code});
async function token(body){let r;try{r=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body)})}catch{throw err('offline')}
  const j=await r.json().catch(()=>({}));if(!r.ok){if(j.error==='invalid_grant')keep(null);throw err(j.error==='invalid_grant'?'login':'token',j.error_description||j.error)}
  keep({id:body.client_id,a:j.access_token,r:j.refresh_token||t?.r,x:Date.now()+(j.expires_in-60)*1000})}
async function login(id,auth){const v=url64(crypto.getRandomValues(new Uint8Array(48))),st=url64(crypto.getRandomValues(new Uint8Array(12))),h=await Import.sha(new TextEncoder().encode(v).buffer),ch=url64(h.match(/../g).map(x=>parseInt(x,16)));
  const u='https://accounts.spotify.com/authorize?'+new URLSearchParams({response_type:'code',client_id:id,scope:SCOPE,redirect_uri:REDIR,state:st,code_challenge_method:'S256',code_challenge:ch});
  const back=new URL((await auth({url:u,scheme:REDIR.split(':')[0]})).url).searchParams;if(back.get('state')!==st)throw err('token','Svaret från Spotify gick inte att lita på');if(!back.get('code'))throw err('denied',back.get('error')||'');
  await token({grant_type:'authorization_code',code:back.get('code'),redirect_uri:REDIR,client_id:id,code_verifier:v})}
let fresh=null;async function api(method,path,body,again){if(!t)throw err('login');if(Date.now()>t.x){fresh??=token({grant_type:'refresh_token',refresh_token:t.r,client_id:t.id}).finally(()=>{fresh=null});await fresh}
  let r;try{r=await fetch('https://api.spotify.com/v1'+path,{method,headers:{authorization:'Bearer '+t.a,...(body?{'content-type':'application/json'}:{})},body:body&&JSON.stringify(body)})}catch{throw err('offline')}
  if(r.status===401&&!again){t.x=0;return api(method,path,body,1)}if(r.status===204||r.status===202)return null;const j=await r.json().catch(()=>null);
  if(!r.ok){const why=j?.error?.reason;throw err(why==='NO_ACTIVE_DEVICE'||r.status===404?'device':why==='PREMIUM_REQUIRED'?'premium':r.status===429?'slow':r.status===403?'forbidden':'api',j?.error?.message)}return j}
const track=x=>({uri:x.uri,name:x.name,artist:x.artists.map(a=>a.name).join(', '),album:x.album?.name||'',ms:x.duration_ms});
const clean=s=>String(s||'').replace(/\([^)]*\)/g,' ').replace(/["':]/g,' ').replace(/\s+/g,' ').trim();
async function search(title,artist){const go=async q=>((await api('GET','/search?'+new URLSearchParams({type:'track',limit:'10',q})))?.tracks?.items||[]).filter(Boolean).map(track);const a=await go(`track:${clean(title)} artist:${clean(artist)}`);return a.length?a:go(clean(`${title} ${artist}`))}
/* spela på aktiv enhet, annars på den här telefonen eller surfplattan om Spotify är vaket */
async function play(uri,ms=0){const b={uris:[uri],position_ms:ms};try{return await api('PUT','/me/player/play',b)}catch(e){if(e.code!=='device')throw e;const d=((await api('GET','/me/player/devices'))?.devices||[]).filter(d=>d.id&&!d.is_restricted),pick=d.find(x=>x.is_active)||d.find(x=>/smartphone|tablet/i.test(x.type))||d[0];if(!pick)throw e;return api('PUT','/me/player/play?device_id='+encodeURIComponent(pick.id),b)}}
const link=s=>{const m=/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/|spotify:track:)([A-Za-z0-9]{22})/.exec(s||'');return m?'spotify:track:'+m[1]:null};
root.Spotify={REDIR,get on(){return!!t},login,logout:()=>keep(null),search,play,link,pause:()=>api('PUT','/me/player/pause'),resume:()=>api('PUT','/me/player/play'),seek:ms=>api('PUT','/me/player/seek?position_ms='+Math.max(0,Math.round(ms))),state:()=>api('GET','/me/player'),
  web:(uri,s)=>uri?'https://open.spotify.com/track/'+uri.split(':')[2]:'https://open.spotify.com/search/'+encodeURIComponent(`${s.title||''} ${s.artist||''}`.trim())};
})(self);
