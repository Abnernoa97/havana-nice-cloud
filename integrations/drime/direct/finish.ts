import {DRIME_DIRECT_V2_PREFIX} from '../upload-admission';
import {DRIME_RESERVATION_KEY,DRIME_UPLOAD_PREFIX,DRIME_DELETE_PREFIX,validDrimeThumbnailBytes,safeDrimeThumbnail,catalogDrimeIdentity,projectDrimeMedia,safeDrimeRemote,sameIdentity,validDrimeSpec,type DrimeUploadSpec,type DrimeRemoteEntry,type DrimeMultipart,type DrimeUploadJournal,type DrimeThumbnailJournal,type DrimeThumbnail} from '../coordinator';
import type {DirectJournal} from './authorization.mjs';

type Session=DrimeMultipart & {version:2;approvedScope:string;checkedCompletion?:'v1'};
type Stored=DirectJournal & {spec:DrimeUploadSpec;providerSession:Session;updatedAt:number;completionAttempts?:number;completionClaim?:string;proofRetryAt?:number;registered?:DrimeRemoteEntry;item?:ReturnType<typeof projectDrimeMedia>;directThumbnail?:DrimeThumbnailJournal&{attached?:true;createdAt?:number;recoveryAttempts?:number;recoveryAt?:number}};
type Part={PartNumber:number;ETag:string;Size:number};
export type FinishPort={findThumbnailReceipt?(original:DrimeRemoteEntry,intent:{size:number;sha256:string}):Promise<DrimeRemoteEntry|null>;getQuota?():Promise<unknown>;storeSmall?(f:{name:string;size:number;mime:string},b:ArrayBuffer):Promise<DrimeRemoteEntry>;readStoredThumbnail?(o:DrimeRemoteEntry,t:DrimeThumbnail):Promise<Response>;directV2List?(s:Session):Promise<unknown>;directV2Complete?(s:Session,parts:Part[],mode?:'checked-v1'):Promise<unknown>;registerMultipart?(s:DrimeMultipart,sha256:string):Promise<DrimeRemoteEntry>;findRegisteredMultipart?(s:DrimeMultipart,sha256:string,known?:DrimeRemoteEntry):Promise<DrimeRemoteEntry|null>};
export type DirectCatalog={recoveryGate?:import('../display-preview').DisplayRecoveryAdmission;displayEnabled?:boolean;folderPrefix:string;mediaPrefix:string;revisionKey:string;writeRevision?:(tx:import('../display-preview').DisplayTx,from:string,to:string,key:string)=>Promise<unknown>;remoteIndex:(account:string,id:string)=>string;changed:(from:string,to:string,key:string)=>void};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
function owned(j:Stored|undefined,id:string,owner:string):j is Stored{
 return Boolean(j?.version===2&&j.id===id&&j.owner===owner&&validDrimeSpec(j.spec)&&j.spec.id===id&&
 j.sourceHash===j.spec.sha256&&j.geometry?.size===j.spec.size&&Number.isSafeInteger(j.geometry.partBytes)&&j.geometry.partBytes>0&&
 j.geometry.count===Math.ceil(j.spec.size/j.geometry.partBytes)&&j.providerSession?.version===2&&
 j.providerSession.kind==='multipart'&&j.providerSession.key===j.remote?.key&&j.providerSession.uploadId===j.remote?.uploadId&&
 HASH.test(j.approvedScope)&&j.providerSession.approvedScope===j.approvedScope&&j.providerSession.partBytes===j.geometry.partBytes&&
 j.providerSession.file?.filename===j.spec.name&&j.providerSession.file.size===j.spec.size&&j.providerSession.file.mime===j.spec.mime);
}
function same(j:Stored,k:Stored){
 return j.id===k.id&&j.owner===k.owner&&j.sourceHash===k.sourceHash&&
 JSON.stringify(j.spec)===JSON.stringify(k.spec)&&JSON.stringify(j.providerSession)===JSON.stringify(k.providerSession)&&
 JSON.stringify(j.geometry)===JSON.stringify(k.geometry)&&JSON.stringify(j.parts)===JSON.stringify(k.parts);
}
function expected(j:Stored):Part[]|null{
 if(Object.keys(j.parts).length!==j.geometry.count)return null;
 const result:Part[]=[];
 for(let n=1;n<=j.geometry.count;n++){
  const p=j.parts[n],size=Math.min(j.geometry.partBytes,j.geometry.size-(n-1)*j.geometry.partBytes);
  if(p?.phase!=='confirmed'||p.size!==size||typeof p.etag!=='string'||!/^"[^"\r\n]{1,128}"$/.test(p.etag))return null;
  result.push({PartNumber:n,ETag:p.etag,Size:size});
 }
 return result;
}
function matchParts(raw:unknown,parts:Part[]){
 return Array.isArray(raw)&&raw.length===parts.length&&raw.every((p,i)=>p?.PartNumber===parts[i].PartNumber&&p.ETag===parts[i].ETag&&p.Size===parts[i].Size);
}
function legacy(j:Stored,remote:DrimeRemoteEntry,stage:'verified'|'remote_saved'):DrimeUploadJournal{
 return {spec:j.spec,stage,remote,nextPart:j.geometry.count+1,updatedAt:j.updatedAt};
}
function receipt(j:Stored){
 const r=j.item;
 if(j.stage!=='catalogued'||!r||r.key!=='drime:'+j.id||r.storageProvider!=='drime'||r.accountId!=='drime:primary'||
 r.size!==j.spec.size||r.sha256Checksum!==j.sourceHash||!j.registered?.privateEntry||r.remoteId!==j.registered.remoteId)return {status:'pending'} as const;
 return {status:'catalogued',receipt:{id:j.id,size:r.size,sha256:j.sourceHash,remoteId:r.remoteId,
  privateEntry:true,exactObject:true,verified:true,catalogued:true}} as const;
}
// One registration mutation. A completion retry is allowed once, only on the
// same exact live multipart session with ALL confirmed measured parts, after
// a bounded wait. Empty/unknown lists never prove completion.
// Registration recovery is read-only and must prove exact object UUID and digest.
export async function finishDirect(storage:Pick<DurableObjectStorage,'transaction'|'get'>,service:FinishPort|undefined,
 enabled:boolean,id:string,owner:string,catalog:DirectCatalog,clock=()=>Date.now()){
 if(!UUID.test(id)||!HASH.test(owner))return {status:'invalid'} as const;
 const key=DRIME_DIRECT_V2_PREFIX+id;
 try{
  let j=await storage.get<Stored>(key);
  if(!owned(j,id,owner))return {status:'pending'} as const;
  if(j.stage==='catalogued')return receipt(j);
  if(!enabled||!service?.directV2List||!service.directV2Complete||!service.registerMultipart||!service.findRegisteredMultipart)return {status:'disabled'} as const;
  const advance=async(before:Stored,stage:string,registered?:DrimeRemoteEntry,completionAttempts?:number,completionClaim?:string)=>storage.transaction(async tx=>{
   const current=await tx.get<Stored>(key);
   if(!owned(current,id,owner)||current.stage!==before.stage||current.updatedAt!==before.updatedAt||current.completionAttempts!==before.completionAttempts||current.completionClaim!==before.completionClaim||current.proofRetryAt!==before.proofRetryAt||!same(current,before))return null;
   const next:Stored={...current,stage,updatedAt:clock(),...(registered?{registered}:{}),...(completionAttempts!==undefined?{completionAttempts}:{}),...(completionClaim!==undefined?{completionClaim}:{})};
   await tx.put(key,next);return next;
  });
  if(j.stage==='parts'){
   const parts=expected(j);
   if(!parts)return {status:'incomplete'} as const;
   if(j.providerSession.checkedCompletion==='v1'){
    // Claim before the bridge's single fresh listing. Only explicit proof
    // that its POST never started may release this exact claim.
    const claimed=await advance(j,'completing',undefined,1,crypto.randomUUID());
    if(!claimed)return {status:'pending'} as const;
    const completed=await service.directV2Complete(claimed.providerSession,parts,'checked-v1') as {bytesComplete?:boolean;notStarted?:string};
    if(completed?.bytesComplete!==true){
     const reason=completed?.notStarted;
     if(completed?.bytesComplete===false&&(reason==='list_incomplete'||reason==='list_unavailable'||reason==='conflict')){
      const restored=await storage.transaction(async tx=>{
       const current=await tx.get<Stored>(key);
       if(!owned(current,id,owner)||current.stage!=='completing'||current.completionClaim!==claimed.completionClaim||
         current.completionAttempts!==1||current.updatedAt!==claimed.updatedAt||!same(current,claimed))return false;
       const {completionClaim:_claim,completionAttempts:_attempt,...rest}=current;
       await tx.put(key,{...rest,stage:reason==='conflict'?'conflict':'parts',updatedAt:clock()});
       return true;
      });
      if(!restored)return {status:'pending'} as const;
      if(reason==='conflict')return {status:'conflict'} as const;
      return {status:'pending',phase:reason} as const;
     }
     return {status:'pending'} as const;
    }
    const next=await advance(claimed,'bytes_complete');
    if(!next)return {status:'pending'} as const;
    j=next;
   }else{
   const raw=await service.directV2List(j.providerSession);
   if(!matchParts(raw,parts)){
    // A strict subset (or unknown list shape) cannot prove overwrite.
    // Preserve the exact receipts for a later authoritative list.
    if(!Array.isArray(raw)||raw.length<parts.length&&raw.every(p=>parts.some(q=>p?.PartNumber===q.PartNumber&&p.ETag===q.ETag&&p.Size===q.Size)))
     return {status:'pending',phase:'list_incomplete'} as const;
    await advance(j,'conflict');return {status:'conflict'} as const;
   }
   const claimed=await advance(j,'completing',undefined,1);
   if(!claimed)return {status:'pending'} as const;
   const completed=await service.directV2Complete(claimed.providerSession,parts) as {bytesComplete?:boolean};
   if(completed?.bytesComplete!==true)return {status:'pending'} as const;
   const next=await advance(claimed,'bytes_complete');
   if(!next)return {status:'pending'} as const;
   j=next;
   }
  }
  if(j.stage==='completing'){
   // The previous call's reply was lost. Never infer success from an empty
   // list: the real lab showed zero parts after complete, and abort can
   // also invalidate a session. Do not create/register a replacement.
   if(clock()-j.updatedAt<180000)return {status:'pending'} as const;
   const parts=expected(j);
   if(!parts)return {status:'completion_unconfirmed'} as const;
   const attempts=j.completionAttempts??1;
   let raw:unknown;
   try{raw=await service.directV2List(j.providerSession);}catch{return {status:'completion_unconfirmed'} as const;}
   if(!matchParts(raw,parts)||attempts!==1)return {status:'completion_unconfirmed'} as const;
   // Evidence shows the same session still has every exact part. One
   // bounded completion attempt, with fresh transactional ownership.
   // If the first call races with this call, both address the SAME object.
   const claimed=await advance(j,'completing',undefined,2);
   if(!claimed)return {status:'pending'} as const;
   const result=await service.directV2Complete(claimed.providerSession,parts) as {bytesComplete?:boolean};
   if(result?.bytesComplete!==true)return {status:'completion_unconfirmed'} as const;
   const confirmed=await advance(claimed,'bytes_complete');
   if(!confirmed)return {status:'pending'} as const;
   j=confirmed;
  }
  if(j.stage==='bytes_complete'){
   const claimed=await advance(j,'registering');
   if(!claimed)return {status:'pending'} as const;
   const remote=await service.registerMultipart(claimed.providerSession,claimed.sourceHash);
   if(!safeDrimeRemote(legacy(claimed,remote,'remote_saved'),remote))return {status:'pending'} as const;
   // This receipt alone is not identity proof. Re-read exact object and digest.
   const next=await advance(claimed,'remote_saved',remote);
   if(!next)return {status:'pending'} as const;
   j=next;
  }
  if(j.stage==='registering'||j.stage==='remote_saved'){
   // A single durable read-proof lease avoids parallel full-object hashing.
   // A lost response leaves the exact journal and a bounded retry deadline.
   const beforeProof=j, now=clock();
   const claimed=await storage.transaction(async tx=>{
    const current=await tx.get<Stored>(key);
    if(!owned(current,id,owner)||current.stage!==beforeProof.stage||current.updatedAt!==beforeProof.updatedAt||
      current.proofRetryAt!==beforeProof.proofRetryAt||!same(current,beforeProof)||
      (current.proofRetryAt??0)>now)return null;
    const next:Stored={...current,proofRetryAt:now+150000};
    await tx.put(key,next);return next;
   });
   if(!claimed)return {status:'pending',phase:beforeProof.stage} as const;
   j=claimed;
   let proof:DrimeRemoteEntry|null=null;
   try{proof=await service.findRegisteredMultipart(j.providerSession,j.sourceHash,j.registered);}catch{}
   if(!proof){
    const failed=j;
    await storage.transaction(async tx=>{
     const current=await tx.get<Stored>(key);
     if(owned(current,id,owner)&&current.stage===failed.stage&&current.updatedAt===failed.updatedAt&&
       current.proofRetryAt===failed.proofRetryAt&&same(current,failed))
      await tx.put(key,{...current,proofRetryAt:clock()+30000});
    });
    return {status:'pending',phase:j.stage} as const;
   }
   // Existing private provider method verifies exact object UUID, live metadata
   // and independently computed full SHA-256; no client proof accepted.
   if(!proof||proof.privateEntry!==true||!safeDrimeRemote(legacy(j,proof,'verified'),proof)||
     (j.registered&&!sameIdentity(j.registered,proof)))return {status:'pending'} as const;
   const next=await advance(j,'verified',proof);
   if(!next)return {status:'pending'} as const;
   j=next;
  }
  if(j.stage!=='verified')return {status:'pending'} as const;
  const before=j;
  const commit=await storage.transaction(async tx=>{
   const current=await tx.get<Stored>(key);
   if(!owned(current,id,owner))return null;
   if(current.stage==='catalogued')return {journal:current};
   if(current.stage!=='verified'||!same(current,before)||!current.registered||current.registered.privateEntry!==true||
    !sameIdentity(current.registered,before.registered))return null;
   const exists=!current.spec.folderKey||Boolean(await tx.get(catalog.folderPrefix+current.spec.folderKey));
   const record=projectDrimeMedia(legacy(current,current.registered,'verified'),exists,new Date(clock()).toISOString());
   const index=catalog.remoteIndex(record.accountId,record.remoteId);
   if(await tx.get(index)||await tx.get(catalog.mediaPrefix+record.key)||await tx.get(DRIME_UPLOAD_PREFIX+id))return null;
   const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
   if(!Number.isSafeInteger(reserved)||reserved<record.size)return null;
   const from=await tx.get<string>(catalog.revisionKey)??'legacy',to=crypto.randomUUID();
   const next:Stored={...current,stage:'catalogued',item:record,updatedAt:clock()};
   await tx.put(catalog.mediaPrefix+record.key,record);await tx.put(index,record.key);
   await tx.put(key,next);await tx.put(DRIME_RESERVATION_KEY,reserved-record.size);
   if(catalog.writeRevision)await catalog.writeRevision(tx,from,to,record.key);else await tx.put(catalog.revisionKey,to);
   return {journal:next,change:{from,to,key:record.key}};
  });
  if(!commit)return {status:'pending'} as const;
  if(commit.change)catalog.changed(commit.change.from,commit.change.to,commit.change.key);
  return receipt(commit.journal);
 }catch{
  // A read-only stage hint is safe for the authenticated owner; no raw provider
  // errors, IDs, credentials, or URLs. Do not retry a mutation here.
  try{const current=await storage.get<Stored>(key);
   if(owned(current,id,owner))return {status:'pending',phase:current.stage} as const;
  }catch{}
  return {status:'pending'} as const;
 }
}


