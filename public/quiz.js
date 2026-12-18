const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const uid=()=>crypto.randomUUID()
const names={intro:'Boas-vindas',question:'Pergunta',result:'Resultado',offer:'Oferta'}
const css=`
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
function markup(q,index,chosen=[],back=false){
 const s=q.steps[index],question=s.type==='question',manual=s.multi||!s.auto
 return `<progress aria-label="Progresso" value="${index+1}" max="${q.steps.length}"></progress><i>${esc(q.brand)}</i><h1>${esc(s.title)}</h1>${s.body?'<p>'+esc(s.body)+'</p>':''}
 ${question?s.options.map((o,i)=>`<button data-answer="${i}" aria-pressed="${chosen.includes(i)}" class="${chosen.includes(i)?'sel':''}"><em>${esc(o.icon)}</em><span class="push">${esc(o.text)}</span>${chosen.includes(i)?'✓':'›'}</button>`).join(''):''}
 ${!question||manual?'<button class="cta" data-next '+(question&&!chosen.length?'disabled':'')+'>'+esc(s.cta||'Continuar')+'</button>':''}
 ${back?'<button class="back" data-back>‹ Voltar</button>':''}<small role="status"></small>`
}
function player(root,q,live){
 let index=0,chosen=[],history=[],busy=false,visit=uid()
 if(live)try{const key='quiz-'+live.id;visit=sessionStorage.getItem(key)||visit;sessionStorage.setItem(key,visit)}catch{}
 const send=async step=>{
 if(!live)return
 try{await fetch(live.api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({step,id:live.id,visit}),keepalive:true})}catch{}
 }
 function draw(){
 root.style.setProperty('--accent',q.color)
 root.innerHTML=markup(q,index,chosen,history.length)
 root.scrollTop=0
 }
 function enter(){draw();send(q.steps[index].id);if(q.steps[index].type==='offer')send('complete')}
 send('visit');enter()
 root.onclick=async e=>{
 const b=e.target.closest('button');if(!b||busy)return
 const s=q.steps[index]
 if(b.hasAttribute('data-back')){({index,chosen}=history.pop());enter();return}
 if(b.hasAttribute('data-answer')){
 const n=+b.dataset.answer
 chosen=s.multi?(chosen.includes(n)?chosen.filter(x=>x!==n):[...chosen,n]):[n]
 if(s.multi||!s.auto){draw();return}
 }
 if(s.type==='offer'){
 if(!live){root.querySelector('small').textContent='Prévia concluída. O checkout só abre no link publicado.';return}
 busy=true;b.textContent='Abrindo checkout…'
 const url=new URL('/checkout/trafego-descomplicado',location.origin)
 for(const [k,v] of new URLSearchParams(location.search))if(/^(utm_[a-z_]+|campaign_id|adset_id|ad_id|fbclid)$/.test(k)&&v.length<=500)url.searchParams.set(k,v)
 url.searchParams.set('quiz_id',live.id);url.searchParams.set('visit_id',visit)
 await Promise.race([send('checkout'),new Promise(r=>setTimeout(r,1600))]);location.assign(url);return
 }
 const dest=s.type==='question'?s.options.find((o,i)=>chosen.includes(i)&&o.next)?.next:null
 const next=dest?q.steps.findIndex(t=>t.id===dest):index+1
 if(next<=index||next>=q.steps.length){root.querySelector('small').textContent='Revise a próxima etapa no editor.';return}
 history.push({index,chosen});index=next;chosen=[];enter()
 }
}
const publicRoot=document.getElementById('quizRoot')
if(publicRoot){
 publicRoot.className='qz';publicRoot.innerHTML='<div class="screen">Carregando…</div>'
 const api='/api/quiz/'+location.pathname.split('/')[2]
 fetch(api).then(r=>r.json()).then(({quiz,id})=>{document.title=quiz.title;player(publicRoot.firstChild,quiz,{id,api})}).catch(()=>publicRoot.firstChild.textContent='Quiz indisponível no momento.')
}
const brl=c=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const slugify=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,54).replace(/^-|-$/g,'')
const publicLink=x=>'https://checkout.victordotrafego.com.br/quiz/'+x.slug
function preview(root,q){
 const v=document.createElement('div');v.className='viewer'
 v.innerHTML='<div class="qbar"><b class="push">Prévia · sem registro de visitas</b><button>Fechar prévia</button></div><div class="screen"></div>'
 root.append(v);v.querySelector('button').onclick=()=>v.remove();player(v.lastChild,q)
}
export async function studio(root,token){
 root.className='qz'
 async function api(body){
 const r=await fetch('/api/quizzes',{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined,cache:'no-store'})
 const d=await r.json();if(!r.ok)throw Error(d.error);return d
 }
 const btn=(text,action,cls='')=>`<button class="${cls}" data-act="${action}">${text}</button>`
 let items=[],filter='',search=''
 async function home(){
 root.onclick=null;root.innerHTML='Carregando quizzes…'
 try{items=await api()}catch(e){root.textContent=e.message;return}
 const total=fn=>items.reduce((n,x)=>n+(fn(x)||0),0)
 root.innerHTML=`<div class="qbar"><span class="push muted">Totais acumulados · sessões por aba</span>${btn('＋ Novo quiz','new','blue')}</div>
 <div class="grid stats">${[['Visitas',total(x=>x.stats?.visit)],['Conclusões',total(x=>x.stats?.complete)],['Vendas pagas',total(x=>x.paid.sales)],['Faturamento',brl(total(x=>x.paid.gross))]].map(([l,n])=>'<div class="panel pad"><span class="muted">'+l+'</span><strong class="big">'+n+'</strong></div>').join('')}</div>
 <div class="qbar"><h2 class="push">Meus quizzes</h2><input type="search" aria-label="Buscar quiz" placeholder="Buscar quiz" value="${esc(search)}"><select aria-label="Status"><option value="">Todos os status</option><option value="1">Publicado</option><option value="0">Rascunho</option></select></div><div class="grid" id="quizCards"></div>`
 const sel=root.querySelector('select');sel.value=filter;sel.onchange=()=>{filter=sel.value;cards()}
 root.querySelector('input').oninput=e=>{search=e.target.value;cards()}
 function cards(){
 root.querySelector('#quizCards').innerHTML=items.map((x,i)=>{
 const q=x.draft,n=x.stats?.visit||0,k=x.stats?.complete||0
 if(!q.title.toLowerCase().includes(search.toLowerCase())||filter&&+filter!==+x.published)return ''
 return `<article data-index="${i}" class="panel"><div class="cover" style="background:linear-gradient(135deg,#07173a,${esc(q.color)})">${esc(q.title)}<i>${esc(q.icon)}</i></div>
 <div class="pad"><div class="qbar"><b class="push">${q.steps.length} etapas</b><span class="${x.published?'pill':'muted'}">${x.published?(x.changed?'Publicado · alterações pendentes':'● Publicado'):'Rascunho'}</span></div>
 <p>${n} visitas · ${n?Math.round(k/n*100)+'% de conclusão':'Sem visitas'} · ${x.paid.sales} vendas</p>
 <div class="qbar">${btn('Editar quiz','edit','blue')}${btn('Visualizar','preview')}${btn('Duplicar','copy')}</div>
 ${x.published?'<div class="qbar"><a href="'+publicLink(x)+'" target="_blank" rel="noopener" style="color:#8ac4ff">Abrir link ↗</a>'+btn('Copiar link','link')+btn('Despublicar','hide')+'</div>':''}
 <details><summary>Desempenho por etapa</summary><p class="muted">Sessões por etapa do rascunho atual. O total inclui versões anteriores.</p>${q.steps.map(s=>'<p>'+esc(s.name)+' · '+(x.stats?.[s.id]||0)+'</p>').join('')}<p>Chegaram à oferta · ${k}</p><p>Cliques no checkout · ${x.stats?.checkout||0}</p><b>Receita paga · ${brl(x.paid.gross)}</b></details></div></article>`
 }).join('')||'<div class="panel pad">Nenhum quiz encontrado.</div>'
 }
 cards()
 root.onclick=async e=>{
 const b=e.target.closest('[data-act]');if(!b)return
 const a=b.dataset.act,x=items[b.closest('article')?.dataset.index]
 if(a==='new')return edit({draft:template(),slug:'quiz-'+uid().slice(0,8)})
 if(a==='edit')return edit(structuredClone(x))
 if(a==='preview')return preview(root,x.draft)
 if(a==='copy'){const draft=structuredClone(x.draft);draft.title=draft.title.slice(0,90)+' · Cópia';return edit({draft,slug:'copia-'+uid().slice(0,8)})}
 if(a==='link'){try{await navigator.clipboard.writeText(publicLink(x));b.textContent='Copiado ✓'}catch{prompt('Copie o link',publicLink(x))}}
 if(a==='hide'&&confirm('Retirar o quiz do ar e manter o rascunho?'))try{await api({...x,op:'hide'});await home()}catch(err){alert(err.message)}
 }
 }
 function edit(x){
 const q=x.draft
 let i=0,tab=0,wide=false,dirty=!x.id,busy=false,drag=-1
 root.innerHTML=`<div class="edit"><div class="top">${btn('← Voltar','exit')}<input aria-label="Título do quiz" maxlength="100" data-q="title" value="${esc(q.title)}"><span class="push muted" role="status"></span>${btn('Salvar rascunho','save')}${btn('Visualizar','preview')}${btn('Publicar','publish','blue')}</div>
 <div class="workspace"><div class="side" id="qSteps"></div><div class="canvas"><div class="qbar" style="justify-content:center">${btn('Celular','mobile')}${btn('Desktop','desktop')}</div><div class="screen"></div></div><div class="side" id="qFields"></div></div></div>`
 const $=s=>root.querySelector(s),note=t=>$('[role=status]').textContent=t
 const mark=()=>{dirty=true;note('Não salvo')}
 note(dirty?'Novo rascunho':'Salvo')
 function show(){
 const v=$('.screen');v.classList.toggle('wide',wide);v.style.setProperty('--accent',q.color)
 v.innerHTML=markup(q,i,[],i>0)
 for(const a of ['desktop','mobile'])$('[data-act='+a+']').classList.toggle('sel',wide===(a==='desktop'))
 }
 function stages(){
 $('#qSteps').innerHTML=`<h2>Etapas</h2>${q.steps.map((s,n)=>`<button draggable="true" class="step ${n===i?'blue':''}" data-index="${n}" data-act="select"><b>⠿ ${String(n+1).padStart(2,'0')}</b>${esc(s.name)}</button>`).join('')}
 <div class="qbar">${btn('↑','up')}${btn('↓','down')}${btn('Duplicar','duplicate')}${btn('Excluir','delete')}</div>
 <label>Adicionar etapa<select id="qType">${Object.entries(names).map(([k,v])=>'<option value="'+k+'" '+(k==='question'?'selected':'')+'>'+v+'</option>').join('')}</select></label>${btn('＋ Adicionar etapa','add')}
 <label>Endereço do quiz<input id="qSlug" maxlength="80" value="${esc(x.slug)}" ${x.id?'disabled':''}></label><small class="muted">Defina antes de salvar. O link fica fixo após o primeiro salvamento.</small>`
 }
 function fields(){
 const s=q.steps[i],ask=s.type==='question'
 const input=(l,k,n,global=false)=>`<label>${l}<input maxlength="${n}" data-${global?'q':'s'}="${k}" value="${esc((global?q:s)[k])}"></label>`
 let html='<h2>Editar '+names[s.type].toLowerCase()+'</h2><div class="qbar">'+['Conteúdo','Estilo','Lógica'].map((v,j)=>btn(v,'tab'+j,j===tab?'blue':'')).join('')+'</div>'
 if(tab===0){
 html+=input('Nome da etapa','name',60)+input(ask?'Pergunta':'Título','title',200)+'<label>Texto de apoio<textarea maxlength="1800" data-s="body">'+esc(s.body)+'</textarea></label>'
 if(ask)html+=`<label>Tipo de resposta<select data-s="multi"><option value="0">Seleção única</option><option value="1" ${s.multi?'selected':''}>Seleção múltipla</option></select></label><b>Alternativas</b>
 ${s.options.map((o,j)=>`<div class="choice"><input aria-label="Ícone ${j+1}" maxlength="12" data-opt="${j}" data-field="icon" value="${esc(o.icon)}"><input aria-label="Alternativa ${j+1}" maxlength="110" data-opt="${j}" data-field="text" value="${esc(o.text)}"><button aria-label="Remover alternativa" data-act="remove" data-index="${j}">×</button></div>`).join('')}
 ${btn('＋ Adicionar alternativa','option')}${s.multi?'':'<label><input type="checkbox" data-s="auto" '+(s.auto?'checked':'')+'> Avançar ao responder</label>'}`
 if(!ask||s.multi||!s.auto)html+=input('Texto do botão','cta',70)
 if(s.type==='offer')html+='<p class="muted">Checkout vinculado · Tráfego Descomplicado. Publicar o quiz não habilita vendas.</p>'
 }else if(tab===1)html+=input('Marca','brand',70,true)+input('Ícone de capa','icon',12,true)+'<label>Cor do quiz<input type="color" data-q="color" value="'+esc(q.color)+'"></label>'
 else html+=ask?'<p>Próxima etapa por resposta</p>'+s.options.map((o,j)=>`<label>${esc(o.text)}<select data-opt="${j}" data-field="next"><option value="">Seguir ordem</option>${q.steps.slice(i+1).map(t=>'<option value="'+t.id+'" '+(o.next===t.id?'selected':'')+'>'+esc(t.name)+'</option>').join('')}</select></label>`).join('')+(s.multi?'<small>Vale o primeiro desvio na ordem das alternativas marcadas.</small>':''):'<p>'+(s.type==='offer'?'Encaminha ao checkout.':'Avança para a etapa seguinte.')+'</p>'
 $('#qFields').innerHTML=html
 }
 function render(){stages();fields();show()}
 const editor=$('.edit')
 editor.oninput=e=>{
 const el=e.target,d=el.dataset,s=q.steps[i]
 if(el.id==='qSlug'){x.slug=slugify(el.value);mark();return}
 if(d.q)q[d.q]=el.value
 else if(d.s)s[d.s]=d.s==='multi'?!!+el.value:el.type==='checkbox'?el.checked:el.value
 else if(d.opt!=null)s.options[d.opt][d.field]=el.value
 else return
 mark();show();if(d.s==='name')stages();if(['auto','multi'].includes(d.s))fields()
 }
 function move(a,b){
 if(a<0||b<0||b>=q.steps.length||a===b)return
 q.steps.splice(b,0,q.steps.splice(a,1)[0]);i=b;mark();render()
 }
 editor.ondragstart=e=>{drag=+(e.target.closest('.step')?.dataset.index??-1)}
 editor.ondragover=e=>e.preventDefault()
 editor.ondrop=e=>{e.preventDefault();move(drag,+(e.target.closest('.step')?.dataset.index??-1));drag=-1}
 root.onclick=async e=>{
 if(busy||e.target.closest('.viewer'))return
 if(e.target.closest('.screen button'))return preview(root,q)
 const b=e.target.closest('[data-act]');if(!b)return
 const a=b.dataset.act,j=+b.dataset.index,s=q.steps[i]
 if(a==='exit'){if(!dirty||confirm('Descartar alterações não salvas?'))home();return}
 if(a==='preview')return preview(root,q)
 if(a==='save'||a==='publish'){
 if(!x.slug||x.slug.length<3)return note('Use ao menos 3 caracteres no endereço.')
 if(a==='publish'&&!confirm('Disponibilizar esta versão no link público?'))return
 busy=true;editor.inert=true;note('Salvando…')
 try{
 const saved=await api({id:x.id,rev:x.rev,slug:x.slug,draft:q,op:a});Object.assign(x,saved);dirty=false;stages();note(a==='publish'?'Publicado ✓':'Salvo ✓')
 }catch(err){note(err.message)}finally{busy=false;editor.inert=false}
 return
 }
 if(a==='mobile'||a==='desktop'){wide=a==='desktop';show();return}
 if(a==='select'){i=j;tab=0;render();return}
 if(a.startsWith('tab')){tab=+a.slice(-1);fields();return}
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
 i+=s.type==='offer'&&t.type!=='offer'?0:1;q.steps.splice(i,0,t);tab=0
 }
 mark();render()
 }
 render()
 }
 await home()
}
