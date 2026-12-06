import { useEffect, useState } from 'react';

type Result = {url: string|null; status:'idle'|'loading'|'ready'|'error'|'limited'};
type Job = {src:string; priority:number; signal:AbortSignal; finish:(result:Result)=>void; attempts:number; deadline:number; readyAt:number; maxBytes:number};
const queue:Job[]=[];
let active=0, nextStart=0, cooldownUntil=0;
let interval=750, successes=0, lastIncrease=0;
let timer:ReturnType<typeof setTimeout>|undefined;
const delay=(ms:number)=>Math.max(0,ms);
function schedule() {
  if(timer!==undefined){clearTimeout(timer);timer=undefined;}
  for(let i=queue.length-1;i>=0;i--){
    const j=queue[i];
    if(j.signal.aborted||Date.now()>=j.deadline){
      queue.splice(i,1);
      j.finish({url:null,status:j.signal.aborted?'idle':'limited'});
    }
  }
  if(active>=(interval<=500?3:2)||!queue.length)return;
  const now=Date.now();
  const due=Math.max(nextStart,cooldownUntil);
  const available=queue.filter(j=>j.readyAt<=now).sort((a,b)=>b.priority-a.priority);
  if(now<due||!available.length){
    const earliest=Math.min(...queue.map(j=>Math.max(j.readyAt,due)),...queue.map(j=>j.deadline));
    timer=setTimeout(schedule,delay(earliest-now));return;
  }
  const job=available[0];queue.splice(queue.indexOf(job),1);
  active++;nextStart=now+interval;
  void (async()=>{
    try{
      const response=await fetch(job.src,{credentials:'same-origin',signal:job.signal,cache:'no-store'});
      if(response.status===429){
        const header=Number(response.headers.get('retry-after')||60);
        const wait=Math.max(1,Math.min(3600,Number.isFinite(header)?header:60))*1000;
        if(response.body)await response.body.cancel().catch(()=>{});
        // Local admission is also 429; use the actual Retry-After, not repeated full-file fallback.
        const local=response.headers.get('x-hn-drime-admission')==='local';
        if(!local){cooldownUntil=Math.max(cooldownUntil,Date.now()+wait);interval=Math.min(1500,Math.max(750,interval*2));successes=0;lastIncrease=cooldownUntil;}
        job.attempts++;
        job.readyAt=Math.max(cooldownUntil,Date.now()+wait)+Math.floor(Math.random()*250);
        if(job.attempts<6&&job.readyAt<job.deadline&&!job.signal.aborted)queue.push(job);
        else job.finish({url:null,status:'limited'});
        return;
      }
      if(!response.ok||!response.headers.get('content-type')?.startsWith('image/')){
        if(response.body)await response.body.cancel().catch(()=>{});
        job.finish({url:null,status:'error'});return;
      }
      // Derivatives are capped at 1 MiB; only the actively opened photo can use a larger bound.
      const length=Number(response.headers.get('content-length')||0);
      if(length>job.maxBytes){if(response.body)await response.body.cancel().catch(()=>{});job.finish({url:null,status:'error'});return;}
      const reader=response.body?.getReader();
      if(!reader){job.finish({url:null,status:'error'});return;}
      let size=0;const parts:Uint8Array<ArrayBuffer>[]=[];
      try {for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>job.maxBytes)break;parts.push(new Uint8Array(value));}}finally{await reader.cancel().catch(()=>{});}
      const blob=new Blob(parts,{type:response.headers.get('content-type')||'image/jpeg'});
      if(job.signal.aborted||!blob.size||size>job.maxBytes||(length>0&&length!==size)){job.finish({url:null,status:'error'});return;}
      if(job.priority<3){successes++;if(successes>=16&&Date.now()-lastIncrease>=15000){interval=Math.max(500,interval-125);successes=0;lastIncrease=Date.now();}}
      job.finish({url:URL.createObjectURL(blob),status:'ready'});
    }catch{job.finish({url:null,status:job.signal.aborted?'idle':'error'});}
    finally{active--;schedule();}
  })();
  schedule();
}

/** One bounded in-memory queue per web view. No extra cache or persistence.
 * Callers use the existing authorized offline receipt before requesting a derivative.
 */
export function useDrimeRemoteImage(src:string|undefined, enabled:boolean, priority:number, proof:string, maxBytes=1024*1024):Result {
  const [result,setResult]=useState<Result&{identity:string}>({identity:'',url:null,status:'idle'});
  const identity=enabled&&src?JSON.stringify([src,proof]):'';
  useEffect(()=>{
    if(!identity||!src)return;
    const controller=new AbortController();
    let objectUrl:string|null=null;
    setResult({identity,url:null,status:'loading'});
    const job:Job={src,priority,signal:controller.signal,attempts:0,maxBytes,readyAt:Date.now(),deadline:Date.now()+180000,finish:value=>{
      if(controller.signal.aborted){if(value.url)URL.revokeObjectURL(value.url);return;}
      objectUrl=value.url;setResult({...value,identity});
    }};
    queue.push(job);schedule();
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);schedule();};
  },[identity,src,priority,maxBytes]);
  return identity&&result.identity===identity?result:{url:null,status:identity?'loading':'idle'};
}
