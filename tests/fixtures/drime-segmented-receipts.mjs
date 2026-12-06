// Candidate only: not imported by production. A transaction adapter must
// provide atomic get/put and rollback on throw, with no external side effects.
export const SEGMENT_SIZE=32;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const ETAG=/^"[^"\r\n]{1,128}"$/;
const headKey=id=>'drime-upload:'+id;
const segmentKey=(id,index)=>'drime-receipts:'+id+':'+index;
export function createSegmentedReceipts(c,storage){
 function validPart(j,p,n){
  return Boolean(p&&p.PartNumber===n&&p.Size===c.expectedDrimePartSize(j,n)&&p.Size>0&&typeof p.ETag==='string'&&ETAG.test(p.ETag));
 }
 function validHead(id,h){
  if(!h||h.version!==2||h.segmentSize!==SEGMENT_SIZE||!h.journal)return false;
  const j=h.journal;
  if(!c.validDrimeSpec(j.spec)||j.spec.id!==id||j.stage!=='parts'||!j.session||
     j.session.partBytes!==c.DRIME_PART_BYTES||j.acknowledgedParts!==undefined||
     !Number.isSafeInteger(h.sealedCount)||h.sealedCount<0||!Array.isArray(h.active)||h.active.length>=SEGMENT_SIZE||
     !Number.isSafeInteger(j.nextPart)||j.nextPart<1||j.nextPart>Math.ceil(j.spec.size/c.DRIME_PART_BYTES)+1||
     h.sealedCount*SEGMENT_SIZE+h.active.length!==j.nextPart-1)return false;
  if(!h.active.every((p,i)=>validPart(j,p,h.sealedCount*SEGMENT_SIZE+i+1)))return false;
  if(j.nextPart===1&&j.lastPart)return false;
  if(j.nextPart>1&&(!j.lastPart||j.lastPart.part!==j.nextPart-1||!ETAG.test(j.lastPart.etag)))return false;
  if(h.active.length&&h.active.at(-1).ETag!==j.lastPart.etag)return false;
  return true;
 }
 function createHead(j){
  if(!j||j.nextPart!==1||j.pending||j.lastPart||!Array.isArray(j.acknowledgedParts)||j.acknowledgedParts.length!==0)throw Error('segmented_new_session_only');
  const journal={...j};delete journal.acknowledgedParts;
  const h={journal,version:2,segmentSize:SEGMENT_SIZE,sealedCount:0,active:[]};
  if(!validHead(j.spec.id,h))throw Error('invalid_segmented_head');
  return h;
 }
 async function claim(id,n,size,hash,attempt,now){
  if(!UUID.test(id))return 'reject';
  return storage.transaction(async tx=>{
   const h=await tx.get(headKey(id));
   if(!validHead(id,h))return 'reject';
   const result=c.claimDrimePart(h.journal,n,size,hash,attempt,now);
   if(result.kind==='send')await tx.put(headKey(id),{...h,journal:result.journal});
   return result.kind;
  });
 }
 async function acknowledge(id,n,attempt,etag,now){
  if(!UUID.test(id))return false;
  return storage.transaction(async tx=>{
   const h=await tx.get(headKey(id));
   if(!validHead(id,h)||h.journal.nextPart!==n)return false;
   const next=c.ackDrimePart(h.journal,attempt,n,etag,now);
   if(!next)return false;
   delete next.acknowledgedParts;
   const active=[...h.active,{PartNumber:n,ETag:etag,Size:c.expectedDrimePartSize(h.journal,n)}];
   let sealedCount=h.sealedCount;
   if(active.length===SEGMENT_SIZE){
    const key=segmentKey(id,sealedCount);
    if(await tx.get(key)!==undefined)throw Error('segment_already_exists');
    await tx.put(key,{id,index:sealedCount,parts:active});
    sealedCount++;
   }
   const updated={...h,journal:next,sealedCount,active:active.length===SEGMENT_SIZE?[]:active};
   if(!validHead(id,updated))throw Error('invalid_segmented_head');
   await tx.put(headKey(id),updated);
   return true;
  });
 }
 async function readComplete(id){
  if(!UUID.test(id))return null;
  return storage.transaction(async tx=>{
   const h=await tx.get(headKey(id));
   if(!validHead(id,h)||h.journal.pending||h.journal.nextPart!==Math.ceil(h.journal.spec.size/c.DRIME_PART_BYTES)+1)return null;
   const parts=[];
   for(let i=0;i<h.sealedCount;i++){
    const s=await tx.get(segmentKey(id,i));
    if(!s||s.id!==id||s.index!==i||!Array.isArray(s.parts)||s.parts.length!==SEGMENT_SIZE||
       !s.parts.every((p,n)=>validPart(h.journal,p,i*SEGMENT_SIZE+n+1)))return null;
    parts.push(...s.parts);
   }
   parts.push(...h.active);
   return c.completeDrimeParts(h.journal,parts)?parts:null;
  });
 }
 return {createHead,claim,acknowledge,readComplete};
}
