import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker from '../src/worker.js';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('const metaDecimal='),html.indexOf('function renderMetaAds(c)'));
const origin='https://admin.victordotrafego.com.br';
const from='2026-12-01',to='2026-12-07';
const current={impressions:'10000',inline_link_clicks:'500',actions:[{action_type:'landing_page_view',value:'300'},{action_type:'initiate_checkout',value:'60'},{action_type:'purchase',value:'10'}]};
const previous={impressions:'20000',inline_link_clicks:'800',actions:[{action_type:'landing_page_view',value:'500'},{action_type:'initiate_checkout',value:'70'},{action_type:'purchase',value:'14'}]};
const env={META_ADS_TOKEN:'fake',SUPABASE_SERVER_KEY:'sb_secret_test'};
const request=(url=origin+'/api/meta-ads?from='+from+'&to='+to+'&view=funnel')=>new Request(url,{headers:{Authorization:'Bearer mock'}});
test('Dashboard consulta apenas totais da Meta e pagamentos agregados, no mesmo intervalo',async t=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',(url,opts={})=>{
  if(url.includes('/admin_users?'))return Response.json([{}]);
  if(url.endsWith('/rpc/meta_paid_summary')){
   assert.deepEqual(JSON.parse(opts.body),{start_day:from,end_day:to,zone_name:'America/Los_Angeles'});
   return Response.json([{ad_id:'12345',orders:1},{ad_id:'67890',orders:2}]);
  }
  const p=new URL(url).searchParams;
  assert.equal(opts.headers.Authorization,'Bearer fake');
  assert.equal(opts.redirect,'manual');
  calls.push(p);
  if(!p.has('level'))return Response.json({name:'curso 01',currency:'USD',timezone_name:'America/Los_Angeles'});
  assert.equal(p.get('level'),'account');
  const range=JSON.parse(p.get('time_range'));
  assert.deepEqual(range,range.since===from?{since:from,until:to}:{since:'2026-11-24',until:'2026-11-30'});
  return Response.json({data:[range.since===from?current:previous]});
 });
 const response=await worker.fetch(request(),env);
 assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
 const d=await response.json();
 assert.deepEqual(d.total,current);assert.deepEqual(d.prev,previous);assert.equal(d.paidOrders,3);
 assert.equal(calls.length,3);assert.ok(!('campaign' in d)&&!('journey' in d)&&!('paid' in d));
});
test('Dashboard distingue pagamento indisponível de zero e exige acesso administrativo e intervalo válido',async t=>{
 let authorised=true,graph=0,unavailable=true;
 t.mock.method(globalThis,'fetch',(url,opts={})=>{
  if(url.includes('/admin_users?'))return Response.json(authorised?[{}]:[]);
  if(url.endsWith('/rpc/meta_paid_summary'))return unavailable?new Response(null,{status:503}):Response.json([]);
  graph++;
  const params=new URL(url).searchParams;
  return Response.json(params.has('level')?{data:[]}:{name:'curso 01',currency:'BRL',timezone_name:'America/Fortaleza'});
 });
 assert.equal((await (await worker.fetch(request(),env)).json()).paidOrders,null);
 unavailable=false;
 assert.equal((await (await worker.fetch(request(),env)).json()).paidOrders,0);
 const old=graph;authorised=false;
 assert.equal((await worker.fetch(request(),env)).status,403);
 assert.equal(graph,old);authorised=true;
 assert.equal((await worker.fetch(request(origin+'/api/meta-ads?from=2026-01-01&to=2026-12-07&view=funnel'),env)).status,400);
 assert.equal(graph,old);
});
const uiContext=(extra={})=>({esc:s=>String(s),shift:(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10),...extra});
test('O mesmo funil visual calcula taxas, compara períodos e separa compras atribuídas de pagamentos',()=>{
 const context=uiContext();
 const {metaMetrics,renderConversionFunnel,dashboardFunnelRange}=vm.runInNewContext(code+';({metaMetrics,renderConversionFunnel,dashboardFunnelRange})',context);
 const range={from,to,paidOrders:3,dashboard:true,timezone:'America/Los_Angeles'};
 const result=renderConversionFunnel(metaMetrics(current),metaMetrics(previous),range);
 for(const part of ['Impressões','Cliques no link','Visitas à página','Inícios de checkout','Compras Meta','5%','60%','20%','16,67%','Período anterior 14','Pagamentos identificados no checkout','<strong>3</strong>','Ver Meta Ads','01/12/2026','07/12/2026'])assert.ok(result.includes(part),part);
 const meta=renderConversionFunnel(metaMetrics(current),metaMetrics(previous),{...range,dashboard:false});
 assert.ok(meta.includes('16,67%'));assert.ok(!meta.includes('Ver Meta Ads'));
 assert.ok(renderConversionFunnel(metaMetrics({}),metaMetrics({}),{...range,paidOrders:null}).includes('Indisponível'));
 assert.equal(dashboardFunnelRange(null,to).from,'2026-09-09');
 assert.match(dashboardFunnelRange(null,to).rangeNote,/90 dias/);
 assert.equal(dashboardFunnelRange(['2026-01-01',to],to),null);
 assert.match(html,/id="dashboardFunnel"><\/div><div class="metrics"/);
 assert.match(html,/function funnel\(now,before\)\{return renderConversionFunnel/);
});
test('Carregamento do Dashboard é autenticado, tolera falha e impede resposta atrasada de sobrescrever novo filtro',async()=>{
 const calls=[],pending=[],flow={},retry={};
 let selected=[from,to];
 const host={innerHTML:'',isConnected:true,querySelector:q=>q==='.maFunnel'?flow:q==='[data-funnel-retry]'?retry:null};
 const context=uiContext({token:'session',page:'Dashboard',bounds:()=>selected,today:()=>to,sessionStorage:{getItem:()=>null},go(){},URLSearchParams,AbortController,setTimeout,clearTimeout,fetch:(url,opts)=>new Promise(resolve=>{calls.push({url,opts});pending.push(resolve)})});
 const load=vm.runInNewContext(code+';loadDashboardFunnel',context);
 const a=load(host);assert.match(host.innerHTML,/Consultando/);
 selected=['2026-12-07',to];const b=load(host);assert.ok(calls[0].opts.signal.aborted);
 assert.match(calls[1].url,/from=2026-12-07/);assert.equal(calls[1].opts.headers.Authorization,'Bearer session');
 const response={account:{timezone_name:'America/Fortaleza'},total:current,prev:previous,paidOrders:3};
 pending[1](Response.json(response));await b;assert.match(host.innerHTML,/07\/12\/2026/);
 const content=host.innerHTML;pending[0](Response.json(response));await a;assert.equal(host.innerHTML,content);
 const c=load(host);pending[2](Response.json({error:'Conexão indisponível'},{status:502}));await c;
 assert.match(host.innerHTML,/Conexão indisponível/);assert.match(host.innerHTML,/Tentar novamente/);
});
