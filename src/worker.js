
const BASE='https://ffqrlhjwltzjgixtywcr.supabase.co', KEY='sb_publishable_hXN8NYjSggNt8KzBhUGCJw_38mbgrKU';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const objectKey=/^courses\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(mp4|pdf)$/;
const CHUNK=8*1024*1024;
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const cookie=(value,maxAge)=>'victor_media='+value+'; Path=/api/content/file; Max-Age='+maxAge+'; HttpOnly; Secure; SameSite=Strict';
async function admin(token){if(!token||token.length>8192)return false;let r=await fetch(BASE+'/rest/v1/admin_users?select=user_id&limit=1',{headers:{apikey:KEY,Authorization:'Bearer '+token}});return r.ok&&(await r.json()).length===1}
async function query(token,path){let r=await fetch(BASE+'/rest/v1/'+path,{headers:{apikey:KEY,Authorization:'Bearer '+token}});if(!r.ok)throw Error('Database unavailable');return r.json()}
export default {async fetch(req,env){let url=new URL(req.url),path=url.pathname;if(!path.startsWith('/api/content/'))return env.ASSETS.fetch(req);let op=path.slice(13),method=req.method;
try{
if(op==='preview-clear'&&method==='POST')return json({ok:true},200,{'Set-Cookie':cookie('',0)});
let token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
if(op==='file'&&method==='GET'&&!token)token=req.headers.get('Cookie')?.match(/(?:^|;\s*)victor_media=([^;]+)/)?.[1];
if(!await admin(token))return json({error:'Acesso administrativo necessário.'},401);
if(!env.COURSE_MEDIA)return json({error:'Armazenamento ainda não conectado.'},503);
if(op==='status'&&method==='GET'){await env.COURSE_MEDIA.list({limit:1});return json({ok:true})}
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
let enc=encodeURIComponent(key);let [l,m]=await Promise.all([query(token,'course_lessons?select=id&video_key=eq.'+enc+'&limit=1'),query(token,'lesson_materials?select=id&object_key=eq.'+enc+'&limit=1')]);if(l.length||m.length)return json({error:'Arquivo ainda vinculado.'},409);await env.COURSE_MEDIA.delete(key);return json({ok:true})}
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
