// Service Worker response handoff; storage and identity verification remain with the offline engine.
export type RetentionMemoryProof={key:string;size:number};
export type RetentionMemory={generation:number;put:(proof:RetentionMemoryProof,blob:Blob,generation:number)=>void};
export function subscribeRetentionHandoff<T extends {drimeThumbnail?:{size:number;sha256:string}}>(src:string,item:T,memory:RetentionMemory,proof:RetentionMemoryProof|string,epochNow:()=>number,offerGoogle:(item:T,blob:Blob,proof:string,current:()=>boolean)=>void,offerDrime:(item:T,blob:Blob,current:()=>boolean)=>void,verify:(blob:Blob,expected:{size:number;sha256:string})=>Promise<boolean>):(()=>void)|undefined{
  if(!navigator.serviceWorker)return;
  const google=typeof proof==='string',expected=item.drimeThumbnail,generation=memory.generation;
  if(!google&&!expected)return;
  const url=new URL(src,location.href).href;
  let active=true,expiry:ReturnType<typeof setTimeout>|undefined;
  const epoch=epochNow();
  const current=()=>generation===memory.generation&&epoch===epochNow();
  const stop=()=>{active=false;clearTimeout(expiry);navigator.serviceWorker.removeEventListener('message',receive);};
  const receive=(event:MessageEvent)=>{
    const data=event.data;
    if(!active||!current()||data?.type!==(google?'hn-google-thumbnail':'hn-drime-image')||
       data.url!==url||!(data.blob instanceof Blob))return;
    const blob=data.blob as Blob;
    if(typeof proof==='string'){
      if(data.proof===proof){offerGoogle(item,blob,proof,current);stop();}
      return;
    }
    if(!expected||blob.type!=='image/jpeg'||blob.size!==expected.size)return;
    void (async()=>{
      if(!await verify(blob,expected)||!active||!current())return;
      memory.put(proof,blob,generation);
      offerDrime(item,blob,current);stop();
    })().catch(()=>{});
  };
  navigator.serviceWorker.addEventListener('message',receive);
  return()=>{if(active&&!expiry)expiry=setTimeout(stop,10_000);};
}
