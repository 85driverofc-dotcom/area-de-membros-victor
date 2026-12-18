import test from 'node:test'
import assert from 'node:assert/strict'
import {funnel,drain} from '../src/funnel.js'
import worker from '../src/meta-test.js'
const quiz='https://quiz.victordotrafego.com.br',shop='https://checkout.victordotrafego.com.br'
const env={META_CAPI_TOKEN:'fake',SUPABASE_SERVER_KEY:'mock'}
const id=crypto.randomUUID(),visitor=crypto.randomUUID()
function req(origin,path,body,ads='yes'){
 return new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:'vt_vid='+visitor+'; vt_ads='+ads},body:JSON.stringify(body)})
}
test('Consentimento, lista de eventos e IDs compartilhados com o Pixel',async t=>{
 const sent=[]
 t.mock.method(globalThis,'fetch',async(url,o)=>{
 sent.push(JSON.parse(o.body).data[0])
 return Response.json({events_received:1})
 })
 const call=(name,ads='yes',origin=quiz)=>worker.fetch(req(origin,'/api/funnel',{id,name,path:origin===quiz?'/curso':'/checkout/curso'},ads),env)
 assert.equal((await call('Purchase')).status,400)
 assert.equal((await call('Lead','no')).status,403)
 assert.equal(sent.length,0)
 for(const name of ['PageView','QuizStart','Lead','QuizComplete','ViewContent'])assert.equal((await call(name)).status,204)
 for(const name of ['InitiateCheckout','AddPaymentInfo'])assert.equal((await call(name,'yes',shop)).status,204)
 assert.equal(sent.length,7)
 assert.ok(sent.every(e=>e.event_id===id&&e.user_data.external_id[0].length===64))
})
test('PIX pendente, recusa, confirmação tardia e reenvio com mesmo ID',async t=>{
 const jobs=[],sent=[]
 let saved=0,marked=0
 t.mock.method(globalThis,'fetch',async(url,o)=>{
 if(url.includes('rpc/'))return Response.json([{order_id:id,source_url:shop+'/checkout/curso',matching:{},amount_cents:9700,paid_at:new Date().toISOString()}])
 if(url.includes('graph.facebook')){
 sent.push(JSON.parse(o.body).data[0])
 return Response.json({events_received:sent.length===1?0:1})
 }
 if(o.method==='PATCH')marked++
 else saved++
 return new Response(null,{status:204})
 })
 for(const [status,choice] of [['failed','yes'],['paid','no'],['pending','yes']]){
 await funnel(req(shop,'/api/checkout/order',{},choice),env,{waitUntil:j=>jobs.push(j)},{fetch:()=>Response.json({id,status})})
 }
 await Promise.all(jobs)
 assert.deepEqual([saved,sent.length],[1,0])
 await assert.rejects(drain(env))
 assert.equal(marked,0)
 await drain(env)
 assert.equal(marked,1)
 assert.deepEqual(sent.map(e=>e.event_id),['purchase-'+id,'purchase-'+id])
 assert.deepEqual(sent[1].custom_data,{value:97,currency:'BRL'})
})
