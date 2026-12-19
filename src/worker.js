
const BASE='https://ffqrlhjwltzjgixtywcr.supabase.co', KEY='sb_publishable_hXN8NYjSggNt8KzBhUGCJw_38mbgrKU';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const objectKey=/^courses\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(mp4|pdf)$/;
const CHUNK=8*1024*1024;
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const cookie=(value,maxAge)=>'victor_media='+value+'; Path=/api/content/file; Max-Age='+maxAge+'; HttpOnly; Secure; SameSite=Strict';
async function admin(token){if(!token||token.length>8192)return false;let r=await fetch(BASE+'/rest/v1/admin_users?select=user_id&limit=1',{headers:{apikey:KEY,Authorization:'Bearer '+token}});return r.ok&&(await r.json()).length===1}
async function query(token,path){let r=await fetch(BASE+'/rest/v1/'+path,{headers:{apikey:KEY,Authorization:'Bearer '+token}});if(!r.ok)throw Error('Database unavailable');return r.json()}

// Workers with compatibility_date 2026-12-14 reject redirect "error" before sending.
// Never forward credentials, card data or a payment POST to any redirect destination.
async function asaasRequest(url,options){
 const response=await fetch(url,{...options,redirect:'manual'});
 if(response.status>=300&&response.status<400){
   if(response.body)await response.body.cancel().catch(()=>{});
   console.error('Asaas redirect blocked',response.status);
   throw Error('Unexpected Asaas redirect');
 }
 return response;
}
const SANDBOX='https://api-sandbox.asaas.com/v3';
const testPrefix='victor-sandbox-';
const paymentId=/^pay_[A-Za-z0-9_-]{1,100}$/;
const customerId=/^cus_[A-Za-z0-9_-]{1,100}$/;
const sandboxKey=id=>'asaas-sandbox/'+id+'.json';
function sandboxReady(env){return !!(env.ASAAS_SANDBOX_API_KEY&&env.ASAAS_SANDBOX_WEBHOOK_TOKEN&&env.COURSE_MEDIA)}
async function asaasSandbox(env,path,opts={}){let r=await asaasRequest(SANDBOX+path,{...opts,headers:{'access_token':env.ASAAS_SANDBOX_API_KEY,'Content-Type':'application/json','Accept':'application/json','User-Agent':'VictorCursos/1.0'}});let b;try{b=await r.json()}catch{b={}}if(!r.ok){let e=Error('Asaas Sandbox respondeu HTTP '+r.status+'. Confira a chave, as permissões ou os dados de teste.');e.safe=true;throw e}return b}
async function readSandbox(env,id){if(!uuid.test(id)||!env.COURSE_MEDIA)return null;let f=await env.COURSE_MEDIA.get(sandboxKey(id));return f?f.json():null}
async function writeSandbox(env,id,rec){await env.COURSE_MEDIA.put(sandboxKey(id),JSON.stringify(rec),{httpMetadata:{contentType:'application/json'}})}
async function tokenMatches(a,b){if(!a||!b||a.length>1024||b.length>1024)return false;let [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))));let xa=new Uint8Array(x),ya=new Uint8Array(y),d=0;for(let i=0;i<xa.length;i++)d|=xa[i]^ya[i];return d===0}
function verifiedSandboxPayment(p,rec){return p&&p.id===rec.providerId&&p.externalReference===testPrefix+rec.id&&p.customer===rec.customer&&p.billingType===rec.method&&Math.round(Number(p.value)*100)===rec.amountCents}
async function currentSandboxPayment(env,rec){let p=await asaasSandbox(env,'/payments/'+encodeURIComponent(rec.providerId));if(!verifiedSandboxPayment(p,rec)){let e=Error('A cobrança retornada não corresponde ao teste registrado.');e.safe=true;throw e}return p}
function sandboxPublic(rec,p,extra={}){return {id:rec.id,providerId:rec.providerId,method:rec.method,amountCents:rec.amountCents,status:p.status,confirmed:['CONFIRMED','RECEIVED'].includes(p.status),webhook:rec.webhook||null,createdAt:rec.createdAt,...(rec.method==='CREDIT_CARD'&&cardInvoice(p,true)?{invoiceUrl:cardInvoice(p,true)}:{}),...extra}}

const PRODUCTION='https://api.asaas.com/v3', productionPrefix='victor-order-';
function serverKeyHeaders(env){let k=String(env.SUPABASE_SERVER_KEY||'').trim();if(!k)return null;let headers={'Content-Type':'application/json','Accept':'application/json','User-Agent':'VictorCursosBackend/1.0'};if(/^sb_secret_[A-Za-z0-9_-]+$/.test(k))return {...headers,apikey:k};if(/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(k))return {...headers,apikey:k,Authorization:'Bearer '+k};return null}
async function serverDb(env,path,opts={}){let headers=serverKeyHeaders(env);if(!headers)throw Error('Server key missing');let r=await fetch(BASE+'/rest/v1/'+path,{...opts,headers:{...headers,...opts.headers}});if(!r.ok){let e=Error('Database request failed');e.httpStatus=r.status;throw e}let t=await r.text();return t?JSON.parse(t):null}
async function productionPayment(env,id){let r=await asaasRequest(PRODUCTION+'/payments/'+encodeURIComponent(id),{headers:{access_token:env.ASAAS_API_KEY,Accept:'application/json','User-Agent':'VictorCursos/1.0'}});if(!r.ok)throw Error('Asaas payment query failed');return r.json()}
function cents(v){return typeof v==='number'&&Number.isFinite(v)&&v>=0&&Number.isSafeInteger(Math.round(v*100))?Math.round(v*100):null}
const productionEvents=new Set(['PAYMENT_CREDIT_CARD_CAPTURE_REFUSED','PAYMENT_CONFIRMED','PAYMENT_RECEIVED','PAYMENT_REFUNDED','PAYMENT_CHARGEBACK_REQUESTED','PAYMENT_CHARGEBACK_DISPUTE']);
async function productionWebhook(req,env,ctx){
try{
if(!env.ASAAS_WEBHOOK_TOKEN||env.ASAAS_WEBHOOK_TOKEN.length<32||!env.ASAAS_API_KEY)return json({error:'Webhook não configurado.'},503);
if(!await tokenMatches(req.headers.get('asaas-access-token'),env.ASAAS_WEBHOOK_TOKEN))return json({error:'Token inválido.'},401);
let len=Number(req.headers.get('Content-Length'));if(len>262144)return json({error:'Evento muito grande.'},413);
let raw=await req.text();if(raw.length>262144)return json({error:'Evento muito grande.'},413);
let b;try{b=JSON.parse(raw)}catch{return json({error:'JSON inválido.'},400)}
if(!productionEvents.has(b?.event))return json({ok:true,ignored:true});
let ref=b?.payment?.externalReference,providerId=b?.payment?.id,group=b?.payment?.installment;
let orderId=typeof ref==='string'&&ref.startsWith(productionPrefix)?ref.slice(productionPrefix.length):null;
if(!orderId&&!installmentId.test(group||''))return json({ok:true,ignored:true});
if((orderId&&!uuid.test(orderId))||!paymentId.test(providerId||'')||typeof b.id!=='string'||b.id.length<1||b.id.length>255)return json({error:'Evento inválido.'},400);
if(!serverKeyHeaders(env))return json({error:'Servidor de matrículas ainda não configurado.'},503);
let filter=orderId?'id=eq.'+orderId:'provider_installment_id=eq.'+encodeURIComponent(group);
let o=(await serverDb(env,'orders?select='+checkoutOrderFields+'&'+filter+'&limit=1'))?.[0];
if(!o||!o.checkout_id)return json({ok:true,ignored:true});
orderId=o.id;
if(b.event==='PAYMENT_CREDIT_CARD_CAPTURE_REFUSED'&&orderId!==cardTestId)return json({ok:true,ignored:true});
if(!o.provider_id&&!o.provider_customer_id)return json({error:'Pedido ainda não vinculado.'},503);
let p;
if(o.installment_count>1){
 p=await groupPayment(env,o,o.provider_installment_id||group,providerId);
}else{
 if(o.provider_id&&o.provider_id!==providerId)return json({error:'Pedido divergente.'},409);
 p=await productionPayment(env,providerId);
 if(p.id!==providerId)return json({error:'Pedido divergente.'},409);
}
if(!matchesCheckoutPayment(p,o))return json({error:'Dados da cobrança divergentes.'},409);
if(!o.provider_id)await bindCheckoutPayment(env,o,p);
providerId=p.id;
let amount=cents(p.value);
if(b.event==='PAYMENT_CREDIT_CARD_CAPTURE_REFUSED'&&p.status==='PENDING'){
 const current=await controlledCardOrder(env);
 if(current.checkout_started_at&&matchesControlledCard(p,current)&&current.status==='pending'&&!p.deleted)
   await saveCheck(env,current,'refusal','REFUSED');
 return json({ok:true});
}
if(p.deleted&&verifiedCheckoutStatus(p)==='paid')return json({ok:true,ignored:true});
let status=verifiedCheckoutStatus(p);
if(!status)return json({ok:true,waiting:true});
let fee=status==='paid'?amount-cents(p.netValue):o.fee_cents;
if(status==='paid'&&(cents(p.netValue)===null||!Number.isInteger(fee)||fee<0||fee>amount))return json({error:'Taxa da cobrança ainda indisponível.'},503);
let result=await serverDb(env,'rpc/apply_verified_payment',{method:'POST',body:JSON.stringify({p_event:b.id,p_order:orderId,p_provider_id:providerId,p_amount_cents:amount,p_status:status,p_fee_cents:fee,p_paid_at:o.paid_at||new Date().toISOString()})});
if(status==='paid'&&accessMailEnabled(env)&&ctx)ctx.waitUntil(processAccessEmails(env,orderId,1).catch(e=>console.error('Access email queue unavailable',e?.name||'Error')));
return json({ok:true,result})
}catch(e){console.error('Production webhook failed',e?.name||'Error');return json({error:'Processamento indisponível; tente novamente.'},503)}
}


