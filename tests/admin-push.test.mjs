import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,createDecipheriv,hkdfSync,verify,createPublicKey} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {allowedEndpoint,generateVapid,encryptPush,vapidAuth,salePayload,adminPushApi,drainAdminPush} from '../src/admin-push.js';
const endpoint='https://web.push.apple.com/QExampleDevice';
const b64=b=>Buffer.from(b).toString('base64url');
const user='a1000000-0000-4000-8000-000000000001';
const origin='https://admin.victordotrafego.com.br';
const device=()=>{const receiver=createECDH('prime256v1');receiver.generateKeys();const auth=crypto.getRandomValues(new Uint8Array(16));return {receiver,auth,endpoint,p256dh:b64(receiver.getPublicKey()),auth:b64(auth)}};
test('Web Push encryption is independently decryptable and VAPID signature valid',async()=>{
 const d=device(),payload=salePayload(user,9350);
 const wire=Buffer.from(await encryptPush(d,payload));
 assert.equal(wire.readUInt32BE(16),4096);assert.equal(wire[20],65);
 const sender=wire.subarray(21,86),salt=wire.subarray(0,16);
 const secret=d.receiver.computeSecret(sender);
 const info=Buffer.concat([Buffer.from('WebPush: info\0'),d.receiver.getPublicKey(),sender]);
 const ikm=hkdfSync('sha256',secret,Buffer.from(d.auth,'base64url'),info,32);
 const cek=hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16);
 const nonce=hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12);
 const decipher=createDecipheriv('aes-128-gcm',Buffer.from(cek),Buffer.from(nonce));
 decipher.setAuthTag(wire.subarray(-16));
 const plain=Buffer.concat([decipher.update(wire.subarray(86,-16)),decipher.final()]);
 assert.equal(plain.at(-1),2);assert.deepEqual(JSON.parse(plain.subarray(0,-1)),payload);
 assert.equal(payload.title,'Venda aprovada');assert.match(payload.body,/Valor líquido: R\$\s93,50/);
 const key=await generateVapid(),authorization=await vapidAuth(endpoint,key);
 const [,token,pub]=authorization.match(/^vapid t=([^,]+), k=(.+)$/);
 const [h,c,s]=token.split('.');
 const {d:privatePart,...publicJwk}=key.private_jwk;
 assert.equal(pub,key.public_key);
 assert.equal(JSON.parse(Buffer.from(c,'base64url')).aud,'https://web.push.apple.com');
 assert(verify('sha256',Buffer.from(h+'.'+c),{key:createPublicKey({key:publicJwk,format:'jwk'}),dsaEncoding:'ieee-p1363'},Buffer.from(s,'base64url')));
});
test('Only trusted HTTPS push services accepted; origin and administrator required',async t=>{
 for(const v of ['https://evil.example/push','https://web.push.apple.com.evil.test/a','http://web.push.apple.com/a','https://a@web.push.apple.com/a','https://web.push.apple.com:123/a'])assert.equal(allowedEndpoint(v),false,v);
 assert(allowedEndpoint(endpoint));assert(allowedEndpoint('https://fcm.googleapis.com/fcm/send/example'));
 let requests=0;t.mock.method(globalThis,'fetch',async()=>{requests++;return Response.json([])});
 assert.equal((await adminPushApi(new Request(origin+'/api/admin-push'),{})).status,401);
 assert.equal((await adminPushApi(new Request(origin+'/api/admin-push',{method:'POST',headers:{Origin:'https://evil.example',Authorization:'Bearer a'},body:'{}'}),{})).status,403);
 assert.equal(requests,0);
 assert.equal((await adminPushApi(new Request(origin+'/api/admin-push',{headers:{Authorization:'Bearer fake'}}),{})).status,401);
});
test('Authenticated key endpoint returns only the public key; test sends no payment',async t=>{
 const key=await generateVapid(),d=device();let sent=0;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.includes('admin_users'))return Response.json([{user_id:user}]);
  if(url.includes('admin_push_keys'))return Response.json([key]);
  if(url.includes('admin_push_devices')&&opts.method==='PATCH'){assert(url.includes('user_id=eq.'+user));assert(url.includes('last_test_at'));return Response.json([d])}
  if(url===endpoint){sent++;assert.equal(opts.method,'POST');assert.equal(opts.headers['Content-Encoding'],'aes128gcm');return new Response(null,{status:201})}
  throw Error('unexpected '+url);
 });
 const env={SUPABASE_SERVER_KEY:'sb_secret_test'};
 const request=(body)=>new Request(origin+'/api/admin-push',{method:body?'POST':'GET',headers:{Origin:origin,Authorization:'Bearer good'},...(body?{body:JSON.stringify(body)}:{})});
 const result=await adminPushApi(request(),env);assert.deepEqual(await result.json(),{publicKey:key.public_key});
 const tested=await adminPushApi(request({action:'test',endpoint}),env);assert.equal(tested.status,200);assert.equal(sent,1);
});
test('Outbox delivers once per claimed job and acknowledges with lease token',async t=>{
 const key=await generateVapid(),d=device(),job={...d,order_id:user,device_id:user,lease_token:user,net_cents:9350,attempts:1};
 let claimed=false,sent=0,completed=0;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.includes('rpc/claim_admin_push')){const rows=claimed?[]:[job];claimed=true;return Response.json(rows)}
  if(url.includes('admin_push_keys'))return Response.json([key]);
  if(url===endpoint){sent++;return new Response(null,{status:201})}
  if(url.includes('admin_push_outbox')){assert(url.includes('lease_token=eq.'+user));assert(JSON.parse(opts.body).finished_at);completed++;return new Response(null,{status:204})}
  throw Error('unexpected '+url);
 });
 await drainAdminPush({SUPABASE_SERVER_KEY:'sb_secret_test'},user);
 await drainAdminPush({SUPABASE_SERVER_KEY:'sb_secret_test'},user);
 assert.equal(sent,1);assert.equal(completed,1);
});
test('SW click stays in administrative panel and SQL filters verified real sales',()=>{
 const sw=readFileSync('public/admin-sw.js','utf8'),sql=readFileSync('supabase/migrations/20261219010000_admin_sale_push.sql','utf8');
 assert.match(sw,/showNotification/);assert.match(sw,/openWindow\('\/'\)/);
 assert.match(sql,/current_user = 'service_role'/);assert.match(sql,/old.status <> 'paid' and new.status = 'paid'/);assert.match(sql,/new.amount_cents-new.fee_cents/);assert.match(sql,/skip locked/);assert.match(sql,/on conflict do nothing/);
});
