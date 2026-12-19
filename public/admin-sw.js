// Nenhum dado do painel é armazenado pelo service worker.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||req.mode!=='navigate'||new URL(req.url).pathname!=='/')return;
  event.respondWith(fetch(req).catch(()=>new Response(
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Victor Admin</title><body style="background:#090f1d;color:white;font:16px system-ui;text-align:center;padding:15vh 16px"><h1>Victor Admin</h1><p>Confira sua conexão com a internet.</p><a style="color:#80bbff" href="/">Tentar novamente</a></body></html>',
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});


// Encrypted Web Push: only the two supported, non-sensitive notification types.
self.addEventListener('push',event=>{
  let payload;
  try{payload=event.data?.json()}catch{return}
  if(!payload||!['Venda aprovada','Notificação de teste'].includes(payload.title)||typeof payload.body!=='string'||payload.body.length>100)return;
  event.waitUntil(self.registration.showNotification(payload.title,{
    body:payload.body,icon:'/admin-192.png',badge:'/admin-192.png',
    tag:typeof payload.tag==='string'?payload.tag:'victor-notification',renotify:false,data:{url:'/'}
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const panel=windows.find(client=>new URL(client.url).origin===self.location.origin&&new URL(client.url).pathname==='/');
    if(panel){await panel.focus();return}
    await self.clients.openWindow('/');
  })());
});
