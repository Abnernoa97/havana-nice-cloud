import {createDrimeDisplayPreview} from './thumbnail';

// Gated best-effort pilot: one optional encoder/transfer in this web view.
// No backlog of source Files, no persistent local media, no retry of ambiguous writes.
// A busy slot is skipped; full coverage needs the historical repair owner.
let active=false;
export async function tryDisplayUpload(file:File,id:string,sha256:string,stillCurrent:()=>boolean=()=>true):Promise<void>{
 if(active||!/^[a-f0-9-]{36}$/i.test(id)||!/^[a-f0-9]{64}$/.test(sha256)||navigator.onLine===false||!stillCurrent())return;
 active=true;
 try{
  const preview=await createDrimeDisplayPreview(file);
  if(!preview||!stillCurrent())return;
  const response=await fetch('/api/drime/upload/display',{method:'POST',credentials:'same-origin',cache:'no-store',
   headers:{'content-type':'image/jpeg','x-drime-upload-id':id,'x-drime-sha256':sha256},
   body:preview.blob,signal:AbortSignal.timeout(120000)});
  await response.body?.cancel().catch(()=>{});
 }catch{/* Optional derivative, not an original upload failure. */}
 finally{active=false;}
}
