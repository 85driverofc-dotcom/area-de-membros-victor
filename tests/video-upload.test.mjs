import test from 'node:test'
import assert from 'node:assert/strict'
import {videoUpload} from '../src/video.js'
import {uploadVideo} from '../public/video-upload.js'
const origin='https://admin.victordotrafego.com.br',productId=crypto.randomUUID(),M=1024**2,limit=5*1024*M
function setup(t){
 const parts=[],files=new Map()
 let init=0,metadata
 const upload={uploadId:'id-123',async uploadPart(partNumber,body){parts.push(partNumber);await new Response(body).arrayBuffer();return {partNumber,etag:'part'+partNumber}},async complete(arr){assert.equal(arr.length,Math.ceil(+metadata.expectedSize/(8*M)));return {size:+metadata.expectedSize,customMetadata:metadata}}}
 const env={SUPABASE_SERVER_KEY:'local',COURSE_MEDIA:{createMultipartUpload(key,opts){init++;metadata=opts.customMetadata;return upload},resumeMultipartUpload(){return upload},head:key=>files.get(key)}}
 let stop=false
 t.mock.method(globalThis,'fetch',async (path,opts)=>{
 if(path.startsWith('https://'))return Response.json([{}])
 if(stop&&opts.headers['X-Part']==='2')return Response.json({error:'sessão'},{status:401})
 const url=new URL(path,origin),req=new Request(url,{...opts,headers:{Origin:origin,'Content-Length':opts.body.size??opts.body.length,...opts.headers}})
 return videoUpload(req,env,url)
 })
 return {parts,env,count:()=>init,interrupt:x=>stop=x}
}
test('5 GB nos dois destinos, limite excedido e sessão alterada',async t=>{
 const {env}=setup(t)
 const url=new URL('/api/content/video/init',origin)
 const call=(params,extra={})=>videoUpload(new Request(url,{method:'POST',headers:{Origin:origin,Authorization:'Bearer mock','Content-Type':'application/json',...extra},body:JSON.stringify(params)}),env,url)
 for(const scope of ['lesson','quiz']){
 const input={scope,productId,ext:'mp4',size:limit}
 assert.equal((await call({...input,size:limit+1})).status,400)
 assert.equal((await call(input,{Origin:'https://example.com'})).status,403)
 const {ticket,chunk}=await (await call(input)).json()
 assert.equal(limit/chunk,640)
 assert.ok(ticket.key.startsWith(scope==='quiz'?'quiz-media/':'courses/'+productId+'/'))
 const finish=new URL('/api/content/video/finish',origin)
 const done=(ticket,n)=>videoUpload(new Request(finish,{method:'POST',headers:{Origin:origin,Authorization:'Bearer mock','Content-Type':'application/json','X-Video-Session':JSON.stringify(ticket)},body:JSON.stringify({parts:Array.from({length:n},(_,i)=>({partNumber:i+1,etag:'e'}))})}),env,finish)
 assert.equal((await done({...ticket,key:'wrong'},640)).status,403)
 assert.equal((await done(ticket,639)).status,400)
 assert.equal((await done(ticket,640)).status,200)
 }
})
test('Retoma sem reenviar a primeira parte e conclui apenas uma vez',async t=>{
 const {parts,count,interrupt}=setup(t)
 const memory=new Map()
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(k,v)=>memory.set(k,v),getItem:k=>memory.get(k),removeItem:k=>memory.delete(k)}})
 t.after(()=>delete globalThis.localStorage)
 const file=new File([new Uint8Array(17*M)],'v.webm')
 const log=[],run=()=>uploadVideo(file,{scope:'quiz',target:'quiz',token:()=>'mock',progress:p=>log.push(p)})
 interrupt(true);await assert.rejects(run(),/sessão/)
 assert.deepEqual(parts,[1]);interrupt(false)
 assert.match(await run(),/^quiz-media\/.+\.webm$/)
 assert.deepEqual(parts,[1,2,3]);assert.equal(count(),1);assert.equal(log.at(-1),100);assert.equal(memory.size,0)
})
