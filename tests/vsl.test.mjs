import test from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/meta-test.js'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const js=readFileSync(new URL('../public/quiz.js',import.meta.url),'utf8')
test('VSL soma só intervalos reproduzidos, sem repetir nem contar saltos',()=>{
 const {mergePlayed,stamp}=runInNewContext(js.slice(0,js.indexOf('function attachVsl'))+';({mergePlayed,stamp})')
 const r=[[0,1],[3,5]]
 assert.equal(JSON.stringify(mergePlayed(r,0,2)),'[[0,2],[3,5]]')
 assert.equal(JSON.stringify(mergePlayed(r,1,4)),'[[0,5]]')
 assert.equal(stamp(390),'6:30')
})
test('VSL exige origem autorizada, progresso válido e uma visita reconhecida',async t=>{
 const origin='https://quiz.victordotrafego.com.br'
 const body={qid:crypto.randomUUID(),sid:crypto.randomUUID(),vid:crypto.randomUUID(),total:200,watched:45,visible_cta:false,done:false}
 const call=(params={},source=origin)=>app.fetch(new Request(origin+'/api/quiz-vsl',{method:'POST',headers:{Origin:source,'Content-Type':'application/json'},body:JSON.stringify({...body,...params})}),{SUPABASE_SERVER_KEY:'mock'})
 let called=0
 t.mock.method(globalThis,'fetch',(url,o)=>{
 assert.ok(url.endsWith('/rpc/quiz_vsl_tick'))
 assert.deepEqual(JSON.parse(o.body),body)
 return Response.json(++called===2)
 })
 assert.equal((await call({},'https://example.org')).status,403)
 assert.equal((await call({watched:201})).status,400)
 assert.equal((await call({sid:null})).status,400)
 assert.equal((await call()).status,409)
 assert.equal((await call({ignored:true})).status,204)
})
