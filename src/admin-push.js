const BASE='https://ffqrlhjwltzjgixtywcr.supabase.co';
const KEY='sb_publishable_hXN8NYjSggNt8KzBhUGCJw_38mbgrKU';
const ORIGIN='https://admin.victordotrafego.com.br';
const enc=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function unb64(v){if(typeof v!=='string'||!(/^[A-Za-z0-9_-]+$/).test(v)||v.length>1000)throw Error('invalid key');return Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(v.length/4)*4,'=')),c=>c.charCodeAt(0))}
const join=(...parts)=>{let out=new Uint8Array(parts.reduce((n,p)=>n+p.byteLength,0)),i=0;for(let p of parts){let a=new Uint8Array(p);out.set(a,i);i+=a.length}return out};
export function allowedEndpoint(value){
 if(typeof value!=='string'||value.length>2048)return false;
 try{const u=new URL(value),h=u.hostname;
 return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&u.pathname.length>1&&
 (h==='fcm.googleapis.com'||h==='updates.push.services.mozilla.com'||h==='web.push.apple.com'||h.endsWith('.push.apple.com')||h.endsWith('.notify.windows.com'));
 }catch{return false}
}
async function validSubscription(s){
 if(!allowedEndpoint(s?.endpoint))return false;
 try{let p=unb64(s.keys?.p256dh),a=unb64(s.keys?.auth);if(p.length!==65||p[0]!==4||a.length!==16)return false;
 await crypto.subtle.importKey('raw',p,{name:'ECDH',namedCurve:'P-256'},false,[]);return true}catch{return false}
}
function serviceHeaders(env){
 const k=String(env.SUPABASE_SERVER_KEY||'').trim();
 if(!k)throw Error('missing credentials');
 return {apikey:k,...(k.startsWith('eyJ')?{Authorization:'Bearer '+k}:{}),'Content-Type':'application/json','Accept':'application/json'};
}
async function db(env,path,opts={}){
 const r=await fetch(BASE+'/rest/v1/'+path,{...opts,redirect:'manual',signal:AbortSignal.timeout(7000),headers:{...serviceHeaders(env),...opts.headers}});
 if(!r.ok)throw Error('push database unavailable');
 let body=await r.text();return body?JSON.parse(body):null;
}
async function adminId(req){
 const a=req.headers.get('Authorization');
 if(!/^Bearer [^\s]{1,8192}$/.test(a||''))return null;
 const r=await fetch(BASE+'/rest/v1/admin_users?select=user_id&limit=1',{headers:{apikey:KEY,Authorization:a},redirect:'manual',signal:AbortSignal.timeout(6000)});
 if(!r.ok)return null;
 const rows=await r.json();return rows.length===1&&uuid.test(rows[0].user_id)?rows[0].user_id:null;
}
export async function generateVapid(){
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 return {id:1,public_key:b64(await crypto.subtle.exportKey('raw',keys.publicKey)),private_jwk:await crypto.subtle.exportKey('jwk',keys.privateKey)};
}
async function getVapid(env){
 const path='admin_push_keys?id=eq.1&select=public_key,private_jwk';
 let row=(await db(env,path))?.[0];if(row)return row;
 await db(env,'admin_push_keys?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:JSON.stringify(await generateVapid())});
 row=(await db(env,path))?.[0];if(!row)throw Error('key unavailable');return row;
}
async function hkdf(key,salt,info,len){
 let k=await crypto.subtle.importKey('raw',key,'HKDF',false,['deriveBits']);
 return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},k,len));
}
export async function encryptPush(device,payload){
 const receiver=unb64(device.p256dh),auth=unb64(device.auth);
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const sender=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey));
 const other=await crypto.subtle.importKey('raw',receiver,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const shared=await crypto.subtle.deriveBits({name:'ECDH',public:other},pair.privateKey,256);
 const ikm=await hkdf(shared,auth,join(enc.encode('WebPush: info\0'),receiver,sender),256);
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const cek=await hkdf(ikm,salt,enc.encode('Content-Encoding: aes128gcm\0'),128);
 const nonce=await hkdf(ikm,salt,enc.encode('Content-Encoding: nonce\0'),96);
 const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']);
 const plain=join(enc.encode(JSON.stringify(payload)),new Uint8Array([2]));
 if(plain.length>3993)throw Error('payload too large');
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,tagLength:128},key,plain);
 return join(salt,new Uint8Array([0,0,16,0,sender.length]),sender,cipher);
}
export async function vapidAuth(endpoint,key){
 const header=b64(enc.encode(JSON.stringify({typ:'JWT',alg:'ES256'})));
 const claims=b64(enc.encode(JSON.stringify({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+43200,sub:ORIGIN+'/'})));
 const priv=await crypto.subtle.importKey('jwk',key.private_jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},priv,enc.encode(header+'.'+claims));
 return 'vapid t='+header+'.'+claims+'.'+b64(signature)+', k='+key.public_key;
}
export function salePayload(orderId,net){
 return {title:'Venda aprovada',body:'Valor líquido: '+(net/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),tag:'sale-'+orderId};
}
const testPayload=()=>({title:'Notificação de teste',body:'Valor líquido (exemplo): R$ 93,50',tag:'test-'+crypto.randomUUID()});
async function sendPush(device,key,payload){
 if(!allowedEndpoint(device.endpoint))return 400;
 const topic=b64(await crypto.subtle.digest('SHA-256',enc.encode(payload.tag))).slice(0,32);
 const res=await fetch(device.endpoint,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{
 Authorization:await vapidAuth(device.endpoint,key),'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'3600',Urgency:'high',Topic:topic
 },body:await encryptPush(device,payload)});
 if(res.body)await res.body.cancel().catch(()=>{});
 return res.status;
}
const filter=(user,endpoint)=>'user_id=eq.'+user+'&endpoint=eq.'+encodeURIComponent(endpoint);
export async function adminPushApi(req,env){
 try{
  if(!['GET','POST'].includes(req.method)||req.method==='POST'&&req.headers.get('Origin')!==ORIGIN)return reply({error:'Acesso inválido.'},403);
  const user=await adminId(req);if(!user)return reply({error:'Entre como administrador.'},401);
  if(req.method==='GET'){let key=await getVapid(env);return reply({publicKey:key.public_key})}
  if(Number(req.headers.get('Content-Length'))>8192)return reply({error:'Dados inválidos.'},400);
  const raw=await req.text();if(raw.length>8192)return reply({error:'Dados inválidos.'},400);
  let b;try{b=JSON.parse(raw)}catch{return reply({error:'Dados inválidos.'},400)}
  if(!allowedEndpoint(b?.endpoint))return reply({error:'Dispositivo inválido.'},400);
  const path='admin_push_devices?'+filter(user,b.endpoint);
  if(b.action==='status'){const d=(await db(env,path+'&select=id&limit=1'))?.[0];return reply({enabled:!!d})}
  if(b.action==='disable'){await db(env,path,{method:'DELETE'});return reply({enabled:false})}
  if(b.action==='enable'){
   if(!await validSubscription(b))return reply({error:'Inscrição inválida.'},400);
   const existing=(await db(env,path+'&select=id&limit=1'))?.[0];
   if(existing){await db(env,path,{method:'PATCH',body:JSON.stringify({p256dh:b.keys.p256dh,auth:b.keys.auth})});}
   else{
    // Never let another account take ownership of an existing endpoint.
    const rows=await db(env,'admin_push_devices?user_id=eq.'+user+'&select=id&limit=10');
    if(rows.length>=10)return reply({error:'Limite de 10 dispositivos. Desative um anterior.'},409);
    await db(env,'admin_push_devices',{method:'POST',body:JSON.stringify({user_id:user,endpoint:b.endpoint,p256dh:b.keys.p256dh,auth:b.keys.auth})});
   }
   return reply({enabled:true});
  }
  if(b.action==='test'){
   // Atomic one-minute rate limit per device; no order/payment created.
   const rows=await db(env,path+'&or=(last_test_at.is.null,last_test_at.lt.'+encodeURIComponent(new Date(Date.now()-60000).toISOString())+')',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({last_test_at:new Date().toISOString()})});
   const d=rows?.[0];if(!d)return reply({error:'Ative as notificações ou aguarde um minuto para novo teste.'},429);
   let code=await sendPush(d,await getVapid(env),testPayload());
   if(code===404||code===410){await db(env,path,{method:'DELETE'});return reply({error:'Inscrição expirada. Desative e ative novamente.'},409)}
   if(code<200||code>=300)return reply({error:'O serviço de notificações não aceitou o teste. Tente mais tarde.'},502);
   return reply({sent:true});
  }
  return reply({error:'Ação inválida.'},400);
 }catch{return reply({error:'Não foi possível concluir. Tente novamente.'},503)}
}
export async function drainAdminPush(env,orderId=null){
 if(!env.SUPABASE_SERVER_KEY)return;
 const jobs=await db(env,'rpc/claim_admin_push',{method:'POST',body:JSON.stringify({p_order:uuid.test(orderId||'')?orderId:null})});
 if(!jobs?.length)return;
 const key=await getVapid(env);
 await Promise.all(jobs.map(async j=>{
  let code=0;try{code=await sendPush(j,key,salePayload(j.order_id,j.net_cents))}catch{}
  if(code===404||code===410){await db(env,'admin_push_devices?id=eq.'+j.device_id,{method:'DELETE'});return}
  const final=code>=200&&code<300||code>=400&&code<500&&code!==429&&code!==408||j.attempts>=5;
  await db(env,'admin_push_outbox?order_id=eq.'+j.order_id+'&device_id=eq.'+j.device_id+'&lease_token=eq.'+j.lease_token,{method:'PATCH',body:JSON.stringify(final?{finished_at:new Date().toISOString(),lease_token:null,lease_until:null}:{lease_token:null,lease_until:new Date(Date.now()+300000).toISOString()})});
 }));
}
