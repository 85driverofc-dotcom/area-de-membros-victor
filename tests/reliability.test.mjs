import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {usdQuote} from '../src/exchange.js'
import app from '../src/meta-test.js'
const source=file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8')
const quiz=source('quiz.js')
test('Progresso ignora etapas de outros caminhos',()=>{
 const remaining=runInNewContext(quiz.slice(quiz.indexOf('function remaining'),quiz.indexOf('function markup'))+';remaining')
 const steps=[{type:'question',options:[{next:'b'},{next:'c'}]},{id:'a'},{id:'b'},{id:'c',type:'offer'}]
 assert.equal(remaining(steps,0),3)
 assert.equal(remaining(steps,3),1)
})
test('Cotação usa a última data publicada e rejeita resposta inválida',async t=>{
 let valor='5.14'
 t.mock.method(globalThis,'fetch',async()=>Response.json([{data:'15/12/2026',valor}]))
 assert.deepEqual(await (await usdQuote()).json(),{rate:5.14,date:'15/12/2026',source:'BCB'})
 valor='-1';assert.equal((await usdQuote()).status,503)
})
test('Versão leve preferida em rede lenta, original em rede rápida',()=>{
 const url=downlink=>runInNewContext(quiz.slice(0,quiz.indexOf('const isVsl'))+";playbackUrl('/q.mp4')",{navigator:{connection:{downlink}}})
 assert.equal(url(1),'/q.mp4?quality=mobile')
 assert.equal(url(15),'/q.mp4')
})
test('Nova oferta exige publicação manual e aula liberada',async t=>{
 const origin='https://checkout.victordotrafego.com.br'
 const c={id:crypto.randomUUID(),product_id:crypto.randomUUID(),offer_id:crypto.randomUUID(),allow_pix:true,slug:'teste',status:'ready',sales_enabled:false}
 const env={SUPABASE_SERVER_KEY:'sb_secret_dummy',ASAAS_API_KEY:'dummy',ASAAS_WEBHOOK_TOKEN:'x'.repeat(36),RESEND_API_KEY:'re_dummy',COURSE_MEDIA:{}}
 let available=false
 t.mock.method(globalThis,'fetch',async url=>{
 const path=new URL(url).pathname.split('/').pop()
 return Response.json(({checkouts:[c],products:[{id:c.product_id,active:true,price_cents:9900}],product_offers:[{active:true,price_cents:4950}],checkout_has_lesson:available})[path])
 })
 const call=()=>app.fetch(new Request(origin+'/api/checkout/config?slug=teste'),env,{})
 assert.equal((await call()).status,404)
 c.sales_enabled=true
 assert.equal((await call()).status,404)
 available=true
 assert.equal((await (await call()).json()).amountCents,4950)
})
test('Falha temporária preserva ID e horário do evento e limpa a fila ao confirmar',async()=>{
 const js=source('vt-track.js'),seen=[],scheduled=[],store={}
 const localStorage=Object.defineProperties(store,{setItem:{value:(k,v)=>store[k]=v},getItem:{value:k=>store[k]},removeItem:{value:k=>delete store[k]}})
 const deliver=runInNewContext(js.slice(js.indexOf(' const prefix='),js.indexOf(' function pixel('))+';deliver',{localStorage,window:{addEventListener(){}},active:true,get:k=>k==='vt_ads'?'yes':'visitor',post:async e=>{seen.push(e);return seen.length===1?null:{ok:true}},setTimeout:f=>scheduled.push(f)})
 await deliver({event:{name:'Lead',id:'id',at:Date.now()},visitor:'visitor',attempt:0})
 assert.equal(Object.keys(store).length,1)
 scheduled.shift()()
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(seen.length,2);assert.deepEqual(seen[0],seen[1]);assert.equal(Object.keys(store).length,0)
})
test('Cotação alternativa identifica origem quando o BCB está indisponível',async t=>{
 t.mock.method(globalThis,'fetch',async url=>url.includes('bcb.gov')?new Response(null,{status:503}):Response.json({base:'USD',amount:1,date:'2026-12-18',rates:{BRL:5.67}}))
 assert.deepEqual(await (await usdQuote()).json(),{rate:5.67,date:'18/12/2026',source:'Frankfurter'})
})