const liveTestId='e1a00000-0000-4000-8000-000000000003';
async function liveAsaas(env,path,opts={}){let r=await asaasRequest(PRODUCTION+path,{...opts,headers:{access_token:env.ASAAS_API_KEY,Accept:'application/json','Content-Type':'application/json','User-Agent':'VictorCursos/1.0'}});if(!r.ok){let detail='';try{let b=await r.json();detail=(Array.isArray(b.errors)?b.errors:[]).slice(0,3).map(x=>String(x.description||x.code||'').replace(/(?:\$aact_|sb_secret_|sb_publishable_)[^\s,;]+/gi,'[oculto]').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[e-mail oculto]').replace(/\b\d[\d.\-/ ]{8,}\d\b/g,'[número oculto]').slice(0,350)).filter(Boolean).join(' | ')}catch{}let e=Error('Asaas HTTP '+r.status+' — '+(opts.method||'GET')+' '+(path.startsWith('/customers')?'/customers':'/payments')+(detail?': '+detail:'. Consulte os Logs de Requisições na Asaas.'));e.safe=true;e.httpStatus=r.status;throw e}return r.json()}
function validCpf(v){if(!/^\d{11}$/.test(v)||/^(\d)\1{10}$/.test(v))return false;for(let n of [9,10]){let sum=0;for(let i=0;i<n;i++)sum+=Number(v[i])*(n+1-i);if(((sum*10)%11)%10!==Number(v[n]))return false}return true}
async function testOrder(env){let rows=await serverDb(env,'orders?select=id,provider_id,amount_cents,status,fee_cents,paid_at,test_create_attempted_at&id=eq.'+liveTestId+'&limit=1');return rows?.[0]||null}
function matchesLiveTest(p,amount=1000){return paymentId.test(p?.id||'')&&p.externalReference===productionPrefix+liveTestId&&p.billingType==='PIX'&&cents(p.value)===amount}
async function bindLiveTest(env,p){let o=await testOrder(env);if(!o||!matchesLiveTest(p,o.amount_cents))throw Error('Invalid payment');let rows=await serverDb(env,'orders?id=eq.'+liveTestId+'&provider_id=is.null&amount_cents=eq.'+o.amount_cents,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({provider_id:p.id})});if(!rows?.length){let o=await testOrder(env);if(o?.provider_id!==p.id)throw Error('Payment binding conflict')}}
async function liveTestResult(env,o){
if(!o)return {exists:false};
if(!o.provider_id)return {exists:true,id:o.id,amountCents:o.amount_cents,status:'unlinked',attempted:!!o.test_create_attempted_at&&o.amount_cents===1000,warning:o.test_create_attempted_at&&o.amount_cents===1000?'Tentativa registrada. Consulte a cobrança existente e os logs da Asaas antes de qualquer nova tentativa.':'Pedido reservado. O sistema verificará se existe cobrança anterior antes de gerar um PIX de R$ 10,00.'};
let p=await productionPayment(env,o.provider_id);if(!matchesLiveTest(p,o.amount_cents)||p.id!==o.provider_id)throw Error('Payment mismatch');
let [events,enroll,outbox]=await Promise.all([serverDb(env,'payment_events?select=verified_status,created_at&order_id=eq.'+o.id+'&order=created_at.desc&limit=10'),serverDb(env,'enrollments?select=id,status&order_id=eq.'+o.id),serverDb(env,'access_email_outbox?select=status&order_id=eq.'+o.id)]);
let extra={};if(p.status==='PENDING'&&!p.deleted){try{let qr=await liveAsaas(env,'/payments/'+encodeURIComponent(p.id)+'/pixQrCode');if(typeof qr.encodedImage==='string'&&qr.encodedImage.length<1000000&&/^[A-Za-z0-9+/=]+$/.test(qr.encodedImage))extra.qr=qr.encodedImage;if(typeof qr.payload==='string'&&qr.payload.length<4096)extra.payload=qr.payload}catch{extra.warning='QR Code indisponível. Confira a cobrança na Asaas.'}}
return {exists:true,id:o.id,providerId:o.provider_id,amountCents:o.amount_cents,status:o.status,providerStatus:p.status,paidAt:o.paid_at,feeCents:o.fee_cents,webhook:events?.[0]||null,enrollment:enroll?.[0]?.status||null,email:outbox?.[0]?.status||null,...extra}}
const cardTestId='e1a00000-0000-4000-8000-000000000015';
const cardTestProduct='e1a00000-0000-4000-8000-000000000011';
const cardTestCheckout='e1a00000-0000-4000-8000-000000000012';
async function controlledCardOrder(env){
  let rows=await serverDb(env,'orders?select=id,provider_id,amount_cents,status,fee_cents,paid_at,test_create_attempted_at,checkout_started_at,student_id,product_id,checkout_id,payment_method&id=eq.'+cardTestId+'&limit=1');
  let o=rows?.[0];
  if(!o||o.amount_cents!==1000||o.product_id!==cardTestProduct||o.checkout_id!==cardTestCheckout||o.payment_method!=='card')throw Error('Invalid controlled card order');
  return o;
}
function matchesControlledCard(p,o){return paymentId.test(p?.id||'')&&p.externalReference===productionPrefix+cardTestId&&p.billingType==='CREDIT_CARD'&&cents(p.value)===1000&&(!o.provider_id||o.provider_id===p.id)}
async function bindControlledCard(env,o,p){
  if(!matchesControlledCard(p,o))throw Error('Card payment mismatch');
  let rows=await serverDb(env,'orders?id=eq.'+cardTestId+'&provider_id=is.null&status=eq.pending',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({provider_id:p.id})});
  if(!rows?.length&& (await controlledCardOrder(env)).provider_id!==p.id)throw Error('Card payment binding conflict');
}
async function controlledCardResult(env,o){
  if(!o.provider_id)return {status:'unlinked',amountCents:1000,attempted:!!o.test_create_attempted_at};
  let p=await productionPayment(env,o.provider_id);
  if(!matchesControlledCard(p,o))throw Error('Card payment mismatch');
  await reconcileInternalCard(env,o,p);
  let [events,enroll,outbox]=await Promise.all([serverDb(env,'payment_events?select=verified_status,created_at&id=not.like.checkout-poll-*&order_id=eq.'+o.id+'&order=created_at.desc&limit=10'),serverDb(env,'enrollments?select=id,status&order_id=eq.'+o.id),serverDb(env,'access_email_outbox?select=status&order_id=eq.'+o.id)]);
  return {status:o.status,providerId:o.provider_id,amountCents:1000,providerStatus:p.status,feeCents:o.fee_cents,paidAt:o.paid_at,webhook:events?.[0]||null,enrollment:enroll?.[0]?.status||null,email:outbox?.[0]?.status||null,invoiceUrl:!o.checkout_started_at&&o.status==='pending'&&['PENDING','OVERDUE'].includes(p.status)&&!p.deleted?cardInvoice(p):null};
}
async function controlledCardApi(req,env,op){
  let o=await controlledCardOrder(env);
  if(op==='production-test-card-status'&&req.method==='GET')return json(await controlledCardResult(env,o));
  if(!['production-test-card-create','production-test-card-recover'].includes(op)||req.method!=='POST')return json({error:'Operação desconhecida.'},404);
  if(o.provider_id)return json(await controlledCardResult(env,o));
  if(o.status!=='pending')return json({error:'Pedido encerrado.'},409);
  if(op==='production-test-card-create'){
    let b=await req.json();
    if(b.confirm!==true||b.amountCents!==1000)return json({error:'Confirme a cobrança real de R$ 10,00.'},400);
  }
  // Never create the replacement if the previous invoice has been restored or paid.
  const priorId='e1a00000-0000-4000-8000-000000000014';
  const prior=(await serverDb(env,'orders?select=provider_id,paid_at,status,student_id&id=eq.'+priorId+'&limit=1'))?.[0];
  if(prior?.status!=='failed'||prior.paid_at||prior.student_id!==o.student_id||!paymentId.test(prior.provider_id||''))return json({error:'Confira o encerramento do teste anterior.'},409);
  const previous=await productionPayment(env,prior.provider_id);
  if(previous.id!==prior.provider_id||previous.externalReference!==productionPrefix+priorId||previous.deleted!==true||previous.paymentDate||previous.confirmedDate||verifiedCheckoutStatus(previous))return json({error:'A exclusão da fatura anterior precisa ser confirmada na Asaas.'},409);
  let original=(await serverDb(env,'orders?select=id,student_id,provider_id,status,amount_cents,payment_method&id=eq.'+liveTestId+'&limit=1'))?.[0];
  if(!original||original.status!=='paid'||original.student_id!==o.student_id||original.payment_method!=='pix'||!paymentId.test(original.provider_id||''))return json({error:'Comprador da homologação PIX não localizado.'},409);
  let oldPayment=await productionPayment(env,original.provider_id);
  if(!matchesLiveTest(oldPayment,original.amount_cents)||oldPayment.id!==original.provider_id||!customerId.test(oldPayment.customer||''))return json({error:'Cliente original não validado.'},409);
  let list=await liveAsaas(env,'/payments?limit=2&externalReference='+encodeURIComponent(productionPrefix+cardTestId));
  if(!Array.isArray(list.data)||list.hasMore||list.data.length>1)return json({error:'Não foi possível excluir duplicidade. Confira a Asaas.'},409);
  if(list.data.length===1){
    let p=list.data[0];
    if(!matchesControlledCard(p,o)||p.customer!==oldPayment.customer)return json({error:'Cobrança divergente. Confira a Asaas.'},409);
    await bindControlledCard(env,o,p);return json(await controlledCardResult(env,await controlledCardOrder(env)));
  }
  if(op==='production-test-card-recover'||o.test_create_attempted_at)return json({error:'Nenhuma cobrança vinculável localizada. Confira os logs da Asaas antes de tentar novamente.'},409);
  let claimed=await serverDb(env,'orders?id=eq.'+cardTestId+'&provider_id=is.null&test_create_attempted_at=is.null&status=eq.pending&amount_cents=eq.1000',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({test_create_attempted_at:new Date().toISOString()})});
  if(!claimed?.length)return json({error:'Tentativa já registrada. Consulte o resultado.'},409);
  let p=await liveAsaas(env,'/payments',{method:'POST',body:JSON.stringify({customer:oldPayment.customer,billingType:'CREDIT_CARD',value:10,dueDate:new Date(Date.now()+86400000).toISOString().slice(0,10),description:'Victor Cursos - homologacao cartao real',externalReference:productionPrefix+cardTestId})});
  if(!matchesControlledCard(p,o)||p.customer!==oldPayment.customer)throw Error('Unexpected controlled card payment');
  await bindControlledCard(env,o,p);
  return json(await controlledCardResult(env,await controlledCardOrder(env)));
}
async function productionTest(req,env,url){try{
let token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];if(!await admin(token))return json({error:'Acesso administrativo necessário.'},401);
if(!serverKeyHeaders(env)||!env.ASAAS_API_KEY||!env.ASAAS_WEBHOOK_TOKEN||env.ASAAS_WEBHOOK_TOKEN.length<32)return json({error:'Credenciais de produção incompletas.'},503);
let op=url.pathname.split('/').pop();
if(op.startsWith('production-test-card-'))return await controlledCardApi(req,env,op);
if(op==='production-test-status'&&req.method==='GET')return json(await liveTestResult(env,await testOrder(env)));
if(op==='production-test-recover'&&req.method==='POST'){let o=await testOrder(env);if(!o)return json({error:'Nenhum pedido reservado.'},404);if(!o.provider_id){let list=await liveAsaas(env,'/payments?limit=2&externalReference='+encodeURIComponent(productionPrefix+liveTestId)),rows=list.data||[];if(rows.length!==1||!matchesLiveTest(rows[0],o.amount_cents))return json({error:'Nenhuma cobrança única correspondente encontrada. Verifique o painel Asaas; não gere uma segunda cobrança.'},409);await bindLiveTest(env,rows[0])}return json(await liveTestResult(env,await testOrder(env)))}
if((op==='production-test-create'||op==='production-test-retry')&&req.method==='POST'){
let b=await req.json();if(b.confirm!==true||b.amountCents!==1000)return json({error:'Confirme a cobrança real de R$ 10,00 na versão atualizada do painel.'},400);
let o=await testOrder(env);
if(o?.provider_id)return json(await liveTestResult(env,o));
let list=await liveAsaas(env,'/payments?limit=2&externalReference='+encodeURIComponent(productionPrefix+liveTestId));
if(!Array.isArray(list.data)||list.hasMore)return json({error:'Não foi possível excluir duplicidade. Confira a Asaas.'},409);
if(list.data.length){if(o&&list.data.length===1&&matchesLiveTest(list.data[0],o.amount_cents)){await bindLiveTest(env,list.data[0]);return json(await liveTestResult(env,await testOrder(env)))}return json({error:'Já existe cobrança com esta referência. Não será criada outra.'},409)}
if(o&&(o.status!=='pending'||![200,500,1000].includes(o.amount_cents)||(o.amount_cents===1000&&o.test_create_attempted_at)))return json({error:'Tentativa já registrada. Consulte o motivo da rejeição na Asaas; nenhuma nova cobrança será criada automaticamente.'},409);
let ref='victor-test-customer-'+liveTestId,customers=await liveAsaas(env,'/customers?limit=2&externalReference='+encodeURIComponent(ref));
if(!Array.isArray(customers.data)||customers.hasMore||customers.data.length>1||customers.data.some(c=>c.externalReference!==ref||!customerId.test(c.id||'')))return json({error:'Cadastro do comprador não pôde ser identificado de forma única.'},409);
let customer=customers.data[0];
if(!o){
let name=String(b.name||'').trim(),email=String(b.email||'').trim().toLowerCase(),cpf=String(b.cpf||'').replace(/\D/g,'');
if(name.length<2||name.length>180||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!validCpf(cpf))return json({error:'Confira nome, e-mail e CPF válido.'},400);
if(customer)return json({error:'Cliente de teste anterior encontrado sem pedido. Confira a Asaas antes de prosseguir.'},409);
let reserved=await serverDb(env,'rpc/reserve_controlled_pix_test',{method:'POST',body:JSON.stringify({p_name:name,p_email:email})});if(reserved!==liveTestId)return json({error:'Já existe um pedido. Consulte o resultado.'},409);
customer=await liveAsaas(env,'/customers',{method:'POST',body:JSON.stringify({name,cpfCnpj:cpf,email,notificationDisabled:true,externalReference:ref})});
}
if(!customerId.test(customer?.id||''))return json({error:'Cliente original não localizado na Asaas. Confira os logs de requisições.'},409);
let claimed=await serverDb(env,'rpc/claim_controlled_pix_ten',{method:'POST',body:'{}'});if(claimed!==true)return json({error:'Tentativa já reservada. Consulte o resultado.'},409);
let dueDate=new Date(Date.now()+86400000).toISOString().slice(0,10);
let p=await liveAsaas(env,'/payments',{method:'POST',body:JSON.stringify({customer:customer.id,billingType:'PIX',value:10,dueDate,description:'Victor Cursos - homologacao PIX',externalReference:productionPrefix+liveTestId})});
if(!matchesLiveTest(p,1000)||p.customer!==customer.id)throw Error('Unexpected payment');
await bindLiveTest(env,p);return json(await liveTestResult(env,await testOrder(env)))}
return json({error:'Operação desconhecida.'},404)
}catch(e){console.error('Production test failed',e?.name||'Error');return json({error:e.safe?e.message:'Não foi possível concluir a homologação. Consulte o pedido existente antes de qualquer nova tentativa.'},502)}}

async function productionStatus(req,env){
let token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
try{
if(!await admin(token))return json({error:'Acesso administrativo necessário.'},401);
let configured=!!env.ASAAS_API_KEY;
let webhookConfigured=!!env.ASAAS_WEBHOOK_TOKEN&&env.ASAAS_WEBHOOK_TOKEN.length>=32,serverConfigured=!!serverKeyHeaders(env),serverConnected=false,serverError='';if(serverConfigured){try{let rows=await serverDb(env,'payment_events?select=id&limit=1');if(!Array.isArray(rows))throw Error('Invalid response');serverConnected=true}catch(e){serverError=e.httpStatus===401?'Supabase HTTP 401: chave rejeitada. Confira se a chave secreta é deste projeto e está ativa.':e.httpStatus===403?'Supabase HTTP 403: chave sem permissão de servidor. Use uma Secret key, não Publishable.':e.httpStatus===404?'Supabase HTTP 404: tabela de pagamentos não disponível pela API.':e.httpStatus?'Supabase HTTP '+e.httpStatus+': falha na consulta.':'Falha na comunicação do servidor com Supabase.'}}else{serverError=env.SUPABASE_SERVER_KEY?'Formato da chave inválido. Use uma chave sb_secret_ ou service_role válida.':'Secret SUPABASE_SERVER_KEY não encontrado no Worker.'}
if(!configured)return json({environment:'production',configured:false,connected:false,webhookConfigured,serverConfigured,serverConnected,serverError});
if(env.ASAAS_API_KEY.startsWith('$aact_hmlg_'))return json({environment:'production',configured:true,connected:false,error:'A chave informada pertence ao Sandbox.'});
let r=await asaasRequest('https://api.asaas.com/v3/payments?limit=1',{headers:{access_token:env.ASAAS_API_KEY,Accept:'application/json','User-Agent':'VictorCursos/1.0'}});
if(r.body)await r.body.cancel();
return json({environment:'production',configured:true,connected:r.ok,webhookConfigured,serverConfigured,serverConnected,serverError,...(!r.ok?{error:'Asaas retornou HTTP '+r.status+'. Verifique a chave e as permissões.'}:{})});
}catch{return json({error:'Não foi possível consultar a conexão de produção.'},502)}
}
async function sandboxApi(req,env,url){let op=url.pathname.slice('/api/asaas/'.length),method=req.method;
try{
if(op==='webhook'&&method==='POST'){
if(!sandboxReady(env))return json({error:'Sandbox indisponível.'},503);
if(!await tokenMatches(req.headers.get('asaas-access-token'),env.ASAAS_SANDBOX_WEBHOOK_TOKEN))return json({error:'Token inválido.'},401);
let b=await req.json(),ref=b?.payment?.externalReference;
if(typeof ref!=='string'||!ref.startsWith(testPrefix))return json({ok:true,ignored:true});
let id=ref.slice(testPrefix.length);if(!uuid.test(id)||!paymentId.test(b.payment.id||'')||typeof b.id!=='string'||b.id.length>255||typeof b.event!=='string'||b.event.length>120)return json({error:'Evento inválido.'},400);
let rec=await readSandbox(env,id);if(!rec||!rec.providerId)return json({error:'Cobrança de teste ainda não registrada.'},503);
if(rec.providerId!==b.payment.id)return json({error:'Identificador divergente.'},400);
let p=await currentSandboxPayment(env,rec);
// Store a separate receipt per event: retries overwrite the same object, never create sales or enrollments.
let digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(b.id)),hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
let receipt={id:b.id,event:b.event,status:p.status,confirmed:['CONFIRMED','RECEIVED'].includes(p.status),receivedAt:new Date().toISOString()};
await env.COURSE_MEDIA.put('asaas-sandbox-events/'+id+'/'+hash+'.json',JSON.stringify(receipt));
return json({ok:true})}
let token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];if(!await admin(token))return json({error:'Acesso administrativo necessário.'},401);
if(op==='status'&&method==='GET'){
let configured={apiKey:!!env.ASAAS_SANDBOX_API_KEY,webhookToken:!!env.ASAAS_SANDBOX_WEBHOOK_TOKEN,storage:!!env.COURSE_MEDIA},connected=false,error='';
if(configured.apiKey){try{await asaasSandbox(env,'/payments?limit=1');connected=true}catch(e){error=e.safe?e.message:'Não foi possível consultar a Asaas.'}}
return json({environment:'sandbox',configured,connected,ready:connected&&sandboxReady(env),error})}
if(!sandboxReady(env))return json({error:'Configure a chave Sandbox, o token de webhook e o armazenamento privado.'},503);
if(op==='create-test'&&method==='POST'){
let b=await req.json(),method=b.method;if(!['PIX','CREDIT_CARD'].includes(method))return json({error:'Forma de pagamento inválida.'},400);
let id=crypto.randomUUID(),doc=String(b.cpf||'').replace(/\D/g,'');if(!/^\d{11}$/.test(doc))return json({error:'Informe um CPF de teste com 11 dígitos.'},400);
let c=await asaasSandbox(env,'/customers',{method:'POST',body:JSON.stringify({name:'Victor Cursos - homologação',cpfCnpj:doc,notificationDisabled:true,externalReference:testPrefix+id})});
if(!customerId.test(c.id||''))return json({error:'Cliente de teste inválido.'},502);
let rec={id,customer:c.id,method,amountCents:method==='CREDIT_CARD'?1000:200,createdAt:new Date().toISOString(),providerId:null};await writeSandbox(env,id,rec);
let dueDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Fortaleza',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+86400000));if(!/^\d{4}-\d{2}-\d{2}$/.test(dueDate))dueDate=new Date(Date.now()+86400000).toISOString().slice(0,10);
let p=await asaasSandbox(env,'/payments',{method:'POST',body:JSON.stringify({customer:c.id,billingType:method,value:rec.amountCents/100,dueDate,description:'Homologação Victor Cursos - sem valor real',externalReference:testPrefix+id})});
if(!paymentId.test(p.id||''))return json({error:'Cobrança de teste inválida.'},502);
rec.providerId=p.id;await writeSandbox(env,id,rec);
if(!verifiedSandboxPayment(p,rec))return json({error:'Cobrança criada, mas os dados retornados divergem.'},502);
let extra={};if(method==='PIX'){try{let qr=await asaasSandbox(env,'/payments/'+encodeURIComponent(p.id)+'/pixQrCode');if(typeof qr.encodedImage==='string'&&qr.encodedImage.length<1000000&&/^[A-Za-z0-9+/=]+$/.test(qr.encodedImage))extra.qr=qr.encodedImage;if(typeof qr.payload==='string'&&qr.payload.length<4096)extra.payload=qr.payload}catch(e){extra.warning='Cobrança criada, mas QR Code indisponível. Verifique a chave Pix no Sandbox.'}}else {let link=cardInvoice(p,true);if(link)extra.invoiceUrl=link;else extra.warning='Endereço de pagamento Sandbox indisponível.'}
return json(sandboxPublic(rec,p,extra))}
if((op==='test-status'&&method==='GET')||(op==='simulate'&&method==='POST')){
let id=url.searchParams.get('id')||'',rec=await readSandbox(env,id);if(!rec||!paymentId.test(rec.providerId||''))return json({error:'Teste não encontrado.'},404);
let p=await currentSandboxPayment(env,rec);
if(op==='simulate'&&!['CONFIRMED','RECEIVED'].includes(p.status)){if(!['PENDING','OVERDUE'].includes(p.status))return json({error:'Cobrança não está pendente.'},409);await asaasSandbox(env,'/sandbox/payment/'+encodeURIComponent(rec.providerId)+'/confirm',{method:'POST'});p=await currentSandboxPayment(env,rec)}
let list=await env.COURSE_MEDIA.list({prefix:'asaas-sandbox-events/'+id+'/',limit:100});let receipts=await Promise.all(list.objects.map(async o=>{let f=await env.COURSE_MEDIA.get(o.key);return f?f.json():null}));rec.webhook=receipts.filter(Boolean).sort((a,b)=>String(b.receivedAt).localeCompare(String(a.receivedAt)))[0]||null;
return json(sandboxPublic(rec,p))}
return json({error:'Operação desconhecida.'},404);
}catch(e){console.error('Sandbox integration failed',e?.name||'Error');return json({error:e.safe?e.message:'Não foi possível concluir a operação Sandbox.'},502)}}


