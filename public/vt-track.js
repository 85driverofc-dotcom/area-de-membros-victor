;(()=>{
 const quiz='https://quiz.victordotrafego.com.br',shop='https://checkout.victordotrafego.com.br'
 const checkout=location.origin===shop&&location.pathname.startsWith('/checkout/')
 const url=new URL(location.href)
 if(![quiz,shop].includes(location.origin)||url.searchParams.has('preview')||url.searchParams.has('cardtest')||window.vtFunnel)return
 const get=k=>document.cookie.split('; ').find(s=>s.startsWith(k+'='))?.slice(k.length+1)||''
 const put=(k,v,days=30)=>{document.cookie=k+'='+v+'; Path=/; Domain=victordotrafego.com.br; Secure; SameSite=Lax; Max-Age='+days*86400}
 const uuid=()=>crypto.randomUUID()
 let frame,ready=false,queue=[],active=false,visited=false
 const once=new Set()
 function post(event){
 return fetch('/api/funnel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(event),keepalive:true}).catch(()=>null)
 }
 // Uma chave por evento evita que abas sobrescrevam a fila umas das outras.
 const prefix='vt-retry-',inflight=new Set()
 function pending(){
 try{return Object.keys(localStorage).filter(k=>k.startsWith(prefix)).sort()}catch{return []}
 }
 function drop(k){try{localStorage.removeItem(k)}catch{}}
 async function deliver(row){
 const {event,visitor}=row,k=prefix+event.at+'-'+event.id
 if(!active||get('vt_ads')!=='yes'||visitor!==get('vt_vid')||Date.now()-event.at>=86400000)return drop(k)
 if(inflight.has(k))return
 inflight.add(k)
 try{localStorage.setItem(k,JSON.stringify(row));pending().slice(0,-40).forEach(drop)}catch{}
 const r=await post(event)
 inflight.delete(k)
 if(r&&(r.ok||r.status<500&&![408,429].includes(r.status)))return drop(k)
 if(row.attempt<6&&active){
 row.attempt++
 setTimeout(()=>{try{if(!localStorage.getItem(k))return}catch{}deliver(row)},Math.min(60000,1500*2**row.attempt))
 }
 }
 function retry(){
 if(!active)return
 for(const k of pending())try{
 const row=JSON.parse(localStorage.getItem(k))
 if(!row?.event?.id||row.event.name==='Purchase')drop(k)
 else deliver({...row,attempt:0})
 }catch{drop(k)}
 }
 window.addEventListener('online',retry)
 function pixel(data){
 if(ready)frame.contentWindow.postMessage(data,quiz)
 else queue.push(data)
 }
 window.addEventListener('message',e=>{
 if(!frame||e.source!==frame.contentWindow||e.origin!==quiz||e.data!=='vt-ready'||get('vt_ads')!=='yes')return
 ready=true;queue.splice(0).forEach(pixel)
 })
 function emit(name,key=name,value){
 if(!active||get('vt_ads')!=='yes'||once.has(key))return
 if(name.startsWith('Quiz')||['Lead','ViewContent'].includes(name))try{if(sessionStorage.getItem('vt-'+key))return;sessionStorage.setItem('vt-'+key,'1')}catch{}
 once.add(key)
 const id=name==='Purchase'?'purchase-'+key:uuid()
 if(name!=='Purchase')deliver({event:{name,id,path:location.pathname,at:Date.now()},visitor:get("vt_vid"),attempt:0})
 pixel({name,id,value})
 }
 const keys=['campaign_id','adset_id','ad_id','utm_source','utm_campaign','utm_medium','utm_content','utm_term','quiz_id','visit_id']
 function attribution(){
 const p=url.searchParams,hadQuiz=p.has("quiz_id")
 const fresh=['ad_id','campaign_id','utm_source','utm_campaign','fbclid'].some(k=>p.has(k))
 if(!fresh){
 try{
 const saved=JSON.parse(decodeURIComponent(get('vt_source')||'%7B%7D'))
 for(const k of keys)if(saved[k]&&!p.has(k)&&(checkout&&!hadQuiz||!['quiz_id','visit_id'].includes(k)))p.set(k,saved[k])
 if(checkout)history.replaceState(history.state,'',url)
 }catch{}
 }
 const fb=p.get('fbclid')
 if(fb&&/^[\w.-]{1,500}$/.test(fb)&&!get('_fbc').endsWith('.'+fb))put('_fbc','fb.1.'+Date.now()+'.'+fb)
 if(fresh||checkout&&hadQuiz){
 const saved={}
 for(const k of keys)if(p.has(k)&&p.get(k).length<=100)saved[k]=p.get(k)
 const raw=encodeURIComponent(JSON.stringify(saved))
 if(raw.length<3600)put('vt_source',raw)
 }
 }
 function activate(){
 if(active||get('vt_ads')!=='yes')return
 if(!get('vt_vid'))put('vt_vid',uuid())
 if(!get('_fbp'))put('_fbp','fb.1.'+Date.now()+'.'+crypto.getRandomValues(new Uint32Array(1))[0])
 attribution()
 active=true;retry()
 frame=document.createElement('iframe');frame.hidden=true;frame.title='Medição de anúncios';frame.referrerPolicy='no-referrer';frame.src=quiz+'/vt-pixel';document.body.append(frame)
 emit('PageView')
 if(checkout){put('vt_checkout',location.pathname.split('/')[2],1);emit('InitiateCheckout')}
 }
 const footer=document.getElementById('quizPrivacy')
 const box=document.createElement('div')
 box.style.cssText='position:fixed;left:12px;bottom:14px;z-index:9999;max-width:calc(100vw - 24px);font:14px/1.45 system-ui;color:#17233b'
 function preferences(open){
 box.style.bottom=open?"14px":"auto";box.style.top=open?"auto":"4px"
 box.innerHTML=open?'<section style="background:white;box-shadow:0 6px 40px #00153444;border:1px solid #ccd6e7;border-radius:16px;padding:16px;max-width:380px"><b>Medição de anúncios</b><p style="font:14px/1.45 system-ui;color:#334865;margin:8px 0">Podemos guardar a origem da visita por 30 dias e compartilhar com a Meta identificadores, IP, navegador, etapas e valor pago para medir anúncios? A escolha é opcional e pode ser alterada em Privacidade.</p><div style="display:flex;gap:10px"><button type="button" data-choice="no">Recusar</button><button type="button" data-choice="yes">Aceitar</button></div></section>':'<button type="button">Privacidade</button>'
 for(const b of box.querySelectorAll('button'))b.style.cssText='cursor:pointer;min-height:30px;width:auto;border:1px solid #a1b3cc;border-radius:9px;background:white;color:#193762;flex:1;padding:'+(open?'10px':'4px 7px')+';font:600 '+(open?'14':'11')+'px system-ui'
 if(footer){
 if(!open&&get("vt_ads")!=="yes"){box.remove();return}
 box.style.cssText='font:12px/1.5 system-ui;color:inherit;text-align:center'
 if(!open){
 box.innerHTML='<button type="button" aria-expanded="false" aria-label="Privacidade e preferências de anúncios" style="font:inherit;min-height:32px;padding:0 3px;background:none;border:0;color:inherit;cursor:pointer;text-decoration:underline;text-underline-offset:2px">Privacidade</button>'
 }else{
 const panel=box.querySelector('section')
 panel.style.cssText='text-align:left;padding:12px 4px;font:14px/1.5 system-ui;color:inherit'
 panel.querySelector('p').style.color='inherit'
 panel.insertAdjacentHTML('afterbegin','<button type="button" data-close style="float:right;padding:4px 8px;background:none;color:inherit;border:0;text-decoration:underline;cursor:pointer">Fechar</button>')
 for(const b of panel.querySelectorAll('[data-choice]'))b.style.cssText='flex:1;background:transparent;border:1px solid currentColor;color:inherit;border-radius:10px;min-height:44px;font:600 14px system-ui;cursor:pointer'
 panel.querySelector('[data-close]').focus({preventScroll:true})
 panel.scrollIntoView({block:'nearest'})
 }

 }
 }
 box.onclick=e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.hasAttribute("data-close")){preferences(false);box.querySelector('button').focus();return}
 const choice=b.dataset.choice
 if(!choice)return preferences(true)
 choose(choice)
 }
 function choose(choice){
 put('vt_ads',choice)
 if(choice==='yes')activate()
 else{
 active=false;pending().forEach(drop);frame?.remove();frame=null;ready=false;queue=[]
 if(get('vt_vid'))post({name:'revoke'})
 for(const k of ['vt_checkout','vt_vid','vt_source','_fbp','_fbc'])put(k,'',0)
 }
 if(!checkout)preferences(false)
 }
 function checkoutConsent(){
 const bar=document.getElementById('buyBar'),form=document.getElementById('form'),payment=document.getElementById('payment')
 if(!bar||!form)return
 const panel=document.createElement('div')
 panel.style.cssText='font:13px/1.45 system-ui;color:#46576e;margin:10px 0'
 panel.innerHTML='<label class="check"><input type="checkbox" autocomplete="off" style="width:17px;height:17px;flex:none"><span style="font:13px/1.45 system-ui;color:#46576e">Autorizo compartilhar dados da visita e da compra com a Meta para medir e melhorar os anúncios (opcional).</span></label><details style="margin-left:27px"><summary style="cursor:pointer;text-decoration:underline;padding:4px 0">Saiba mais</summary>Usamos cookies por 30 dias para lembrar sua escolha e a origem da visita. Se autorizar, enviamos à Meta identificadores, IP, dados do navegador, etapas e valor pago. Você pode comprar sem aceitar e desmarcar esta opção para interromper novos envios.</details>'
 const input=panel.querySelector('input')
 const sync=()=>{input.checked=get('vt_ads')==='yes'}
 input.onchange=()=>{choose(input.checked?'yes':'no');sync()}
 const place=()=>{
 sync()
 if(form.hidden&&payment){
 if(input.checked)payment.append(panel)
 else panel.remove()
 }else bar.before(panel)
 }
 place()
 new MutationObserver(place).observe(form,{attributes:true,attributeFilter:['hidden']})
 window.addEventListener('pageshow',sync)
 activate()
 }
 function start(){
 if(visited)return
 visited=true
 if(checkout){
 const qid=url.searchParams.get('quiz_id'),vid=url.searchParams.get('visit_id')
 if(qid&&vid){
 const body=JSON.stringify({qid,vid,slug:location.pathname.split('/')[2]})
 const arrival=async retry=>{
 try{const r=await fetch('/api/quiz-arrival',{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:true})
 if(r.ok||r.status<500)return}catch{}
 if(retry)setTimeout(()=>arrival(false),1200)
 }
 arrival(true)
 }
 }
 if(checkout)return checkoutConsent()
 if(footer&&get('vt_ads')!=='yes')return
 ;(footer||document.body).append(box);preferences(!footer&&!get('vt_ads'));activate()
 }
 window.vtFunnel={start,emit,origin:()=>active?url.searchParams:new URLSearchParams(location.search)}
 if(checkout){
 // The existing checkout renders the confirmed server response in renderPayment.
 // Only the status, order ID and cents are used. Never read the payment form.
 const original=window.renderPayment
 if(typeof original==='function')window.renderPayment=function(r,...args){
 const result=original.call(this,r,...args)
 try{
 if(r.status==='paid'&&Number.isSafeInteger(r.amountCents)&&r.amountCents>0&&active&&get('vt_ads')==='yes'){
 const k='vt-paid-'+r.id
 let done=false;try{done=Date.now()-Number(localStorage.getItem(k))<2592000000}catch{}
 if(!done){
 emit('Purchase',r.id,r.amountCents/100)
 localStorage.setItem(k,String(Date.now()))
 }
 }
 }catch{}
 return result
 }
 document.addEventListener('submit',e=>{
 if(e.target.id==='form'&&typeof order!=='undefined'&&order?.id&&busy)emit('AddPaymentInfo','payment-'+order.id)
 })
 const watch=new MutationObserver(()=>{
 if(typeof config!=='undefined'&&config?.enabled){watch.disconnect();start()}
 })
 watch.observe(document.body,{subtree:true,childList:true,attributes:true})
 if(typeof config!=='undefined'&&config?.enabled){watch.disconnect();start()}
 }
})()
