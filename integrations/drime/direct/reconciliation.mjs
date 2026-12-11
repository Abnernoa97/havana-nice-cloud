// Inactive direct-v2 recovery contract. No mutation of legacy journals.
// A provider list proves a part exists with that ETag/size; it does not prove SHA-256.
import {session, integer, etag, requireValue} from '../transport-validation.mjs';
import {directPartLength} from './authorization.mjs';
const HASH=/^[a-f0-9]{64}$/;
const num=v=>typeof v==='string'&&/^[1-9][0-9]{0,15}$/.test(v)?Number(v):v;
export function measuredParts(g,raw){
 requireValue(Array.isArray(raw)&&raw.length<=g.count,'direct_invalid_list');
 const seen=new Set();
 return raw.map(p=>{
  const n=num(p?.PartNumber),size=num(p?.Size);
  const tag=etag(p?.ETag)?p.ETag:typeof p?.ETag==='string'&&/^[a-f0-9]{32}$/i.test(p.ETag)?'"'+p.ETag+'"':null;
  requireValue(integer(n)&&n<=g.count&&!seen.has(n)&&tag!==null,'direct_invalid_remote_part');
  seen.add(n);
  // Never synthesize a measured size from geometry.
  requireValue(integer(size)&&size===directPartLength(g,n),'direct_remote_size_unverified');
  return {PartNumber:n,ETag:tag,Size:size};
 }).sort((a,b)=>a.PartNumber-b.PartNumber);
}
export function directRemoteList(transport){
 return async remote=>(await transport.request('/s3/multipart/get-uploaded-parts',session(remote,true))).parts;
}
function owned(j,id,owner){
 requireValue(j?.version===2&&j.id===id&&j.owner===owner&&j.stage==='parts','direct_not_authorized');
 return j;
}
function identity(j){
 return JSON.stringify([j.version,j.id,j.owner,j.sourceHash,j.geometry,j.remote,j.approvedScope,j.stage,j.parts]);
}
function normalizeClient(g,receipts){
 requireValue(Array.isArray(receipts)&&receipts.length<=2,'direct_invalid_receipts');
 const map=new Map();
 for(const r of receipts){
  requireValue(integer(r?.part)&&r.part<=g.count&&!map.has(r.part)&&r.size===directPartLength(g,r.part)&&etag(r.etag)&&HASH.test(r.sha256||''),'direct_invalid_receipt');
  map.set(r.part,r);
 }
 return map;
}
// Read -> list exact remote session -> compare-and-set, no external IO inside write transaction.
// Unknown response or changing journal => no automatic retry or progress advancement.
export async function reconcileDirect({id,owner,transaction,list,receipts=[],clock=()=>Date.now()}){
 const before=await transaction(id,async tx=>owned(await tx.get(),id,owner));
 const client=normalizeClient(before.geometry,receipts);
 for(const [n] of client)requireValue(['issued','confirmed'].includes(before.parts[n]?.phase),'direct_unissued_receipt');
 const remote=measuredParts(before.geometry,await list(before.remote));
 const byPart=new Map(remote.map(r=>[r.PartNumber,r]));
 return transaction(id,async tx=>{
  const j=owned(await tx.get(),id,owner);
  requireValue(identity(j)===identity(before),'direct_journal_changed');
  const next={...j,parts:{...j.parts}};
  const conflict=remote.some(r=>!['issued','confirmed'].includes(j.parts[r.PartNumber]?.phase))||
   Object.entries(j.parts).some(([n,p])=>p.phase==='confirmed'&&(!byPart.has(Number(n))||byPart.get(Number(n)).ETag!==p.etag||byPart.get(Number(n)).Size!==p.size))||
   [...client].some(([n,r])=>byPart.has(n)&&byPart.get(n).ETag!==r.etag);
  if(conflict){
   // Freeze, do not silently discard receipts or overwrite remotely accepted bytes.
   await tx.put({...j,stage:'conflict'});
   return {status:'conflict',confirmed:[],missing:[],contentVerified:false};
  }
  const confirmed=[],missing=[],released=[];
  for(const [key,p] of Object.entries(j.parts)){
   const n=Number(key),r=byPart.get(n),c=client.get(n);
   if(p.phase==='confirmed'){
    confirmed.push({part:n,size:p.size,etag:p.etag,sha256:p.sha256??null,recovered:p.recovered===true});
   }else if(p.phase==='issued'&&r){
    const value={part:n,size:r.Size,etag:r.ETag,sha256:c?.sha256??null,recovered:!c};
    next.parts[n]={...p,phase:'confirmed',size:value.size,etag:value.etag,sha256:value.sha256,recovered:value.recovered,confirmedAt:clock()};
    confirmed.push(value);
   }else if(p.phase==='reserved'&&Number.isFinite(p.reservedAt)&&clock()-p.reservedAt>=120000&&!r&&!c){
    // The URL can only leave the control plane AFTER the durable transition
    // reserved -> issued. The same journal CAS invalidates an in-flight
    // signing attempt, so an obsolete signer cannot expose its result.
    // Only after a fresh authoritative list proves this part is absent.
    delete next.parts[n];released.push(n);
   }else if(p.phase==='issued'||p.phase==='reserved'){
    // Issued URLs may remain usable for 24h. Missing is NOT permission to send again.
    missing.push({part:n,phase:p.phase,providerExpiresAt:p.providerExpiresAt??null,retryAllowed:false});
   }
  }
  await tx.put(next);
  return {status:'reconciled',confirmed:confirmed.sort((a,b)=>a.part-b.part),missing,released:released.sort((a,b)=>a-b),contentVerified:false};
 });
}
// Completion is gated by the exact current remote ledger, not the old client receipts.
// This is only a plan: no actual complete/register operation in this fixture.
export async function prepareDirectCompletion({id,owner,transaction,list}){
 const before=await transaction(id,async tx=>{
  const j=owned(await tx.get(),id,owner);
  requireValue(Object.keys(j.parts).length===j.geometry.count&&Object.values(j.parts).every(p=>p.phase==='confirmed'),'direct_incomplete');
  const next={...j,stage:'checking_completion'};
  await tx.put(next);return next;
 });
 const remote=measuredParts(before.geometry,await list(before.remote));
 return transaction(id,async tx=>{
  const j=await tx.get();
  requireValue(identity(j)===identity(before),'direct_journal_changed');
  const valid=remote.length===j.geometry.count&&remote.every((r,i)=>r.PartNumber===i+1&&j.parts[r.PartNumber]?.etag===r.ETag&&j.parts[r.PartNumber]?.size===r.Size);
  if(!valid){await tx.put({...j,stage:'conflict'});return {status:'conflict'};}
  await tx.put({...j,stage:'completing'});
  return {status:'ready',parts:remote.map(({PartNumber,ETag})=>({PartNumber,ETag})),expectedSize:j.geometry.size,expectedHash:j.sourceHash,contentVerified:false};
 });
}
// No catalog publication until private identity and independently verified final digest.
export function directFinalProof(j,proof){
 return j?.version===2&&j.stage==='completing'&&proof?.privateEntry===true&&proof.verified===true&&proof.size===j.geometry.size&&proof.sha256===j.sourceHash&&proof.exactObject===true;
}
