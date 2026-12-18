const quiz='https://quiz.victordotrafego.com.br',shop='https://checkout.victordotrafego.com.br'
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const respond=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}})
function cookie(req,name){
 return (req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||''
}
async function db(env,path,body,method='POST'){
 const key=env.SUPABASE_SERVER_KEY
 if(!key)throw Error()
 const headers={apikey:key,'Content-Type':'application/json'}
 if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key
 if(method==='POST'&&!path.startsWith('rpc/'))headers.Prefer='resolution=ignore-duplicates,return=minimal'
 const r=await fetch('https://ffqrlhjwltzjgixtywcr.supabase.co/rest/v1/'+path,{method,headers,body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(6000)})
 if(!r.ok)throw Error()
 return path.startsWith('rpc/')?r.json():null
}
async function matching(req,visitor){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(visitor))
 const data={external_id:[Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')]}
 const ip=req.headers.get('CF-Connecting-IP'),ua=req.headers.get('User-Agent')
 if(ip)data.client_ip_address=ip
 if(ua)data.client_user_agent=ua.slice(0,512)
 for(const key of ['fbp','fbc']){
 const val=cookie(req,'_'+key)
 if(/^fb\.\d\.\d{13}\.[A-Za-z0-9._-]{1,500}$/.test(val))data[key]=val
 }
 return data
}
async function send(env,name,id,url,user,when=Date.now(),custom){
 const data=[{event_name:name,event_id:id,event_time:Math.floor(when/1000),event_source_url:url,action_source:'website',user_data:user,custom_data:custom}]
 const r=await fetch('https://graph.facebook.com/v25.0/1521583295837361/events',{method:'POST',headers:{Authorization:'Bearer '+env.META_CAPI_TOKEN.trim(),'Content-Type':'application/json'},body:JSON.stringify({data}),redirect:'manual',signal:AbortSignal.timeout(8000)})
 if(!r.ok||(await r.json()).events_received!==1)throw Error()
}
export async function drain(env,target=null){
 if(!env.META_CAPI_TOKEN)return
 const rows=await db(env,'rpc/meta_claim_sales',{target})
 await Promise.all(rows.map(async sale=>{
 await send(env,'Purchase','purchase-'+sale.order_id,sale.source_url,sale.matching,Date.parse(sale.paid_at),{currency:'BRL',value:sale.amount_cents/100})
 await db(env,'meta_purchase_delivery?order_id=eq.'+sale.order_id,{sent_at:new Date().toISOString(),matching:{}},'PATCH')
 }))
}
async function remember(req,res,env,visitor){
 const order=await res.json()
 if(!uuid.test(order.id)||!['pending','paid'].includes(order.status))return
 await db(env,'meta_purchase_delivery?on_conflict=order_id',{order_id:order.id,visitor,source_url:shop+'/checkout/'+(cookie(req,'vt_checkout').match(/^[a-z0-9-]{1,100}$/)?.[0]||''),matching:await matching(req,visitor)})
 if(order.status==='paid')await drain(env,order.id)
}
const limited=new Map()
async function receive(req,env,url,visitor){
 if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')!=='application/json'||!uuid.test(visitor)||!(Number(req.headers.get('Content-Length'))<=1200))return respond(403)
 const key=req.headers.get('CF-Connecting-IP')||'unknown',minute=Math.floor(Date.now()/60000)
 if(limited.size>5000)limited.clear()
 const entry=limited.get(key)?.minute===minute?limited.get(key):{minute,n:0}
 limited.set(key,entry)
 if(++entry.n>120)return respond(429)
 const raw=await req.text()
 if(raw.length>1200)return respond(413)
 let event
 try{event=JSON.parse(raw)}catch{return respond(400)}
 if(event?.name==='revoke'){
 await db(env,'meta_purchase_delivery?visitor=eq.'+visitor+'&sent_at=is.null',undefined,'DELETE')
 return respond(204)
 }
 const {name,id,path}=event||{}
 if(cookie(req,'vt_ads')!=='yes'||typeof path!=='string'||typeof id!=='string'||!uuid.test(id))return respond(403)
 const checkout=url.origin===shop&&/^\/checkout\/[a-z0-9-]{1,100}\/?$/.test(path)
 const isQuiz=(url.origin===quiz?/^\/[a-z0-9-]{3,80}\/?$/:/^\/quiz\/[a-z0-9-]{3,80}\/?$/).test(path)
 if(!(checkout?['PageView','InitiateCheckout','AddPaymentInfo']:isQuiz?['PageView','QuizStart','Lead','QuizComplete','ViewContent']:[]).includes(name))return respond(400)
 const at=event.at??Date.now()
 if(!Number.isSafeInteger(at)||at<Date.now()-86400000)return respond(400)
 await send(env,name,id,url.origin+path,await matching(req,visitor),Math.min(at,Date.now()))
 return respond(204)
}
export async function funnel(req,env,ctx,app){
 const url=new URL(req.url),path=url.pathname
 if(![quiz,shop].includes(url.origin))return app.fetch(req,env,ctx)
 const visitor=cookie(req,'vt_vid')
 if(path==='/api/quiz-arrival'&&url.origin===shop){
 if(req.method!=='POST'||req.headers.get('Origin')!==shop||req.headers.get('Content-Type')!=='application/json'||Number(req.headers.get('Content-Length'))>512)return respond(403)
 try{
 const raw=await req.text()
 if(raw.length>512)return respond(413)
 const {qid,vid,slug}=JSON.parse(raw)
 if(!uuid.test(qid)||!uuid.test(vid)||!(/^[a-z0-9-]{1,100}$/).test(slug||''))return respond(400)
 const key='arrival:'+(req.headers.get('CF-Connecting-IP')||'local'),minute=Math.floor(Date.now()/60000)
 if(limited.size>5000)limited.clear()
 const rate=limited.get(key)?.minute===minute?limited.get(key):{minute,n:0}
 limited.set(key,rate)
 if(++rate.n>120)return respond(429)
 await db(env,'rpc/quiz_checkout_open',{qid,vid,checkout_slug:slug})
 return respond(204)
 }catch{return respond(503)}
 }
 if(path==='/api/funnel'){
 try{return await receive(req,env,url,visitor)}catch{return respond(502)}
 }
 if(path==='/vt-track.js'&&req.method==='GET')return env.ASSETS.fetch(req)
 if(url.origin===quiz&&path==='/vt-pixel'&&req.method==='GET'){
 const res=await env.ASSETS.fetch(req)
 const headers=new Headers(res.headers)
 headers.set('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline' https://connect.facebook.net; img-src https://www.facebook.com https://*.facebook.com; connect-src https://*.facebook.com https://connect.facebook.net; frame-ancestors "+quiz+" "+shop+"; base-uri 'none'")
 headers.set('Referrer-Policy','no-referrer')
 return new Response(res.body,{status:res.status,headers})
 }
 if(req.method==='POST'&&url.origin===shop&&['/api/checkout/order','/api/checkout/card-order'].includes(path)&&uuid.test(visitor)&&cookie(req,'vt_ads')==='yes'&&env.META_CAPI_TOKEN)
 env={...env,deliveryContext:{visitor,matching:await matching(req,visitor)}}
 const res=await app.fetch(req,env,ctx)
 if(!res.ok)return res
 if(req.method==='POST'&&url.origin===shop&&/^\/api\/checkout\/(order|card-order|status)$/.test(path)&&uuid.test(visitor)&&cookie(req,'vt_ads')==='yes'&&env.META_CAPI_TOKEN){
 try{ctx.waitUntil(remember(req,res.clone(),env,visitor).catch(()=>console.warn('Meta purchase delivery pending')))}catch{}
 }
 if(req.method!=='GET'||!res.headers.get('Content-Type')?.includes('text/html')||url.searchParams.has('preview')||url.searchParams.has('cardtest'))return res
 const checkout=url.origin===shop&&path.startsWith('/checkout/')
 if(!checkout&&url.origin!==quiz&&!path.startsWith('/quiz/'))return res
 const headers=new Headers(res.headers),nonce=crypto.randomUUID().replaceAll('-','')
 let policy=headers.get('Content-Security-Policy')
 if(!policy)return res
 if(checkout)policy=policy.replace('script-src ',"script-src 'nonce-"+nonce+"' ")
 headers.set('Content-Security-Policy',policy+'; frame-src '+quiz+'/vt-pixel')
 const page=new Response(res.body,{headers,status:res.status})
 if(!checkout)return page
 return new HTMLRewriter().on('body',{element(el){el.append('<script nonce="'+nonce+'" src="/vt-track.js"></script>',{html:true})}}).transform(page)
}
