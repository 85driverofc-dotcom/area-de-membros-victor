import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
test('Meta usa apenas o servidor, bloqueia redirecionamento e protege o token',async t=>{
 const req=new Request('https://admin.victordotrafego.com.br/api/meta-ads?from=2026-12-01&to=2026-12-17&test=1',{headers:{Authorization:'Bearer session'}});
 let reply,calls=0;
 t.mock.method(globalThis,'fetch',(url,opts)=>{
 if(url.includes('/admin_users?'))return Response.json([{}]);
 calls++;
 assert.equal(opts.redirect,'manual');
 assert.equal(opts.headers.Authorization,'Bearer fake-secret');
 assert.ok(url.startsWith('https://graph.facebook.com/'));
 return reply();
 });
 const run=async()=>worker.fetch(req,{META_ADS_TOKEN:' Bearer fake-secret\n'});
 reply=()=>Response.json({name:'curso 01'});
 assert.equal((await (await run()).json()).account.name,'curso 01');
 reply=()=>Response.redirect('https://example.org');
 assert.match(await (await run()).text(),/redirecionamento/);
 assert.equal(calls,2);
 for(const [code,pattern] of [[190,/inválido/],[200,/ads_read/],[100,/código 100/]]){
 reply=()=>Response.json({error:{code,message:'fake-secret'}},{status:400});
 const body=await (await run()).text();
 assert.match(body,pattern);assert.doesNotMatch(body,/fake-secret/);
 }
 reply=()=>new Response('fake-secret',{status:502});
 assert.match(await (await run()).text(),/HTTP 502/);
});
test('Meta associa os três níveis por ID e consulta pagamentos sem dados pessoais',async t=>{
 const req=new Request('https://admin.victordotrafego.com.br/api/meta-ads?from=2026-12-01&to=2026-12-17',{headers:{Authorization:'Bearer session'}});
 t.mock.method(globalThis,'fetch',(url,opts)=>{
 if(url.includes('/admin_users?'))return Response.json([{}]);
 if(url.endsWith('/rpc/meta_paid_summary'))return Response.json([{ad_id:'33333',gross:9700,fees:300,orders:1}]);
 const params=new URL(url).searchParams,id=params.get('ids');
 if(id)return Response.json({[id]:{id,effective_status:'ACTIVE',daily_budget:'250',creative:{thumbnail_url:'https://test.fbcdn.net/x'}}});
 if(params.has('level'))return Response.json({data:[{campaign_id:'11111',adset_id:'22222',ad_id:'33333',impressions:'3'}]});
 return Response.json({name:'curso 01',currency:'USD',timezone_name:'America/Los_Angeles'});
 });
 const res=await worker.fetch(req,{META_ADS_TOKEN:'fake',SUPABASE_SERVER_KEY:'sb_secret_test'});
 const data=await res.json();
 assert.equal(data.states['33333'],'ACTIVE');
 assert.equal(data.budgets['11111'].value,2.5);
 assert.equal(data.paid[0].gross,9700);
 assert.equal(data.media[0][0],'33333');
});
