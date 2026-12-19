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