// Optional derivative, AFTER the original is catalogued. An ambiguous write
// keeps its own journal and reservation; it cannot block/replay the master.
export async function attachDirectThumbnail(storage:Pick<DurableObjectStorage,'transaction'|'get'>,
 service:FinishPort|undefined,enabled:boolean,id:string,owner:string,buffer:ArrayBuffer|null,catalog:DirectCatalog,clock=()=>Date.now()){
 const pending={status:'pending'} as const,rejected={status:'rejected'} as const;
 if(!enabled||!service?.readStoredThumbnail||!UUID.test(id)||!HASH.test(owner)||
   (buffer!==null&&!validDrimeThumbnailBytes(new Uint8Array(buffer))))return rejected;
 const key=DRIME_DIRECT_V2_PREFIX+id,mediaKey='drime:'+id,recordKey=catalog.mediaPrefix+mediaKey;
 const digest=buffer===null?null:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),v=>v.toString(16).padStart(2,'0')).join('');
 const eligible=(j:Stored|undefined,r:Stored['item']|undefined):j is Stored=>owned(j,id,owner)&&
   j.stage==='catalogued'&&j.registered?.privateEntry===true&&!!r&&!r.trashedAt&&!r.driveTrashed&&
   r.key===mediaKey&&r.sha256Checksum===j.sourceHash&&sameIdentity(catalogDrimeIdentity(r),j.registered);
 const snapshot=()=>storage.transaction(async tx=>{
   const j=await tx.get<Stored>(key),r=await tx.get<Stored['item']>(recordKey);
   return eligible(j,r)&&!await tx.get(DRIME_DELETE_PREFIX+mediaKey)?{j,r:r!}:null;
 });
 try{
  let state=await snapshot();if(!state)return rejected;
  if(state.r.drimeThumbnail)return {status:'already'} as const;
  if(!state.j.directThumbnail){
   if(buffer===null||digest===null||!service.getQuota||!service.storeSmall)return rejected;
   const q=await service.getQuota() as {connected?:boolean;availableBytes?:number}|null;
   if(q?.connected!==true||!Number.isSafeInteger(q.availableBytes))return rejected;
   const claimed=await storage.transaction(async tx=>{
    const j=await tx.get<Stored>(key),r=await tx.get<Stored['item']>(recordKey);
    if(!eligible(j,r)||r!.drimeThumbnail||j.directThumbnail||await tx.get(DRIME_DELETE_PREFIX+mediaKey))return null;
    const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
    if(!Number.isSafeInteger(reserved)||reserved<0||q.availableBytes!-reserved<buffer.byteLength)return null;
    const next:Stored={...j,directThumbnail:{stage:'creating',size:buffer.byteLength,sha256:digest,createdAt:clock()}};
    await tx.put(key,next);await tx.put(DRIME_RESERVATION_KEY,reserved+buffer.byteLength);
    return next;
   });
   if(!claimed)return pending;
   const remote=await service.storeSmall({name:'HAVANA-DRIME-THUMB-'+claimed.registered!.remoteId+'.jpg',size:buffer.byteLength,mime:'image/jpeg'},buffer);
   const thumb=claimed.directThumbnail!;
   if(!safeDrimeThumbnail({...legacy(claimed,claimed.registered!,'verified'),thumbnail:thumb},remote))return pending;
   await storage.transaction(async tx=>{
    const j=await tx.get<Stored>(key);
    if(owned(j,id,owner)&&j.directThumbnail?.stage==='creating'&&j.directThumbnail.sha256===digest&&sameIdentity(j.registered,claimed.registered))
      await tx.put(key,{...j,directThumbnail:{...thumb,stage:'saved',remote}});
   });
   state=await snapshot();if(!state)return pending;
  }
  // Recovery does not need JPEG bytes, and can never create a new intent.
  // Only a positively verified exact receipt may advance a lost small write.
  if(buffer===null&&state.j.directThumbnail?.stage==='creating'&&service.findThumbnailReceipt){
   const claimed=await storage.transaction(async tx=>{
    const j=await tx.get<Stored>(key),r=await tx.get<Stored['item']>(recordKey),t=j?.directThumbnail,now=clock();
    if(!eligible(j,r)||r!.drimeThumbnail||await tx.get(DRIME_DELETE_PREFIX+mediaKey)||
      t?.stage!=='creating'||!HASH.test(t.sha256)||!Number.isSafeInteger(t.size)||t.size<4||t.size>128*1024||
      now-(t.createdAt??0)<30000||(t.recoveryAttempts??0)>=2||now-(t.recoveryAt??0)<120000)return null;
    const next:Stored={...j,directThumbnail:{...t,recoveryAttempts:(t.recoveryAttempts??0)+1,recoveryAt:now}};
    await tx.put(key,next);return next;
   });
   if(!claimed)return pending;
   const t=claimed.directThumbnail!;
   const remote=await service.findThumbnailReceipt(claimed.registered!,{size:t.size,sha256:t.sha256});
   if(!remote||!safeDrimeThumbnail({...legacy(claimed,claimed.registered!,'verified'),thumbnail:t},remote))return pending;
   await storage.transaction(async tx=>{
    const j=await tx.get<Stored>(key),r=await tx.get<Stored['item']>(recordKey),current=j?.directThumbnail;
    if(eligible(j,r)&&!r!.drimeThumbnail&&!await tx.get(DRIME_DELETE_PREFIX+mediaKey)&&
      current?.stage==='creating'&&current.sha256===t.sha256&&current.size===t.size&&current.recoveryAt===t.recoveryAt)
      await tx.put(key,{...j,directThumbnail:{...current,stage:'saved',remote}});
   });
   state=await snapshot();if(!state)return pending;
  }
  const {j}=state,t=j.directThumbnail;
  if(!t||t.stage!=='saved'||!t.remote||(buffer!==null&&(t.sha256!==digest||t.size!==buffer.byteLength)))return pending;
  if(!safeDrimeThumbnail({...legacy(j,j.registered!,'verified'),thumbnail:t},t.remote))return pending;
  const descriptor={remoteId:t.remote.remoteId,remoteHash:t.remote.remoteHash,size:t.size,sha256:t.sha256};
  const proof=await service.readStoredThumbnail(j.registered!,descriptor);
  const verified=proof.status===200&&Number(proof.headers.get('content-length'))===t.size;
  await proof.body?.cancel().catch(()=>{});if(!verified)return pending;
  const attached=await storage.transaction(async tx=>{
   const current=await tx.get<Stored>(key),r=await tx.get<Stored['item']>(recordKey);
   if(!eligible(current,r)||r!.drimeThumbnail||await tx.get(DRIME_DELETE_PREFIX+mediaKey)||
     current.directThumbnail?.stage!=='saved'||current.directThumbnail.sha256!==t.sha256||
     !sameIdentity(current.directThumbnail.remote,t.remote))return null;
   const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
   if(!Number.isSafeInteger(reserved)||reserved<t.size)return null;
   const from=await tx.get<string>(catalog.revisionKey)??'legacy',to=crypto.randomUUID();
   const record={...r!,drimeThumbnail:descriptor};
   await tx.put(recordKey,record);
   await tx.put(key,{...current,item:record,directThumbnail:{...t,stage:'verified',attached:true}});
   await tx.put(DRIME_RESERVATION_KEY,reserved-t.size);
   if(catalog.writeRevision)await catalog.writeRevision(tx,from,to,mediaKey);else await tx.put(catalog.revisionKey,to);
   return {from,to};
  });
  if(!attached)return pending;
  catalog.changed(attached.from,attached.to,mediaKey);return {status:'attached'} as const;
 }catch{return pending;}
}

// The HD lifecycle uses the existing display owner, never the legacy upload
// journal. A private per-upload proof and current immutable identity are required.
export async function confirmedDirectSource(storage:Pick<DurableObjectStorage,'transaction'>,id:string,owner:string,catalog:DirectCatalog){
 if(!UUID.test(id)||!HASH.test(owner))return null;
 return storage.transaction(async tx=>{
  const j=await tx.get<Stored>(DRIME_DIRECT_V2_PREFIX+id);
  const key='drime:'+id,r=await tx.get<Stored['item']>(catalog.mediaPrefix+key);
  if(!owned(j,id,owner)||j.stage!=='catalogued'||j.registered?.privateEntry!==true||
    !r||r.key!==key||r.trashedAt||r.driveTrashed||!r.mimeType.startsWith('image/')||
    r.sha256Checksum!==j.sourceHash||!sameIdentity(catalogDrimeIdentity(r),j.registered)||
    await tx.get(DRIME_DELETE_PREFIX+key))return null;
  return {key,sha256:j.sourceHash};
 });
}
