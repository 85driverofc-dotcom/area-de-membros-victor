(()=>{
  if(location.origin!=='https://admin.victordotrafego.com.br')return;
  const buttons=document.querySelectorAll('[data-install]');
  const standalone=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(/Mac/.test(navigator.platform||'')&&navigator.maxTouchPoints>1);
  const android=/Android/.test(navigator.userAgent);
  let promptEvent=null, installed=standalone;
  function update(event=null){
    promptEvent=event;
    buttons.forEach(button=>button.hidden=installed||!(event||ios||android));
  }
  function showGuide(){
    const dialog=document.getElementById('installGuide');
    if(!dialog)return;
    document.getElementById('installIntro').textContent=ios?'Abra o painel pelo Safari e siga estes passos:':'Abra o menu do navegador e siga estes passos:';
    const steps=ios?['Toque no botão Compartilhar (quadrado com seta para cima).','Escolha Adicionar à Tela de Início.','Confirme em Adicionar e abra o ícone Victor Admin.']:['Toque no menu de três pontos do navegador.','Escolha Instalar aplicativo ou Adicionar à tela inicial.','Confirme e abra o ícone Victor Admin.'];
    document.getElementById('installSteps').replaceChildren(...steps.map(text=>{const li=document.createElement('li');li.textContent=text;return li}));
    document.getElementById('closeInstallGuide').onclick=()=>dialog.close();
    if(!dialog.open)dialog.showModal();
  }
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    update(event);
  });
  window.addEventListener('appinstalled',()=>{installed=true;update()});
  buttons.forEach(button=>button.onclick=async()=>{
    if(installed)return;
    if(!promptEvent){showGuide();return}
    const event=promptEvent;
    update();
    try{await event.prompt();const choice=await event.userChoice;if(choice?.outcome==='accepted'){installed=true;update()}}
    catch{showGuide()}
  });
  update();
  const manifest=document.createElement('link');
  manifest.rel='manifest';
  manifest.href='/admin.webmanifest';
  document.head.append(manifest);
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/admin-sw.js',{updateViaCache:'none'}).catch(()=>console.warn('Instalação indisponível.'));
})();