const ADMIN_ORIGIN='https://admin.victordotrafego.com.br';
const QUIZ_ORIGIN='https://quiz.victordotrafego.com.br';
const STORE_ORIGIN='https://checkout.victordotrafego.com.br';
const STUDENT_URL='https://area-de-membros-victor.85driverofc.workers.dev/aluno/';

const emailSender='Victor do Tráfego <acesso@victordotrafego.com.br>';
function accessMailEnabled(env){return String(env.ACCESS_EMAIL_ENABLED||'').toLowerCase()!=='false'&&typeof env.RESEND_API_KEY==='string'&&/^re_[A-Za-z0-9_-]+$/.test(env.RESEND_API_KEY.trim())&&!!env.COURSE_MEDIA}
function emailLinkError(code){let e=Error('Email request failed');e.code=code;return e}
function escapeEmail(s){return s.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function accessEmailHtml(url,student,course){return '<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f0f2f5;font-family:Arial,sans-serif;color:#172033"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f0f2f5;padding:30px 12px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background:#fff;border-radius:16px"><tr><td style="padding:32px"><div style="font-size:18px;font-weight:800;color:#172033">VICTOR<span style="color:#4b8b25">.</span> DO TRÁFEGO</div><div style="height:1px;background:#e5e7eb;margin:22px 0"></div><h1 style="font-size:27px;line-height:1.2;margin:0 0 18px">Olá, '+escapeEmail(student)+'!</h1><p style="font-size:16px;line-height:1.6">Seu acesso a <strong>'+escapeEmail(course)+'</strong> foi liberado. Vamos começar?</p><p style="font-size:16px;line-height:1.6">Clique abaixo para definir sua senha e entrar na área do aluno.</p><a href="'+escapeEmail(url)+'" style="display:block;margin:24px 0;background:#a9ef72;color:#14220e;text-decoration:none;text-align:center;padding:16px;border-radius:8px;font-size:15px;font-weight:bold">ACESSAR MEU CURSO</a><p style="font-size:16px;line-height:1.6">Nos vemos nas aulas!<br><strong>Victor do Tráfego</strong></p><div style="height:1px;background:#e5e7eb;margin:24px 0 16px"></div><p style="color:#626d7c;font-size:12px;line-height:1.6">Este link é individual e temporário. Não o compartilhe. Se você não reconhece esta compra, ignore esta mensagem.</p></td></tr></table></td></tr></table></body></html>'}
const accessPayloadKey=id=>'access-email-private/'+id+'.bin';
async function accessPayloadCrypto(env,job){let material=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('victor-access-email-v1:'+env.RESEND_API_KEY.trim()+':'+job.id));return crypto.subtle.importKey('raw',material,'AES-GCM',false,['encrypt','decrypt'])}
async function emailPayload(env,job){
const studentEntry=env.STUDENT_CUSTOM_DOMAIN_ENABLED==='true'?'https://alunos.victordotrafego.com.br/aluno/':STUDENT_URL;
let key=await accessPayloadCrypto(env,job),path=accessPayloadKey(job.id),saved=await env.COURSE_MEDIA.get(path);
if(saved){try{let data=new Uint8Array(await saved.arrayBuffer());if(data.length<29||data.length>100000)throw Error();let plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12)},key,data.slice(12));let p=JSON.parse(new TextDecoder().decode(plain));if(p.to?.length!==1||p.to[0]!==job.email||p.from!==emailSender)throw Error();return p}catch{throw emailLinkError('cached_payload_unavailable')}}
let student='aluno',course='seu curso';
if(uuid.test(job.order_id||'')){
 try{
  const order=(await serverDb(env,'orders?select=product_id,students(name),products(name)&id=eq.'+job.order_id+'&limit=1'))?.[0];
  const first=order?.students?.name?.trim().split(/\s+/)[0];
  if(first&&first.length<=40)student=first[0].toUpperCase()+first.slice(1).toLowerCase();
  if(order?.product_id==='70ff31e7-f90f-4452-9bdd-7de443bb1a22')course='Tráfego Pago Descomplicado';
  else if(order?.products?.name&&!/homologa|asaas|teste/i.test(order.products.name))course=order.products.name.slice(0,100);
 }catch{}
}
let type=job.existing?'recovery':'invite';
let res=await fetch(BASE+'/auth/v1/admin/generate_link?redirect_to='+encodeURIComponent(studentEntry),{method:'POST',headers:serverKeyHeaders(env),body:JSON.stringify({type,email:job.email,redirect_to:studentEntry})});
if(!res.ok){if(res.body)await res.body.cancel();throw emailLinkError('auth_http_'+res.status)}
let data=await res.json(),properties=data.properties||data,action;
try{action=new URL(properties.action_link)}catch{throw emailLinkError('missing_activation_link')}
if(action.origin!==BASE||action.pathname!=='/auth/v1/verify')throw emailLinkError('invalid_activation_link');
let token=properties.hashed_token||action.searchParams.get('token'),verifiedType=properties.verification_type||action.searchParams.get('type')||type;
if(typeof token!=='string'||token.length<20||token.length>512||!['invite','recovery'].includes(verifiedType))throw emailLinkError('invalid_activation_token');
let activation=studentEntry+'#token_hash='+encodeURIComponent(token)+'&type='+encodeURIComponent(verifiedType);
let payload={from:emailSender,to:[job.email],subject:'Seu acesso ao curso está disponível!',html:accessEmailHtml(activation,student,course),text:'Olá, '+student+'! Seu acesso a '+course+' foi liberado. Defina sua senha e entre na área do aluno: '+activation+'\n\nVictor do Tráfego. Este link é individual e temporário.'};
let iv=crypto.getRandomValues(new Uint8Array(12)),encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(payload)))),bytes=new Uint8Array(iv.length+encrypted.length);bytes.set(iv);bytes.set(encrypted,iv.length);
await env.COURSE_MEDIA.put(path,bytes,{httpMetadata:{contentType:'application/octet-stream'}});
return payload;
}
async function deliverAccessEmail(env,job){
let payload=await emailPayload(env,job);
let response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY.trim(),'Content-Type':'application/json','Idempotency-Key':'victor-access-'+job.id},body:JSON.stringify(payload)});
let status=response.status,ok=response.ok;if(response.body)await response.body.cancel();if(!ok)throw emailLinkError('resend_http_'+status);
}

