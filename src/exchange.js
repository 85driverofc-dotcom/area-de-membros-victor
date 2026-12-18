// Última taxa publicada, para estimativas de mídia, sem alterar os valores contábeis.
export async function usdQuote(){
 try{
 const r=await fetch('https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados/ultimos/1?formato=json',{cf:{cacheTtl:3600,cacheEverything:true},signal:AbortSignal.timeout(2800)})
 if(!r.ok)throw Error()
 const [item]=await r.json(),rate=Number(item.valor)
 if(!(rate>0&&rate<=1000)||!/^\d{2}\/\d{2}\/\d{4}$/.test(item.data))throw Error()
 return Response.json({rate,date:item.data},{headers:{'Cache-Control':'public,max-age=3600'}})
 }catch{return Response.json({error:'Cotação indisponível'},{status:503})}
}
