import { useEffect, useState } from 'react';

type Result = {url: string|null; status:'idle'|'loading'|'ready'|'error'|'limited'};
type Job = {src:string; priority:number; signal:AbortSignal; finish:(result:Result)=>void; attempts:number; deadline:number; readyAt:number};
const queue:Job[]=[];
let active=0, nextStart=0, cooldownUntil=0;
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
  if(active>=2||!queue.length)return;
  const now=Date.now();
  const due=Math.max(nextStart,cooldownUntil);
  const available=queue.filter(j=>j.readyAt<=now).sort((a,b)=>b.priority-a.priority);
  if(now<due||!available.length){
    const earliest=Math.min(...queue.map(j=>Math.max(j.readyAt,due)),...queue.map(j=>j.deadline));
    timer=setTimeout(schedule,delay(earliest-now));return;
  }
  const job=available[0];queue.splice(queue.indexOf(job),1);
  active++;nextStart=now+750;
  void (async()=>{
    try{
      const response=await fetch(job.src,{credentials:'same-origin',signal:job.signal,cache:'no-store'});
      if(response.status===429){
        const header=Number(response.headers.get('retry-after')||60);
        const wait=Math.max(1,Math.min(3600,Number.isFinite(header)?header:60))*1000;
        if(response.body)await response.body.cancel().catch(()=>{});
        // Local admission is also 429; use the actual Retry-After, not repeated full-file fallback.
        cooldownUntil=Math.max(cooldownUntil,Date.now()+wait);
        job.attempts++;
        job.readyAt=cooldownUntil+Math.floor(Math.random()*250);
        if(job.attempts<6&&job.readyAt<job.deadline&&!job.signal.aborted)queue.push(job);
        else job.finish({url:null,status:'limited'});
        return;
      }
      if(!response.ok||!response.headers.get('content-type')?.startsWith('image/')){
        if(response.body)await response.body.cancel().catch(()=>{});
        job.finish({url:null,status:'error'});return;
      }
      // This endpoint is limited by the server to 1 MiB; never fetch originals here.
      const blob=await response.blob();
      if(job.signal.aborted||!blob.size||blob.size>1024*1024){job.finish({url:null,status:'error'});return;}
      job.finish({url:URL.createObjectURL(blob),status:'ready'});
    }catch{job.finish({url:null,status:job.signal.aborted?'idle':'error'});}
    finally{active--;schedule();}
  })();
  schedule();
}

/** One bounded in-memory queue per web view. No extra cache or persistence.
 * Callers use the existing authorized offline receipt before requesting a derivative.
 */
export function useDrimeRemoteImage(src:string|undefined, enabled:boolean, priority:number):Result {
  const [result,setResult]=useState<Result&{identity:string}>({identity:'',url:null,status:'idle'});
  const identity=enabled&&src?src:'';
  useEffect(()=>{
    if(!identity)return;
    const controller=new AbortController();
    let objectUrl:string|null=null;
    setResult({identity,url:null,status:'loading'});
    const job:Job={src:identity,priority,signal:controller.signal,attempts:0,readyAt:Date.now(),deadline:Date.now()+180000,finish:value=>{
      if(controller.signal.aborted){if(value.url)URL.revokeObjectURL(value.url);return;}
      objectUrl=value.url;setResult({...value,identity});
    }};
    queue.push(job);schedule();
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);schedule();};
  },[identity,priority]);
  return identity&&result.identity===identity?result:{url:null,status:identity?'loading':'idle'};
}
