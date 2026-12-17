import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('function renderIntegrations('),html.indexOf('function openEditor(t,row,productId)'));
test('Asaas consulta produção ao abrir, sem cobranças, e permite repetir após falha',async()=>{
 const button={},status={dataset:{}},requests=[];
 const panel={querySelector:q=>q==='button'?button:status};
 let connected=true;
 const render=new Function('fetch','token',code+';return renderIntegrations')(async(url,opts)=>{
  requests.push([url,opts.method||'GET',opts.headers.Authorization]);
  if(connected===null)throw Error();
  return Response.json({connected,environment:'production'});
 },'mock');
 const pending=render(panel);
 assert.equal(status.textContent,'Verificando...');
 assert.equal(button.disabled,true);
 await button.onclick();
 await pending;
 assert.equal(requests.length,1);
 assert.equal(status.textContent,'Ativo');
 for(connected of [false,null,true]){
  await button.onclick();
  assert.equal(status.textContent,connected?'Ativo':'Falha na conexão');
  assert.equal(button.disabled,false);
 }
 assert.equal(requests.length,4);
 for(const request of requests)assert.deepEqual(request,['/api/asaas/production-status','GET','Bearer mock']);
 assert.equal(panel.innerHTML.match(/<button/g).length,1);
});
