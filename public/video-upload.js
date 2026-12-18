const max=5*1024**3
const tag=(d,i)=>String.fromCharCode(...new Uint8Array(d.buffer,d.byteOffset+i,4))
// Somente MP4 convencional com um mdat e índice final. Nunca recodifica o vídeo.
export async function fastStart(file){
 try{
 let pos=0,mdat,moov
 for(let count=0;pos<file.size&&count<128;count++){
 const d=new DataView(await file.slice(pos,pos+16).arrayBuffer()),name=tag(d,4)
 const size=d.getUint32(0)===1?Number(d.getBigUint64(8)):d.getUint32(0)
 if(!['ftyp','mdat','moov','free','skip','wide'].includes(name)||size<8||size>file.size-pos)return file
 if(name==='mdat'){if(mdat)return file;mdat={pos,size}}
 if(name==='moov'){
 if(!mdat||moov||size>16*1024**2||pos+size!==file.size||d.getUint32(0)===1)return file
 moov={pos,size}
 }
 pos+=size
 }
 if(!moov||!mdat)return file
 const d=new DataView(await file.slice(moov.pos).arrayBuffer())
 let found=false
 function fix(start,end,depth){
 if(depth>7)throw Error()
 for(let i=start;i<end;){
 const size=d.getUint32(i),type=tag(d,i+4)
 if(size<8||i+size>end||['mvex','saio','cmov','iloc','sinf'].includes(type))throw Error()
 if(['trak','mdia','minf','stbl'].includes(type))fix(i+8,i+size,depth+1)
 if(type==='stco'||type==='co64'){
 const stride=type==='stco'?4:8
 if(size!==16+stride*d.getUint32(i+12))throw Error()
 for(let j=i+16;j<i+size;j+=stride){
 const old=stride===4?d.getUint32(j):Number(d.getBigUint64(j)),offset=old+moov.size
 if(old<mdat.pos+8||old>=mdat.pos+mdat.size||stride===4&&offset>0xffffffff)throw Error()
 if(stride===4)d.setUint32(j,offset);else d.setBigUint64(j,BigInt(offset))
 found=true
 }
 }
 i+=size
 }
 }
 fix(8,moov.size,0)
 return found?new Blob([file.slice(0,mdat.pos),d,file.slice(mdat.pos,moov.pos)],{type:'video/mp4'}):file
 }catch{return file}
}
const digest=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
export async function uploadVideo(file,{scope,productId,target,parentKey,token,progress}){
 const ext=file.name.split('.').pop().toLowerCase()
 if(!file.size||file.size>max||!(ext==='mp4'||scope==='quiz'&&ext==='webm'))throw Error('Selecione '+(scope==='quiz'?'MP4 ou WebM':'MP4')+' de até 5 GB.')
 progress(0,'Preparando vídeo…')
 const source=ext==='mp4'?await fastStart(file):file
 const key='vt-upload:'+await digest(new Blob([JSON.stringify([scope,productId,target+(parentKey||""),file.name,file.size,file.lastModified]),source.slice(0,65536),source.slice(-65536)]))
 let state
 const clear=()=>{try{localStorage.removeItem(key)}catch{}}
 const persist=()=>{try{localStorage.setItem(key,JSON.stringify(state))}catch{}}
 try{
 for(const k of Object.keys(localStorage))if(k.startsWith('vt-upload:')&&JSON.parse(localStorage.getItem(k))?.ticket?.until<Date.now())localStorage.removeItem(k)
 state=JSON.parse(localStorage.getItem(key))
 }catch{}
 async function request(op,body,n,pct=0){
 for(let attempt=0;;attempt++){
 let r,result
 try{
 const headers={Authorization:'Bearer '+token(),'Content-Type':n?'application/octet-stream':'application/json'}
 if(n)headers['X-Part']=String(n)
 if(op!=='init')headers['X-Video-Session']=JSON.stringify(state.ticket)
 r=await fetch('/api/content/video/'+op,{method:n?'PUT':'POST',headers,body:n?body:JSON.stringify(body),signal:AbortSignal.timeout(n?300000:45000)})
 result=await r.json()
 if(r.ok)return result
 }catch{}
 if(r?.status===410)clear()
 if(r&&!r.ok&&r.status<500&&![408,429].includes(r.status))throw Error(result?.error||'Não foi possível enviar o vídeo.')
 if(attempt>=5)throw Error('Envio interrompido. Selecione o mesmo arquivo neste navegador para retomar.')
 progress(pct,'Conexão instável · '+pct+'% · tentando novamente…')
 await wait(1000*2**attempt)
 }
 }
 if(state?.ticket?.until>Date.now()&&state.ticket.size===source.size&&state.chunk===8388608&&Array.isArray(state.parts)){
 progress(0,'Conferindo partes salvas…')
 for(let i=0;i<state.parts.length;i++){
 if(state.parts[i].hash!==await digest(source.slice(i*state.chunk,(i+1)*state.chunk))){state=null;clear();break}
 }
 }else state=null
 if(!state){state={...await request('init',{scope,productId,parentKey,ext,size:file.size}),parts:[]};persist()}
 const {parts,chunk}=state
 const percent=()=>Math.min(99,Math.floor(parts.length*chunk/source.size*100))
 if(parts.length)progress(percent(),'Retomando · '+percent()+'%')
 while(parts.length*chunk<source.size){
 const n=parts.length+1,blob=source.slice((n-1)*chunk,n*chunk)
 const [part,hash]=await Promise.all([request('part',blob,n,percent()),digest(blob)])
 if(part.partNumber!==n||!part.etag)throw Error('Parte não confirmada. Selecione novamente o arquivo.')
 parts.push({...part,hash});persist();progress(percent())
 }
 progress(99,'Finalizando · 99%')
 const result=await request('finish',{parts:parts.map(({etag,partNumber})=>({etag,partNumber}))},null,99)
 if(result.key!==state.ticket.key||result.size!==file.size)throw Error('Falha ao conferir o vídeo.')
 clear();progress(100)
 return result.key
}