;(()=>{
 const profile=document.querySelector?.('.topbar .profile')
 if(!profile)return
 const key='victor.admin.theme',html=document.documentElement
 const style=document.createElement('style')
 style.textContent=`
 .vaTheme{display:inline-flex;align-items:center;gap:4px;background:#0b1629;border:1px solid var(--border);border-radius:12px;padding:3px;margin-right:8px}
 .vaTheme button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:36px;height:33px;padding:0 10px;border:0;background:transparent;color:var(--muted);font-size:13px;font-weight:600}
 .vaTheme button[aria-pressed=true]{background:#233d64;color:#e2efff}
 .vaTheme button:hover{color:var(--blue)}
 .vaTheme button:focus-visible{outline:2px solid var(--blue)}
 @media(max-width:640px){.vaTheme span{display:none}.vaTheme{margin-right:0}.topbar .crumb{display:none}}
 html[data-va=light]{color-scheme:light;--bg:#f3f6fc;--panel:#fff;--border:#d4deec;--text:#13233c;--muted:#50647f;--blue:#195bd1}
 html[data-va=light] body{background:linear-gradient(145deg,#f8faff,#edf3fc);min-height:100vh}
 html[data-va=light] :is(.auth,.qz .edit,.qz .viewer){background:var(--bg)}
 html[data-va=light] :is(.vaTheme,.quick,.modulehead,.uploadarea,.productstats span,.coursecounts span,.studentnotice,.checkoutupload,.checkouttrustgrid,.integrationsecret,.testresult,.maSheet th,.maSheet tfoot td,.maFunnel,.qz .qtrack){background:#edf3fb;color:var(--text);border-color:var(--border)}
 html[data-va=light] :is(#sidebar,.card,.donutinner,.lessonrow,.maSheet,.maSheet td,.qz .panel,.qz .qtile,.qz .qmenu,.qz .side,.login,dialog){background:#fff;color:var(--text);border-color:var(--border);box-shadow:0 3px 14px #213c6810}
 html[data-va=light] :is(.topbar,.navfoot,.qz .top,.qz .qnav,.qz .qnums,.maFunnel footer,.maSheet tr,th,td){border-color:var(--border)}
 html[data-va=light] :is(.qz,.maSteps strong,.empty strong,.qz .qmetrics b,.qz .qnums b,.coursebody,.studentnotes,.integrationvalue,.asaasRow [role=status]){color:var(--text)}
 html[data-va=light] :is(.navgroup,.qz .muted,.qz label,.qz .qnav button,.metaAds small,.metaAds p,.maSteps button,.maFunnel header span,.maFunnel output,.maFunnel footer,.handle,.previewlabel,.previewlist h3){color:var(--muted)}
 html[data-va=light] :is(button,input,textarea,select):not(.primary,.blue,.sel,.active,.danger,.warn,.qthumb,.screen *,.checkoutmock *,.overlay,.vaTheme button,.nav button,.qnav button,.maSteps button,.maTabs button,.linkbutton){background:#fff;color:var(--text);border-color:var(--border)}
 html[data-va=light] .qz label :is(input:not([type=checkbox]),textarea,select):not(.screen *){color:var(--text)}
 html[data-va=light] :is(input,textarea)::placeholder{color:#62738b}
 html[data-va=light] :is(.nav button:hover,.quick:hover,.qz .qmenu button:hover,.maSheet tr:hover td,.maSheet .picked td){background:#f0f5ff;color:#174c99}
 html[data-va=light] :is(.vaTheme button[aria-pressed=true],.nav button.active,.avatar,.metricicon,.emptyicon,.stepnum,.studentavatar,.integrationsymbol,.productstatus,.lessonrow.selected,.pill,.maTabs button[aria-pressed=true],#sidebar .collapse[aria-pressed=true],.qz button.sel:not(.screen *),.qz .step.blue,.previewtools button.active){background:#dfebff;color:#114fb7;border-color:#a9c7f6}
 html[data-va=light] .qz .qnav button.current,html[data-va=light] :is(.metric .accent,.quick svg,.linkbutton,.metaAds code,.maSheet button:hover,.maSteps button:hover,.qz .viewer a,.metaAds>.maTabs:first-child [aria-pressed=true]){color:#1559c2}
 html[data-va=light] .maTabs button:not([aria-pressed=true]){background:transparent;color:var(--muted)}
 html[data-va=light] :is(.productstatus.active,.steprow.done .stepnum,.qz .pill){background:#dcf7ed;color:#07614b}
 html[data-va=light] :is(.positive,.metaAds .gain,.maFunnel footer strong,.asaasRow [data-state=ok],.qz .qmetrics>div:last-child b){color:#047056}
 html[data-va=light] :is(.error,.danger,.negative,.metaAds .loss,.asaasRow [data-state=error],.qz .qmenu button.warn){color:#b32340}
 html[data-va=light] :is(.integrationwarning,.productstatus.expired){background:#fff2d9;color:#865010}
 html[data-va=light] .qz .canvas{background:radial-gradient(#c4d2e6 1px,transparent 1px) 0 0/16px 16px #edf2f9}
 html[data-va=light] .qz .screen{color-scheme:dark;--text:#edf3ff;--muted:#a1b0c6}
 html[data-va=light] .qz .screen label{color:var(--sub)}
 html[data-va=light] .qz .screen label input{color:white}
 html[data-va=light] .qz .qthumb{background:linear-gradient(120deg,#dceaff,#b6d1f2)}
 html[data-va=light] .brandmark,html[data-va=light] .cover{color:white}
 html[data-va=light] .qz .qmenu{box-shadow:0 8px 30px #18385e30}
 `
 document.head.append(style)
 const group=document.createElement('div')
 group.className='vaTheme'
 group.setAttribute('role','group')
 group.setAttribute('aria-label','Tema do painel')
 const options=[['light','Claro','<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>'],['dark','Escuro','<path d="M20.5 14.2A9 9 0 0 1 9.8 3.5 9 9 0 1 0 20.5 14.2Z"/>']]
 function apply(mode){
  const light=mode==='light'
  html.dataset.va=light?'light':'dark'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',light?'#f3f6fc':'#090f1d')
  for(const b of group.children)b.setAttribute('aria-pressed',String(b.value===html.dataset.va))
 }
 for(const [value,label,icon] of options){
  const b=document.createElement('button')
  b.type='button';b.value=value;b.title='Modo '+label.toLowerCase()
  b.setAttribute('aria-label',b.title)
  b.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">'+icon+'</svg><span>'+label+'</span>'
  b.onclick=()=>{apply(value);try{localStorage.setItem(key,value)}catch{}}
  group.append(b)
 }
 profile.prepend(group)
 let saved
 try{saved=localStorage.getItem(key)}catch{}
 apply(saved)
 window.addEventListener('storage',e=>{if(e.key===key)apply(e.newValue)})
})()

