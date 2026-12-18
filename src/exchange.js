// Estimativa de mídia, sem alterar valores contábeis ou preços.
async function read(url){
 const r=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(3200)})
 if(!r.ok)throw Error()
 return r.json()
}
function quote(rate,date,source){
 if(!(rate>0&&rate<=1000)||!/^\d{2}\/\d{2}\/\d{4}$/.test(date))throw Error()
 return Response.json({rate,date,source},{headers:{'Cache-Control':'public,max-age=3600'}})
}
export async function usdQuote(){
 try{
 const [item]=await read('https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados/ultimos/1?formato=json')
 return quote(Number(item.valor),item.data,'BCB')
 }catch{
 try{
 const item=await read('https://api.frankfurter.dev/v1/latest?base=USD&symbols=BRL')
 if(item.base!=='USD'||item.amount!==1)throw Error()
 return quote(Number(item.rates.BRL),item.date.split('-').reverse().join('/'),'Frankfurter')
 }catch{return Response.json({error:'Cotação indisponível'},{status:503})}
 }
}
