const max=5*1024**3,chunk=8*1024**2
const base='https://ffqrlhjwltzjgixtywcr.supabase.co/rest/v1/'
const apiKey='sb_publishable_hXN8NYjSggNt8KzBhUGCJw_38mbgrKU'
const bytes=s=>new TextEncoder().encode(s)
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
const fail=(status,error)=>reply({error},status)
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
async function allowed(auth,path){
 const r=await fetch(base+path,{headers:{Authorization:auth,apikey:apiKey},redirect:'manual',signal:AbortSignal.timeout(12000)})
 if(r.status>=500||r.status===429)throw Error()
 return r.ok&&(await r.json()).length===1
}
export async function videoUpload(req,env,url){
 const origin='https://admin.victordotrafego.com.br',auth=req.headers.get('Authorization')
 if(url.origin!==origin||req.headers.get('Origin')!==origin||!/^Bearer [^\s]{1,8192}$/.test(auth||''))return fail(403,'Acesso restrito.')
 const op=url.pathname.split('/').pop(),bucket=env.COURSE_MEDIA
 if(!['init','part','finish','cancel'].includes(op)||req.method!==(op==='part'?'PUT':'POST'))return fail(405,'Operação inválida.')
 if(!bucket||!env.SUPABASE_SERVER_KEY)return fail(503,'Armazenamento indisponível.')
 if(op!=='part'&&(+req.headers.get('Content-Length')>120000||req.headers.get('Content-Type')!=='application/json'))return fail(400,'Dados inválidos.')
 try{
 if(!await allowed(auth,'admin_users?select=user_id&limit=1'))return fail(401,'Entre novamente e selecione o mesmo arquivo para retomar.')
 const secret=await crypto.subtle.importKey('raw',bytes(env.SUPABASE_SERVER_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
 const payload=t=>bytes(JSON.stringify(['video-v1',t.key,t.size,t.uploadId,t.until]))
 const data=op==='part'?{}:await req.json()
 if(op==='init'){
 const {scope,productId,ext,size}=data
 if(!['quiz','lesson'].includes(scope)||!Number.isSafeInteger(size)||size<1||size>max||!(ext==='mp4'||scope==='quiz'&&ext==='webm'))return fail(400,'Confira o formato e o limite de 5 GB.')
 if(scope==='lesson'&&(!uuid.test(productId)||!await allowed(auth,'products?select=id&id=eq.'+productId)))return fail(404,'Produto não encontrado.')
 const prefix=scope==='quiz'?'quiz-media/':'courses/'+productId+'/'
 let key=prefix+crypto.randomUUID()+'.'+ext
 if(data.parentKey!=null){
 const parent=data.parentKey
 if(typeof parent!=='string'||!parent.startsWith(prefix)||!parent.endsWith('.'+ext)||!uuid.test(parent.slice(prefix.length,-ext.length-1)))return fail(400,'Use o mesmo formato do vídeo original.')
 const original=await bucket.head(parent)
 if(!original||size>=original.size)return fail(400,'Selecione uma versão menor do vídeo original.')
 key='mobile/'+parent
 if(await bucket.head(key))return fail(409,'Versão leve já enviada. Substitua o original para enviar outra.')
 }
 const upload=await bucket.createMultipartUpload(key,{httpMetadata:{contentType:'video/'+ext},customMetadata:{expectedSize:String(size)}})
 const ticket={key,size,uploadId:upload.uploadId,until:Date.now()+6*86400000}
 ticket.signature=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',secret,payload(ticket)))))
 return reply({ticket,chunk})
 }
 const t=JSON.parse(req.headers.get('X-Video-Session')||'null')
 if(!t||!await crypto.subtle.verify('HMAC',secret,Uint8Array.from(atob(t.signature),c=>c.charCodeAt(0)),payload(t)))return fail(403,'Sessão de upload inválida.')
 if(t.until<Date.now())return fail(410,'Envio expirado. Selecione o vídeo novamente.')
 const upload=bucket.resumeMultipartUpload(t.key,t.uploadId),count=Math.ceil(t.size/chunk)
 if(op==='cancel'){await upload.abort();return reply({ok:true})}
 if(op==='part'){
 const n=Number(req.headers.get('X-Part')),length=Number(req.headers.get('Content-Length'))
 if(!Number.isInteger(n)||n<1||n>count||length!==Math.min(chunk,t.size-(n-1)*chunk)||!req.body)return fail(400,'Tamanho de parte inválido.')
 return reply(await upload.uploadPart(n,req.body))
 }
 const parts=data.parts
 if(!Array.isArray(parts)||parts.length!==count||parts.some((p,i)=>p.partNumber!==i+1||!p.etag||typeof p.etag!=='string'||p.etag.length>200))return fail(400,'Partes incompletas.')
 // A resposta anterior pode ter se perdido depois da conclusão no R2.
 const file=await bucket.head(t.key)||await upload.complete(parts)
 if(file.size!==t.size||file.customMetadata?.expectedSize!==String(t.size))return fail(409,'Tamanho final incorreto.')
 return reply({key:t.key,size:file.size})
 }catch(e){
 if(e instanceof SyntaxError||e.name==='InvalidCharacterError')return fail(400,'Dados de envio inválidos.')
 if(e.code===10024||/NoSuchUpload|multipart upload does not exist/i.test(e.message))return fail(410,'Envio expirado. Selecione novamente.')
 return fail(503,'Não foi possível confirmar o envio.')
 }
}
