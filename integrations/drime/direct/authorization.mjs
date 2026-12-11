// Direct-v2 control plane, not routed or bound to production yet.
// A transaction must atomically read/write the exact upload journal, with
// authenticated ownership resolved by the future server route, not by clients.
import { session, r2Scope, requireValue, integer } from '../transport-validation.mjs';
const HASH=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const MiB=1024*1024;
export function directGeometry(size,partBytes){
  requireValue(integer(size)&&size<=20_000_000_000&&(size>=5*MiB||partBytes===5*MiB)&&[5,16,32,64].some(n=>partBytes===n*MiB),'invalid_direct_geometry');
  return {size,partBytes,count:Math.ceil(size/partBytes)};
}
export function directPartLength(g,part){
  requireValue(integer(part)&&part<=g.count,'invalid_direct_part');
  return Math.min(g.partBytes,g.size-(part-1)*g.partBytes);
}
export function newDirectAuthorization({id,owner,sourceHash,size,partBytes,providerSession,approvedScope}){
  requireValue(UUID.test(id||'')&&typeof owner==='string'&&owner.length>0&&owner.length<=256&&HASH.test(sourceHash||'')&&HASH.test(approvedScope||''),'invalid_direct_identity');
  const remote=session(providerSession,true);
  const geometry=directGeometry(size,partBytes);
  requireValue(providerSession.partBytes===partBytes&&providerSession.file?.size===size,'direct_geometry_mismatch');
  return {version:2,id,owner,sourceHash,geometry,remote:{...remote},approvedScope,stage:'parts',parts:{}};
}
function authorized(j,owner,id){
  requireValue(j?.version===2&&j.id===id&&j.owner===owner&&j.stage==='parts','direct_not_authorized');
  return j;
}
function requestedParts(g,numbers){
  requireValue(Array.isArray(numbers)&&numbers.length>=1&&numbers.length<=2&&new Set(numbers).size===numbers.length,'invalid_direct_window');
  for(const part of numbers)directPartLength(g,part);
}
export async function verifyDirectSignedGrant(j,grant,now){
  const part=grant?.partNumber;
  const size=directPartLength(j.geometry,part);
  requireValue(await r2Scope(grant.url,j.remote.key,part,j.remote.uploadId)===j.approvedScope,'direct_scope_mismatch');
  const q=new URL(grant.url).searchParams;
  const single=k=>{requireValue(q.getAll(k).length===1,'invalid_direct_signature');return q.get(k);};
  const stamp=single('X-Amz-Date'),expiry=single('X-Amz-Expires'),headers=single('X-Amz-SignedHeaders');
  requireValue(/^\d{8}T\d{6}Z$/.test(stamp)&&/^\d{1,5}$/.test(expiry)&&['host','content-type;host'].includes(headers),'invalid_direct_grant');
  const issued=Date.parse(stamp.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,'$1-$2-$3T$4:$5:$6Z'));
  const seconds=Number(expiry);
  requireValue(Number.isFinite(issued)&&Number.isFinite(now)&&new Date(issued).toISOString().replace(/[-:]/g,'').replace('.000','')===stamp&&seconds>=1&&seconds<=86400&&issued<=now+60000&&issued>now-120000,'invalid_direct_grant');
  const providerExpiresAt=issued+seconds*1000,useBefore=Math.min(issued+120000,providerExpiresAt-30000);
  requireValue(useBefore>now,'expired_direct_grant');
  return {partNumber:part,url:grant.url,expectedBytes:size,providerExpiresAt,useBefore};
}
// reserve -> sign -> durable mark issued -> return only the exact grants.
// Any failure after reservation leaves a held part. No automatic regrant:
// an old bearer URL may remain usable for 24h even after local useBefore.
export async function issueDirectWindow({id,owner,numbers,attempt,approvedScope,transaction,sign,clock=()=>Date.now()}){
  requireValue(UUID.test(attempt||'')&&HASH.test(approvedScope||'')&&typeof transaction==='function'&&typeof sign==='function','invalid_direct_request');
  const reserved=await transaction(id,async tx=>{
    const j=authorized(await tx.get(),owner,id);
    requireValue(j.approvedScope===approvedScope,'direct_scope_changed');
    requestedParts(j.geometry,numbers);
    requireValue(Object.values(j.parts).filter(p=>p.phase==='reserved'||p.phase==='issued').length+numbers.length<=2,'direct_window_busy');
    requireValue(numbers.every(n=>!Object.hasOwn(j.parts,n)),'direct_part_already_claimed');
    const at=clock();
    const next={...j,parts:{...j.parts}};
    for(const n of numbers)next.parts[n]={phase:'reserved',attempt,reservedAt:at};
    await tx.put(next);
    return next;
  });
  // No token, URL, or signing response is persisted in the durable journal.
  const raw=await sign(reserved.remote,numbers);
  requireValue(Array.isArray(raw)&&raw.length===numbers.length&&new Set(raw.map(x=>x.partNumber)).size===numbers.length&&raw.every(x=>numbers.includes(x.partNumber)),'invalid_direct_signed_batch');
  const grants=await Promise.all(raw.map(g=>verifyDirectSignedGrant(reserved,g,clock())));
  await transaction(id,async tx=>{
    const j=authorized(await tx.get(),owner,id);
    requireValue(j.approvedScope===approvedScope&&j.remote.key===reserved.remote.key&&j.remote.uploadId===reserved.remote.uploadId,'direct_session_changed');
    const next={...j,parts:{...j.parts}};
    for(const g of grants){
      const p=j.parts[g.partNumber];
      requireValue(p?.phase==='reserved'&&p.attempt===attempt&&g.useBefore>clock(),'direct_reservation_changed');
      next.parts[g.partNumber]={...p,phase:'issued',providerExpiresAt:g.providerExpiresAt,useBefore:g.useBefore};
    }
    await tx.put(next);
  });
  return {version:2,id,scope:reserved.approvedScope,key:reserved.remote.key,uploadId:reserved.remote.uploadId,partBytes:reserved.geometry.partBytes,attempt,grants};
}
// Fixed provider path; server token remains inside injected transport.
// The provider's current wrapper is fixed at 5 MiB, so do not reuse its
// geometry-derived list normalization for the new protocol.
export function directSigner(transport){
  return async(remote,numbers)=>{
    const ids=session(remote,true);
    requireValue(Array.isArray(numbers)&&numbers.length>=1&&numbers.length<=2&&numbers.every(integer)&&new Set(numbers).size===numbers.length,'invalid_direct_window');
    const result=await transport.request('/s3/multipart/batch-sign-part-urls',{...ids,partNumbers:numbers});
    return result.urls;
  };
}