async function finishAccessMail(env,job,ok,error){
let status=ok?'sent':job.attempts>=5?'failed':'pending';
return serverDb(env,'access_email_outbox?id=eq.'+job.id+'&status=eq.pending&lease_token=eq.'+job.token,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({status,sent_at:ok?new Date().toISOString():null,lease_token:null,lease_until:ok||status==='failed'?null:new Date(Date.now()+Math.min(60,5*2**(job.attempts-1))*60000).toISOString(),last_error:ok?null:error})});
}
async function processAccessEmails(env,orderId=null,limit=3){
if(!accessMailEnabled(env)||!serverKeyHeaders(env))return {enabled:false,processed:0};
let processed=0;
for(let i=0;i<limit;i++){
let job=await serverDb(env,'rpc/claim_access_email',{method:'POST',body:JSON.stringify({p_order:orderId})});if(!job)break;
if(!uuid.test(job.id)||!uuid.test(job.token)||typeof job.email!=='string'||job.email.length>254){throw Error('Invalid email job')}
let code='email_network_error',ok=false;
try{await deliverAccessEmail(env,job);ok=true}catch(e){code=typeof e?.code==='string'?e.code:'email_network_error'}
let completed=await finishAccessMail(env,job,ok,code);
if(ok){processed++;if(Array.isArray(completed)&&completed.length)try{await env.COURSE_MEDIA.delete(accessPayloadKey(job.id))}catch{}}
if(orderId)break;
}
return {enabled:true,processed};
}
async function studentIdentity(token){
if(!token||token.length>8192)return null;
let r=await fetch(BASE+'/auth/v1/user',{headers:{apikey:KEY,Authorization:'Bearer '+token}});
if(!r.ok)return null;
let u=await r.json();return uuid.test(u?.id||'')&&u.email_confirmed_at?u.id:null;
}
function studentCookie(value,maxAge){return 'victor_student_media='+value+'; Path=/api/student/file; Max-Age='+maxAge+'; HttpOnly; Secure; SameSite=Strict'}
async function privatePhoto(req,bucket,key){
 const headers={'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"};
 if(!bucket)return json({error:'Imagens indisponíveis.'},503);
 if(req.method==='GET'){
  const obj=await bucket.get(key);
  return obj?new Response(obj.body,{headers}):new Response(null,{status:404});
 }
 if(req.headers.get('Origin')!==new URL(req.url).origin)return json({error:'Origem inválida.'},403);
 if(req.method==='DELETE'){await bucket.delete(key);return json({ok:true})}
 const n=Number(req.headers.get('content-length'));
 if(req.method!=='PUT'||req.headers.get('content-type')!=='image/jpeg'||!Number.isInteger(n)||n<10||n>900000)return json({error:'Envie uma imagem JPEG de até 900 KB.'},400);
 const data=new Uint8Array(await req.arrayBuffer());
 if(data.length!==n||data[0]!==255||data[1]!==216||data[2]!==255||data.at(-2)!==255||data.at(-1)!==217)return json({error:'Imagem inválida.'},400);
 await bucket.put(key,data,{httpMetadata:{contentType:'image/jpeg'}});
 return json({ok:true})
}
async function adminArt(req,url,env,token){
 const id=url.searchParams.get('course'),item=url.searchParams.get('item'),kind=url.searchParams.get('kind');
 if(!uuid.test(id||'')||!uuid.test(item||'')||!['banner','module','lesson'].includes(kind))return json({error:'Seleção inválida.'},400);
 const path=kind==='banner'?'products?select=id&id=eq.'+id:
  kind==='module'?'course_modules?select=id&id=eq.'+item+'&product_id=eq.'+id:
  'course_lessons?select=id,course_modules!inner(product_id)&id=eq.'+item+'&course_modules.product_id=eq.'+id;
 if((kind==='banner'&&item!==id)||!(await query(token,path)).length)return json({error:'Conteúdo não encontrado.'},404);
 return privatePhoto(req,env.COURSE_MEDIA,'art/'+id+'/'+kind+'-'+item+'.jpg')
}
async function attachArt(bucket,c){
 if(!bucket?.list)return;
 const prefix='art/'+c.id+'/',keys=new Set();
 let cursor;
 do{
  const page=await bucket.list({prefix,cursor});
  for(const obj of page.objects)keys.add(obj.key);
  cursor=page.truncated?page.cursor:null;
 }while(cursor);
 function tag(row,kind){
  const k=prefix+kind+'-'+row.id+'.jpg';
  if(keys.has(k))row.art=k
 }
 tag(c,'banner');
 for(const m of c.modules){tag(m,'module');for(const l of m.lessons)tag(l,'lesson')}
}
async function studentApi(req,env,url){
let op=url.pathname.split('/').pop(),method=req.method;
try{
if(op==='file-clear'&&method==='POST')return json({ok:true},200,{'Set-Cookie':studentCookie('',0)});
let token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
if(op==='file'&&method==='GET'&&!token)token=req.headers.get('Cookie')?.match(/(?:^|;\s*)victor_student_media=([^;]+)/)?.[1];
let uid=await studentIdentity(token);if(!uid)return json({error:'Entre na sua conta para continuar.'},401);

if(op==='progress'&&method==='POST'){
 if(req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return json({error:'Requisição inválida.'},403);
 if(Number(req.headers.get('Content-Length'))>1024)return json({error:'Requisição inválida.'},413);
 const raw=await req.text();
 let b;try{b=JSON.parse(raw)}catch{}
 if(raw.length>1024||!uuid.test(b?.lesson||'')||(b.media!==null&&!objectKey.test(b.media||''))||
    !Number.isInteger(b.seconds)||!Number.isInteger(b.duration)||b.seconds<0||b.seconds>b.duration||
    b.duration>604800||(!b.media&&b.duration!==0)||![true,false,null].includes(b.done))return json({error:'Progresso inválido.'},400);
 const saved=await serverDb(env,'rpc/record_lesson_progress',{method:'POST',body:JSON.stringify({
   p_uid:uid,p_lesson:b.lesson,p_media:b.media,p_seconds:b.seconds,p_duration:b.duration,p_done:b.done
 })});
 return saved===true?json({saved:true},200,{'Set-Cookie':studentCookie(token,1800)}):json({error:'Aula não liberada.'},403);
}
let catalog=await serverDb(env,'rpc/student_catalog',{method:'POST',body:JSON.stringify({p_uid:uid})});
if(!catalog)return json({error:'Nenhuma conta de aluno vinculada a este e-mail.'},403);
if(op==='avatar'&&['PUT','DELETE'].includes(method))return await privatePhoto(req,env.COURSE_MEDIA,'avatars/'+uid+'.jpg');
catalog.courses=catalog.courses.filter(p=>p.id!==cardTestProduct&&p.id!=='e1a00000-0000-4000-8000-000000000001');
if(op==='catalog'&&method==='GET'){
 const commercial='70ff31e7-f90f-4452-9bdd-7de443bb1a22';
 if(!catalog.courses.length){
  const contact=await serverDb(env,'checkouts?select=support_email,support_whatsapp&product_id=eq.'+commercial+'&order=sales_enabled.desc,created_at.desc&limit=1').catch(()=>[]);
  catalog.contact={email:contact[0]?.support_email||'',phone:contact[0]?.support_whatsapp||''};
 }
 if(env.COURSE_MEDIA?.head)catalog.avatar=!!(await env.COURSE_MEDIA.head('avatars/'+uid+'.jpg').catch(()=>null));
 await Promise.allSettled(catalog.courses.map(c=>attachArt(env.COURSE_MEDIA,c)));
 const ids=catalog.courses.map(c=>c.id).filter(id=>uuid.test(id));
 if(ids.length){
   const list='&product_id=in.('+ids.join(',')+')';
   const [progress,support,products]=await Promise.allSettled([
    serverDb(env,'student_lesson_progress?select=lesson_id,media_key,seconds,duration,completed,updated_at&user_id=eq.'+uid+'&order=updated_at.desc'),
    serverDb(env,'checkouts?select=product_id,support_email,support_whatsapp,slug'+list+'&order=sales_enabled.desc,created_at.desc'),
    serverDb(env,'products?select=id,cover_data&id=in.('+ids.join(',')+')')
   ]);
   catalog.syncAvailable=progress.status==='fulfilled';
   const byLesson=new Map((progress.value||[]).map(r=>[r.lesson_id,r]));
   for(const course of catalog.courses){
    if(course.id===commercial)course.name='Tráfego Pago Descomplicado';
    const contact=support.value?.find(c=>c.product_id===course.id&&(c.support_email||c.support_whatsapp));
    course.contact={email:contact?.support_email||'',phone:contact?.support_whatsapp||''};
    course.cover=products.value?.find(p=>p.id===course.id)?.cover_data||null;
    for(const m of course.modules)for(const l of m.lessons){
      const row=byLesson.get(l.id);
      if(row&&row.media_key===l.video_key)l.progress={seconds:row.seconds,duration:row.duration,completed:row.completed,updated:row.updated_at};
    }
   }
 }
 return json(catalog,200,{'Set-Cookie':studentCookie(token,1800)});
}

if(op==='file'&&method==='GET'){
let key=url.searchParams.get('key')||'';
if(key==='avatar')return await privatePhoto(req,env.COURSE_MEDIA,'avatars/'+uid+'.jpg');
if(key.startsWith('art/')){
 const valid=catalog.courses.some(c=>{
  const root='art/'+c.id+'/';
  return key===root+'banner-'+c.id+'.jpg'||c.modules.some(m=>key===root+'module-'+m.id+'.jpg'||m.lessons.some(l=>key===root+'lesson-'+l.id+'.jpg'))
 });
 if(!valid)return json({error:'Imagem não liberada.'},403);
 return await privatePhoto(req,env.COURSE_MEDIA,key)
}
if(!objectKey.test(key)||!catalog.courses.some(p=>p.modules.some(m=>m.lessons.some(l=>l.video_key===key||l.materials.some(t=>t.key===key)))))return json({error:'Conteúdo não liberado.'},403);
if(!env.COURSE_MEDIA)return json({error:'Arquivo indisponível.'},503);
if(key.endsWith('.mp4')&&url.searchParams.get('quality')==='mobile'&&await env.COURSE_MEDIA.head('mobile/'+key))key='mobile/'+key;
let obj=await env.COURSE_MEDIA.head(key);if(!obj)return json({error:'Arquivo não encontrado.'},404);
let headers=new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Content-Type':key.endsWith('.mp4')?'video/mp4':'application/pdf','Content-Disposition':key.endsWith('.pdf')?'attachment; filename="material.pdf"':'inline'});
let range=req.headers.get('Range'),offset=0,length=obj.size,status=200;
if(range){let m=range.match(/^bytes=(\d*)-(\d*)$/);if(!m||(!m[1]&&!m[2]))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+obj.size}});if(!m[1]){length=Math.min(obj.size,Number(m[2]));offset=obj.size-length}else{offset=Number(m[1]);length=Math.min(obj.size-1,m[2]?Number(m[2]):obj.size-1)-offset+1}if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||offset>=obj.size||length<=0)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+obj.size}});status=206;headers.set('Content-Range','bytes '+offset+'-'+(offset+length-1)+'/'+obj.size)}
let file=await env.COURSE_MEDIA.get(key,range?{range:{offset,length}}:undefined);if(!file)return json({error:'Arquivo não encontrado.'},404);headers.set('Content-Length',String(length));return new Response(file.body,{status,headers});
}
return json({error:'Operação desconhecida.'},404)
}catch(e){console.error('Student API failed',e?.name||'Error');return json({error:'Não foi possível consultar seu acesso. Tente novamente.'},503)}
}


const checkoutSlug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const checkoutSecret=/^[a-f0-9]{64}$/;
const checkoutOrderFields='id,provider_id,provider_customer_id,provider_installment_id,installment_count,amount_cents,fee_cents,payment_method,checkout_id,status,paid_at,checkout_started_at';

const allowedOffer=(c,price)=>!!c?.id&&!!c.product_id&&![cardTestProduct,'e1a00000-0000-4000-8000-000000000001'].includes(c.product_id)&&c.sales_enabled===true&&c.status==='ready'&&Number.isSafeInteger(price)&&price>=1000&&price<=10000000;
const publicCheckoutEnabled=env=>String(env.CHECKOUT_PUBLIC_ENABLED??'true').toLowerCase()==='true'&&!!env.ASAAS_API_KEY&&!env.ASAAS_API_KEY.startsWith('$aact_hmlg_')&&!!env.ASAAS_WEBHOOK_TOKEN&&env.ASAAS_WEBHOOK_TOKEN.length>=32&&!!serverKeyHeaders(env)&&accessMailEnabled(env);

