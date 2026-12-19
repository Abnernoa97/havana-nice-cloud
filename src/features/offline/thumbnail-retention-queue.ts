// Only decoded, authenticated JPEG candidates enter this local queue. The
// existing offline engine remains the sole owner of consent, receipts, quota
// and physical writes. No network, React or database dependency here.
export type QueuedRetentionCandidate<T> = {item:T;blob:Blob;current:()=>boolean;epoch:number;retries?:number;googleProof?:string;gridProof?:string};
export const RETENTION_BATCH=16;
const DRIME_RETENTION_CAPACITY=512;
export function createThumbnailRetentionQueue<T>(epoch:()=>number,write:(batch:readonly QueuedRetentionCandidate<T>[],retry:(candidate:QueuedRetentionCandidate<T>)=>void)=>Promise<number>){
  type Candidate=QueuedRetentionCandidate<T>;
  const pending=new Map<string,Candidate>();
  let timer:ReturnType<typeof setTimeout>|undefined,waiting=false;
  const valid=(candidate:Candidate)=>candidate.epoch===epoch()&&candidate.current();
  function prune(){for(const [key,candidate] of pending)if(!valid(candidate))pending.delete(key);}
  function schedule():void{
    if(waiting||timer!==undefined||!pending.size)return;
    timer=setTimeout(()=>{
      timer=undefined;
      prune();
      if(!pending.size)return;
      waiting=true;
      const batch=[...pending.entries()].slice(0,RETENTION_BATCH);
      const failed=new Set<Candidate>();
      void write(batch.map(([,candidate])=>candidate),candidate=>{failed.add(candidate);})
        .catch(()=>{for(const [,candidate] of batch)failed.add(candidate);})
        .finally(()=>{
          for(const [key,candidate] of batch){
            if(pending.get(key)!==candidate)continue;
            pending.delete(key);
            if(!failed.has(candidate)||!valid(candidate))continue;
            if((candidate.retries??0)<2)pending.set(key,{...candidate,retries:(candidate.retries??0)+1});
            else console.warn('offline_thumbnail_retention_retry_exhausted');
          }
          waiting=false;schedule();
        });
    },100);
  }
  return {
    offer(identity:string|null,candidate:Candidate):void{
      const {blob}=candidate;
      if(!identity||!valid(candidate)||blob.type!=='image/jpeg'||blob.size<4||blob.size>131072)return;
      prune();
      if(pending.has(identity))return;
      let count=0;
      for(const value of pending.values())if(!!value.googleProof===!!candidate.googleProof)count++;
      if(count>=(candidate.googleProof?16:DRIME_RETENTION_CAPACITY)){
        console.warn('offline_thumbnail_retention_capacity');return;
      }
      pending.set(identity,candidate);schedule();
    },
  };
}
