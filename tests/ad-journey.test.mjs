import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import app from '../src/meta-test.js'

test('Funil por anúncio calcula custos em reais e mostra desistências',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
 const start=html.indexOf(' function journeyView()')
 const view=runInNewContext(html.slice(start,html.indexOf(' function controls(){',start))+';journeyView',{report:{account:{currency:'BRL'},ad:[{ad_id:'123456',ad_name:'Criativo A',spend:20}],journey:[{ad_id:'123456',slug:'demo',visits:10,paid:2,gross:19400,questions:[{label:'Pergunta',seen:10,advanced:6}]}]},esc:String,sum:(arr,k)=>arr.reduce((a,r)=>a+Number(r[k]||0),0),decimal:String,moneyBR:v=>'R$ '+v})
 for(const part of ['Criativo A','4 sem avanço','9.7x','R$ 10','R$ 194'])assert.ok(view().includes(part),part)
})
test('Origem validada, pergunta do servidor e abertura sem formulário',async t=>{
 const id='99999999-2222-4333-8444-000000000001',visit='99999999-2222-4333-8444-000000000002',writes=[]
 t.mock.method(globalThis,'fetch',(url,opts={})=>{
 if(opts.method==='POST'){writes.push(JSON.parse(opts.body));return Response.json(true)}
 return Response.json([{id,live:{steps:[{id:'abc',type:'question',title:'Exemplo',options:[]}]}}])
 })
 const post=(host,path,b)=>{
 const origin='https://'+host+'.victordotrafego.com.br'
 return app.fetch(new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(b)}),{SUPABASE_SERVER_KEY:'sb_secret_test'})
 }
 for(const step of ['visit','abc'])assert.equal((await post('quiz','/api/quiz/teste',{id,visit,step,ids:{ad_id:'123456',adset_id:'bad',campaign_id:'12345'}})).status,200)
 assert.equal(writes[0].ad_id,'123456')
 assert.equal(writes[0].adset_id,undefined)
 assert.equal(writes[1].question_label,'Exemplo')
 assert.equal((await post('checkout','/api/quiz-arrival',{qid:id,vid:visit,slug:'demo'})).status,204)
 assert.deepEqual(writes[2],{qid:id,vid:visit,checkout_slug:'demo'})
})