const directCardEnabled=env=>String(env.CHECKOUT_DIRECT_CARD_ENABLED??'true').toLowerCase()==='true'&&publicCheckoutEnabled(env);
function validCardNumber(n){if(!/^\d{13,19}$/.test(n)||/^(\d)\1+$/.test(n))return false;let sum=0,twice=false;for(let i=n.length-1;i>=0;i--){let v=Number(n[i]);if(twice){v*=2;if(v>9)v-=9}sum+=v;twice=!twice}return sum%10===0}
function checkoutFieldError(b){
 const clean=v=>String(v??'').replace(/\D/g,'');
 const contact=v=>/^(?:55)?\d{10,11}$/.test(clean(v));
 const mail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v??'').trim())&&String(v).trim().length<=254;
 if(!mail(b.email))return ['email','Confira o e-mail de acesso.'];
 if(!validCpf(clean(b.cpf)))return ['cpf','Confira o CPF do comprador, inclusive os dois últimos dígitos.'];
 if(!contact(b.phone))return ['phone','Informe o celular com DDD.'];
 if(b.method!=='card')return null;
 const a=b.card||{},now=new Date(),year=Number(a.expiryYear),month=Number(a.expiryMonth);
 if(!validCardNumber(clean(a.number)))return ['cardNumber','Confira o número do cartão.'];
 if(!/^\d{2}$/.test(a.expiryMonth)||month<1||month>12||!/^\d{4}$/.test(a.expiryYear)||year>now.getUTCFullYear()+25)return ['cardExpiry','Use mês e ano de validade no formato MM/AA.'];
 if(year<now.getUTCFullYear()||(year===now.getUTCFullYear()&&month<now.getUTCMonth()+1))return ['cardExpiry','O cartão está vencido. Confira a validade.'];
 if(!/^\d{3,4}$/.test(a.ccv))return ['cardCvv','Confira o CVV de 3 ou 4 dígitos.'];
 const name=String(a.holderName||'').trim();
 if(name.length<2||name.length>120)return ['cardHolder','Informe o nome do titular com 2 a 120 caracteres.'];
 if(!validCpf(clean(a.holderCpf)))return ['cardCpf','Confira o CPF do titular do cartão.'];
 if(!mail(a.holderEmail??b.email))return ['cardEmail','Confira o e-mail do titular.'];
 if(!contact(a.holderPhone??b.phone))return ['cardPhone','Informe o celular do titular com DDD.'];
 if(clean(a.postalCode).length!==8)return ['cardCep','Informe o CEP de cobrança com 8 dígitos.'];
 if(!String(a.addressNumber??'').trim()||String(a.addressNumber).trim().length>20)return ['cardAddress','Confira o número do endereço de cobrança.'];
 return null;
}
function parseDirectCard(b,req,email,phone){
 let a=b.card||{},holder=String(a.holderName||'').trim(),number=String(a.number||'').replace(/\D/g,''),month=String(a.expiryMonth||'').trim().padStart(2,'0'),year=String(a.expiryYear||'').trim(),ccv=String(a.ccv||'').trim(),cpf=String(a.holderCpf||'').replace(/\D/g,''),cep=String(a.postalCode||'').replace(/\D/g,''),addressNumber=String(a.addressNumber||'').trim(),addressComplement=String(a.addressComplement||'').trim(),ip=req.headers.get('CF-Connecting-IP')||'';
 let holderEmail=String(a.holderEmail??email).trim().toLowerCase(),holderPhone=String(a.holderPhone??phone).replace(/\D/g,'');
 if((holderPhone.length===12||holderPhone.length===13)&&holderPhone.startsWith('55'))holderPhone=holderPhone.slice(2);
 if(holderEmail.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(holderEmail)||!/^\d{10,11}$/.test(holderPhone))return null;
 let current=new Date(),y=Number(year),m=Number(month);
 if(!validCardNumber(number)||holder.length<2||holder.length>120||!/^\d{2}$/.test(month)||m<1||m>12||!/^\d{4}$/.test(year)||y<current.getUTCFullYear()||y>current.getUTCFullYear()+25||(y===current.getUTCFullYear()&&m<current.getUTCMonth()+1)||!/^\d{3,4}$/.test(ccv)||!validCpf(cpf)||!/^\d{8}$/.test(cep)||addressNumber.length<1||addressNumber.length>20||addressComplement.length>120||!ip||ip.length>45||!/^[0-9a-fA-F.:]+$/.test(ip))return null;
 return {creditCard:{holderName:holder,number,expiryMonth:month,expiryYear:year,ccv},creditCardHolderInfo:{name:holder,email:holderEmail,cpfCnpj:cpf,postalCode:cep,addressNumber,...(addressComplement?{addressComplement}:{}),phone:holderPhone,mobilePhone:holderPhone},remoteIp:ip};
}
// Do not use the generic Asaas helper for requests containing card data. Never expose or log the upstream error payload.
// Only fixed categories cross the server boundary. Never persist a gateway body or description.
const cardMessages={
 REFUSED:'A Asaas comunicou recusa na captura do cartão.',
 INVALID_CARD:'A Asaas rejeitou os dados do cartão.',
 INVALID_HOLDER:'A Asaas rejeitou os dados do titular.',
 INVALID_REQUEST:'A Asaas rejeitou a solicitação de pagamento. Confira a integração.',
 FORBIDDEN:'A Asaas negou acesso à operação. Verifique as permissões da chave.',
 NOT_FOUND:'A Asaas não encontrou a cobrança na tentativa de pagamento.',
 RATE_LIMIT:'A Asaas limitou as solicitações.',
 UNKNOWN:'A tentativa não teve resposta conclusiva.'
};
async function saveCheck(env,o,source,result){
 if(!o.checkout_started_at||o.id!==cardTestId)return;
 await serverDb(env,'card_attempt_checks?on_conflict=order_id,attempt_at,source',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({order_id:o.id,attempt_at:o.checkout_started_at,source,result,checked_at:new Date().toISOString()})});
}
async function readCardView(env,o,p){
 const view=directTestView(o,p);
 if(!o.checkout_started_at||o.status!=='pending'||p?.status!=='PENDING'||p.deleted)return view;
 let rows;
 try{rows=await serverDb(env,'card_attempt_checks?select=source,result&order_id=eq.'+o.id+'&attempt_at=eq.'+encodeURIComponent(o.checkout_started_at)+'&source=in.(capture,refusal)')}catch{return view}
 const reason=rows?.find(x=>x.source==='refusal')?.result||rows?.find(x=>x.source==='capture')?.result;
 if(Object.hasOwn(cardMessages,reason))view.warning=cardMessages[reason]+' A fatura continua aberta. Não repita o pagamento.';
 else if(reason==='PENDING')view.warning='A Asaas respondeu PENDING ao envio do cartão. A fatura está aberta. Não repita o pagamento.';
 else if(!reason)view.warning='Fatura em aberto (PENDING). Sem registro da resposta original do cartão. Não pague novamente.';
 return view;
}
function safeCardState(p){
 return p.deleted?'DELETED':['PENDING','CONFIRMED','RECEIVED','OVERDUE','AWAITING_RISK_ANALYSIS'].includes(p.status)?p.status:'OTHER';
}
async function checkPendingCard(env){
 const o=await controlledCardOrder(env);
 const age=Date.now()-Date.parse(o.checkout_started_at);
 if(!o.provider_id||!Number.isFinite(age)||age<30000||age>86400000||o.status!=='pending')return;
 let p;
 try{p=await productionPayment(env,o.provider_id);if(!matchesControlledCard(p,o))throw Error('Mismatch')}
 catch{await saveCheck(env,o,'lookup','UNAVAILABLE');return}
 const state=safeCardState(p);
 await reconcileInternalCard(env,o,p);
 await saveCheck(env,o,'lookup',state);
}
async function directCardPayment(env,path,payment,card){
 let r;try{r=await asaasRequest(PRODUCTION+path,{method:'POST',headers:{access_token:env.ASAAS_API_KEY,Accept:'application/json','Content-Type':'application/json','User-Agent':'VictorCursos/1.0'},body:JSON.stringify({...payment,...card})})}catch{
 console.error('Card gateway transport failed');throw Error('Card gateway unavailable')
}
 if(!r.ok){
 let e=Error('Card authorization not completed');e.httpStatus=r.status;
 e.category=({401:'FORBIDDEN',403:'FORBIDDEN',404:'NOT_FOUND',429:'RATE_LIMIT'})[r.status]||'UNKNOWN';
 if([400,422].includes(r.status)){
   let code;try{code=(await r.json())?.errors?.[0]?.code}catch{}
   e.category=code==='invalid_creditCard'?'INVALID_CARD':code==='invalid_creditCardHolderInfo'?'INVALID_HOLDER':'INVALID_REQUEST';
 }else if(r.body)await r.body.cancel().catch(()=>{});
 console.error('Card gateway response',r.status,e.category);
 throw e
}
 let p=await r.json().catch(()=>{console.error('Card gateway invalid JSON');throw Error('Invalid gateway response')});
 return {id:p.id,customer:p.customer,externalReference:p.externalReference,billingType:p.billingType,value:p.value,netValue:p.netValue,status:p.status,deleted:p.deleted,installment:p.installment,installmentNumber:p.installmentNumber};
}
function checkoutAdminToken(req){return req.headers.get('Cookie')?.match(/(?:^|;\s*)victor_checkout_preview=([^;]+)/)?.[1]}
// One authenticated, fixed R$10 order only. Public sales remain independently opt-in.
function internalCardReady(env){
 return String(env.CHECKOUT_TEST_CARD_ENABLED??'true').toLowerCase()==='true' &&
 String(env.CHECKOUT_DIRECT_CARD_ENABLED??'').toLowerCase()!=='false' &&
 !!env.ASAAS_API_KEY && !!env.ASAAS_WEBHOOK_TOKEN && env.ASAAS_WEBHOOK_TOKEN.length>=32 &&
 !!serverKeyHeaders(env) && accessMailEnabled(env);
}
async function directTestConfig(env){
 const o=await controlledCardOrder(env);
 if(!o.provider_id)return null;
 const p=await productionPayment(env,o.provider_id);
 if(!matchesControlledCard(p,o))return null;
 const enabled=internalCardReady(env)&&o.status==='pending'&&p.status==='PENDING'&&!p.deleted&&!o.checkout_started_at;
 const student=enabled?(await serverDb(env,'students?select=email&id=eq.'+o.student_id+'&limit=1'))?.[0]:null;
 if(enabled&&!student?.email)throw Error('Test buyer unavailable');
 return {testEmail:student?.email?.trim().toLowerCase(),name:'Homologação cartão real',slug:'homologacao-cartao-interna-e1a',headline:'Teste de pagamento por cartão',subtitle:'O e-mail do teste PIX já está preenchido.',product:'Homologação Asaas — cartão real',accent:'#2563eb',amountCents:1000,allowPix:false,allowCard:true,cardDirectEnabled:enabled,enabled,cardTest:true,preview:false,showSecurity:true,showAccess:true,accessDays:1,testStatus:o.status,providerStatus:p.status,captureStarted:!!o.checkout_started_at};
}
async function reconcileInternalCard(env,o,p,ctx){
 if(!p||!matchesControlledCard(p,o)||p.deleted||o.id!==cardTestId||o.provider_id!==p.id||o.status!=='pending'||verifiedCheckoutStatus(p)!=='paid')return;
 await checkoutResult(env,o,p,false,ctx);
}
function directTestView(o,p){
 if(p&&!matchesControlledCard(p,o))throw Error('Controlled card payment mismatch');
 let warning;
 if(o.status==='pending'){
  if(p?.deleted)warning='A cobrança está indisponível. Confira o pedido no painel Asaas.';
  else if(['CONFIRMED','RECEIVED'].includes(p?.status))warning='A Asaas confirmou o cartão. Aguardando registro da matrícula.';
  else if(p?.status==='PENDING')warning='A Asaas ainda não confirmou a cobrança (PENDING). Não pague novamente. Confira o histórico desta cobrança na Asaas.';
  else if(p?.status==='AWAITING_RISK_ANALYSIS')warning='A Asaas está analisando o pagamento. Não repita a compra.';
  else warning='Confira o pedido na Asaas antes de qualquer nova tentativa.';
 }
 return {id:o.id,status:o.status,method:'card',amountCents:1000,providerStatus:p?.status||null,warning};
}
async function directTestPayment(req,env,ctx,b){
 let o=await controlledCardOrder(env);
 if(!o.provider_id)return json({error:'Gere a cobrança de homologação primeiro.'},409);
 let p=await productionPayment(env,o.provider_id);
 if(!matchesControlledCard(p,o))return json({error:'Pedido divergente.'},409);
 if(o.status!=='pending'||p.status!=='PENDING'||p.deleted||o.checkout_started_at)return json(await readCardView(env,o,p));
 if(!internalCardReady(env))return json({error:'Recebimento direto de cartão ainda não habilitado.'},503);
 let email=String(b.email||'').trim().toLowerCase(),phone=String(b.phone||'').replace(/\D/g,''),cpf=String(b.cpf||'').replace(/\D/g,'');
 if((phone.length===12||phone.length===13)&&phone.startsWith('55'))phone=phone.slice(2);
 let student=(await serverDb(env,'students?select=email&id=eq.'+o.student_id+'&limit=1'))?.[0];
 let card=parseDirectCard(b,req,email,phone);
 if(b.slug!=='homologacao-cartao-interna-e1a'||b.method!=='card'||b.confirm!==true||b.amountCents!==1000)return json({error:'Reabra o teste em Integrações e confirme o valor de R$ 10,00.'},400);
 if(!student?.email||email!==String(student.email).trim().toLowerCase())return json({error:'O e-mail diverge do pedido PIX. Reabra o teste em Integrações.'},400);
 const issue=checkoutFieldError(b);
 if(issue)return json({field:issue[0],error:issue[1]},400);
 if(!req.headers.get('CF-Connecting-IP')||!/^[0-9a-fA-F.:]{1,45}$/.test(req.headers.get('CF-Connecting-IP')))return json({error:'Não foi possível identificar a conexão pelo Cloudflare. O cartão não foi enviado. Reabra o teste pelo painel.'},400);
 if(!card)return json({error:'Formato de cobrança inválido. Reabra o teste atualizado em Integrações.'},400);
 // The timestamp is claimed atomically for this fixed internal order. Never issue a second capture after an inconclusive response.
 let claimed=await serverDb(env,'orders?id=eq.'+cardTestId+'&provider_id=eq.'+o.provider_id+'&checkout_started_at=is.null&status=eq.pending',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({checkout_started_at:new Date().toISOString()})});
 if(!claimed?.length)return json({error:'Já existe uma tentativa de pagamento. Consulte o resultado antes de prosseguir.'},409);
 // Existing invoice and commercial creation have separate Asaas request schemas.
 const attempt=claimed[0];
 let result,reason;
 try{
   result=await directCardPayment(env,'/payments/'+encodeURIComponent(o.provider_id)+'/payWithCreditCard',{},
     {creditCard:card.creditCard,creditCardHolderInfo:card.creditCardHolderInfo});
   if(!matchesControlledCard(result,o)){console.error('Card invoice mismatch');throw Error('Unexpected card status')}
 }catch(e){
   result=null;
   reason=Object.hasOwn(cardMessages,e.category)?e.category:'UNKNOWN';
 }
 // Preserve the gateway outcome even if a subsequent enrollment or status query fails.
 await saveCheck(env,attempt,'capture',reason||safeCardState(result)).catch(()=>{});
 if(!result){
   // Read-only recovery. Never resubmit the card after a timeout or ambiguous error.
   const warning=cardMessages[reason]+' Não repita o pagamento.';
   try{result=await productionPayment(env,o.provider_id)}catch{}
   if(!result||!matchesControlledCard(result,o))return json({id:o.id,status:'pending',method:'card',amountCents:1000,warning});
 }
 const current=await controlledCardOrder(env);
 await reconcileInternalCard(env,current,result,ctx);
 const view=directTestView(current,result);
 if(current.status==='pending'&&result.status==='PENDING'&&!result.deleted&&reason)
   view.warning=cardMessages[reason]+' A fatura continua aberta. Não repita o pagamento.';
 return json(view);
}
function previewCookie(token){return 'victor_checkout_preview='+token+'; Path=/api/checkout; Max-Age=600; HttpOnly; Secure; SameSite=Strict'}
async function sha256hex(s){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('')}
function cardInvoice(p,sandbox=false){try{let u=new URL(p.invoiceUrl),valid=sandbox?['sandbox.asaas.com','www.sandbox.asaas.com']:['asaas.com','www.asaas.com'];if(u.protocol==='https:'&&valid.includes(u.hostname)&&u.pathname.startsWith('/i/')&&!u.username&&!u.password)return u.href}catch{}return null}
async function getCheckoutConfig(env,slug,preview){
let c=(await serverDb(env,'checkouts?select=id,product_id,offer_id,sales_enabled,max_installments,name,slug,headline,subtitle,accent,allow_pix,allow_card,status,banner_data,portrait_data,producer_name,producer_caption,benefits,support_email,support_whatsapp,show_cover,show_guarantee,show_access,show_security,button_label&slug=eq.'+encodeURIComponent(slug)+'&limit=1'))?.[0];if(!c||[cardTestProduct,'e1a00000-0000-4000-8000-000000000001'].includes(c.product_id)||(!preview&&(c.status!=='ready'||!c.sales_enabled)))return null;
let p=(await serverDb(env,'products?select=id,name,description,price_cents,cover_data,guarantee_days,access_days,active&id=eq.'+c.product_id+'&limit=1'))?.[0];if(!p||(!preview&&!p.active))return null;
let price=p.price_cents,offer=null;if(c.offer_id){offer=(await serverDb(env,'product_offers?select=id,name,price_cents,active&id=eq.'+c.offer_id+'&product_id=eq.'+p.id+'&limit=1'))?.[0];if(!offer||(!preview&&!offer.active))return null;price=offer.price_cents}
if(!preview&&(!allowedOffer(c,price)||!publicCheckoutEnabled(env)||(!c.allow_pix&&(!c.allow_card||!directCardEnabled(env)))))return null;
const maxInstallments=c.allow_card?Math.max(1,Math.min(12,c.max_installments||1,Math.floor(price/500))):1;
return {buttonLabel:c.button_label,maxInstallments,name:c.name,slug:c.slug,headline:c.headline,subtitle:c.subtitle,accent:c.accent,allowPix:c.allow_pix,allowCard:c.allow_card&&(preview||directCardEnabled(env)),cardDirectEnabled:directCardEnabled(env),banner:c.banner_data,portrait:c.portrait_data,producer:c.producer_name,producerCaption:c.producer_caption,benefits:c.benefits,supportEmail:c.support_email,supportWhatsapp:c.support_whatsapp,showCover:c.show_cover,showGuarantee:c.show_guarantee,showAccess:c.show_access,showSecurity:c.show_security,product:p.name,description:p.description,cover:p.cover_data,guaranteeDays:p.guarantee_days,accessDays:p.access_days,amountCents:price,offerName:offer?.name||null,preview,enabled:!preview&&publicCheckoutEnabled(env)};
}
async function findCheckoutOrder(env,id,secret){let hash=await sha256hex(secret);return (await serverDb(env,'orders?select='+checkoutOrderFields+'&id=eq.'+id+'&checkout_token_hash=eq.'+hash+'&limit=1'))?.[0]||null}
const installmentId=/^[a-zA-Z0-9_-]{5,100}$/;
const groupVerified=Symbol('verified group');
function matchesCheckoutPayment(p,o){
 return paymentId.test(p?.id||'')&&p.externalReference===productionPrefix+o.id&&
   p.billingType===(o.payment_method==='pix'?'PIX':'CREDIT_CARD')&&cents(p.value)===o.amount_cents&&
   (!o.provider_id||o.provider_id===p.id)&&(!o.provider_customer_id||p.customer===o.provider_customer_id)&&
   (o.installment_count>1?p[groupVerified]===true&&(!o.provider_installment_id||o.provider_installment_id===p.installment):!p.installment);
}
// A single installment must never be treated as the full price. Use PAYMENT:READ for the whole group.
async function groupPayment(env,o,group,anchorId){
 if(o.payment_method!=='card'||!(o.installment_count>1)||!o.provider_customer_id||
    !installmentId.test(group||'')||(o.provider_installment_id&&group!==o.provider_installment_id))
   throw Error('Invalid payment group');
 const list=await liveAsaas(env,'/payments?limit=100&installment='+encodeURIComponent(group));
 if(!Array.isArray(list?.data)||list.hasMore||list.data.length!==o.installment_count||
    (list.totalCount!=null&&list.totalCount!==o.installment_count))throw Error('Incomplete payment group');
 const parts=[...list.data].sort((a,b)=>a.installmentNumber-b.installmentNumber);
 const first=parts[0],ids=new Set();
 let total=0,net=0,hasNet=true;
 for(const [i,p] of parts.entries()){
   const amount=cents(p.value),received=cents(p.netValue);
   if(!paymentId.test(p.id||'')||ids.has(p.id)||p.installment!==group||p.installmentNumber!==i+1||
      p.billingType!=='CREDIT_CARD'||p.customer!==o.provider_customer_id||
      ((i===0||p.externalReference)&&p.externalReference!==productionPrefix+o.id)||!amount||amount<500)
     throw Error('Unexpected installment');
   ids.add(p.id);total+=amount;
   if(received===null||received>amount)hasNet=false;else net+=received;
 }
 if(total!==o.amount_cents||!ids.has(anchorId)||(o.provider_id&&first.id!==o.provider_id))
   throw Error('Group mismatch');
 const reversed=parts.find(p=>['chargeback','refunded'].includes(verifiedCheckoutStatus(p)));
 const captured=parts.every(p=>!p.deleted&&verifiedCheckoutStatus(p)==='paid');
 const state=reversed?.status||(captured?'CONFIRMED':parts.some(p=>p.status==='AWAITING_RISK_ANALYSIS')?'AWAITING_RISK_ANALYSIS':'PENDING');
 return {[groupVerified]:true,id:first.id,customer:first.customer,externalReference:first.externalReference,
   billingType:first.billingType,installment:group,value:total/100,netValue:hasNet?net/100:null,
   status:state,deleted:!reversed&&parts.some(p=>p.deleted)};
}
async function bindCheckoutPayment(env,o,p){
 if(!matchesCheckoutPayment(p,o)||!o.provider_customer_id)throw Error('Checkout payment mismatch');
 const patch={provider_id:p.id,provider_installment_id:p.installment||null};
 let rows=await serverDb(env,'orders?id=eq.'+o.id+'&provider_id=is.null&status=eq.pending&provider_customer_id=eq.'+encodeURIComponent(o.provider_customer_id),
   {method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(patch)});
 if(!rows?.length){
   let row=(await serverDb(env,'orders?select=provider_id,provider_installment_id&id=eq.'+o.id+'&limit=1'))?.[0];
   if(row?.provider_id!==p.id||row.provider_installment_id!==patch.provider_installment_id)throw Error('Checkout bind mismatch');
 }
 Object.assign(o,patch);
}
async function lookupUnboundCheckout(env,o){
 if(o.provider_id)return o.installment_count>1?groupPayment(env,o,o.provider_installment_id,o.provider_id):productionPayment(env,o.provider_id);
 if(!o.provider_customer_id||o.status!=='pending')return null;
 let b=await liveAsaas(env,'/payments?limit=100&externalReference='+encodeURIComponent(productionPrefix+o.id));
 if(!Array.isArray(b.data)||b.hasMore||b.data.length>(o.installment_count||1))throw Error('Ambiguous checkout');
 if(!b.data.length)return null;
 let p=b.data[0];
 if(o.installment_count>1){
   if(!b.data.every(x=>x.installment===p.installment&&x.customer===o.provider_customer_id))throw Error('Ambiguous group');
   p=await groupPayment(env,o,p.installment,p.id);
 }
 await bindCheckoutPayment(env,o,p);return p;
}
// Recover a pending commercial order after a closed browser or a lost provider response. Never repeat a POST.
async function reconcileStore(env){
 if(!env.ASAAS_API_KEY||!serverKeyHeaders(env))return;
 const rows=await serverDb(env,'rpc/claim_store_checks',{method:'POST',body:'{}'});
 for(const o of rows||[]){
   try{const p=await lookupUnboundCheckout(env,o);if(p)await checkoutResult(env,o,p,false,null)}
   catch{console.warn('Commercial order reconciliation pending')}
 }
}
function verifiedCheckoutStatus(p){if(p.status==='REFUNDED')return 'refunded';if(['CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE'].includes(p.status))return 'chargeback';if(p.status==='RECEIVED'||p.status==='CONFIRMED'&&p.billingType==='CREDIT_CARD')return 'paid';return null}
async function checkoutResult(env,o,p,withDetails,ctx){
if(!p)return {id:o.id,status:o.status,amountCents:o.amount_cents,method:o.payment_method,warning:o.status==='pending'?'Pedido reservado. Aguarde a confirmação da criação; não gere outra cobrança.':null};
if(!matchesCheckoutPayment(p,o))throw Error('Checkout payment mismatch');
let target=verifiedCheckoutStatus(p);if(p.deleted&&target==='paid')target=null;if(target&&o.status!==target&&!['refunded','chargeback'].includes(o.status)){let fee=target==='paid'?o.amount_cents-cents(p.netValue):o.fee_cents;if(target!=='paid'||cents(p.netValue)!==null&&Number.isInteger(fee)&&fee>=0&&fee<=o.amount_cents){
await serverDb(env,'rpc/apply_verified_payment',{method:'POST',body:JSON.stringify({p_event:'checkout-poll-'+p.id+'-'+target,p_order:o.id,p_provider_id:p.id,p_amount_cents:o.amount_cents,p_status:target,p_fee_cents:fee,p_paid_at:o.paid_at||new Date().toISOString()})});
let actual=(await serverDb(env,'orders?select=status&id=eq.'+o.id+'&limit=1'))?.[0];if(actual)o.status=actual.status;if(o.status==='paid'&&ctx&&accessMailEnabled(env))ctx.waitUntil(processAccessEmails(env,o.id,1).catch(()=>{}));
}}
let result={id:o.id,status:o.status,method:o.payment_method,amountCents:o.amount_cents,providerStatus:p.status};
if(o.status==='pending'&&withDetails&&!p.deleted){
if(o.payment_method==='card'){result.warning='Aguardando confirmação do pagamento por cartão.'}
else if(['PENDING','OVERDUE'].includes(p.status)){try{let qr=await liveAsaas(env,'/payments/'+encodeURIComponent(p.id)+'/pixQrCode');if(typeof qr.encodedImage==='string'&&qr.encodedImage.length<1000000&&/^[A-Za-z0-9+/=]+$/.test(qr.encodedImage))result.qr=qr.encodedImage;if(typeof qr.payload==='string'&&qr.payload.length<4096)result.payload=qr.payload}catch{result.warning='QR Code temporariamente indisponível. Consulte o pedido.'}}
}
if(p.deleted||p.status==='OVERDUE')result.warning='Cobrança vencida ou indisponível. Consulte o suporte antes de criar outro pedido.';
return result
}
async function checkoutApi(req,env,url,ctx){
let op=url.pathname.split('/').pop();
try{
if(op==='admin-state'&&req.method==='GET'){
 const token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
 if(!await admin(token))return json({error:'Acesso administrativo necessário.'},401);
 return json({enabled:publicCheckoutEnabled(env)&&(url.origin===ADMIN_ORIGIN||url.origin===new URL(STUDENT_URL).origin),card:directCardEnabled(env)});
}
if((op==='order'||op==='card-order'||(op==='config'&&url.searchParams.get('preview')!=='1'&&url.searchParams.get('cardtest')!=='1'))&&!(op==='config'&&url.origin===ADMIN_ORIGIN)&&url.origin!==STORE_ORIGIN&&url.origin!==new URL(STUDENT_URL).origin)return json({error:'Checkout indisponível.'},404);
if(op==='preview'&&req.method==='POST'){let token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];if(!await admin(token))return json({error:'Acesso administrativo necessário.'},401);let slug=url.searchParams.get('slug')||'';if(slug.length>100||!checkoutSlug.test(slug))return json({error:'Checkout inválido.'},400);let test=url.searchParams.get('cardtest')==='1';if(test&&slug!=='homologacao-cartao-interna-e1a')return json({error:'Teste inválido.'},400);return json({url:'/checkout/'+slug+(test?'?cardtest=1':'?preview=1')},200,{'Set-Cookie':previewCookie(token)})}
if(op==='config'&&req.method==='GET'){let slug=url.searchParams.get('slug')||'',preview=url.searchParams.get('preview')==='1';if(url.searchParams.get('cardtest')==='1'){if(url.protocol!=='https:'||slug!=='homologacao-cartao-interna-e1a'||!await admin(checkoutAdminToken(req)))return json({error:'Abra o teste pelo painel administrativo.'},401);let c=await directTestConfig(env);return c?json(c):json({error:'Cobrança de teste não localizada.'},404)}if(slug.length>100||!checkoutSlug.test(slug))return json({error:'Checkout inválido.'},400);
if(preview){let token=req.headers.get('Cookie')?.match(/(?:^|;\s*)victor_checkout_preview=([^;]+)/)?.[1];if(!await admin(token))return json({error:'Abra a prévia pelo painel administrativo.'},401)}else if(!publicCheckoutEnabled(env))return json({error:'Este checkout ainda não está publicado.'},404);
let c=await getCheckoutConfig(env,slug,preview);return c?json(c):json({error:'Checkout indisponível.'},404)}
if(['test-card-status','test-card-pay'].includes(op)){
 if(url.protocol!=='https:'||req.method!=='POST'||req.headers.get('Origin')!==url.origin||!await admin(checkoutAdminToken(req)))return json({error:'Acesso administrativo necessário.'},401);
 if(op==='test-card-status'){let o=await controlledCardOrder(env);let p=o.provider_id?await productionPayment(env,o.provider_id):null;await reconcileInternalCard(env,o,p,ctx);return json(await readCardView(env,o,p))}
 if(!internalCardReady(env))return json({error:'Recebimento direto de cartão ainda não habilitado.'},503);
 if(req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json'||Number(req.headers.get('Content-Length'))>12000)return json({error:'Pedido inválido.'},400);
 let raw=await req.text();if(raw.length>12000)return json({error:'Pedido inválido.'},413);let b;try{b=JSON.parse(raw)}catch{return json({error:'Pedido inválido.'},400)}
 return await directTestPayment(req,env,ctx,b);
}
if(!['order','card-order','status'].includes(op)||req.method!=='POST')return json({error:'Operação desconhecida.'},404);
if(url.protocol!=='https:'||req.headers.get('Origin')!==url.origin)return json({error:'Origem inválida.'},403);
if(req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json'||Number(req.headers.get('Content-Length'))>12000)return json({error:'Pedido inválido.'},400);
if(op==='card-order'&&(!publicCheckoutEnabled(env)||!directCardEnabled(env)))return json({error:'Recebimento direto de cartão ainda não habilitado.'},503);
let raw=await req.text();if(raw.length>12000)return json({error:'Pedido inválido.'},413);let b;try{b=JSON.parse(raw)}catch{return json({error:'Pedido inválido.'},400)}
if(!uuid.test(b?.id||'')||!checkoutSecret.test(b?.secret||''))return json({error:'Pedido inválido.'},400);
if(['order','card-order'].includes(op)&&!publicCheckoutEnabled(env))return json({error:'Vendas públicas ainda não habilitadas.'},503);
let o=await findCheckoutOrder(env,b.id,b.secret);
if(op==='status'){
 if(!o)return json({error:'Pedido não encontrado.'},404);
 if(['refunded','chargeback','failed'].includes(o.status))return json({id:o.id,status:o.status,amountCents:o.amount_cents,method:o.payment_method});
 if(o.status==='paid')return json({id:o.id,status:o.status,amountCents:o.amount_cents,method:o.payment_method});
 let p=await lookupUnboundCheckout(env,o);
 return json(await checkoutResult(env,o,p,b.details===true,ctx));
}
if(!publicCheckoutEnabled(env))return json({error:'Vendas públicas ainda não habilitadas.'},503);
const count=b.installmentCount===undefined?1:b.installmentCount;
if(!Number.isInteger(count)||count<1||count>12||(count>1&&(b.method!=='card'||b.amountCents<count*500)))return json({error:'Confira a quantidade de parcelas.'},400);
if(o){if(count!==o.installment_count||b.method!==o.payment_method||b.amountCents!==o.amount_cents)return json({error:'Consulte o pedido original.'},409);let p=await lookupUnboundCheckout(env,o);return json(await checkoutResult(env,o,p,true,ctx))}
let slug=String(b.slug||''),method=b.method,name=String(b.name||'').trim(),email=String(b.email||'').trim().toLowerCase(),cpf=String(b.cpf||'').replace(/\D/g,''),phone=String(b.phone||'').replace(/\D/g,'');
if(b.confirm!==true||slug.length>100||!checkoutSlug.test(slug)||!['pix','card'].includes(method)||name.length<2||name.length>180||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!validCpf(cpf)||!/^\d{10,15}$/.test(phone)||!Number.isSafeInteger(b.amountCents))return json({error:'Confira seus dados e confirme o valor da compra.'},400);
if((phone.length===12||phone.length===13)&&phone.startsWith('55'))phone=phone.slice(2);
if((op==='card-order')!==(method==='card'))return json({error:'Selecione a forma de pagamento no checkout atualizado.'},400);
let problem=checkoutFieldError(b);
if(problem)return json({field:problem[0],error:problem[1]},400);
let directCard=method==='card'?parseDirectCard(b,req,email,phone):null;
if(method==='card'&&(!directCard||!/^\d{10,11}$/.test(phone)))return json({error:'Confira os dados do cartão e endereço do titular.'},400);
let checkoutRow=await getCheckoutConfig(env,slug,false);if(!checkoutRow||checkoutRow.amountCents!==b.amountCents||count>checkoutRow.maxInstallments||!(method==='pix'?checkoutRow.allowPix:checkoutRow.allowCard))return json({error:'Checkout indisponível ou preço alterado. Atualize a página.'},409);
let ipHash=await sha256hex(env.SUPABASE_SERVER_KEY+'|checkout|'+(req.headers.get('CF-Connecting-IP')||'unknown')),secretHash=await sha256hex(b.secret);
const src={},safeId=v=>typeof v==='string'&&/^[0-9]{5,24}$/.test(v)?v:null;
if(uuid.test(b.quizSource?.id)&&uuid.test(b.quizSource?.visit))Object.assign(src,{quiz_id:b.quizSource.id,visit:b.quizSource.visit});
if(safeId(b.metaSource?.ad_id))for(const k of ['ad_id','adset_id','campaign_id'])src[k]=safeId(b.metaSource[k]);
if(env.deliveryContext)src.delivery={...env.deliveryContext,source_url:STORE_ORIGIN+'/checkout/'+slug};
const tracked=Object.keys(src).length>0;
let reserved=await serverDb(env,tracked?'rpc/reserve_tracked_order':'rpc/reserve_store_order',{method:'POST',body:JSON.stringify({p_source:tracked?src:undefined,p_count:count,p_order:b.id,p_secret_hash:secretHash,p_ip_hash:ipHash,p_slug:slug,p_method:method,p_name:name,p_email:email,p_phone:phone,p_expected:b.amountCents})});
if(reserved?.error){let errors={price_changed:'O preço mudou. Atualize a página antes de continuar.',pending_order:'Já há um pedido aberto para este e-mail. Consulte o pedido anterior ou aguarde antes de tentar novamente.',rate_limit:'Muitas tentativas. Aguarde alguns minutos.',unavailable:'Checkout indisponível.',conflict:'Pedido divergente.',invalid:'Dados inválidos.'};return json({error:errors[reserved.error]||'Não foi possível reservar o pedido.'},reserved.error==='rate_limit'?429:409)}
o=await findCheckoutOrder(env,b.id,b.secret);if(!o||reserved?.id!==b.id||o.amount_cents!==b.amountCents||o.installment_count!==count||o.payment_method!==method)throw Error('Order reservation unavailable');
if(!reserved.claimed){let p=await lookupUnboundCheckout(env,o);return json(await checkoutResult(env,o,p,true,ctx))}
let ref='victor-customer-'+o.id,stage='customer';
try{
let customer=await liveAsaas(env,'/customers',{method:'POST',body:JSON.stringify({name,email,cpfCnpj:cpf,mobilePhone:phone,notificationDisabled:true,externalReference:ref})});
if(!customerId.test(customer?.id||''))throw Error('Invalid customer');
stage='bind';
const claimed=await serverDb(env,'orders?id=eq.'+o.id+'&provider_id=is.null&provider_customer_id=is.null&status=eq.pending',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({provider_customer_id:customer.id})});
if(claimed?.length!==1||claimed[0].provider_customer_id!==customer.id)throw Error('Customer binding failed');
o.provider_customer_id=customer.id;
let dueDate=new Date(Date.now()+86400000).toISOString().slice(0,10),description=String(reserved.product_name||'Victor Cursos').slice(0,180);
const terms=count===1?{value:o.amount_cents/100}:{installmentCount:count,totalValue:o.amount_cents/100};
let payment={customer:customer.id,billingType:method==='pix'?'PIX':'CREDIT_CARD',...terms,dueDate,description,externalReference:productionPrefix+o.id};
stage='submit';
let p=method==='card'?await directCardPayment(env,'/payments',payment,directCard):await liveAsaas(env,'/payments',{method:'POST',body:JSON.stringify(payment)});
stage='verify';
if(p.customer!==customer.id||p.externalReference!==productionPrefix+o.id)throw Error('Unexpected checkout reference');
if(count>1)p=await groupPayment(env,o,p.installment,p.id);
if(p.customer!==customer.id||!matchesCheckoutPayment(p,o))throw Error('Unexpected checkout payment');
await bindCheckoutPayment(env,o,p);return json(await checkoutResult(env,o,p,true,ctx));
}catch(e){if(['customer','submit'].includes(stage)&&[400,422].includes(e.httpStatus)){
const failed=await serverDb(env,'orders?id=eq.'+o.id+'&provider_id=is.null&status=eq.pending',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({status:'failed'})});
if(failed?.length!==1)throw Error('Payment status changed');
return json({id:o.id,status:'failed',method:o.payment_method,amountCents:o.amount_cents,warning:'A operadora recusou os dados do pedido. Confira seus dados antes de tentar novamente.'})}throw e}
}catch(e){console.error('Commercial checkout unavailable',e?.name||'Error');return json({error:'Não foi possível concluir agora. Consulte o pedido existente antes de tentar outra compra.'},503)}
}

