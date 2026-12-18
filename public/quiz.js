function playbackUrl(src){
 const c=globalThis.navigator?.connection
 return c&&(c.saveData||['slow-2g','2g','3g'].includes(c.effectiveType)||c.downlink<3)?src+'?quality=mobile':src
}
const isVsl=b=>b.kind==='video'&&b.vsl===true
const stamp=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')
function schedule(b,key,label,child=false){
 const mode=b[key]||(child?'inherit':'end')
 return '<label>'+label+'<select data-prop="'+key+'">'+(child?'<option value="inherit">Junto com a oferta</option>':'')+['end','time','now'].map((k,i)=>'<option value="'+k+'" '+(mode===k?'selected':'')+'>'+['Ao terminar o vídeo','Tempo assistido','Desde o início'][i]+'</option>').join('')+'</select></label>'+
 (mode==='time'?'<label>Tempo em segundos · '+stamp(+b.delay||0)+'<input type="number" min="0" max="86400" step="1" data-prop="delay" value="'+esc(b.delay||0)+'"></label>':'')
}
function settings(b){
 return '<p class="muted">Reprodução automática começa sem som. O navegador pode exigir um toque.</p>'+Object.entries({autoPlay:'Reprodução automática',pause:'Mostrar pausa',seek:'Permitir avanço',speed:'Controle de velocidade',bar:'Barra de progresso',resume:'Continuar de onde parou',openOnError:'Liberar a oferta se o vídeo falhar'}).map(([key,label])=>'<label><input type="checkbox" data-prop="'+key+'" '+((b[key]??['autoPlay','pause','bar','resume','openOnError'].includes(key))?'checked':'')+'> '+label+'</label>').join('')+schedule(b,'release','Liberar oferta')+'<small>Os blocos abaixo seguem esse horário. Selecione cada bloco para ajustar. Tempos maiores que o vídeo serão limitados ao final.</small>'
}
function vslMarkup(b){
 if(!b.src)return '<div class="qprice">▶ Vídeo de vendas · envie um MP4 ou WebM</div>'
 return '<div data-vsl style="text-align:center"><video playsinline preload="metadata" disablepictureinpicture style="display:block;max-height:70vh;background:#050914" src="'+esc(playbackUrl(b.src))+'"></video>'+
 (b.bar!==false?'<progress aria-label="Progresso do vídeo" value="0" max="1" style="display:block;width:100%;height:7px;margin:9px 0;accent-color:var(--accent)"></progress>':'')+
 (b.seek?'<input aria-label="Posição do vídeo" type="range" min="0" max="1" step=".1" value="0" style="width:100%">':'')+
 '<div class="qbar" style="justify-content:center;margin-top:8px"><button type="button" data-play>▶ Assistir</button><button type="button" data-audio>Ativar som</button>'+
 (b.speed?'<select aria-label="Velocidade">'+[0.75,1,1.25,1.5,2].map(n=>'<option '+(n===1?'selected':'')+' value="'+n+'">'+n+'×</option>').join('')+'</select>':'')+'</div><small aria-live="polite"></small></div>'
}
function mergePlayed(ranges,a,b){
 if(!(b>a))return ranges
 const result=[]
 for(const r of [...ranges,[a,b]].sort((x,y)=>x[0]-y[0])){
 const last=result.at(-1)
 if(last&&last[1]>=r[0]-.01)last[1]=Math.max(last[1],r[1])
 else result.push([...r])
 }
 return result
}
function attachVsl(root,s,ids,onOffer){
 const list=blocks(s),index=list.findIndex(isVsl),b=list[index],box=root.querySelector('[data-vsl]')
 if(!box||!b){onOffer();return ()=>{}}
 const v=box.querySelector('video'),play=box.querySelector('[data-play]'),audio=box.querySelector('[data-audio]'),bar=box.querySelector('progress'),slider=box.querySelector('input'),speed=box.querySelector('select'),msg=box.querySelector('small')
 const targets=[...root.querySelectorAll('.qb')].filter(el=>+el.dataset.block>index)
 const key=ids&&b.resume!==false?'vsl:'+ids.qid+':'+root.dataset.version+':'+ids.sid+':'+b.src:null
 let saved={},ranges=[],watched=0,duration=0,started=false,finished=false,shown=false,failed=false,last=-1,previous=0,pausedHidden=false,disposed=false
 if(key)try{const x=JSON.parse(localStorage.getItem(key));if(x&&Date.now()-x.at<2592000000)saved=x;else if(x)localStorage.removeItem(key)}catch{}
 function reveal(){
 for(const el of targets){
 const block=list[+el.dataset.block],rule=block.display&&block.display!=='inherit'?block:b
 const mode=rule===b?b.release:rule.display
 const open=failed||finished||mode==='now'||mode==='time'&&watched>=Math.max(0,Number(rule.delay)||0)
 el.style.display=open?'':'none'
 if(open&&block.kind==='action'&&!shown){shown=true;onOffer()}
 }
 }
 function save(force=false){
 if(!duration||!started||disposed)return
 const n=finished?Math.ceil(duration):Math.floor(watched)
 if(!force&&last>=0&&n-last<4)return
 last=n
 if(key)try{localStorage.setItem(key,JSON.stringify({at:Date.now(),ranges:ranges.slice(0,500),position:v.currentTime,finished}))}catch{}
 if(ids)fetch('/api/quiz-vsl',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({...ids,total:Math.ceil(duration),watched:n,visible_cta:shown,done:finished})}).catch(()=>{})
 }
 function update(){
 const was=shown
 watched=Math.min(duration,ranges.reduce((sum,r)=>sum+r[1]-r[0],0))
 if(bar)bar.value=finished?1:v.currentTime/(duration||1)
 if(slider)slider.value=v.currentTime
 reveal()
 save(was!==shown)
 }
 function reset(){previous=v.currentTime}
 function tick(){
 if(!duration||v.seeking||!started||disposed)return
 const played=v.played
 for(let i=0;i<played.length;i++)ranges=mergePlayed(ranges,played.start(i),played.end(i))
 reset();update()
 }
 function sound(){audio.textContent=v.muted?'🔊 Ativar som':'Silenciar'}
 function controls(){
 play.hidden=!v.paused&&b.pause===false
 play.textContent=v.ended?'↻ Rever':v.paused?'▶ Assistir':'Ⅱ Pausar'
 sound()
 }
 function run(){v.play().catch(()=>{controls();if(!failed)msg.textContent='Toque em Assistir para iniciar.'})}
 play.onclick=()=>{if(v.paused){v.muted=false;run()}else v.pause()}
 audio.onclick=()=>{v.muted=!v.muted;sound();if(v.paused&&!v.ended)run()}
 if(speed)speed.onchange=()=>{v.playbackRate=+speed.value}
 if(slider)slider.oninput=()=>{v.currentTime=+slider.value}
 v.onseeking=()=>{
 if(!b.seek&&v.currentTime>Math.max(previous,ranges.at(-1)?.[1]||0)+.35){v.currentTime=previous;return}
 reset()
 }
 v.onseeked=reset
 v.onplaying=()=>{if(document.hidden||!box.isConnected){v.pause();return}started=true;msg.textContent='';reset();controls();save(true)}
 v.ontimeupdate=tick
 v.onpause=()=>{tick();controls();save(true)}
 v.onended=()=>{
 tick()
 if(watched>=duration-Math.min(duration*.05,.35)){finished=true;update();save(true)}
 else msg.textContent='Ainda há trechos não assistidos. Reveja o vídeo para liberar a oferta.'
 controls()
 }
 function error(){
 if(disposed)return
 failed=b.openOnError!==false
 msg.textContent=failed?'Vídeo indisponível. Você pode continuar abaixo. ':'Vídeo indisponível. '
 const retry=document.createElement('button')
 retry.type='button';retry.textContent='Tentar novamente'
 retry.onclick=()=>{msg.textContent='Carregando…';if(duration)saved={ranges,position:previous,finished};duration=0;started=false;v.load()}
 msg.append(retry);reveal()
 }
 v.onerror=error
 function init(){
 if(duration||disposed)return
 if(!Number.isFinite(v.duration)||!v.duration)return error()
 duration=v.duration
 if(slider)slider.max=duration
 if(Array.isArray(saved.ranges))ranges=saved.ranges.filter(r=>Array.isArray(r)&&r[0]>=0&&r[1]<=duration&&r[0]<r[1])
 finished=!!saved.finished
 previous=finished?0:Math.min(duration,Number(saved.position)||0)
 if(previous)v.currentTime=previous
 update()
 if(finished){msg.textContent='Vídeo concluído. Sua oferta está disponível abaixo.'}
 if(b.autoPlay!==false&&!finished&&!document.hidden){v.muted=true;run()}else if(!finished)v.muted=true
 controls()
 }
 function hide(){tick();save(true)}
 function visibility(){
 if(document.hidden){pausedHidden=!v.paused;v.pause();hide()}
 else if(pausedHidden){pausedHidden=false;run()}
 }
 document.addEventListener('visibilitychange',visibility)
 window.addEventListener('pagehide',hide)
 reveal();v.onloadedmetadata=init
 if(v.error)error();else if(v.readyState)init()
 return ()=>{hide();disposed=true;v.pause();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',hide)}
}
function retention(container,r){
 const duration=Math.min(86400,r.duration),series=[r.starts]
 let drop=0,where=0
 for(let i=0;i<duration;i++){
 const lost=r.histogram[i]||0
 if(lost>drop){drop=lost;where=i}
 series.push(series[i]-lost)
 }
 const pct=n=>(100*n/r.starts).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'
 const section=document.createElement('section')
 section.className='panel pad'
 const labels=[['Inícios',r.starts],...[25,50,75].map(k=>[k+'%',series[Math.ceil(duration*k/100)]]),['100%',r.ends],['Oferta liberada',r.offers],['Cliques',r.clicks],['Compradores',r.buyers]]
 section.innerHTML='<h3>Retenção da VSL · '+stamp(duration)+'</h3><div class="qmetrics">'+labels.map(([label,n])=>'<div class="panel pad">'+label+'<b>'+n+'</b>'+pct(n)+'</div>').join('')+'</div><p>Média assistida <b>'+stamp(r.average)+'</b> · '+(drop?'Maior queda em '+stamp(where)+' ('+drop+' sessões)':'Sem queda registrada')+'</p><canvas style="display:block;width:100%;height:140px" width="1200" height="210"></canvas><input style="width:100%" aria-label="Segundo assistido" type="range" min="0" max="'+duration+'" value="'+where+'"><output></output><p class="muted">Tempo assistido sem repetições. A oferta conta quando o botão é liberado. Sessões em andamento podem mudar a curva.</p>'
 container.append(section)
 const c=section.querySelector('canvas'),slider=section.querySelector('input'),ctx=c.getContext('2d')
 function plot(){
 const pos=+slider.value
 ctx.clearRect(0,0,1200,210)
 ctx.beginPath();ctx.moveTo(0,210)
 series.forEach((n,i)=>ctx.lineTo(1200*i/duration,6+198*(1-n/r.starts)))
 ctx.lineTo(1200,210);ctx.fillStyle='#318aff44';ctx.fill()
 ctx.strokeStyle='#368aff';ctx.lineWidth=3;ctx.stroke()
 ctx.fillStyle='#0ab799';ctx.fillRect(Math.min(1197,pos*1200/duration),0,3,210)
 section.querySelector('output').textContent=stamp(pos)+' · '+series[pos]+' de '+r.starts+' sessões · '+pct(series[pos])
 }
 slider.oninput=plot
 c.onpointermove=e=>{slider.value=Math.round(duration*e.offsetX/c.clientWidth);plot()}
 plot()
}

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const uid=()=>crypto.randomUUID()
const names={intro:'Boas-vindas',question:'Pergunta',result:'Resultado',offer:'Oferta'}
const css=`
.qz [data-vsl] button[hidden]{display:none!important}
.qz .screen [data-vsl] button{width:auto;justify-content:center;padding:10px;font-size:14px;border:1px solid #597da8}
.qz .screen [data-vsl] [data-audio]{background:#1859cc}
.qz [data-vsl] select{font-size:14px}
.qz .screen [data-vsl] input[type=range]{padding:0}

.qz,.qz *{box-sizing:border-box}.qz{font:14px/1.45 system-ui;color:#eef5ff;min-width:0;overflow-wrap:anywhere}
.qz button,.qz input,.qz select,.qz textarea{font:inherit;border-radius:10px;padding:10px 13px;background:#101e33;border:1px solid #2c405c;color:inherit;min-width:0;width:auto}
.qz button{cursor:pointer;font-weight:560}.qz button:hover,.qz button.sel{border-color:#4d9bff;background:#193865}.qz .blue{background:#1764ed;border-color:#3385ff;color:white}.qz button:disabled{opacity:.5}
.qz .qbar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:12px 0}.qz .push{margin-right:auto}
.qz .muted{font-size:13px;color:#a6bbd9}.qz h2,.qz h3{margin:10px 0}
.qz .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:17px}
.qz .stats{grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))}
.qz .panel{border-radius:15px;border:1px solid #253650;background:#101c2e;overflow:hidden}
.qz .pad{padding:17px}.qz .big{font-size:25px;display:block;margin-top:6px}
.qz .cover{display:flex;align-items:center;gap:10px;padding:22px;min-height:160px;font-size:25px;font-weight:820;line-height:1.08;color:white;text-shadow:0 2px 12px #0005}.qz .cover i{font-style:normal;font-size:64px;margin-left:auto;filter:drop-shadow(0 6px 18px #0005)}
.qz .pill{color:#8ce5cb;background:#123735;padding:4px 9px;border-radius:30px;font-size:12px}
.qz .edit{position:fixed;inset:0;z-index:100;background:#081120;display:flex;flex-direction:column}
.qz .top{border-bottom:1px solid #293c53;padding:10px 18px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.qz .top input{background:transparent;font-weight:700;width:min(250px,55vw)}
.qz .workspace{display:grid;grid-template-columns:clamp(225px,22%,330px) minmax(0,1fr) clamp(320px,27%,430px);flex:1;min-height:0}
.qz .workspace>div{overflow:auto;padding:16px;min-width:0}.qz .side{background:#0e1a2b;border-inline:1px solid #20344f}
.qz .step{display:flex;align-items:center;gap:9px;width:100%;margin:9px 0;text-align:left;padding:12px}.qz .step b{color:#a9c9ff}
.qz label{display:block;margin:14px 0;color:#c3d5ee;font-size:13px;font-weight:550}
.qz label :is(input:not([type=checkbox]),textarea,select){display:block;margin-top:6px;width:100%;color:white}
.qz textarea{resize:vertical;min-height:85px}.qz input[type=color]{height:44px;padding:4px}
.qz .choice{display:grid;grid-template-columns:50px 1fr auto;gap:5px;margin:8px 0}.qz .choice input{width:100%;padding:9px}
.qz .canvas{background:radial-gradient(#203049 .8px,transparent 1px) 0 0/16px 16px;min-width:0}
.qz .screen{max-width:396px;margin:16px auto;padding:26px 21px;min-height:560px;background:radial-gradient(ellipse at 100% 115%,var(--accent),transparent 53%),linear-gradient(140deg,#0c2038,#060e20 68%);border:1px solid #315379;border-radius:27px;text-align:center;display:flex;flex-direction:column;justify-content:center;gap:16px;box-shadow:0 14px 36px #0003}
.qz .canvas .screen{min-height:min(560px,72vh);gap:11px;padding:18px}.qz .canvas .screen button{padding:11px}.qz .wide{max-width:860px;padding:36px clamp(20px,5vw,90px)}
.qz .screen h1{font:800 clamp(23px,2.1vw,32px)/1.14 system-ui;letter-spacing:-.7px;margin:10px 0;color:#fff}
.qz .screen p{white-space:pre-line;color:#c6d6eb;line-height:1.65;margin:0 0 10px;font-size:16px}
.qz .screen progress{appearance:none;background:#334663;width:100%;height:7px;border:0;border-radius:8px;overflow:hidden;margin-bottom:13px;accent-color:var(--accent)}
.qz progress::-webkit-progress-bar{background:#334663}.qz progress::-webkit-progress-value{background:var(--accent)}
.qz .screen button{display:flex;align-items:center;gap:11px;text-align:left;width:100%;padding:15px;background:#0e2038;font-size:16px}
.qz .screen button:hover,.qz .screen button.sel{border-color:#87bbff;background:#16315b}
.qz .screen .cta{background:var(--accent);color:white;justify-content:center;text-shadow:0 1px 4px #000b}
.qz .screen .back{background:transparent;justify-content:center;border:0;font-size:14px}
.qz .screen em{font-size:21px;font-style:normal}.qz .screen small{font-size:13px}
.qz .viewer{position:fixed;inset:0;overflow:auto;z-index:105;padding:14px;background:#071224}
.qz .warn{color:#ffbca8}.qz #qSteps .qbar button{padding:7px 9px;font-size:12px}.qz .side select{max-width:100%}
@media(max-width:930px){.qz .workspace{display:block;overflow:auto}.qz .workspace>div{overflow:visible}.qz .edit .top{padding:8px;gap:5px}.qz .top button{padding:8px}.qz .step{width:auto;display:inline-flex;margin:3px}.qz .screen{min-height:420px}.qz .grid{grid-template-columns:1fr}.qz .stats{grid-template-columns:repeat(2,minmax(0,1fr))}.qz .big{font-size:20px}}
.qz .screen{background:linear-gradient(#0002,#0002),var(--bgq,#07132b)}
.qz .screen,.qz .screen :is(h1,h2,.back){color:var(--ink)}
.qz .screen p,.qz .qlead label{color:var(--sub)}
.qz .screen button,.qz .screen .qprice,.qz .screen .qprice p,.qz .screen blockquote{color:white}
.qz .screen :is(h1,h2,button){font-family:inherit}
.qz .screen :is(button,img,video,.qprice){border-radius:var(--rq,12px)}
.qz .qb:not([hidden]),.qz .qlead{display:grid;gap:12px;min-width:0}
.qz .qb img,.qz video{max-width:100%;object-fit:contain;margin:auto}
.qz .qb .image,.qz video{width:100%}.qz .qb img.logo{max-width:115px;max-height:90px}
.qz .qprice,.qz blockquote{margin:0;background:#152743;padding:16px;border-left:3px solid var(--accent)}
.qz .qprice b{font-size:25px}.qz .qlead label{margin:0;text-align:left}
.qz .piece{width:100%;display:block;text-align:left;margin:6px 0;cursor:grab}
.qz #qFields .qbar{gap:4px}.qz #qFields button{padding:9px;font-size:13px}
.qz .canvas .qb{cursor:pointer;outline-offset:4px}.qz .canvas .qb:is(:hover,.picked){outline:1px dashed #74acff}
.qz .viewer a{color:#88c8ff}.qz .report{max-width:1050px;margin:auto}
.qz .qload{color:#99cdff;font-size:18px}
@media(prefers-reduced-motion:no-preference){.qz .viewer .qb,#quizRoot .qb{animation:quizIn .22s ease-out}.qz .qload{animation:quizIn .5s infinite alternate}}
@keyframes quizIn{from{opacity:.4;transform:translateY(5px)}}.qz .qtiles{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));max-width:1580px;align-items:start}
.qz .qtile{min-width:0;border-radius:16px;border:1px solid #273853;background:#101c2e;position:relative}
.qz .qtile:hover{border-color:#42689b}
.qz .qthumb{position:relative;display:block;width:100%;height:139px;overflow:hidden;padding:0;border:0;border-radius:15px 15px 0 0;background:linear-gradient(120deg,#1e416f,#142644)}
.qz .qthumb .screen{width:370px;min-height:320px;margin:0;position:absolute;top:9px;left:50%;transform:translateX(-50%) scale(.53);transform-origin:top center;pointer-events:none;gap:9px;justify-content:flex-start}
.qz .qthumb .screen h1{font-size:26px}
.qz .qthumb>span{position:absolute;bottom:9px;right:10px;background:#081226e8;color:white;padding:5px 10px;border-radius:18px;font-size:12px}
.qz .qthumb:hover>span{background:#1764ed}
.qz .qinfo{padding:14px;min-width:0}
.qz .qinfo h3{font-size:16px;margin:6px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qz .qline{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.qz .qmore{margin-left:auto}.qz .qline button{padding:8px 11px;font-size:13px}
.qz .qnums{display:flex;justify-content:space-between;gap:10px;border-block:1px solid #26354b;margin:12px 0;padding:11px 0}
.qz .qnums b,.qz .qmetrics b{display:block;font-size:16px;color:#f2f7ff;margin-top:3px}
.qz .qmetrics{display:grid;grid-template-columns:repeat(6,1fr);gap:10px;margin:16px 0 21px}
.qz .qmetrics>div{padding:14px}.qz .qmetrics b{font-size:21px}.qz .qmetrics>div:last-child b{color:#68e1c4}
.qz .qnav{border-bottom:1px solid #253650;margin-bottom:14px;display:flex;flex-wrap:wrap}
.qz .qnav button{border:0;border-bottom:2px solid transparent;border-radius:0;padding:12px;background:transparent;color:#aabdd6}
.qz .qnav button.current{border-color:#529eff;color:#8cc3ff}
.qz .qmenu{position:absolute;right:12px;bottom:56px;width:180px;background:#14243c;border-radius:12px;padding:6px;z-index:5;box-shadow:0 9px 30px #0007}
.qz .qmenu button{display:block;width:100%;text-align:left;border:0;background:transparent}
.qz .qmenu button:hover{background:#203a60}
.qz .qtiles.rows{grid-template-columns:1fr}
.qz .rows .qtile,.qz .rows .qinfo{display:flex;align-items:center;gap:15px}
.qz .rows .qmenu{bottom:5px;right:76px}.qz .qtile:has(.qmenu:not([hidden])){z-index:6}.qz .rows .qthumb{width:155px;height:110px;border-radius:15px 0 0 15px;flex-shrink:0}
.qz .rows .qinfo{flex:1;justify-content:space-between}.qz .rows .qname{flex:1;min-width:0}
.qz .rows .qnums{border:0;gap:25px}
.qz .qtrack{display:block;height:6px;background:#243955;border-radius:9px;margin-top:8px}
.qz .qtrack i{display:block;background:linear-gradient(90deg,#387eff,#28dbdc);height:100%;border-radius:9px}
@media(max-width:1150px){.qz .qmetrics{grid-template-columns:repeat(3,1fr)}.qz .rows .qinfo{display:block}.qz .rows .qnums{margin:0;justify-content:start}.qz .rows .qthumb{width:25%}}
@media(max-width:720px){.qz .qmetrics{grid-template-columns:repeat(2,1fr)}.qz .rows .qthumb{display:none}.qz .qnav button{padding:9px 6px;font-size:13px}.qz .qbar input{max-width:100%}.qz .qtiles{grid-template-columns:1fr}}

#quizPrivacy:empty{display:none}#quizPrivacy{box-sizing:border-box;margin:0 auto;text-align:center;max-width:420px;padding:0 14px calc(8px + env(safe-area-inset-bottom));min-height:44px}
@media(max-width:720px){
 #quizRoot .screen{border:0;box-shadow:none;border-radius:0;margin:0;max-width:none;width:100%;min-height:calc(100vh - 64px);min-height:calc(100dvh - 64px - env(safe-area-inset-bottom));padding:max(22px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) 6px max(20px,env(safe-area-inset-left));gap:clamp(12px,2.3svh,22px);justify-content:flex-start;background:transparent}
 #quizPrivacy{display:flex;justify-content:center;align-items:center;min-height:calc(64px + env(safe-area-inset-bottom))}
 #quizRoot:has(+ #quizPrivacy:empty) .screen{min-height:100vh;min-height:100dvh;padding-bottom:max(24px,env(safe-area-inset-bottom))}
 #quizRoot .screen>*{flex-shrink:0}
 #quizRoot .screen>progress{margin:0;height:5px}
 #quizRoot .screen>i{font:650 12px/1.5 system-ui;letter-spacing:1.4px;color:var(--sub);margin-bottom:auto}
 #quizRoot .screen h1{font-size:clamp(25px,7.5vw,34px);line-height:1.14;text-wrap:balance;margin:8px 0 0}
 #quizRoot .screen p{font-size:clamp(16px,4.4vw,19px);line-height:1.52;text-wrap:pretty;margin:0}
 #quizRoot .screen .qb:has(>[data-next],>[data-answer]){margin-top:auto;padding-top:10px}
 #quizRoot .screen [data-answer],#quizRoot .screen .cta{min-height:56px;font-size:17px;touch-action:manipulation}
 #quizRoot .screen .cta{font-weight:700;text-shadow:none;text-align:center}
 #quizRoot .screen>small:empty{display:none}
 #quizRoot .screen input{font-size:16px}
}
`
const style=document.createElement('style');style.textContent=css;document.head.append(style)
function step(type,name=names[type],title='',options=[],body=''){
 return {id:uid(),type,name,title,body,cta:type==='offer'?'Ir para o checkout':'Continuar',auto:true,multi:false,options:options.map(([icon,text])=>({icon,text,next:''}))}
}
function template(){
 return {title:'Seu primeiro anúncio',brand:'VICTOR DO TRÁFEGO',color:'#1265ed',icon:'📣',steps:[
 step('intro','Boas-vindas','Como atrair clientes para o seu negócio?',[],'Responda a três perguntas para descobrir por onde começar no Instagram.'),
 step('question','Experiência','Você já anunciou no Instagram?',[['🚀','Nunca anunciei'],['📲','Já impulsionei posts'],['💻','Já usei o Gerenciador'],['📊','Anuncio, mas vendo pouco']]),
 step('question','Objetivo','O que você quer que o cliente faça?',[['💬','Chame no WhatsApp'],['📍','Visite minha loja'],['🛍️','Compre pelo site']]),
 step('question','Orçamento','Quanto planeja investir por dia?',[['🌱','Até R$ 20'],['📈','De R$ 21 a R$ 50'],['🎯','Mais de R$ 50']]),
 step('result','Resultado','Seu próximo passo',[],'Escolha uma oferta, defina a região que você atende e teste um anúncio com uma chamada clara para o cliente.'),
 step('offer','Oferta','Tráfego com Victor',[],'Aprenda a criar anúncios no Meta Ads para divulgar seu negócio local. Acesse o curso por R$ 97,00.')
 ]}
}
function course(){
 const q=template(),[intro,experience,goal,budget,result,offer]=q.steps
 q.title='Diagnóstico de anúncios locais'
 intro.body='Descubra o que testar no próximo anúncio do seu negócio local.'
 const business=step('question','Negócio','Qual é o seu tipo de negócio?',[['🛒','Comércio'],['🍽','Alimentação'],['🛠','Serviços'],['📍','Outro']])
 business.variable='negocio';goal.variable='objetivo'
 experience.options.forEach((o,j)=>o.points=Math.min(2,j))
 const pain=step('question','Desafio','O que mais dificulta anunciar hoje?',[['💡','Escolher a oferta'],['📍','Definir o público'],['📊','Entender os números']])
 result.blocks=[{kind:'load',text:'Preparando seu resultado…'},{kind:'title'},{kind:'heading',text:'{{negocio}} · {{objetivo}}'},{kind:'score',limit:2,low:'Comece com uma oferta e uma região. Evite dividir o orçamento em vários anúncios.',text:'Compare o custo por cliente em duas versões da mesma oferta, mudando apenas a imagem.'},{kind:'action'}]
 const example=step('result','Exemplo','Uma oferta fácil de entender',[],'Em vez de “Conheça nossa loja”, experimente “Escolha seu presente pelo WhatsApp e retire hoje na loja”. Adapte a promessa ao que você entrega.')
 const measure=step('result','Métrica','Quanto custa conquistar um cliente?',[],'Se você investiu R$ 30 e conseguiu 3 clientes, cada cliente custou R$ 10. Compare esse valor com a margem de cada venda.')
 const plan=step('result','Plano','Seu plano de ação',[],'Defina a oferta, escolha a região e acompanhe quantas pessoas compraram depois de ver seu anúncio.')
 plan.cta='Conhecer o curso'
 q.steps=[intro,business,experience,pain,goal,budget,result,example,measure,plan,offer]
 return q
}
const kinds={vsl:'Vídeo de vendas (VSL)',title:'Título da etapa',body:'Texto de apoio',action:'Respostas e botão',heading:'Subtítulo',text:'Texto',logo:'Logomarca',image:'Imagem ou GIF',video:'Vídeo',chart:'Gráfico de pontos',score:'Diagnóstico',quote:'Depoimento',price:'Oferta e garantia',load:'Preparar resultado'}
function blocks(s){
 return s.blocks??=['title','body','action'].map(kind=>({kind}))
}
function theme(v,q){
 v.style.setProperty('--accent',q.color)
 const bg=q.bg||'#07132b'
 v.style.setProperty('--bgq',bg)
 const light=[1,3,5].reduce((a,j,i)=>a+parseInt(bg.slice(j,j+2),16)*[.299,.587,.114][i],0)>155
 v.style.setProperty('--ink',light?'#07132b':'#fff')
 v.style.setProperty('--sub',light?'#112339':'#c6d6eb')
 v.style.setProperty('--rq',Math.max(0,Math.min(34,+(q.radius??12)||0))+'px')
 v.style.fontFamily=['system-ui','Georgia','Arial'][+q.font]||'system-ui'
}
function vars(q,history,name){
 let values=Object.create(null),score=0
 for(const h of history){
 const s=q.steps[h.index];if(s.type!=='question')continue
 const opts=h.chosen.map(n=>s.options[n]).filter(Boolean)
 score+=opts.reduce((v,o)=>v+Number(o.points||0),0)
 if(s.variable)values[s.variable]=opts.map(o=>o.text).join(', ')
 }
 return {...values,nome:name||'você',pontos:score}
}
const consent='Autorizo Victor do Tráfego a guardar meus dados e entrar em contato sobre o curso por e-mail ou WhatsApp. Posso cancelar pelo mesmo canal.'
function remaining(steps,start){
 const lengths=[]
 for(let i=steps.length-1;i>=start;i--){
 const s=steps[i]
 const routes=s.type==='question'&&s.options?.length?s.options:[{}]
 lengths[i]=s.type==='offer'?1:1+Math.max(...routes.map(o=>{
 const dest=o.next?steps.findIndex(t=>t.id===o.next):i+1
 return lengths[dest>i?dest:i+1]||0
 }))
 }
 return lengths[start]||1
}
function markup(q,index,chosen=[],back=false,values={nome:'Visitante',pontos:0},captured=false){
 const s=q.steps[index],question=s.type==='question',manual=s.multi||!s.auto
 const txt=v=>esc(String(v||'').replace(/\{\{([\w]+)\}\}/g,(_,k)=>Object.hasOwn(values,k)?values[k]:''))
 const actions=(question?s.options.map((o,i)=>`<button data-answer="${i}" aria-pressed="${chosen.includes(i)}" class="${chosen.includes(i)?'sel':''}">${o.image?'<img width="64" height="60" alt="" src="'+esc(o.image)+'">':'<em>'+esc(o.icon)+'</em>'}<span class="push">${txt(o.text)}</span>${chosen.includes(i)?'✓':'›'}</button>`).join(''):'')+
 (!question||manual?'<button class="cta" data-next '+(question&&!chosen.length?'disabled':'')+'>'+txt(s.cta||'Continuar')+'</button>':'')
 const content=blocks(s).map((b,i)=>{
 let out='',t=txt(b.text)
 switch(b.kind){
 case 'title':out='<h1>'+txt(s.title)+'</h1>';break
 case 'body':out=s.body?'<p>'+txt(s.body)+'</p>':'';break
 case 'action':out=actions;break
 case 'heading':out='<h2>'+t+'</h2>';break
 case 'text':out='<p>'+t+'</p>';break
 case 'logo':case 'image':if(b.src)out='<img class="'+b.kind+'" src="'+esc(b.src)+'" alt="'+t+'">';break
 case 'video':if(isVsl(b))out=vslMarkup(b);else if(b.src)out='<video controls playsinline preload="metadata" src="'+esc(playbackUrl(b.src))+'"></video>';break
 case 'quote':out='<blockquote>“'+t+'”<br><small>'+txt(b.author)+'</small></blockquote>';break
 case 'price':out='<div class="qprice"><b>'+t+'</b><p>'+txt(b.guarantee)+'</p></div>';break
 case 'score':out='<p class="qprice">'+txt(values.pontos>=Number(b.limit||0)?b.text:b.low)+'</p>';break
 case 'chart':out='<b>'+t+' · '+values.pontos+' pontos</b><progress aria-label="Pontuação" value="'+Math.max(0,values.pontos)+'" max="'+Math.max(1,+b.limit||10)+'"></progress>';break
 case 'load':out='<div class="qload">'+t+'</div>';break
 case 'lead':if(!captured)out=`<div class="qlead"><b>${t}</b><label>Nome<input name="name" maxlength="80" autocomplete="given-name"></label><label>WhatsApp<input type="tel" name="phone" maxlength="22" autocomplete="tel"></label><label>E-mail<input type="email" name="email" maxlength="254" autocomplete="email"></label><label><input type="checkbox" name="consent"> ${consent}</label><small>Opcional. Continue sem marcar para não enviar seus dados.</small></div>`;break
 }
 return out?'<div class="qb" data-block="'+i+'" style="text-align:'+(['left','right'].includes(b.align)?b.align:'center')+'">'+out+'</div>':''
 }).join('')
 const done=typeof back==="number"?back:index
 return `<progress aria-label="Progresso" value="${done+1}" max="${done+remaining(q.steps,index)}"></progress><i>${esc(q.brand)}</i>${content}<small role="status" aria-live="polite"></small>`
}
function player(root,quiz,live){
 let dispose=()=>{};root.cleanup=()=>dispose()
 const key='qz3-'+live?.id+'-'+(quiz.edition||'legacy')
 let store={},name='',index=0,chosen=[],history=[],busy=false,start=Date.now(),captured=false
 if(live)try{store=JSON.parse(sessionStorage.getItem(key)||'{}')||{}}catch{}
 const query=new URLSearchParams(location.search)
 const ids={}
 for(const [key,utm] of [['campaign_id','utm_campaign'],['adset_id','utm_term'],['ad_id','utm_content']]){
 const id=query.get(key)||query.get(utm)
 if(/^[0-9]{5,24}$/.test(id||'')){ids[key]=id;query.set(key,id)}
 }
 const source=JSON.stringify([ids,query.get('utm_campaign'),query.get('utm_source'),query.get('fbclid')])
 if(store.source&&source!==store.source)store={}
 const variant=live&&quiz.alt&&(store.variant?store.variant==='B':Math.random()<.5)?'B':'A',q=variant==='B'?quiz.alt:quiz
 const visit=store.visit||uid()
 const track=event=>{if(live)tracking.then(()=>window.vtFunnel?.emit(event,visit+event)).catch(()=>{})}
 const campaign=query.get('campaign_id')||query.get('utm_campaign')
 if(q.steps[store.index]&&Array.isArray(store.history)){index=store.index;history=store.history;captured=!!store.captured}
 function persist(){if(live)try{sessionStorage.setItem(key,JSON.stringify({index,history,variant,visit,captured,source}))}catch{}}
 const send=async(step,more={},retry=2)=>{
 if(!live)return true
 try{
 const r=await fetch(live.api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({step,id:live.id,visit,edition:quiz.edition,variant,...(step==='visit'?{campaign,ids}:{}),...more}),keepalive:true})
 if(r.ok)return true
 if(r.status<500&&r.status!==429)return false
 }catch{}
 if(retry>0&&step!=='lead'){await new Promise(resolve=>setTimeout(resolve,350*(3-retry)));return send(step,more,retry-1)}
 return false
 }
 function draw(){
 theme(root,q);root.innerHTML=markup(q,index,chosen,history.length,vars(q,history,name),captured)
 }
 function enter(){
 dispose();persist();draw();start=Date.now()
 const stage=q.steps[index]
 send(stage.id)
 if(stage.type==='offer'){
 send('complete');track('QuizComplete')
 root.dataset.version=quiz.edition||'preview'
 dispose=attachVsl(root,stage,live?{qid:live.id,vid:visit,sid:stage.id}:null,()=>track('ViewContent'))
 }else dispose=()=>{}
 root.closest('.viewer')?.scrollTo(0,0)
 if(live)window.scrollTo(0,0)
 const loader=root.querySelector('.qload')
 if(loader){
 const boxes=[...root.querySelectorAll('.qb')].filter(el=>!el.contains(loader))
 boxes.forEach(el=>el.hidden=true)
 setTimeout(()=>{loader.parentElement.hidden=true;boxes.forEach(el=>el.hidden=false)},matchMedia('(prefers-reduced-motion: reduce)').matches?0:1000)
 }
 }
 send('visit');enter()
 root.onclick=async e=>{
 const b=e.target.closest('button');if(!b||busy||b.closest('[data-vsl]'))return
 const s=q.steps[index],msg=root.querySelector('[role=status]')

 if(b.hasAttribute('data-answer')){
 const n=+b.dataset.answer
 chosen=s.multi?(chosen.includes(n)?chosen.filter(x=>x!==n):[...chosen,n]):[n]
 if(s.multi||!s.auto){
 root.querySelectorAll('[data-answer]').forEach((el,j)=>{const on=chosen.includes(j);el.classList.toggle('sel',on);el.setAttribute('aria-pressed',String(on));el.lastChild.textContent=on?'✓':'›'})
 root.querySelector('[data-next]').disabled=!chosen.length;return
 }
 }
 const input=k=>root.querySelector('[name='+k+']')
 if(input('consent')?.checked){
 const n=input('name').value.trim(),phone=input('phone').value.replace(/\D/g,''),email=input('email').value.trim()
 if(!n||!phone&&!email||phone&&!/^\d{10,15}$/.test(phone)||email&&!/^\S+@\S+\.\S+$/.test(email)){msg.textContent='Informe o nome e um WhatsApp com DDD ou e-mail válido.';return}
 busy=true;const ok=await send('lead',{name:n,email,phone,consent:true});busy=false
 if(!ok){msg.textContent='Não foi possível salvar. Tente novamente ou desmarque a autorização para seguir.';return}
 captured=true;track('Lead');name=n.split(' ')[0]
 }
 if(s.type==='offer'){
 if(b.closest('.qb')?.style.display==='none')return
 if(!live){msg.textContent='Prévia concluída. O checkout só abre no link publicado.';return}
 dispose();busy=true;b.textContent='Abrindo checkout…'
 const url=new URL('/checkout/'+encodeURIComponent(s.checkoutSlug||'trafego-descomplicado'),'https://checkout.victordotrafego.com.br')
 for(const [k,v] of query)if(/^(utm_[a-z_]+|campaign_id|adset_id|ad_id|fbclid)$/.test(k)&&v.length<=500)url.searchParams.set(k,v)
 url.searchParams.set('quiz_id',live.id);url.searchParams.set('visit_id',visit)
 await Promise.race([send('checkout'),new Promise(r=>setTimeout(r,1600))]);location.assign(url);return
 }
 const dest=s.type==='question'?s.options.find((o,i)=>chosen.includes(i)&&o.next)?.next:null
 const next=dest?q.steps.findIndex(t=>t.id===dest):index+1
 if(next<=index||next>=q.steps.length){msg.textContent='Revise a próxima etapa no editor.';return}
 if(index===0)track('QuizStart')
 send('next-'+s.id,{ms:Date.now()-start,answers:chosen})
 history.push({index,chosen});index=next;chosen=[];enter()
 }
}
const publicRoot=document.getElementById('quizRoot')
let tracking
if(publicRoot){
 publicRoot.className='qz';publicRoot.innerHTML='<div class="screen">Carregando…</div>'
 const api='/api/quiz/'+location.pathname.split('/').filter(Boolean).at(-1)
 const data=fetch(api).then(r=>r.json())
 tracking=import('/vt-track.js').catch(()=>null)
 data.then(({quiz,id})=>{
 if(!quiz)throw Error()
 document.title=quiz.title
 document.body.style.background=quiz.bg||'#07132b'
 tracking=tracking.then(()=>window.vtFunnel?.start()).catch(()=>{})
 player(publicRoot.firstChild,quiz,{id,api})
 document.body.style.background=publicRoot.firstChild.style.getPropertyValue('--bgq')
 document.body.style.color=publicRoot.firstChild.style.getPropertyValue('--sub')
 }).catch(()=>publicRoot.firstChild.textContent='Quiz indisponível no momento.')
}
const brl=c=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const slugify=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,54).replace(/^-|-$/g,'')
const publicLink=x=>'https://quiz.victordotrafego.com.br/'+x.slug
function preview(root,q){
 const v=document.createElement('div');v.className='viewer'
 v.innerHTML='<div class="qbar"><b class="push">Prévia · sem registro de visitas</b><button>Fechar prévia</button></div><div class="screen"></div>'
 root.append(v);v.querySelector('button').onclick=()=>{v.lastChild.cleanup?.();v.remove()};player(v.lastChild,q)
}
export async function studio(root,token,checkouts=[]){
 root.className='qz'
 async function api(body){
 if(body?.op==='vsl'){
 const params={qid:body.id,first_day:body.from,last_day:body.to}
 const r=await fetch('https://ffqrlhjwltzjgixtywcr.supabase.co/rest/v1/rpc/quiz_vsl_report',{method:'POST',headers:{apikey:'sb_publishable_hXN8NYjSggNt8KzBhUGCJw_38mbgrKU',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(params),cache:'no-store'})
 if(!r.ok)throw Error()
 return r.json()
 }
 if(['gallery','contacts','insights','archive'].includes(body?.op)){
 const params={op:body.op,qid:body.id,revision:body.rev,first_day:body.from,last_day:body.to,skip_rows:body.offset}
 const r=await fetch('https://ffqrlhjwltzjgixtywcr.supabase.co/rest/v1/rpc/quiz_admin_gallery',{method:'POST',headers:{apikey:'sb_publishable_hXN8NYjSggNt8KzBhUGCJw_38mbgrKU',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(params),cache:'no-store'})
 if(!r.ok)throw Error(r.status===401?'Entre novamente no painel.':'Não foi possível concluir a operação. Atualize a lista e tente novamente.')
 return r.json()
 }
 const r=await fetch('/api/quizzes',{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined,cache:'no-store'})
 const d=await r.json();if(!r.ok)throw Error(d.error);return d
 }
 const btn=(text,action,cls='')=>`<button class="${cls}" data-act="${action}">${text}</button>`
 let items=[],filter='',search='',page=0,rows=false,period='all',from='',to='',request=0
 const date=v=>new Date(v).toLocaleDateString('pt-BR',{timeZone:'America/Fortaleza'})
 const pct=(v,n)=>n?(100*v/n).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'—'
 function range(){
 const day=n=>new Date(Date.now()-10800000-n*86400000).toISOString().slice(0,10)
 if(period==='all')return {}
 if(period==='custom')return {from,to}
 return {from:period==='month'?day(0).slice(0,8)+'01':day(+period),to:day(period==='1'?1:0)}
 }
 async function home(){
 const seq=++request
 root.onclick=null;root.innerHTML='Carregando quizzes…'
 try{const list=await api({op:'gallery',...range()});if(seq!==request)return;items=list}catch(e){root.textContent=e.message;return}
 layout()
 }
 function layout(){
 const total=fn=>items.reduce((n,x)=>n+(fn(x)||0),0),visits=total(x=>x.stats.visit)
 const models=page===1
 root.innerHTML=`<div class="qbar"><div class="push qline"><select id="qPeriod" aria-label="Período">${Object.entries({all:'Todo o período',0:'Hoje',1:'Ontem',6:'Últimos 7 dias',month:'Este mês',custom:'Personalizado'}).map(([k,v])=>'<option value="'+k+'" '+(k===period?'selected':'')+'>'+v+'</option>').join('')}</select><span id="qDates" ${period==='custom'?'':'hidden'}><input type="date" aria-label="De" value="${from}"> <input type="date" aria-label="Até" value="${to}"> ${btn('Aplicar','apply')}</span></div>${btn('＋ Novo quiz','new','blue')}</div>
 <div class="qmetrics">${[['Visitas',visits],['Leads',total(x=>x.leads)],['Conclusões',total(x=>x.stats.complete)],['Conversão',pct(total(x=>x.paid.buyers),visits)],['Vendas pagas',total(x=>x.paid.sales)],['Faturamento',brl(total(x=>x.paid.gross))]].map(([l,n])=>'<div class="panel muted" title="Vendas e conversão por sessão iniciada no período. Leads por data de cadastro.">'+l+'<b>'+n+'</b></div>').join('')}</div>
 <div class="qnav">${['Meus quizzes','Modelos','Resultados','Leads'].map((v,j)=>btn(v,'view'+j,j===page?'current':'')).join('')}</div>
 ${models?'':'<div class="qbar"><input class="push" type="search" placeholder="Buscar quiz" aria-label="Buscar quiz" value="'+esc(search)+'"><select id="qStatus" aria-label="Status"><option value="">Todos os status</option><option value="1">Publicado</option><option value="0">Rascunho</option></select>'+btn('Grade','grid',rows?'':'sel')+btn('Lista','list',rows?'sel':'')+'</div>'}
 <div id="quizCards" class="qtiles ${rows?'rows':''}"></div>`
 const $=s=>root.querySelector(s)
 $('#qPeriod').onchange=e=>{
 const val=e.target.value
 if(val==='custom'){$('#qDates').hidden=false;return}
 period=val;home()
 }
 if(!models){
 $('#qStatus').value=filter;$('#qStatus').onchange=e=>{filter=e.target.value;cards()}
 $('input[type=search]').oninput=e=>{search=e.target.value;cards()}
 }
 const data=models?[template(),course()].map(draft=>({draft})):items
 function cards(){
 $('#quizCards').innerHTML=data.map((x,i)=>{
 const q=x.draft,n=x.stats?.visit||0
 if(!models&&(!q.title.toLowerCase().includes(search.toLowerCase())||filter&&+filter!==+x.published))return ''
 const status=models?'Modelo':x.published?(x.changed?'Publicado · em edição':'Publicado'):'Rascunho'
 const nums=page===3?[['Contatos',x.leads]]:[['Visitas',n],['Conversão',pct(x.paid?.buyers,n)],['Vendas',x.paid?.sales]]
 return `<article class="qtile" data-index="${i}"><div class="qthumb" tabindex="0" role="button" aria-label="Visualizar ${esc(q.title)}" data-act="preview"><div class="screen" inert aria-hidden="true"></div><span>▷ Prévia</span></div>
 <div class="qinfo"><div class="qname"><small class="${x.published?'pill':'muted'}">${status}</small> ${x.ab?'<small class="pill">A/B ativo</small>':''}
 <h3 title="${esc(q.title)}">${esc(q.title)}</h3><small class="muted">${q.steps.length} etapas ${x.updated?' · Editado em '+date(x.updated):''}</small></div>
 ${models?'<div class="qbar">'+btn('Usar modelo',i?'course':'new','blue')+'</div>':'<div class="qnums muted">'+nums.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+'</div><div class="qline">'+(page===3?btn('Ver contatos','leads','blue'):page===2?btn('Ver funil','report','blue'):btn('Editar','edit','blue')+btn('Visualizar','preview'))+(x.published?btn('Copiar link','link'):'')+'<button class="qmore" aria-label="Mais ações" data-act="menu">•••</button></div><div hidden class="qmenu">'+btn('Editar quiz','edit')+btn('Renomear','rename')+btn('Duplicar','copy')+btn('Resultados','report')+btn('Contatos','leads')+(x.published?btn('Despublicar','hide'):btn('Excluir','archive','warn'))+'</div>'}
 </div></article>`
 }).join('')||'<div class="panel pad">Nenhum quiz encontrado.</div>'
 for(const card of root.querySelectorAll('.qtile')){
 const q=data[card.dataset.index].draft,v=card.querySelector('.screen')
 const thumb=card.querySelector('.qthumb'),sample=structuredClone(q)
 const draw=n=>{v.innerHTML=markup(sample,n).replaceAll('preload="metadata"','preload="none"')}
 theme(v,q);draw(0)
 if(q.steps.length>1&&matchMedia('(hover:hover)').matches){
 thumb.onmousemove=e=>{
 const rect=thumb.getBoundingClientRect(),n=Math.min(q.steps.length-1,Math.max(0,Math.floor((e.clientX-rect.left)/rect.width*q.steps.length)))
 if(thumb.dataset.step!==String(n)){thumb.dataset.step=n;draw(n);thumb.lastChild.textContent=(n+1)+' / '+q.steps.length}
 }
 thumb.onmouseleave=()=>{thumb.dataset.step='0';draw(0);thumb.lastChild.textContent='▷ Prévia'}
 }
 card.querySelector('.qthumb').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.currentTarget.click()}}
 }
 }
 cards()
 root.onclick=async e=>{
 if(e.target.closest('.viewer'))return
 const b=e.target.closest('[data-act]'),a=b?.dataset.act,card=b?.closest('article'),x=data[card?.dataset.index]
 for(const el of root.querySelectorAll('.qmenu'))el.hidden=!(a==='menu'&&card.contains(el)&&el.hidden)
 if(!b||a==='menu')return
 if(a.startsWith('view')){page=+a.slice(-1);layout();return}
 if(a==='list'||a==='grid'){rows=a==='list';layout();return}
 if(a==='apply'){
 const [l,h]=root.querySelectorAll('#qDates input')
 if(!l.value||!h.value||l.value>h.value)return alert('Revise as datas.')
 from=l.value;to=h.value;period='custom';return home()
 }
 if(a==='archive'||a==='rename'){
 const body={id:x.id,rev:x.rev,op:a}
 if(a==='archive'){
 if(!confirm('Excluir “'+x.draft.title+'” da lista? O endereço permanecerá reservado e os dados serão preservados.'))return
 }else{
 const title=prompt('Nome do quiz',x.draft.title)?.trim()
 if(!title)return
 if(title.length>100)return alert('Use até 100 caracteres.')
 Object.assign(body,{op:'save',slug:x.slug,draft:{...x.draft,title}})
 }
 try{await api(body);await home()}catch(err){alert(err.message)}
 return
 }
 if(a==='report'||a==='leads')return report(x,a==='leads')
 if(a==='course'){page=0;return edit({draft:course(),slug:'curso-'+uid().slice(0,8)})}
 if(a==='new'||a==='course')page=0
 if(a==='new')return edit({draft:template(),slug:'quiz-'+uid().slice(0,8)})
 if(a==='edit')return edit(structuredClone(x))
 if(a==='preview')return preview(root,x.draft)
 if(a==='copy'){const draft=structuredClone(x.draft);draft.title=draft.title.slice(0,90)+' · Cópia';return edit({draft,slug:'copia-'+uid().slice(0,8)})}
 if(a==='link'){try{await navigator.clipboard.writeText(publicLink(x));b.textContent='Copiado ✓'}catch{prompt('Copie o link',publicLink(x))}}
 if(a==='hide'&&confirm('Retirar o quiz do ar e manter o rascunho?'))try{await api({...x,op:'hide'});await home()}catch(err){alert(err.message)}
 }
 }
 async function report(x,contacts,offset=0){
 const v=document.createElement('div');v.className='viewer'
 v.innerHTML='<div class="report"><div class="qbar"><h2 class="push">'+esc(x.draft.title)+' · '+(contacts?'Contatos':'Resultados')+'</h2>'+btn('Fechar','close')+'</div><section>Carregando…</section></div>'
 const panel=v.querySelector('section')
 root.append(v)
 let rows=[]
 v.onclick=async e=>{
 e.stopPropagation()
 const a=e.target.dataset.act
 if(!a)return
 if(a==='close')return v.remove()
 try{
 if(a==='forget'||a==='handled'){
 const r=rows[+e.target.closest('article').dataset.row]
 if(a==='forget'&&!confirm('Apagar definitivamente este contato?'))return
 await api({id:x.id,op:a,contact:r.id,handled:!r.handled})
 }
 v.remove();report(x,true,offset+(a==='more'?100:a==='prev'?-100:0))
 }catch(err){alert(err.message)}
 }
 try{
 const data=await api({op:contacts?'contacts':'insights',id:x.id,offset,...range()})
 if(contacts){
 rows=data
 panel.innerHTML='<p>Contatos autorizados · confira as vendas antes de retomar a conversa.</p>'+rows.map((r,j)=>{
 const tel=r.phone||''
 return `<article data-row="${j}" class="panel pad"><b>${esc(r.name)}</b> · ${new Date(r.created).toLocaleString('pt-BR')}<div class="qbar">${tel?'<a target="_blank" rel="noopener" href="https://wa.me/'+(tel.length<=11?'55':'')+esc(tel)+'">WhatsApp · '+esc(tel)+'</a>':''}${r.email?'<a href="mailto:'+encodeURIComponent(r.email)+'">'+esc(r.email)+'</a>':''}${btn(r.handled?'✓ Atendido · reabrir':'Marcar atendido','handled')}${btn('Excluir','forget')}</div><small>${esc(r.consent)}</small></article>`
 }).join('')+(rows.length?'':'Nenhum contato nesta página.')+(offset?btn('Anterior','prev'):'')+(rows.length===100?btn('Mais','more'):'')
 return
 }
 const charts=[]
 const reports=await api({op:'vsl',id:x.id,...range()}).catch(()=>null)
 const segments=data.segments||[],rate=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—'
 panel.innerHTML='<p>Abandono após 30 minutos sem avanço. Tempo médio de quem avançou. Cada publicação inicia uma nova comparação.</p>'
 if(!reports)panel.innerHTML+='<p>Retenção de vídeo indisponível no momento.</p>'
 if(!segments.length)panel.innerHTML+='<p>Ainda não há visitas registradas.</p>'
 for(const edition of new Set(segments.map(t=>t.edition))){
 panel.innerHTML+='<h2>'+(edition===x.draft.edition?'Última publicação':'Versão '+esc(edition?.slice(0,8)||'inicial'))+'</h2>'
 for(const variant of ['A','B']){
 const match=r=>r.variant===variant&&r.edition===edition,group=segments.filter(match)
 if(!group.length)continue
 const total=k=>group.reduce((sum,t)=>sum+t[k],0),visits=total('visits')
 const q=variant==='B'?x.draft.alt:x.draft
 const steps=(data.steps||[]).filter(match),idx=t=>q?.steps.findIndex(s=>s.id===t.step)??-1
 panel.innerHTML+=`<article class="panel pad"><h3>Variante ${variant} · ${visits} visitas · ${rate(total('completed'),visits)} chegaram à oferta · ${total('sales')} vendas · ${brl(total('gross')/visits)} por visita</h3>${group.map(t=>'<p>'+esc(t.campaign)+' · '+t.visits+' visitas · '+t.completed+' conclusões · '+t.sales+' vendas · '+brl(t.gross)+'</p>').join('')}${steps.sort((a,b)=>idx(a)-idx(b)).map(t=>{
 const s=q?.steps[idx(t)],answers=(data.choices||[]).filter(c=>match(c)&&c.step===t.step).sort((a,b)=>b.n-a.n)
 return '<div class="qtrack"><i style="width:'+Math.min(100,t.views*100/visits)+'%"></i></div><b>'+esc(s?.name||t.step)+'</b> · '+t.views+' visitas '+(s?.type==='offer'?'':' · '+t.advanced+' avanços · '+t.dropped+' abandonos ('+rate(t.dropped,t.views)+') · '+(t.seconds??'—')+' s')+'<p class="muted">'+answers.map(c=>esc(c.label)+' ('+c.n+')').join(' · ')+'</p>'
 }).join('')}</article>`
 for(const row of (reports||[]).filter(match)){
 panel.insertAdjacentHTML('beforeend','<div data-chart="'+charts.length+'"></div>');charts.push(row)
 }
 }
 }
 charts.forEach((row,i)=>retention(panel.querySelector('[data-chart="'+i+'"]'),row))
 }catch(err){panel.textContent=err.message}
 }
 function edit(x){
 const base=x.draft;let q=base,bi=0,dragBlock=-1
 let i=0,tab=3,wide=false,dirty=!x.id,busy=false,drag=-1
 root.innerHTML=`<div class="edit"><div class="top">${btn('← Voltar','exit')}<input aria-label="Título do quiz" maxlength="100" data-q="title" value="${esc(q.title)}"><span class="push muted" role="status"></span>${btn('Salvar rascunho','save')}${btn('Visualizar','preview')}${btn('Publicar','publish','blue')}</div>
 <div class="workspace"><div class="side" id="qSteps"></div><div class="canvas"><div class="qbar" style="justify-content:center">${btn('Celular','mobile')}${btn('Desktop','desktop')}</div><div class="screen"></div></div><div class="side" id="qFields"></div></div></div>`
 const $=s=>root.querySelector(s),note=t=>$('[role=status]').textContent=t
 const mark=()=>{dirty=true;note('Não salvo')}
 note(dirty?'Novo rascunho':'Salvo')
 function show(){
 const v=$('.screen');v.classList.toggle('wide',wide);theme(v,q)
 v.innerHTML=markup(q,i,[],i>0,{nome:'Victor',negocio:'Comércio',objetivo:'WhatsApp',pontos:2})
 if(tab===3)v.querySelector('[data-block="'+bi+'"]')?.classList.add('picked')
 for(const a of ['desktop','mobile'])$('[data-act='+a+']').classList.toggle('sel',wide===(a==='desktop'))
 }
 function stages(){
 $('#qSteps').innerHTML=`<div class="qbar">${btn('Versão A','A',q===base?'blue':'')}${btn(base.alt?'Versão B':'＋ Teste A/B','B',q!==base?'blue':'')}${base.alt?btn('Remover B','endB'):''}</div>${base.alt?'<small>Divisão aleatória 50/50 por sessão. Publicar inclui A e B.</small>':''}<h2>Etapas</h2>${q.steps.map((s,n)=>`<button draggable="true" class="step ${n===i?'blue':''}" data-index="${n}" data-act="select"><b>⠿ ${String(n+1).padStart(2,'0')}</b>${esc(s.name)}</button>`).join('')}
 <div class="qbar">${btn('↑','up')}${btn('↓','down')}${btn('Duplicar','duplicate')}${btn('Excluir','delete')}</div>
 <label>Adicionar etapa<select id="qType">${Object.entries(names).map(([k,v])=>'<option value="'+k+'" '+(k==='question'?'selected':'')+'>'+v+'</option>').join('')}</select></label>${btn('＋ Adicionar etapa','add')}
 <label>Endereço do quiz<input id="qSlug" maxlength="80" value="${esc(x.slug)}" ${x.id?'disabled':''}></label><small class="muted">quiz.victordotrafego.com.br/ · Defina antes de salvar. O link fica fixo após o primeiro salvamento.</small>`
 }
 const single=['vsl','title','body','action','lead','load']
 function upload(video=false,j=''){
 return `<label>${video?'Vídeo MP4/WebM · até 5 GB. Para retomar, selecione o mesmo arquivo neste navegador.':'Imagem ou GIF · 10 MB'}<input type="file" data-upload="${j}" accept="${video?'video/mp4,video/webm':'image/jpeg,image/png,image/gif,image/webp'}"></label><small>Mídia pública por link desde o envio.</small>`
 }
 function blockPanel(s){
 const list=blocks(s);bi=Math.min(bi,list.length-1)
 const b=list[bi],k=isVsl(b)?'vsl':b.kind,vi=list.findIndex(isVsl)
 const field=(title,key,number=false)=>`<label>${title}${number?'<input type="number" data-prop="'+key+'" value="'+esc(b[key])+'">':'<textarea maxlength="2000" data-prop="'+key+'">'+esc(b[key])+'</textarea>'}</label>`
 let out='<small class="muted">Arraste para ordenar ou clique na prévia para editar.</small>'+list.map((v,j)=>`<button draggable="true" data-bi="${j}" data-act="pick" data-index="${j}" class="piece ${j===bi?'sel':''}">⠿　${kinds[isVsl(v)?'vsl':v.kind]}${vi>=0&&j>vi?' · '+(v.display==='time'?stamp(+v.delay||0):v.display==='end'?'Fim':v.display==='now'?'Início':'Oferta'):''}</button>`).join('')
 out+='<div class="qbar">'+btn('↑','rise')+btn('↓','fall')+(!single.includes(k)?btn('Duplicar','cloneBlock'):'')+(!['title','action'].includes(k)?btn('Excluir','erase'):'')+'</div>'
 out+='<label>Inserir bloco<select id="kind">'+Object.entries(kinds).filter(([key])=>!(key==='vsl'&&(s.type!=='offer'||vi>=0))&&!(single.includes(key)&&list.some(t=>t.kind===key))&&!(key==='lead'&&['question','offer'].includes(s.type))).map(([key,v])=>'<option value="'+key+'">'+v+'</option>').join('')+'</select></label>'+btn('＋ Adicionar bloco','insert','blue')+'<h3>'+kinds[k]+'</h3>'
 if(vi>=0&&bi>vi)out+=schedule(b,'display','Exibição programada',true)
 if(k==='vsl')out+=upload(true)+settings(b)+'<label>Texto do botão de compra<input data-s="cta" maxlength="70" value="'+esc(s.cta)+'"></label><small>Use Visualizar para testar a reprodução e os horários sem registrar visitas.</small>'
 else if(['title','action','body'].includes(k))out+=btn('Editar conteúdo','tab0')
 else{
 if(['logo','image','video'].includes(k))out+=upload(k==='video')
 if(k!=='video')out+=field(['image','logo'].includes(k)?'Descrição da imagem':k==='score'?'Mensagem a partir do limite':'Texto','text')
 if(k==='quote')out+=field('Autor','author')
 if(k==='price')out+=field('Condições e garantia','guarantee')
 if(['score','chart'].includes(k))out+=field(k==='score'?'Limite de pontos':'Máximo do gráfico','limit',true)
 if(k==='score')out+=field('Mensagem abaixo do limite','low')
 }
 if(['video','vsl'].includes(k)&&b.src)out+='<label>Versão leve opcional · mesmo formato e duração<input type="file" data-upload="" data-mobile accept="video/mp4,video/webm"></label>'
 return out+'<label>Alinhamento<select data-prop="align">'+['center','left','right'].map((v,n)=>'<option value="'+v+'" '+(v===b.align?'selected':'')+'>'+['Centro','Esquerda','Direita'][n]+'</option>').join('')+'</select></label><small>Personalize com {{nome}}, {{negocio}}, {{objetivo}} ou {{pontos}}. Vincule as respostas em Lógica.</small>'
 }
 function swapBlock(from,to){
 const list=blocks(q.steps[i])
 if(from<0||to<0||to>=list.length||from===to)return
 list.splice(to,0,list.splice(from,1)[0]);bi=to;mark();fields();show()
 }
 function fields(){
 const s=q.steps[i],ask=s.type==='question'
 const input=(l,k,n,global=false)=>`<label>${l}<input maxlength="${n}" data-${global?'q':'s'}="${k}" value="${esc((global?q:s)[k])}"></label>`
 let html='<h2>Editar '+names[s.type].toLowerCase()+'</h2><div class="qbar">'+['Conteúdo','Estilo','Lógica','Blocos'].map((v,j)=>btn(v,'tab'+j,j===tab?'blue':'')).join('')+'</div>'
 if(tab===3)html+=blockPanel(s)
 else if(tab===0){
 html+=input('Nome da etapa','name',60)+input(ask?'Pergunta':'Título','title',200)+'<label>Texto de apoio<textarea maxlength="1800" data-s="body">'+esc(s.body)+'</textarea></label>'
 if(ask)html+=`<label>Tipo de resposta<select data-s="multi"><option value="0">Seleção única</option><option value="1" ${s.multi?'selected':''}>Seleção múltipla</option></select></label><b>Alternativas</b>
 ${s.options.map((o,j)=>`<div class="choice"><input aria-label="Ícone ${j+1}" maxlength="12" data-opt="${j}" data-field="icon" value="${esc(o.icon)}"><input aria-label="Alternativa ${j+1}" maxlength="110" data-opt="${j}" data-field="text" value="${esc(o.text)}"><button aria-label="Remover alternativa" data-act="remove" data-index="${j}">×</button></div><details><summary>Foto e pontuação · ${esc(o.text)}</summary>${upload(false,j)}${o.image?'<button data-act="clearPhoto" data-index="'+j+'">Remover imagem</button>':''}<label>Pontos<input type="number" min="-1000" max="1000" data-opt="${j}" data-field="points" value="${esc(o.points||0)}"></label></details>`).join('')}
 ${btn('＋ Adicionar alternativa','option')}${s.multi?'':'<label><input type="checkbox" data-s="auto" '+(s.auto?'checked':'')+'> Avançar ao responder</label>'}`
 if(!ask||s.multi||!s.auto)html+=input('Texto do botão','cta',70)
 if(s.type==='offer'){
 const slug=s.checkoutSlug||'trafego-descomplicado'
 const choices=checkouts.some(c=>c.slug===slug)?checkouts:[{name:slug+' (verificar vínculo)',slug},...checkouts]
 html+='<label>Checkout da oferta<select data-s="checkoutSlug">'+choices.map(c=>'<option value="'+esc(c.slug)+'" '+(slug===c.slug?'selected':'')+'>'+esc(c.name)+' · '+esc(c.slug)+'</option>').join('')+'</select></label><small>Publicar o quiz não habilita vendas.</small>'
 }
 }else if(tab===1)html+=input('Marca','brand',70,true)+input('Ícone de capa','icon',12,true)+'<label>Cor do quiz<input type="color" data-q="color" value="'+esc(q.color)+'"></label>'
 else html+=ask?`<label>Salvar resposta como<select data-s="variable">${['','negocio','objetivo','desafio','experiencia','orcamento'].map(v=>'<option value="'+v+'" '+(s.variable===v?'selected':'')+'>'+(v?'{{'+v+'}}':'Nenhuma')+'</option>').join('')}</select></label>`+'<p>Próxima etapa por resposta</p>'+s.options.map((o,j)=>`<label>${esc(o.text)}<select data-opt="${j}" data-field="next"><option value="">Seguir ordem</option>${q.steps.slice(i+1).map(t=>'<option value="'+t.id+'" '+(o.next===t.id?'selected':'')+'>'+esc(t.name)+'</option>').join('')}</select></label>`).join('')+(s.multi?'<small>Vale o primeiro desvio na ordem das alternativas marcadas.</small>':''):'<p>'+(s.type==='offer'?'Encaminha ao checkout.':'Avança para a etapa seguinte.')+'</p>'
 if(tab===1)html+=`<label>Fundo<input type="color" data-q="bg" value="${esc(q.bg||'#07132b')}"></label><label>Fonte<select data-q="font">${['Sistema','Georgia','Arial'].map((v,n)=>'<option value="'+n+'" '+(+q.font===n?'selected':'')+'>'+v+'</option>').join('')}</select></label><label>Cantos arredondados<input type="range" data-q="radius" min="0" max="34" value="${esc(q.radius??12)}"></label>`
 $('#qFields').innerHTML=html
 }
 function render(){stages();fields();show()}
 const editor=$('.edit')
 editor.onchange=async e=>{
 const el=e.target,j=el.dataset.upload,file=el.files?.[0]
 if(el.dataset.prop==='delay'){el.value=blocks(q.steps[i])[bi].delay;return}
 if(j==null||!file||busy)return
 const target=j===''?blocks(q.steps[i])[bi]:q.steps[i].options[j]
 const video=target.kind==='video'
 if(!video&&(!['image/png','image/jpeg','image/gif','image/webp'].includes(file.type)||file.size>10*1048576))return note('Use uma imagem de até 10 MB.')
 busy=true;editor.inert=true;note('Enviando…')
 const meter=document.createElement('progress')
 meter.max=100;meter.value=0;meter.setAttribute('aria-label','Envio do vídeo')
 try{
 let data
 if(video){
 el.after(meter)
 const {uploadVideo}=await import('/video-upload.js')
 const key=await uploadVideo(file,{scope:'quiz',parentKey:el.hasAttribute('data-mobile')?target.src.slice(1):undefined,target:q.steps[i].id,token:()=>token,progress:(p,msg)=>{meter.value=p;note(msg||'Enviando · '+p+'%')}})
 if(el.hasAttribute('data-mobile'))return note('Versão leve disponível para conexões lentas.')
 data={url:'/'+key}
 }else{
 const r=await fetch('/quiz-media',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':file.type},body:file})
 data=await r.json();if(!r.ok||!data.url)throw Error(data.error||'Falha no envio.')
 }
  target[j===''?'src':'image']=data.url;mark();fields();show()
 }catch(err){note(err.message)}finally{meter.remove();el.value='';busy=false;editor.inert=false}
 }
 editor.oninput=e=>{
 const el=e.target,d=el.dataset,s=q.steps[i]
 if(el.id==='qSlug'){x.slug=slugify(el.value);mark();return}
 if(el.closest(".canvas"))return
 if(d.prop)blocks(s)[bi][d.prop]=el.type==='checkbox'?el.checked:d.prop==='delay'?Math.min(86400,Math.max(0,Math.round(+el.value||0))):el.value
 else if(d.q)q[d.q]=el.value
 else if(d.s)s[d.s]=d.s==='multi'?!!+el.value:el.type==='checkbox'?el.checked:el.value
 else if(d.opt!=null)s.options[d.opt][d.field]=el.value
 else return
 if(d.prop==='delay')el.closest('label').firstChild.textContent='Tempo em segundos · '+stamp(blocks(s)[bi].delay)
 mark();show();if(d.s==='name')stages();if(['auto','multi'].includes(d.s)||['display','release'].includes(d.prop))fields()
 }
 function move(a,b){
 if(a<0||b<0||b>=q.steps.length||a===b)return
 q.steps.splice(b,0,q.steps.splice(a,1)[0]);i=b;mark();render()
 }
 editor.ondragstart=e=>{dragBlock=+(e.target.closest("[data-bi]")?.dataset.bi??-1);drag=+(e.target.closest('.step')?.dataset.index??-1)}
 editor.ondragover=e=>e.preventDefault()
 editor.ondrop=e=>{e.preventDefault();if(dragBlock>=0){swapBlock(dragBlock,+(e.target.closest("[data-bi]")?.dataset.bi??-1));dragBlock=-1;return}move(drag,+(e.target.closest('.step')?.dataset.index??-1));drag=-1}
 root.onclick=async e=>{
 if(busy||e.target.closest('.viewer'))return
 const piece=e.target.closest('.qb')
 if(piece){bi=+piece.dataset.block;tab=3;fields();show();$('#qFields').scrollTop=0;return}
 if(e.target.closest('.screen button'))return preview(root,q)
 const b=e.target.closest('[data-act]');if(!b)return
 const a=b.dataset.act,j=+b.dataset.index,s=q.steps[i]
 if(a==='A'||a==='B'||a==='endB'){
 if(a==='endB'){if(!confirm('Excluir a variante B do rascunho?'))return;delete base.alt;mark()}
 if(a==='B'&&!base.alt){base.alt=structuredClone(base);mark()}
 q=a==='B'?base.alt:base;bi=i=0;tab=3;$('[data-q=title]').value=q.title;render();return
 }
 if(a==='pick'){bi=j;fields();show();$('#qFields h3')?.scrollIntoView({block:'nearest'});return}
 if(a==='rise'||a==='fall')return swapBlock(bi,bi+(a==='rise'?-1:1))
 if(a==='erase'||a==='insert'||a==='cloneBlock'){
 const list=blocks(s)
 if(a==='erase'){if(isVsl(list[bi]))for(const t of list){delete t.display;delete t.delay}list.splice(bi,1);bi=Math.max(0,bi-1)}
 else{
 if(list.length>=32)return note('Limite de 32 blocos.')
 const kind=$('#kind').value
 const data=a==='cloneBlock'?structuredClone(list[bi]):{kind,text:({lead:'Receba orientações',load:'Preparando seu resultado…',chart:'Sua pontuação',price:'R$ 97,00',score:'Seu plano avançado',image:'',logo:''})[kind]??kinds[kind],limit:10,low:'Seu plano inicial'}
 bi=a==='cloneBlock'?bi+1:list.findIndex(t=>t.kind==='action')
 if(a==='insert'&&kind==='vsl'){
 bi=Math.min(bi,list.findIndex(t=>t.kind==='title')+1)
 Object.assign(data,{kind:'video',vsl:true,release:'end',autoPlay:true,bar:true,pause:true,resume:true,delay:0})
 }
 list.splice(bi,0,data)
 }
 mark();fields();show();return
 }
 if(a==='clearPhoto'){delete s.options[j].image;mark();fields();show();return}
 if(a==='exit'){if(!dirty||confirm('Descartar alterações não salvas?'))home();return}
 if(a==='preview')return preview(root,q)
 if(a==='save'||a==='publish'){
 if(!x.slug||x.slug.length<3)return note('Use ao menos 3 caracteres no endereço.')
 if(a==='publish')for(const version of [base,base.alt].filter(Boolean))for(const stage of version.steps){
 const list=blocks(stage),vi=list.findIndex(isVsl)
 if(vi<0)continue
 if(!list[vi].src)return note('Envie o vídeo da VSL antes de publicar.')
 if(stage.type!=='offer'||vi>=list.findIndex(t=>t.kind==='action'))return note('Coloque a VSL antes do botão na etapa Oferta.')
 }
 if(a==='publish'&&!confirm('Disponibilizar esta versão no link público?'))return
 busy=true;editor.inert=true;note('Salvando…')
 try{
 const saved=await api({id:x.id,rev:x.rev,slug:x.slug,draft:base,op:a});Object.assign(x,saved);if(saved.edition)base.edition=saved.edition;dirty=false;stages();note(a==='publish'?'Publicado ✓':'Salvo ✓')
 }catch(err){note(err.message)}finally{busy=false;editor.inert=false}
 return
 }
 if(a==='mobile'||a==='desktop'){wide=a==='desktop';show();return}
 if(a==='select'){i=j;bi=0;tab=3;render();return}
 if(a.startsWith('tab')){tab=+a.slice(-1);fields();show();return}
 if(a==='up'||a==='down')return move(i,i+(a==='up'?-1:1))
 if(a==='option'){if(s.options.length>=12)return note('Limite de 12 alternativas.');s.options.push({icon:'',text:'',next:''})}
 if(a==='remove')s.options.splice(j,1)
 if(a==='delete'){
 if(q.steps.length===1||!confirm('Excluir esta etapa e remover os desvios para ela?'))return
 q.steps.splice(i,1);i=Math.max(0,i-1);for(const t of q.steps)for(const o of t.options)if(o.next===s.id)o.next=''
 }
 if(a==='duplicate'||a==='add'){
 if(q.steps.length>=40)return note('Limite de 40 etapas.')
 const t=a==='duplicate'?{...structuredClone(s),id:uid()}:step($('#qType').value)
 if(t.type==='question'&&!t.options.length)t.options=[{icon:'',text:'Sim',next:''},{icon:'',text:'Não',next:''}]
 i+=s.type==='offer'&&t.type!=='offer'?0:1;q.steps.splice(i,0,t);tab=3
 }
 mark();render()
 }
 render()
 }
 await home()
}
