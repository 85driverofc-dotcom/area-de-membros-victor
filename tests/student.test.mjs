import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/worker.js',import.meta.url),'utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const host='https://area-de-membros-victor.85driverofc.workers.dev';
const uid=crypto.randomUUID(),id=crypto.randomUUID(),lesson=crypto.randomUUID();
const media='courses/'+id+'/'+lesson+'.mp4';
const body={lesson,media,seconds:9,duration:36,done:null};
function call(path,data,headers={}){
 return worker.fetch(new Request(host+'/api/student/'+path,{
   method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,
   headers:{Authorization:'Bearer test',Origin:host,'Content-Type':'application/json',...headers}
 }),{SUPABASE_SERVER_KEY:'sb_secret_test'},{});
}
function mock(t,handle){
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:uid,email_confirmed_at:'2026-01-01'});
  return handle(url,init);
 });
}
test('Requer sessão, origem correta e tempo válido',async t=>{
 mock(t,()=>assert.fail());
 assert.equal((await call('progress',body,{Authorization:''})).status,401);
 assert.equal((await call('progress',body,{Origin:'https://example.org'})).status,403);
 assert.equal((await call('progress',{...body,seconds:40})).status,400);
});
test('Usa a identidade da sessão e respeita a recusa de matrícula',async t=>{
 let allow=true;
 mock(t,(url,init)=>{
   assert.ok(url.endsWith('/rpc/record_lesson_progress'));
   assert.deepEqual(JSON.parse(init.body),{p_uid:uid,p_lesson:lesson,p_media:media,p_seconds:9,p_duration:36,p_done:null});
   return Response.json(allow);
 });
 assert.equal((await call('progress',{...body,uid:crypto.randomUUID()})).status,200);
 allow=false;
 assert.equal((await call('progress',body)).status,403);
});
test('Catálogo separa aluno, curso e versão do vídeo',async t=>{
 let media_key=media;
 mock(t,url=>{
  if(url.endsWith('/rpc/student_catalog'))return Response.json({courses:[{id,modules:[{lessons:[{id:lesson,video_key:media}]}]}]});
  if(url.includes('/student_lesson_progress?')){
   assert.ok(url.includes('user_id=eq.'+uid));
   return Response.json([{lesson_id:lesson,media_key,seconds:9,duration:36}]);
  }
  assert.ok(url.includes('in.('+id+')'));
  return Response.json(url.includes('/products?')?[{id,cover_data:'cover'}]:[{product_id:id,support_email:'test@example.org'}]);
 });
 const read=async()=> (await (await call('catalog')).json()).courses[0];
 const c=await read();
 assert.equal(c.contact.email,'test@example.org');
 assert.equal(c.cover,'cover');
 assert.equal(c.modules[0].lessons[0].progress.seconds,9);
 media_key='previous';
 assert.equal((await read()).modules[0].lessons[0].progress,undefined);
});
test('Arte privada limitada às aulas e módulos liberados',async t=>{
 const key='art/'+id+'/lesson-'+lesson+'.jpg';
 mock(t,()=>Response.json({courses:[{id,modules:[{id,lessons:[{id:lesson}]}]}]}));
 const env={SUPABASE_SERVER_KEY:'sb_secret_test',COURSE_MEDIA:{get:async k=>({body:k})}};
 const get=k=>worker.fetch(new Request(host+'/api/student/file?key='+encodeURIComponent(k),{headers:{Cookie:'victor_student_media=test'}}),env,{});
 assert.equal((await get('art/'+id+'/lesson-'+uid+'.jpg')).status,403);
 assert.equal(await (await get(key)).text(),key);
 assert.equal(await (await get('avatar')).text(),'avatars/'+uid+'.jpg');
});
test('Somente administrador envia capas e a origem é verificada',async t=>{
 let admin=false,saved;
 t.mock.method(globalThis,'fetch',async url=>Response.json(url.includes('admin_users')&&!admin?[]:[{id}]));
 const env={COURSE_MEDIA:{put:async k=>{saved=k}}};
 const put=(origin,kind='banner')=>worker.fetch(new Request(host+'/api/content/art?kind='+kind+'&course='+id+'&item='+id,{method:'PUT',headers:{Origin:origin,Authorization:'Bearer test','Content-Type':'image/jpeg','Content-Length':'10'},body:new Uint8Array([255,216,255,0,0,0,0,0,255,217])}),env,{});
 assert.equal((await put(host)).status,401);
 admin=true;
 assert.equal((await put('https://example.org')).status,403);
 assert.equal((await put(host,'invalid')).status,400);
 assert.equal(saved,undefined);
 assert.equal((await put(host)).status,200);
 assert.equal(saved,'art/'+id+'/banner-'+id+'.jpg');
});
test('Uma conta de teste recebe apenas o contato de suporte comercial',async t=>{
 mock(t,url=>Response.json(url.endsWith('/rpc/student_catalog')?{courses:['01','11'].map(n=>({id:'e1a00000-0000-4000-8000-0000000000'+n,name:'Homologação',modules:[]}))}:[{support_email:'ajuda@example.org'}]));
 const c=await (await call('catalog')).json();
 assert.deepEqual(c.courses,[]);
 assert.equal(c.contact.email,'ajuda@example.org');
});
test('Vídeo aceita intervalo válido e rejeita arquivo de outra matrícula',async t=>{
 mock(t,()=>Response.json({courses:[{id,modules:[{lessons:[{id:lesson,video_key:media,materials:[]}]}]}]}));
 const env={SUPABASE_SERVER_KEY:'sb_secret_test',COURSE_MEDIA:{head:async()=>({size:10}),get:async(k,{range})=>({body:'0123456789'.slice(range.offset,range.offset+range.length)})}};
 const get=(key,range)=>worker.fetch(new Request(host+'/api/student/file?key='+encodeURIComponent(key),{headers:{Cookie:'victor_student_media=test',Range:range}}),env,{});
 const part=await get(media,'bytes=2-5');
 assert.equal(part.status,206);assert.equal(await part.text(),'2345');
 assert.equal((await get(media,'bytes=20-')).status,416);
 assert.equal((await get(media.replace(lesson,uid),'bytes=0-')).status,403);
});
test('Boas-vindas personalizadas escapam os dados do comprador',async()=>{
 const {accessEmailHtml}=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {accessEmailHtml}').toString('base64'));
 const html=accessEmailHtml('https://example.org','Maria <b>','Curso & aula');
 assert.match(html,/Maria &lt;b&gt;/);assert.match(html,/Curso &amp; aula/);
});
test('Domínio de alunos encaminha para o curso e mantém o acesso administrativo separado',async()=>{
 const root='https://alunos.victordotrafego.com.br';
 assert.equal((await worker.fetch(new Request(root+'/'),{},{})).headers.get('Location'),root+'/aluno/');
 assert.equal((await worker.fetch(new Request(root+'/api/content/status'),{},{})).status,404);
 assert.equal((await worker.fetch(new Request(root+'/api/student/catalog'),{},{})).status,401);
});
