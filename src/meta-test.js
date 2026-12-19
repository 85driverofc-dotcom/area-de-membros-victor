import {usdQuote} from './exchange.js'
import {videoUpload} from './video.js'
import {tick} from './vsl.js'
import {funnel,drain} from './funnel.js'
import app from './worker.js'
import {adminPushApi,drainAdminPush} from './admin-push.js'
const origin='https://admin.victordotrafego.com.br'
const pixel='1521583295837361'
const reply=(message,status=200)=>Response.json({message},{status,headers:{'Cache-Control':'no-store'}})
async function diagnose(req,env){
 const auth=req.headers.get('Authorization')
 if(req.method!=='POST'||req.headers.get('Origin')!==origin||!/^Bearer [^\s]{1,8192}$/.test(auth||''))return reply('Entre como administrador.',403)
 const admin=await fetch('https://ffqrlhjwltzjgixtywcr.supabase.co/rest/v1/admin_users?select=user_id&limit=1',{redirect:'manual',headers:{Authorization:auth,apikey:'sb_publishable_hXN8NYjSggNt8KzBhUGCJw_38mbgrKU'},signal:AbortSignal.timeout(6000)})
 if(!admin.ok||(await admin.json()).length!==1)return reply('Sessão administrativa necessária.',403)
 const code=req.headers.get('X-Meta-Test')
 if(!/^TEST[0-9]{3,16}$/.test(code||''))return reply('Confira o código de teste.',400)
 const secret=env.META_CAPI_TOKEN?.trim()
 if(!secret||/\s/.test(secret))return reply('Confira META_CAPI_TOKEN no Worker de produção.',503)
 const id=crypto.randomUUID()
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id))
 const external_id=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')
 const event={event_name:'VictorAdminTest',event_id:id,event_time:Math.floor(Date.now()/1000),action_source:'website',event_source_url:origin+'/',user_data:{external_id:[external_id]}}
 const r=await fetch('https://graph.facebook.com/v25.0/'+pixel+'/events',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({data:[event],test_event_code:code})})
 const result=await r.json()
 if(r.ok&&result.events_received===1)return reply('A Meta recebeu 1 evento VictorAdminTest. Confira Eventos de teste no conjunto CURSO.')
 const n=result.error?.code
 return reply(n===190?'Token recusado. Confira a credencial da API de Conversões.':'A Meta não confirmou o evento. Confira o acesso ao conjunto CURSO. Código '+(Number.isInteger(n)?n:r.status),502)
}
export default {...app,scheduled(event,env,ctx){app.scheduled(event,env,ctx);if(env.SUPABASE_SERVER_KEY)ctx.waitUntil(drainAdminPush(env).catch(()=>console.warn('Admin push retry pending')));if(env.META_CAPI_TOKEN)ctx.waitUntil(drain(env).catch(()=>console.warn('Meta delivery retry pending')))},async fetch(req,env,ctx){
 const url=new URL(req.url)
 if(url.pathname==='/api/admin-push')return url.origin===origin?adminPushApi(req,env):reply('Not found',404)
 if(url.origin===origin&&url.pathname==='/api/usd'&&req.method==='GET')return usdQuote()
 if(url.pathname.startsWith('/api/content/video/'))return videoUpload(req,env,url)
 if(url.pathname==='/api/quiz-vsl')return tick(req,env,url)
 if(url.origin===origin&&url.pathname==='/api/meta-test'){
 try{return await diagnose(req,env)}catch{return reply('Não foi possível confirmar o teste. Verifique Eventos de teste antes de repetir.',503)}
 }
 const res=await funnel(req,env,ctx,app)
 // Keep Web Push entirely separate from the payment response and its retries.
 if(ctx&&env.SUPABASE_SERVER_KEY&&res.ok&&req.method==='POST'&&/^\/api\/(?:asaas\/production-webhook|checkout\/(?:order|card-order|status))$/.test(url.pathname)){
  ctx.waitUntil((async()=>{const result=await res.clone().json();if(result.status==='paid'||result.result==='applied')await drainAdminPush(env,result.id||null)})().catch(()=>console.warn('Admin push retry pending')))
 }
 return res
}}
