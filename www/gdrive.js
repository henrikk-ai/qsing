/* Google Drive: läser låtblad i en mapp. Inloggning med PKCE via iOS-klient (ingen hemlig nyckel).
   Bara läsbehörighet. Inloggningen ligger i telefonens nyckelring, inte i säkerhetskopian. */
(root=>{
const AUTH='https://accounts.google.com/o/oauth2/v2/auth',TOKEN='https://oauth2.googleapis.com/token',API='https://www.googleapis.com/drive/v3/files',SCOPE='https://www.googleapis.com/auth/drive.readonly',KEY='google',DIR='application/vnd.google-apps.folder';
let own=null,t=null,loaded=null,fresh=null;
const err=(code,m)=>Object.assign(Error(m||code),{code}),url64=u=>btoa(String.fromCharCode(...u)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const text=b=>new TextDecoder().decode(Uint8Array.from(atob(b||''),c=>c.charCodeAt(0)));
const load=()=>loaded??=own.secretGet({key:KEY}).then(r=>{try{t=r.value?JSON.parse(r.value):null}catch{t=null}},()=>{t=null});
const keep=x=>{t=x;loaded=Promise.resolve();return own.secretSet({key:KEY,value:x?JSON.stringify(x):''})};
const net=async o=>{try{return await own.google(o)}catch(e){throw err('offline',e?.message)}};
const clean=id=>{const m=/^(\d+-[a-z0-9]+)(?:\.apps\.googleusercontent\.com)?$/i.exec(String(id||'').trim().replace(/^https?:\/\//i,'').replace(/\/+$/,''));return m?m[1]:null};
async function token(f){const r=await net({url:TOKEN,body:new URLSearchParams(f).toString()});let j={};try{j=JSON.parse(text(r.data))}catch{}
  if(r.status!==200){if(j.error==='invalid_grant'){await keep(null);throw err('login')}throw err('token',j.error_description||j.error)}
  await keep({id:f.client_id,a:j.access_token,r:j.refresh_token||t?.r,x:Date.now()+((j.expires_in||3600)-60)*1000})}
async function login(raw){const c=clean(raw);if(!c)throw err('clientid');const id=c+'.apps.googleusercontent.com',scheme='com.googleusercontent.apps.'+c,back=scheme+':/oauth2redirect';
  const v=url64(crypto.getRandomValues(new Uint8Array(48))),st=url64(crypto.getRandomValues(new Uint8Array(12))),h=await Import.sha(new TextEncoder().encode(v).buffer),ch=url64(h.match(/../g).map(x=>parseInt(x,16)));
  const u=AUTH+'?'+new URLSearchParams({response_type:'code',client_id:id,redirect_uri:back,scope:SCOPE,state:st,code_challenge:ch,code_challenge_method:'S256',prompt:'consent'});
  const q=new URLSearchParams((await own.webAuth({url:u,scheme})).url.split('?')[1]||'');if(q.get('state')!==st)throw err('token','state');if(!q.get('code'))throw err('denied',q.get('error')||'');
  if(q.get('scope')&&!q.get('scope').includes('drive.readonly'))throw err('scope');
  await token({grant_type:'authorization_code',code:q.get('code'),client_id:id,redirect_uri:back,code_verifier:v})}
async function get(url,again){await load();if(!t)throw err('login');if(Date.now()>t.x){fresh??=token({grant_type:'refresh_token',refresh_token:t.r,client_id:t.id}).finally(()=>{fresh=null});await fresh}
  const r=await net({url,token:t.a});if(r.status===401&&!again){t.x=0;return get(url,1)}
  if(r.status!==200){const m=text(r.data);throw err(r.status===404?'folder':/accessNotConfigured|SERVICE_DISABLED/.test(m)?'api':r.status===403?'forbidden':'net',m.slice(0,200))}return r.data}
const folderId=s=>{s=String(s||'').trim();return(/\/folders\/([\w-]{15,})/.exec(s)||/[?&]id=([\w-]{15,})/.exec(s)||/^([\w-]{15,})$/.exec(s)||[])[1]||null};
const ok=n=>/\.(pdf|json|txt|pro|cho|chordpro|crd|png|jpe?g|heic)$/i.test(n);
async function list(root,depth=3){const files=[],go=async(id,d)=>{let page='';const dirs=[];do{const j=JSON.parse(text(await get(API+'?'+new URLSearchParams({q:`'${id}' in parents and trashed = false`,fields:'nextPageToken,files(id,name,size,mimeType,modifiedTime)',pageSize:'1000',...(page?{pageToken:page}:{})}))));
    for(const f of j.files||[])f.mimeType===DIR?dirs.push(f.id):ok(f.name)&&files.push({src:'g',id:f.id,path:f.name,size:f.size||f.modifiedTime});page=j.nextPageToken||''}while(page);if(d>1)for(const x of dirs)await go(x,d-1)};
  const name=JSON.parse(text(await get(`${API}/${root}?fields=name`))).name;await go(root,depth);return{name,files}}
root.GDrive={init:o=>{own=o},ready:async()=>{await load();return!!t},get on(){return!!t},login,logout:()=>keep(null),list,file:id=>get(`${API}/${id}?alt=media`),folderId,clean};
})(self);
