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
test('Eventos usam a alternativa da versão B e contato exige autorização',async t=>{
 const id=crypto.randomUUID(),visit=crypto.randomUUID(),step=crypto.randomUUID(),edition=crypto.randomUUID()
 const live={edition,steps:[],alt:{steps:[{id:step,type:'question',options:[{text:'Comércio'}]},{blocks:[{kind:'lead'}]}]}}
 const writes=[]
 t.mock.method(globalThis,'fetch',(url,opts)=>{if(opts.method==='POST'){writes.push(JSON.parse(opts.body));return new Response(null,{status:201})}return Response.json([{id,live}])})
 const post=data=>app.fetch(new Request(host+'/api/quiz/teste',{method:'POST',headers:{Origin:host,'Content-Type':'application/json'},body:JSON.stringify({id,visit,edition,variant:'B',...data})}),{SUPABASE_SERVER_KEY:'sb_secret_test'})
 assert.equal((await post({step,edition:'antiga'})).status,409)
 assert.equal((await post({step:'next-'+step,answers:[0,99],ms:500})).status,200)
 assert.deepEqual(writes[0].answers,['Comércio'])
 assert.equal(writes[0].variant,'B')
 const lead={step:'lead',name:'Teste',phone:'',email:'teste@example.org'}
 assert.equal((await post(lead)).status,404)
 assert.equal(writes.length,1)
 assert.equal((await post({...lead,consent:true})).status,200)
 assert.match(writes[1].consent,/Autorizo/)
})
test('Visitantes não enviam mídia nem consultam contatos',async()=>{
 for(const path of ['/quiz-media','/api/quizzes']){
 const req=new Request(admin+path,{method:'POST',headers:{Origin:admin,'Content-Type':'application/json'},body:'{"op":"contacts"}'})
 assert.equal((await app.fetch(req,{})).status,403)
 }
})
test('Domínio de quizzes isolado do admin e checkout, com compatibilidade de links antigos',async t=>{
 const quiz='https://quiz.victordotrafego.com.br'
 const get=url=>app.fetch(new Request(url),{SUPABASE_SERVER_KEY:'sb_secret_test'})
 for(const url of [quiz+'/meu-quiz/?utm_source=meta',host+'/quiz/meu-quiz']){
 const res=await get(url)
 assert.equal(res.status,200)
 assert.match(await res.text(),/quizRoot/)
 }
 for(const path of ['/','/api/quizzes','/checkout/trafego-descomplicado','/api/meta-ads','/aluno/index.html','/index.html'])assert.equal((await get(quiz+path)).status,404)
 t.mock.method(globalThis,'fetch',()=>Response.json([{id:'test',live:{title:'Quiz'}}]))
 assert.equal((await (await get(quiz+'/api/quiz/meu-quiz')).json()).quiz.title,'Quiz')
})
