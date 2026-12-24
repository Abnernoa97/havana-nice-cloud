// Only decoded, authenticated JPEG candidates enter this local queue. The
// existing offline engine owns consent, receipts, quota and physical writes.
export type QueuedRetentionCandidate<T> = {item:T;blob:Blob;current:()=>boolean;epoch:number;retries?:number;googleProof?:string;gridProof?:string};
export const RETENTION_BATCH=16;
const MAX_RETRY_DELAY=30_000;
export function createThumbnailRetentionQueue<T>(epoch:()=>number,write:(batch:readonly QueuedRetentionCandidate<T>[],retry:(candidate:QueuedRetentionCandidate<T>)=>void)=>Promise<number>){
  type Candidate=QueuedRetentionCandidate<T>;
  type Pending={candidate:Candidate;due:number};
  const pending=new Map<string,Pending>();
  let timer:ReturnType<typeof setTimeout>|undefined,timerDue=Infinity,waiting=false;
  const valid=(candidate:Candidate)=>candidate.epoch===epoch()&&candidate.current();
  function schedule(hint?:number):void{
    if(waiting||!pending.size)return;
    let due=hint??Infinity;
    if(hint===undefined)for(const [key,entry] of pending){
      if(!valid(entry.candidate)){pending.delete(key);continue;}
      due=Math.min(due,entry.due);
    }
    if(!Number.isFinite(due)||timer!==undefined&&timerDue<=due)return;
    if(timer!==undefined)clearTimeout(timer);
    timerDue=due;
    timer=setTimeout(drain,Math.max(0,due-performance.now()));
  }
  function drain(){
    timer=undefined;timerDue=Infinity;
    const now=performance.now(),batch:[string,Pending][]=[];
    for(const [key,entry] of pending){
      if(!valid(entry.candidate)){pending.delete(key);continue;}
      if(entry.due<=now+1){batch.push([key,entry]);if(batch.length===RETENTION_BATCH)break;}
    }
    if(!batch.length){schedule();return;}
    waiting=true;
    const failed=new Set<Candidate>();
    void write(batch.map(([,entry])=>entry.candidate),candidate=>{failed.add(candidate);})
      .catch(()=>{for(const [,entry] of batch)failed.add(entry.candidate);})
      .finally(()=>{
        for(const [key,entry] of batch){
          const candidate=entry.candidate;
          if(pending.get(key)!==entry)continue;
          pending.delete(key);
          if(!failed.has(candidate)||!valid(candidate))continue;
          const retries=Math.min(9,(candidate.retries??0)+1);
          pending.set(key,{candidate:{...candidate,retries},due:performance.now()+Math.min(MAX_RETRY_DELAY,100*2**retries)});
        }
        waiting=false;schedule();
      });
  }
  return {
    offer(identity:string|null,candidate:Candidate):void{
      const {blob}=candidate;
      if(!identity||!valid(candidate)||blob.type!=='image/jpeg'||blob.size<4||blob.size>131072)return;
      const prior=pending.get(identity);
      if(prior&&valid(prior.candidate))return;
      const due=performance.now()+100;
      pending.set(identity,{candidate,due});schedule(due);
    },
  };
}