const qSlug=/^[a-z0-9-]{3,80}$/;
const qMedia=/^\/quiz-media\/[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|webm)$/;
const qTypes={jpg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',mp4:'video/mp4',webm:'video/webm'};
async function quizMedia(req,url,env){
 const path=url.pathname;
 try{
 if([ADMIN_ORIGIN,STORE_ORIGIN,QUIZ_ORIGIN].includes(url.origin)&&qMedia.test(path)&&['GET','HEAD'].includes(req.method)){
 let key=path.slice(1),bucket=env.COURSE_MEDIA;
 if(url.searchParams.get('quality')==='mobile'&&await bucket.head('mobile/'+key))key='mobile/'+key;
 const file=await bucket.get(key,{range:req.headers});
 if(!file)return new Response(null,{status:404});
 const headers={'Content-Type':qTypes[path.split('.').pop()],'X-Content-Type-Options':'nosniff','Cache-Control':'public,max-age=86400,immutable','Accept-Ranges':'bytes','Content-Security-Policy':"default-src 'none'; sandbox"};
 const range=file.range;
 if(range&&Number.isInteger(range.offset)&&range.length)headers['Content-Range']='bytes '+range.offset+'-'+(range.offset+range.length-1)+'/'+file.size;
 return new Response(req.method==='HEAD'?null:file.body,{headers,status:headers['Content-Range']?206:200})
 }
 if(url.origin!==ADMIN_ORIGIN||req.method!=='POST'||path!=='/quiz-media'||req.headers.get('Origin')!==ADMIN_ORIGIN||!await admin(req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1]))return json({},403);
 const type=req.headers.get('Content-Type'),ext=Object.keys(qTypes).find(k=>qTypes[k]===type),size=+req.headers.get('Content-Length');
 if(!ext||!size||size>(type.startsWith('video/')?80:10)*1048576)return json({error:'Use imagem ou GIF de até 10 MB ou vídeo MP4/WebM de até 80 MB.'},400);
 const key='quiz-media/'+crypto.randomUUID()+'.'+ext;
 await env.COURSE_MEDIA.put(key,req.body,{httpMetadata:{contentType:type}});
 return json({url:'/'+key})
 }catch{return json({error:'Falha ao acessar a mídia.'},503)}
}
const qConsent='Autorizo Victor do Tráfego a guardar meus dados e entrar em contato sobre o curso por e-mail ou WhatsApp. Posso cancelar pelo mesmo canal.';
const qRate=new Map();
function validBlocks(s,publish){
 const media=v=>!v||typeof v==='string'&&qMedia.test(v);
 if(s.checkoutSlug&&(!checkoutSlug.test(s.checkoutSlug)||s.checkoutSlug.length>100))return false;
 if(!s.options.every(o=>media(o.image)&&Number.isFinite(+(o.points||0))&&Math.abs(+(o.points||0))<=1000))return false;
 if(!s.blocks)return true;
 const blocks=s.blocks;
 return Array.isArray(blocks)&&blocks.length<=32&&blocks.every(b=>b&&['title','body','action','text','image','video','chart','quote','lead','price','load','logo','score','heading'].includes(b.kind)&&media(b.src)&&(!publish||!['logo','image','video'].includes(b.kind)||b.src)&&(!b.text||typeof b.text==='string'&&b.text.length<=2000))&&['action','lead','load','title','body'].every(k=>blocks.filter(b=>b.kind===k).length<=1)&&(!publish||blocks.some(b=>b.kind==='action')&&blocks.some(b=>b.kind==='title')&&(!blocks.some(b=>b.kind==='lead')||s.type!=='question'&&s.type!=='offer'))
}
function quizValid(q,publish){
 if(q?.alt&&(q.alt.alt||!quizValid(q.alt,publish)))return false;
 if(q?.bg&&!/^#[a-f0-9]{6}$/i.test(q.bg))return false;
 const str=(v,n)=>typeof v==='string'&&v.length<=n;
 if(!q||!str(q.icon,12)||!str(q.title,100)||!str(q.brand,70)||!/^#[a-f0-9]{6}$/i.test(q.color)||!Array.isArray(q.steps)||!q.steps.length||q.steps.length>40)return false;
 const ids=q.steps.map(s=>s?.id);
 if(new Set(ids).size!==ids.length||ids.some(id=>!uuid.test(id)))return false;
 if(publish&&(!q.title.trim()||q.steps.at(-1).type!=='offer'))return false;
 return q.steps.every((s,i)=>['intro','question','result','offer'].includes(s.type)&&str(s.name,60)&&str(s.title,200)&&str(s.body,1800)&&str(s.cta,70)&&Array.isArray(s.options)&&s.options.length<=12&&validBlocks(s,publish)&&
 (!publish||s.title.trim()&&(s.type==='question'?s.options.length>=2:s.cta.trim()))&&
 s.options.every(o=>str(o.text,110)&&str(o.icon,12)&&str(o.next,36)&&(!publish||s.type!=='question'||o.text.trim()&&(!o.next||ids.indexOf(o.next)>i))))
}
async function quizRoute(req,env,url){
 const path=url.pathname,manage=path==='/api/quizzes';
 const missing=()=>json({error:'Quiz indisponível.'},404);
 if(manage?url.origin!==ADMIN_ORIGIN:![STORE_ORIGIN,QUIZ_ORIGIN].includes(url.origin))return missing();
 try{
 if(manage&&!await admin(req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1]))return json({error:'Acesso restrito.'},403);
 const slug=path.split('/').at(-1);
 if(!manage&&!qSlug.test(slug))return missing();
 if(req.method==='GET'&&manage)return json(await serverDb(env,'rpc/victor_quiz_list',{method:'POST',body:'{}'}));
 if(req.method==='GET'&&!manage){
 const row=(await serverDb(env,'victor_quizzes?select=id,live&live=not.is.null&slug=eq.'+slug))[0];
 return row?json({id:row.id,quiz:row.live}):missing()
 }
 if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')!=='application/json')return missing();
 const limit=manage?380000:2400;
 if(+req.headers.get('Content-Length')>limit)return missing();
 const raw=await req.text();if(raw.length>limit)return missing();
 const b=JSON.parse(raw);
 if(manage&&['insights','contacts','handled','forget'].includes(b.op)){
 if(typeof b.id!=='string'||!uuid.test(b.id))return missing();
 if(b.op==='insights')return json(await serverDb(env,'rpc/quiz_insights',{method:'POST',body:JSON.stringify({qid:b.id})}));
 const base='quiz_contacts?quiz_id=eq.'+b.id;
 if(b.op==='contacts'){
 const offset=Number.isSafeInteger(b.offset)&&b.offset>=0?b.offset:0;
 return json(await serverDb(env,base+'&select=id,name,phone,email,created,handled,consent&order=created.desc&limit=100&offset='+offset))
 }
 if(typeof b.contact!=='string'||!uuid.test(b.contact))return missing();
 await serverDb(env,base+'&id=eq.'+b.contact,b.op==='forget'?{method:'DELETE'}:{method:'PATCH',body:JSON.stringify({handled:!!b.handled})});
 return json({ok:true})
 }
 if(!manage){
 if(!uuid.test(b.visit)||!uuid.test(b.id)||typeof b.step!=='string'||typeof b.visit!=='string'||typeof b.id!=='string')return missing();
 const key=req.headers.get('CF-Connecting-IP')||'unknown',minute=Math.floor(Date.now()/60000);
 if(qRate.size>8000)qRate.clear();
 const rate=qRate.get(key)||{};
 if(rate.minute!==minute)Object.assign(rate,{minute,n:0,c:0});
 qRate.set(key,rate);
 if(++rate.n>600||b.step==='lead'&&++rate.c>15)return json({error:'Aguarde um minuto.'},429);
 const row=(await serverDb(env,'victor_quizzes?select=id,live&slug=eq.'+slug+'&live=not.is.null'))[0];
 if(!row||row.id!==b.id)return missing();
 const variant=b.variant==='B'&&row.live.alt?'B':'A',q=variant==='B'?row.live.alt:row.live;
 const edition=row.live.edition||null;
 if(edition&&b.edition!==edition)return json({error:'Atualize o quiz.'},409);
 const next=b.step.startsWith('next-'),s=q.steps.find(t=>t.id===(next?b.step.slice(5):b.step));
 if(b.step==='lead'){
 const {name,email,phone}=b;
 if(!q.steps.some(t=>t.blocks?.some(k=>k.kind==='lead'))||b.consent!==true||typeof name!=='string'||!name.trim()||name.length>80||typeof email!=='string'||typeof phone!=='string'||!email&&!phone||email&&(email.length>254||!/^\S+@\S+\.\S+$/.test(email))||phone&&!/^\d{10,15}$/.test(phone))return missing();
 await serverDb(env,'quiz_contacts?on_conflict=quiz_id,visit',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:JSON.stringify({quiz_id:row.id,visit:b.visit,name:name.trim(),email,phone,consent:qConsent})});
 return json({ok:true})
 }
 if(!s&&!['visit','complete','checkout'].includes(b.step))return missing();
 const event={quiz_id:row.id,visit:b.visit,step:b.step,variant,edition};
 if(b.step==='visit'){
 for(const k of ['ad_id','adset_id','campaign_id']){
 const v=b.ids?.[k]
 if(typeof v==='string'&&/^[0-9]{5,24}$/.test(v))event[k]=v
 }
 }
 if(!next&&s?.type==='question')event.question_label=String(s.title||s.name||'Pergunta').slice(0,180)
 if(b.step==='visit'&&typeof b.campaign==='string'&&/^[\w .-]{1,100}$/.test(b.campaign))event.campaign=b.campaign;
 if(next){
 if(Number.isInteger(b.ms)&&b.ms>=0&&b.ms<=1800000)event.duration_ms=b.ms;
 if(s.type==='question'&&Array.isArray(b.answers))event.answers=s.options.filter((o,i)=>b.answers.includes(i)).map(o=>o.text);
 }
 await serverDb(env,'victor_quiz_events',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:JSON.stringify(event)});
 return json({ok:true})
 }
 if(typeof b.slug!=='string'||!['save','publish','hide'].includes(b.op)||!qSlug.test(b.slug)||!quizValid(b.draft,b.op==='publish'))return json({error:'Revise os títulos, botões e alternativas. Os desvios devem avançar e a última etapa deve ser uma oferta.'},400);
 if(b.id&&(!uuid.test(b.id)||!Number.isInteger(b.rev)))return missing();
 const row={draft:b.draft,slug:b.slug,updated:new Date().toISOString(),rev:b.id?b.rev+1:1};
 if(b.op==='publish'){row.draft.edition=crypto.randomUUID();row.live=row.draft;}
 if(b.op==='hide')row.live=null;
 const result=await serverDb(env,'victor_quizzes?select=id,rev,slug'+(b.id?'&id=eq.'+b.id+'&rev=eq.'+b.rev+'&slug=eq.'+b.slug:''),{method:b.id?'PATCH':'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(row)});
 return result?.length?json({...result[0],edition:row.draft.edition}):json({error:'Versão alterada em outra janela. Reabra o quiz antes de continuar.'},409)
 }catch(e){return json({error:e.httpStatus===409?'Esse endereço já está em uso.':'Não foi possível processar o quiz.'},e.httpStatus===409?409:503)}
}

async function metaAds(req,env,url){
 if(url.origin!==ADMIN_ORIGIN||req.method!=='GET')return json({},404);
 try{
 if(!await admin(req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1]))return json({error:'Acesso administrativo necessário.'},403);
 const key=env.META_ADS_TOKEN?.trim().replace(/^Bearer\s+/i,'');
 if(key&&/[^!-~]/.test(key))return json({error:'O token contém caracteres inválidos. Confira o valor salvo na Cloudflare.'},503);
 if(!key)return json({error:'Conexão pendente. Configure META_ADS_TOKEN no Worker para consultar a conta curso 01.'},503);
 const from=url.searchParams.get('from'),to=url.searchParams.get('to');
 const valid=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 const days=(Date.parse(to)-Date.parse(from))/86400000+1;
 if(!valid(from)||!valid(to)||days<1||days>90)return json({error:'Selecione de 1 a 90 dias.'},400);
 const root='https://graph.facebook.com/v25.0/act_1450112263228381';
 const fail=message=>{throw Object.assign(new Error(),{safeMeta:message})};
 async function graph(path,params){
 const out=[];
 for(let i=0;i<12;i++){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),15000);
 let r,d;
 try{
 r=await fetch((path==='byIds'?root.slice(0,root.lastIndexOf('/')+1):root+path)+'?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'manual',signal:controller.signal});
 if(r.status>=300&&r.status<400)fail('A Meta retornou um redirecionamento bloqueado por segurança.');
 d=await r.json();
 }catch(e){
 if(e?.safeMeta)throw e;
 fail(controller.signal.aborted?'A consulta à Meta excedeu 15 segundos.':r?'Resposta inválida da Meta (HTTP '+r.status+').':'Falha de conexão entre a Cloudflare e a Meta.');
 }finally{clearTimeout(timer)}
 const code=Number(d?.error?.code);
 if(!r.ok||d?.error){
 if(code===190)fail('Token inválido ou expirado. Atualize META_ADS_TOKEN.');
 if(r.status===429||[4,17,80004].includes(code))fail('Limite da Meta atingido. Tente novamente mais tarde.');
 if([10,200,294].includes(code))fail('Confira a permissão ads_read e o acesso à conta curso 01.');
 fail('Consulta recusada pela Meta (HTTP '+r.status+(Number.isInteger(code)?', código '+code:'')+').');
 }
 if(path==='byIds')return params.ids.split(',').map(id=>d?.[id]).filter(item=>item?.id);
 if(!path&&d?.name)return d;
 if(!path||!Array.isArray(d?.data))fail('A Meta retornou dados incompletos.');
 out.push(...d.data);
 if(!d.paging?.next)return out;
 if(!d.paging.cursors?.after)break;
 params.after=d.paging.cursors.after
 }
 fail('Relatório grande demais. Reduza o período.')
 }
 const shift=n=>new Date(Date.parse(from)+n*86400000).toISOString().slice(0,10);
 const fields='spend,impressions,reach,clicks,inline_link_clicks,actions,action_values';
 const report=(level,extra='',opts={})=>graph('/insights',{level,fields:fields+extra,limit:'500',time_range:JSON.stringify({since:from,until:to}),...opts});
 try{
 const account=await graph('',{fields:'name,currency,timezone_name'});
 if(url.searchParams.has('test'))return json({account});
 // Dashboard: consulta somente os totais necessários ao funil.
 if(url.searchParams.get('view')==='funnel'){
  const [total,prev,paidOrders]=await Promise.all([
   report('account'),
   report('account','',{time_range:JSON.stringify({since:shift(-days),until:shift(-1)})}),
   serverDb(env,'rpc/meta_paid_summary',{method:'POST',body:JSON.stringify({start_day:from,end_day:to,zone_name:account.timezone_name})})
    .then(rows=>Array.isArray(rows)?rows.reduce((n,r)=>n+(Number(r.orders)||0),0):null).catch(()=>null)
  ]);
  return json({account,total:total[0]||{},prev:prev[0]||{},paidOrders,updated:Date.now()});
 }
 const [total,prev,trend,campaign,adset,ad]=await Promise.all([
 report('account'),report('account','',{time_range:JSON.stringify({since:shift(-days),until:shift(-1)})}),
 report('account','',days===1?{breakdowns:'hourly_stats_aggregated_by_advertiser_time_zone',fields:'spend,impressions,inline_link_clicks,actions,action_values'}:{time_increment:'1'}),
 report('campaign',',campaign_id,campaign_name,objective'),report('adset',',campaign_id,campaign_name,adset_id,adset_name,objective'),report('ad',',campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,objective,video_play_actions,video_p50_watched_actions')]);
 const budgets={},states={},media=[];
 let paid=null,partial=false,journey=null;
 const journeyTask=serverDb(env,'rpc/quiz_ad_journey',{method:'POST',body:JSON.stringify({start_day:from,end_day:to,zone_name:account.timezone_name})}).then(rows=>{if(Array.isArray(rows))journey=rows}).catch(()=>{});
 try{
 const data=await serverDb(env,'rpc/meta_paid_summary',{method:'POST',body:JSON.stringify({start_day:from,end_day:to,zone_name:account.timezone_name})});
 if(Array.isArray(data))paid=data;
 }catch{}
 await Promise.all(Object.entries({campaign,adset,ad}).map(async ([level,rows])=>{
 const ids=rows.map(r=>r[level+'_id']);
 for(let i=0;i<ids.length;i+=50){
 if(i>=500){partial=true;break}
 const group=ids.slice(i,i+50);
 try{
 const info=await graph('byIds',{ids:group.join(','),fields:'id,effective_status,'+(level==='ad'?'creative{thumbnail_url}':'daily_budget,lifetime_budget')});
 if(info.length<group.length)partial=true;
 for(const item of info){
 states[item.id]=item.effective_status;
 if(level==='ad')media.push([item.id,item.creative?.thumbnail_url||'']);
 else if(['BRL','USD'].includes(account.currency)&&(+item.daily_budget||+item.lifetime_budget))budgets[item.id]={value:(+item.daily_budget||+item.lifetime_budget)/100,daily:!!+item.daily_budget}
 }
 }catch{partial=true;break}
 }
 }));
 await journeyTask;
 return json({account,budgets,states,paid,journey,partial,total:total[0]||{},prev:prev[0]||{},trend,campaign,adset,ad,media,updated:Date.now()})
 }catch(e){return json({error:e?.safeMeta||'Falha ao processar os dados da Meta.'},502)}
 }catch{return json({error:'Não foi possível verificar a sessão.'},503)}
}

