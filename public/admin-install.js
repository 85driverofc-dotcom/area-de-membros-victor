(()=>{
  if(location.origin!=='https://admin.victordotrafego.com.br')return;
  const buttons=document.querySelectorAll('[data-install]');
  let promptEvent;
  function update(event){
    promptEvent=event;
    buttons.forEach(button=>button.hidden=!event);
  }
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    update(event);
  });
  window.addEventListener('appinstalled',()=>update(null));
  buttons.forEach(button=>button.onclick=async()=>{
    if(!promptEvent)return;
    const event=promptEvent;
    update(null);
    try{await event.prompt()}catch{alert('Abra o menu do navegador para instalar o Victor Admin.')}
  });
  const manifest=document.createElement('link');
  manifest.rel='manifest';
  manifest.href='/admin.webmanifest';
  document.head.append(manifest);
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/admin-sw.js',{updateViaCache:'none'}).catch(()=>console.warn('Instalação indisponível.'));
})();
