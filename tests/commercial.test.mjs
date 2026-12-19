import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
const read = file=>readFile(new URL(file,import.meta.url),'utf8');
const [source,page]=await Promise.all([read('../src/worker.js'),read('../public/checkout/index.html')]);
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const host='https://area-de-membros-victor.85driverofc.workers.dev';
const env={SUPABASE_SERVER_KEY:'sb_secret_dummy',ASAAS_API_KEY:'dummy',ASAAS_WEBHOOK_TOKEN:'x'.repeat(36),RESEND_API_KEY:'re_dummy',COURSE_MEDIA:{}};
const offer={id:'2f4e9a77-10cb-4672-b182-6316d2483948',product_id:'70ff31e7-f90f-4452-9bdd-7de443bb1a22',slug:'trafego-descomplicado',status:'ready',sales_enabled:true,allow_pix:true,allow_card:true,max_installments:12};
const product={id:offer.product_id,price_cents:9700,active:true,name:'Curso'};
const group=crypto.randomUUID();
function setup(t,method='card',n=1){
 const orderId=crypto.randomUUID(),secret='a'.repeat(64);
 const payload={id:orderId,secret,slug:offer.slug,method,name:'Comprador fictício',email:'test@example.invalid',cpf:'52998224725',phone:'11900000000',amountCents:9700,confirm:true,installmentCount:n};
 if(method==='card')payload.card={number:'4111111111111111',holderName:payload.name,holderCpf:payload.cpf,expiryMonth:'12',expiryYear:String(new Date().getFullYear()+2),ccv:'123',postalCode:'01001000',addressNumber:'1'};
 const state={payments:[],charges:0,events:[],parts:n,content:true,sale:true,order:null,requests:[],issues:[]};
 const json=(b,s=200)=>Response.json(b,{status:s});
 t.mock.method(globalThis,'fetch',async(url,opts={})=>{
  const u=new URL(url),path=u.pathname,body=opts.body?JSON.parse(opts.body):null;
  state.requests.push(path);
  if(u.hostname==='api.asaas.com'){
   assert.equal(opts.redirect,'manual');
   if(path==='/v3/customers')return json({id:'cus_fake'});
   if(path==='/v3/payments'&&opts.method==='POST'){
    state.charges++;state.post=body;
    if(state.decline)return json({errors:[{code:'invalid_creditCard'}]},400);
    const value=Math.floor(9700/n);
    for(let i=1;i<=n;i++){
     const amount=i===n?9700-value*(n-1):value;
     state.payments.push({id:'pay_fake_'+i,billingType:body.billingType,externalReference:body.externalReference,customer:body.customer,status:method==='pix'?'PENDING':'CONFIRMED',value:amount/100,netValue:(amount-10)/100,...(n>1?{installment:group,installmentNumber:i}:{})});
    }
    state.change?.(state.payments);
    if(state.disconnect)throw Error('offline');
    return json(state.payments[0])
   }
   if(path==='/v3/payments'){
    if(u.searchParams.has('installment'))assert.equal(u.searchParams.get('installment'),group);
    else assert.equal(u.searchParams.get('externalReference'),'victor-order-'+orderId);
    return json({data:[...state.payments].reverse(),hasMore:false,totalCount:state.payments.length})
   }
   if(path.endsWith('/pixQrCode'))return json({encodedImage:'ZmFrZQ==',payload:'pix-test'});
   if(path.startsWith('/v3/payments/'))return json(state.payments.find(p=>path.endsWith('/'+p.id)));
  }
  if(path.startsWith('/rest/v1/')){
   if(opts.body&&/4111111111111111|ccv|expiryYear|creditCard/.test(opts.body))state.issues.push('billing data in storage');
   const resource=path.slice(9);
   if(resource==='checkouts')return json([{...offer,sales_enabled:state.sale}]);
   if(resource==='products')return json([product]);
   if(resource==='rpc/checkout_has_lesson')return json(state.content);
   if(resource==='rpc/reserve_store_order'){
    state.order={id:orderId,status:'pending',amount_cents:9700,installment_count:body.p_count,payment_method:method,checkout_id:offer.id,fee_cents:0};
    return json({claimed:true,id:orderId,product_name:'Curso'});
   }
   if(resource==='orders'){
    if(opts.method==='PATCH')Object.assign(state.order,body);
    return json(state.order?[state.order]:[]);
   }
   if(resource==='rpc/apply_verified_payment'){
    state.events.push(body);state.order.status=body.p_status;state.order.fee_cents=body.p_fee_cents;return json('applied');
   }
   if(resource==='rpc/claim_access_email')return json(null);
  }
  state.issues.push(path);throw Error('unexpected request');
 });
 t.after(()=>assert.deepEqual(state.issues,[]));
 async function call(op,body,extra={},settings=env){
  const request=new Request(host+'/api/'+op,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Origin:host,'CF-Connecting-IP':'192.0.2.2',...extra},body:body?JSON.stringify(body):undefined});
  let r=await worker.fetch(request,settings);return {code:r.status,...await r.json()};
 }
 const pay=()=>call('checkout/'+(method==='card'?'card-order':'order'),payload);
 const status=()=>call('checkout/status',{id:orderId,secret});
 const webhook=(p,event='PAYMENT_CONFIRMED')=>call('asaas/production-webhook',{id:crypto.randomUUID(),event,payment:p},{'asaas-access-token':env.ASAAS_WEBHOOK_TOKEN});
 return {state,call,pay,status,webhook,payload};
}
test('CSP corresponde ao script servido',()=>{
 const digest=createHash('sha256').update(page.split('<script>')[1].split('</script>')[0]).digest('base64');
 assert.ok(source.includes("script-src 'sha256-"+digest+"'"));
});
test('Aula opcional com venda aberta e bloqueios comerciais preservados',async t=>{
 const {state,call}=setup(t),op='checkout/config?slug='+offer.slug;
 assert.equal((await call(op)).maxInstallments,12);
 state.sale=false;assert.equal((await call(op)).code,404);
 state.sale=true;state.content=false;assert.equal((await call(op)).code,200);
 state.content=true;assert.equal((await call(op,null,{},{...env,CHECKOUT_PUBLIC_ENABLED:'false'})).code,404);
 assert.equal((await call(op,null,{},{...env,CHECKOUT_DIRECT_CARD_ENABLED:'false'})).allowCard,false);
});
for(let n=1;n<=12;n++)test('Cartão '+n+'x, total, tarifa e repetição',async t=>{
 const {state,pay}=setup(t,'card',n);
 assert.equal((await pay()).status,'paid');
 assert.equal(state.post.value,n===1?97:undefined);
 assert.equal(state.post.totalValue,n>1?97:undefined);
 assert.equal(state.post.installmentCount,n>1?n:undefined);
 assert.equal(state.post.remoteIp,'192.0.2.2');
 assert.equal(state.events[0].p_amount_cents,9700);
 assert.equal(state.events[0].p_fee_cents,10*n);
 assert.equal(state.events[0].p_provider_id,'pay_fake_1');
 assert.equal((await pay()).status,'paid');assert.equal(state.charges,1);assert.equal(state.events.length,1);
});
test('Pix, QR e confirmação',async t=>{
 const {state,pay,status}=setup(t,'pix');
 const r=await pay();assert.equal(r.payload,'pix-test');assert.equal(state.post.billingType,'PIX');
 assert.equal(state.post.value,97);assert.equal(state.post.creditCard,undefined);assert.equal(state.events.length,0);
 state.payments[0].status='RECEIVED';assert.equal((await status()).status,'paid');
});
test('Parcela pendente, evento fora de ordem, reembolso posterior',async t=>{
 const {state,pay,webhook}=setup(t,'card',12);
 state.change=a=>a[7].status='PENDING';
 assert.equal((await pay()).status,'pending');assert.equal(state.events.length,0);
 state.payments[7].status='CONFIRMED';
 assert.equal((await webhook(state.payments[7])).code,200);assert.equal(state.order.status,'paid');
 state.payments[9].status='REFUNDED';
 assert.equal((await webhook(state.payments[9],'PAYMENT_REFUNDED')).code,200);assert.equal(state.order.status,'refunded');
});
test('Resposta perdida recuperada sem repetir captura',async t=>{
 const {state,pay,status}=setup(t,'card',6);state.disconnect=true;
 assert.equal((await pay()).code,503);assert.equal((await status()).status,'paid');assert.equal(state.charges,1);
});
test('Recusa definitiva sem matrícula',async t=>{
 const {state,pay}=setup(t);state.decline=true;
 assert.equal((await pay()).status,'failed');assert.equal(state.events.length,0);
});
test('Preço e quantidade adulterados, origem e webhook não autenticado',async t=>{
 const {state,pay,payload,call}=setup(t,'pix',2);
 for(const n of [0,2,13,1.2,'1',null]){payload.installmentCount=n;assert.equal((await pay()).code,400)}
 payload.installmentCount=1;payload.amountCents=1000;assert.equal((await pay()).code,409);
 assert.equal((await call('checkout/order',payload,{Origin:'https://example.invalid'})).code,403);
 assert.equal((await call('asaas/production-webhook',{})).code,401);
 assert.equal(state.charges,0);
});
for(const key of ['value','customer','id','installment','installmentNumber','externalReference','missing'])test('Grupo inconsistente '+key,async t=>{
 const {state,pay}=setup(t,'card',4);
 state.change=a=>{if(key==='missing')a.pop();else a[1][key]=key==='id'?a[0].id:key==='value'?10:'other'};
 assert.equal((await pay()).code,503);assert.equal(state.events.length,0);assert.equal(state.order.status,'pending');
});
test('Checkout próprio preserva campanha e isola rotas internas',async()=>{
 const origin='https://checkout.victordotrafego.com.br';
 const get=path=>worker.fetch(new Request(origin+path),{});
 assert.equal((await get('/?utm_source=meta')).headers.get('location'),origin+'/checkout/trafego-descomplicado?utm_source=meta');
 assert.equal((await get('/aluno/')).headers.get('location'),'https://alunos.victordotrafego.com.br/aluno/');
 for(const p of ['/api/checkout/admin-state','/api/checkout/config?preview=1','/api/asaas/production-webhook','/index.html','/api/student/catalog'])assert.equal((await get(p)).status,404);
 for(const op of ['order','card-order','status'])assert.equal((await worker.fetch(new Request(origin+'/api/checkout/'+op,{method:'POST',headers:{Origin:host}}),{})).status,403);
});