export default {async scheduled(event,env,ctx){ctx.waitUntil(reconcileStore(env).catch(()=>console.error('Store reconciliation unavailable')));ctx.waitUntil(checkPendingCard(env).catch(()=>console.error('Card status check unavailable')));ctx.waitUntil(processAccessEmails(env).catch(e=>console.error('Access email queue unavailable',e?.name||'Error')))},async fetch(req,env,ctx){let url=new URL(req.url),path=url.pathname;
if(path==='/quiz-media'||path.startsWith('/quiz-media/'))return quizMedia(req,url,env);
if(path==='/api/quizzes'||path.startsWith('/api/quiz/'))return quizRoute(req,env,url);
if([STORE_ORIGIN,QUIZ_ORIGIN].includes(url.origin)&&req.method==='GET'){
 if(path==='/quiz.js')return env.ASSETS.fetch(req);
 if((url.origin===QUIZ_ORIGIN?/^\/[a-z0-9-]{3,80}\/?$/:/^\/quiz\/[a-z0-9-]{3,80}\/?$/).test(path))return new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="preload" as="fetch" crossorigin="anonymous" href="/api/quiz/'+path.split('/').filter(Boolean).at(-1)+'"><link rel="modulepreload" href="/quiz.js"><title>Victor do Tráfego</title><body style="margin:0;background:#081223;color:white"><main id="quizRoot"></main><footer id="quizPrivacy"></footer><script type="module" src="/quiz.js"></script></body></html>',{headers:{'Content-Type':'text/html;charset=UTF-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}})
}
if(url.hostname==='quiz.victordotrafego.com.br')return new Response(null,{status:404});
if(path==='/api/meta-ads')return metaAds(req,env,url);
if(url.origin===ADMIN_ORIGIN){
 if(path.startsWith('/aluno')||path.startsWith('/api/student/')||path.startsWith('/api/asaas/')&&path!=='/api/asaas/production-status')return new Response(null,{status:404});
 if(path.startsWith('/checkout/')&&!url.searchParams.has('preview')&&!url.searchParams.has('cardtest')&&['GET','HEAD'].includes(req.method))return Response.redirect(STORE_ORIGIN+path+url.search,302);
}
if(url.hostname==='checkout.victordotrafego.com.br'){
 const deny=()=>new Response(null,{status:404});
 if(url.origin!==STORE_ORIGIN)return deny();
 if(path==='/'&&['GET','HEAD'].includes(req.method)){
  url.pathname='/checkout/trafego-descomplicado';
  return Response.redirect(url.href,302);
 }
 if(path==='/aluno/')return Response.redirect('https://alunos.victordotrafego.com.br/aluno/',302);
 if(url.searchParams.has('cardtest')||url.searchParams.has('preview'))return deny();
 if(!/^[/]api[/]checkout[/](config|order|card-order|status)$/.test(path)&&
    !/^[/]checkout[/][a-z0-9]+(?:-[a-z0-9]+)*[/]?$/.test(path))return deny();
}
if(url.hostname==='alunos.victordotrafego.com.br'){
 if(path==='/'){url.pathname='/aluno/';return Response.redirect(url.toString(),302)}
 if(!path.startsWith('/api/student/')&&!['/aluno','/aluno/','/aluno/index.html'].includes(path))return new Response(null,{status:404});
}
if(req.method==='GET'&&/^\/checkout\/trfego-descomplicado\/?$/.test(path)){
  url.pathname='/checkout/trafego-descomplicado';
  return Response.redirect(url.toString(),302);
}
if(path.startsWith('/api/checkout/'))return checkoutApi(req,env,url,ctx);if((path==='/checkout/'||/^\/checkout\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(path))&&path.length<=112){let target=new URL('/checkout/',url),res=await env.ASSETS.fetch(new Request(target,req)),headers=new Headers(res.headers);headers.set('Content-Security-Policy',"default-src 'none'; script-src 'sha256-TXhUHSZfDZPqb0fVmk8USarMycbdIyTUwKg/ST+hnLg='; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'");headers.set('X-Checkout-Version','commercial-97-v1');headers.set('Cache-Control','private, no-store');headers.set('Referrer-Policy','no-referrer');headers.set('X-Content-Type-Options','nosniff');headers.set('X-Frame-Options','DENY');headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');return new Response(res.body,{status:res.status,headers})}if(path.startsWith('/api/student/'))return studentApi(req,env,url);if(path==='/api/access-email/status'&&req.method==='GET'){let token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];if(!await admin(token))return json({error:'Acesso administrativo necessário.'},401);return json({enabled:accessMailEnabled(env)});}if(path.startsWith('/api/asaas/production-test-'))return productionTest(req,env,url);if(path==='/api/asaas/production-webhook'&&req.method==='POST')return productionWebhook(req,env,ctx);if(path==='/api/asaas/production-status'&&req.method==='GET')return productionStatus(req,env);if(path.startsWith('/api/asaas/'))return sandboxApi(req,env,url);if(!path.startsWith('/api/content/'))return env.ASSETS.fetch(req);let op=path.slice(13),method=req.method;
try{
if(op==='preview-clear'&&method==='POST')return json({ok:true},200,{'Set-Cookie':cookie('',0)});
let token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
if(op==='file'&&method==='GET'&&!token)token=req.headers.get('Cookie')?.match(/(?:^|;\s*)victor_media=([^;]+)/)?.[1];
if(!await admin(token))return json({error:'Acesso administrativo necessário.'},401);
if(!env.COURSE_MEDIA)return json({error:'Armazenamento ainda não conectado.'},503);
if(op==='status'&&method==='GET'){await env.COURSE_MEDIA.list({limit:1});return json({ok:true})}
if(op==='art')return await adminArt(req,url,env,token);
if(op==='preview-session'&&method==='POST')return json({ok:true},200,{'Set-Cookie':cookie(token,1800)});
if(op==='init'&&method==='POST'){
let b=await req.json(),type=b.type,limit=type==='mp4'?512*1024*1024:25*1024*1024;if(!uuid.test(b.productId)||!['mp4','pdf'].includes(type)||!Number.isSafeInteger(b.size)||b.size<1||b.size>limit)return json({error:'Arquivo ou tamanho inválido.'},400);
let p=await query(token,'products?select=id&id=eq.'+b.productId);if(!p.length)return json({error:'Produto não encontrado.'},404);
let key='courses/'+b.productId+'/'+crypto.randomUUID()+'.'+type;
let upload=await env.COURSE_MEDIA.createMultipartUpload(key,{httpMetadata:{contentType:type==='mp4'?'video/mp4':'application/pdf'},customMetadata:{expectedSize:String(b.size)}});
return json({key,uploadId:upload.uploadId,chunkSize:CHUNK})}
let key=url.searchParams.get('key')||'';if(!objectKey.test(key))return json({error:'Arquivo inválido.'},400);
if(op==='file'&&method==='GET'){
let obj=await env.COURSE_MEDIA.head(key);if(!obj)return json({error:'Arquivo não encontrado.'},404);
let headers=new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Content-Type':key.endsWith('.mp4')?'video/mp4':'application/pdf','Content-Disposition':key.endsWith('.pdf')?'attachment; filename="material.pdf"':'inline'});
let range=req.headers.get('Range'),offset=0,length=obj.size,status=200;
if(range){let m=range.match(/^bytes=(\d*)-(\d*)$/);if(!m||(!m[1]&&!m[2]))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+obj.size}});if(!m[1]){length=Math.min(obj.size,Number(m[2]));offset=obj.size-length}else{offset=Number(m[1]);length=Math.min(obj.size-1,m[2]?Number(m[2]):obj.size-1)-offset+1}if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||offset>=obj.size||length<=0)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+obj.size}});status=206;headers.set('Content-Range','bytes '+offset+'-'+(offset+length-1)+'/'+obj.size)}
let file=await env.COURSE_MEDIA.get(key,range?{range:{offset,length}}:undefined);if(!file)return json({error:'Arquivo não encontrado.'},404);headers.set('Content-Length',String(length));return new Response(file.body,{status,headers})}
if(op==='delete'&&method==='DELETE'){
let enc=encodeURIComponent(key);let [l,m]=await Promise.all([query(token,'course_lessons?select=id&video_key=eq.'+enc+'&limit=1'),query(token,'lesson_materials?select=id&object_key=eq.'+enc+'&limit=1')]);if(l.length||m.length)return json({error:'Arquivo ainda vinculado.'},409);if(key.endsWith('.mp4'))await env.COURSE_MEDIA.delete('mobile/'+key);await env.COURSE_MEDIA.delete(key);return json({ok:true})}
let uploadId=url.searchParams.get('uploadId');if(!uploadId||uploadId.length>2048)return json({error:'Envio inválido.'},400);let upload=env.COURSE_MEDIA.resumeMultipartUpload(key,uploadId);
if(op==='part'&&method==='PUT'){
let n=Number(url.searchParams.get('number')),len=Number(req.headers.get('Content-Length'));if(!Number.isInteger(n)||n<1||n>64||!Number.isInteger(len)||len<1||len>CHUNK||!req.body)return json({error:'Parte inválida.'},400);return json(await upload.uploadPart(n,req.body))}
if(op==='complete'&&method==='POST'){
let b=await req.json(),parts=b.parts;if(!Array.isArray(parts)||!parts.length||parts.length>64||parts.some((p,i)=>p.partNumber!==i+1||typeof p.etag!=='string'||p.etag.length>200))return json({error:'Partes inválidas.'},400);
let obj=await upload.complete(parts),limit=key.endsWith('.mp4')?512*1024*1024:25*1024*1024;if(obj.size<1||obj.size>limit||String(obj.size)!==obj.customMetadata?.expectedSize){await env.COURSE_MEDIA.delete(key);return json({error:'Tamanho final inválido.'},400)}return json({key,size:obj.size})}
if(op==='abort'&&method==='DELETE'){await upload.abort();return json({ok:true})}
return json({error:'Operação desconhecida.'},404);
}catch(e){console.error('Content API failed',e?.name||'Error');return json({error:'Não foi possível concluir a operação de armazenamento.'},502)}
}};

