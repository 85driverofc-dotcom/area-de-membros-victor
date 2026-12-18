const rates=new Map()
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
export async function tick(req,env,url){
 const reply=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}})
 if(!['https://quiz.victordotrafego.com.br','https://checkout.victordotrafego.com.br'].includes(url.origin)||req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')!=='application/json')return reply(403)
 const ip=req.headers.get('CF-Connecting-IP')||'local',minute=Math.floor(Date.now()/60000)
 if(rates.size>8000)rates.clear()
 const limit=rates.get(ip)?.minute===minute?rates.get(ip):{minute,count:0}
 rates.set(ip,limit)
 if(++limit.count>600)return reply(429)
 if(+req.headers.get('Content-Length')>600)return reply(413)
 const body=await req.text()
 if(body.length>600)return reply(413)
 let data
 try{data=JSON.parse(body)}catch{return reply(400)}
 const {qid,vid,sid,watched,total,visible_cta,done}=data||{}
 if(![qid,vid,sid].every(v=>typeof v==='string'&&uuid.test(v))||!Number.isInteger(total)||total<1||total>86400||!Number.isInteger(watched)||watched<0||watched>total||typeof visible_cta!=='boolean'||typeof done!=='boolean')return reply(400)
 try{
 const key=env.SUPABASE_SERVER_KEY,headers={apikey:key,'Content-Type':'application/json'}
 if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key
 const r=await fetch('https://ffqrlhjwltzjgixtywcr.supabase.co/rest/v1/rpc/quiz_vsl_tick',{method:'POST',headers,body:JSON.stringify({qid,vid,sid,watched,total,visible_cta,done}),redirect:'manual'})
 return reply(!r.ok?503:await r.json()?204:409)
 }catch{return reply(503)}
}
