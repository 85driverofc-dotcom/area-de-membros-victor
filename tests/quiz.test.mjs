import test from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/worker.js'
const host='https://checkout.victordotrafego.com.br',admin='https://admin.victordotrafego.com.br'
test('Quizzes privados e públicos não compartilham permissões',async t=>{
 const call=(base,path)=>app.fetch(new Request(base+path),{SUPABASE_SERVER_KEY:'sb_secret_test'})
 assert.equal((await call(admin,'/api/quizzes')).status,403)
 assert.equal((await call(host,'/api/quizzes')).status,404)
 assert.equal((await call(admin,'/api/quiz/exemplo')).status,404)
 t.mock.method(globalThis,'fetch',url=>{
 assert.match(url,/select=id,live&live=not.is.null&slug=eq.exemplo$/)
 return Response.json([])
 })
 assert.equal((await call(host,'/api/quiz/exemplo')).status,404)
})
test('O editor bloqueia ciclos e não publica um quiz sem oferta',async t=>{
 t.mock.method(globalThis,'fetch',()=>Response.json([{}]))
 const s={type:'question',id:crypto.randomUUID(),name:'Início',title:'Teste',body:'',cta:'Ok',options:[]}
 const draft={title:'Teste',brand:'Victor',color:'#123456',icon:'',steps:[s]}
 const publish=()=>app.fetch(new Request(admin+'/api/quizzes',{method:'POST',headers:{Authorization:'Bearer test',Origin:admin,'Content-Type':'application/json'},body:JSON.stringify({draft,slug:'teste',op:'publish'})}),{})
 assert.equal((await publish()).status,400)
 s.options=[{text:'A',icon:'',next:s.id},{text:'B',icon:'',next:''}]
 draft.steps.push({...s,type:'offer',id:crypto.randomUUID(),options:[]})
 assert.equal((await publish()).status,400)
})
