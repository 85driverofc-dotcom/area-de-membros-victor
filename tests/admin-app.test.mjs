import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const origin='https://admin.victordotrafego.com.br';
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(read('src/worker.js')).toString('base64'));
test('Admin mantém prévia, separa alunos e bloqueia cobrança direta',async()=>{
 const get=path=>worker.fetch(new Request(origin+path),{ASSETS:{fetch:()=>new Response('ok')}});
 assert.equal((await get('/')).status,200);
 assert.equal((await get('/checkout/curso?preview=1')).status,200);
 assert.equal((await get('/checkout/curso')).headers.get('Location'),'https://checkout.victordotrafego.com.br/checkout/curso');
 for(const path of ['/aluno/','/api/checkout/order','/api/checkout/card-order','/api/asaas/production-webhook'])assert.equal((await get(path)).status,404);
});
test('Instalação disponível só no domínio do painel',async()=>{
 const m=JSON.parse(read('public/admin.webmanifest'));
 assert.equal(m.display,'standalone');
 assert.equal(m.start_url,'/');
 for(const icon of m.icons){
  const b=readFileSync(new URL('../public'+icon.src,import.meta.url));
  assert.equal(b.readUInt32BE(16)+'x'+b.readUInt32BE(20),icon.sizes);
 }
 const listeners={},btn={hidden:true},links=[];
 let prompts=0;
 const context={window:{addEventListener:(k,f)=>listeners[k]=f},document:{querySelectorAll:()=>[btn],createElement:()=>({}),head:{append:x=>links.push(x)}},navigator:{},location:{origin:'https://example.org'}};
 const script=read('public/admin-install.js');
 vm.runInNewContext(script,context);
 assert.equal(links.length,0);
 context.location.origin=origin;
 vm.runInNewContext(script,context);
 assert.equal(links[0].href,'/admin.webmanifest');
 listeners.beforeinstallprompt({preventDefault(){},prompt(){prompts++}});
 assert.equal(btn.hidden,false);
 await btn.onclick();await btn.onclick();
 assert.equal(prompts,1);assert.equal(btn.hidden,true);
});
