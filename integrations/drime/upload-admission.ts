import { DRIME_UPLOAD_PREFIX, DRIME_RESERVATION_KEY, DRIME_PART_BYTES, validDrimeSpec, sameDrimeSpec, type DrimeUploadSpec } from './coordinator';

export const DRIME_DIRECT_V2_PREFIX='drime-direct-v2:';
type Quota={connected?:boolean;usedBytes?:number;totalBytes?:number;availableBytes?:number};
type QuotaPort={getQuota():Promise<unknown>};
type ReadPort=Pick<DurableObjectStorage,'get'>;
type TxPort=Pick<DurableObjectStorage,'transaction'>;
type DirectReservation={version:2;owner:string;spec:DrimeUploadSpec;partBytes:number;stage:'creating';updatedAt:number;creationAttempts?:number};
export function validQuota(value:unknown):value is Required<Quota>{
  const q=value as Quota|null;
  return Boolean(q?.connected&&Number.isSafeInteger(q.totalBytes)&&Number.isSafeInteger(q.usedBytes)&&
    Number.isSafeInteger(q.availableBytes)&&q.totalBytes!>=0&&q.usedBytes!>=0&&q.availableBytes===Math.max(0,q.totalBytes!-q.usedBytes!));
}
const validReserved=(v:number)=>Number.isSafeInteger(v)&&v>=0;

// Read-only admission hints may join a still-running quota request.
// Never retain a settled quota, and never use this for a write reservation.
export class ReadOnlyQuotaFlight {
 private active?:Promise<unknown>;
 get(service:QuotaPort):Promise<unknown>{
  if(this.active)return this.active;
  const pending=Promise.resolve().then(()=>service.getQuota());
  this.active=pending;
  const clear=()=>{if(this.active===pending)this.active=undefined;};
  void pending.then(clear,clear);
  return pending;
 }
}

// Extracted read-only legacy check; same quota policy, with explicit protection
// against handing an already pinned direct-v2 item to the v1 upload path.
export async function checkLegacyDrimeRecovery(storage:ReadPort,service:QuotaPort|undefined,enabled:string|undefined,spec:DrimeUploadSpec,folderPrefix:string,bestGoogleFree=-1,quotaFlight?:ReadOnlyQuotaFlight){
  if(enabled!=='1'||!service)return {ready:false,reason:'disabled'};
  if(!validDrimeSpec(spec))return {ready:false,reason:'invalid_file'};
  const [existing,direct,folder]=await Promise.all([
    storage.get(DRIME_UPLOAD_PREFIX+spec.id),
    storage.get(DRIME_DIRECT_V2_PREFIX+spec.id),
    spec.folderKey?storage.get(folderPrefix+spec.folderKey):Promise.resolve(true)
  ]);
  if(existing||direct)return {ready:false,reason:'existing_journal'};
  if(!folder)return {ready:false,reason:'folder_missing'};
  // Advisory only. New begin must still obtain its own fresh provider
  // quota and atomically check folder, identity and current reservations.
  const quota=await (quotaFlight?quotaFlight.get(service):service.getQuota()).catch(()=>null);
  const reserved=await storage.get<number>(DRIME_RESERVATION_KEY);
  if(!validQuota(quota)||!validReserved(reserved??0))return {ready:false,reason:'quota_unverified'};
  if(quota.availableBytes-(reserved??0)<spec.size)return {ready:false,reason:'insufficient_space'};
  if(quota.availableBytes-(reserved??0)<=bestGoogleFree)return {ready:false,reason:'google_preferred'};
  return {ready:true,reason:'ready'};
}

// Practical ceiling confirmed by full provider and independent 10 GB SHA-256 lab.
export const DIRECT_MAX_NEW_BYTES=10_000_000_000;
export const DIRECT_VERIFIED_PILOT_BYTES=DIRECT_MAX_NEW_BYTES;
export function validDirectNewGeometry(size:unknown,partBytes:unknown):partBytes is number{
 return typeof size==='number'&&Number.isSafeInteger(size)&&typeof partBytes==='number'&&
  [DRIME_PART_BYTES,64*1024*1024].includes(partBytes)&&size>0&&(size>=partBytes||partBytes===DRIME_PART_BYTES)&&size<=DIRECT_MAX_NEW_BYTES;
}
export function validDirectPilotGeometry(size:unknown,partBytes:unknown):partBytes is number{
 return validDirectNewGeometry(size,partBytes)&&typeof size==='number'&&size<=DIRECT_VERIFIED_PILOT_BYTES;
}
// Internal candidate reservation. No provider create or release here.
// owner must be supplied by an authenticated server identity, not a body field.
// The exact shared legacy quota counter and namespace are used atomically.
export async function reserveDirectV2(storage:TxPort,service:QuotaPort|undefined,enabled:boolean,
  spec:DrimeUploadSpec,owner:string,partBytes:number,folderPrefix:string,mediaPrefix:string,now=Date.now()){
  if(!enabled||!service)return {status:'disabled'} as const;
  // 64 MiB geometry and 10 GB full transfer verified in the laboratory.
  if(!validDrimeSpec(spec)||spec.id!==spec.id.toLowerCase()||! /^[a-f0-9]{64}$/.test(owner)||
    !validDirectPilotGeometry(spec.size,partBytes)||!Number.isFinite(now))
    return {status:'invalid'} as const;
  const q=await service.getQuota().catch(()=>null) as Quota|null;
  if(!validQuota(q))return {status:'quota_unverified'} as const;
  return storage.transaction(async tx=>{
    const key=DRIME_DIRECT_V2_PREFIX+spec.id;
    const existing=await tx.get<DirectReservation>(key);
    if(existing)return {status:existing.version===2&&existing.owner===owner&&existing.partBytes===partBytes&&sameDrimeSpec(existing.spec,spec)?'existing':'conflict'} as const;
    if(await tx.get(DRIME_UPLOAD_PREFIX+spec.id)||await tx.get(mediaPrefix+'drime:'+spec.id))
      return {status:'conflict'} as const;
    if(spec.folderKey&&!await tx.get(folderPrefix+spec.folderKey))return {status:'folder_missing'} as const;
    const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
    if(!validReserved(reserved))return {status:'quota_unverified'} as const;
    if(q.availableBytes-reserved<spec.size)return {status:'insufficient_space'} as const;
    const record:DirectReservation={version:2,owner,spec,partBytes,stage:'creating',updatedAt:now};
    await tx.put(key,record);
    await tx.put(DRIME_RESERVATION_KEY,reserved+spec.size);
    return {status:'reserved'} as const;
  });
}

type DirectSession={version:2;kind:'multipart';key:string;uploadId:string;approvedScope:string;partBytes:number;checkedCompletion?:'v1';file:{filename:string;size:number;mime:string;extension:string;workspaceId:0;parentId?:number}};
type DirectStartPort=QuotaPort & {directV2Start?(file:{name:string;size:number;mime:string},partBytes:number,prepareFirstWindow?:boolean):Promise<unknown>;directV2List?(s:DirectSession):Promise<unknown>};
type DirectStarted=Omit<DirectReservation,'stage'> & {stage:string;id:string;sourceHash:string;geometry:{size:number;partBytes:number;count:number};remote:{key:string;uploadId:string};approvedScope:string;providerSession:DirectSession;parts:Record<string,{phase:string;size?:number;etag?:string}>;completionAttempts?:number;registered?:unknown;item?:unknown};
// Optional single-use optimization, scoped to the owning Durable Object.
// No signed URL enters persistent storage or the public begin response.
// Eviction/restart/expiry always falls back to the normal signing path.
type PreparedGrant={partNumber:number;url:string;useBefore:number};
export class PreparedDirectWindows {
 private readonly entries=new Map<string,{owner:string;session:string;expiresAt:number;grants:PreparedGrant[]}>();
 remember(id:string,owner:string,s:DirectSession,raw:unknown,now:number){
  if(!Array.isArray(raw)||raw.length!==Math.min(2,Math.ceil(s.file.size/s.partBytes))||
    !raw.every((g,i)=>g?.partNumber===i+1&&typeof g.url==='string'&&g.url.length<=8192&&Number.isSafeInteger(g.useBefore)&&g.useBefore>now+5000))return;
  for(const [k,e] of this.entries)if(e.expiresAt<=now)this.entries.delete(k);
  this.entries.delete(id);
  if(this.entries.size>=16){const oldest=this.entries.keys().next().value;if(oldest!==undefined)this.entries.delete(oldest);}
  this.entries.set(id,{owner,session:JSON.stringify(s),expiresAt:Math.min(now+30000,...raw.map(g=>g.useBefore-5000)),
    grants:raw.map(g=>({partNumber:g.partNumber,url:g.url,useBefore:g.useBefore}))});
 }
 take(id:string,owner:string,s:DirectSession,numbers:number[],now:number):PreparedGrant[]|undefined{
  const e=this.entries.get(id);
  if(!e||e.owner!==owner||e.session!==JSON.stringify(s))return;
  this.entries.delete(id);
  if(e.expiresAt<=now||numbers.length!==e.grants.length||!numbers.every((n,i)=>n===e.grants[i].partNumber))return;
  return e.grants;
 }
}
function validatedSession(raw:unknown,spec:DrimeUploadSpec,partBytes:number):DirectSession{
  const s=raw as Partial<DirectSession>|null;
  const uuid='[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}';
  if(!s||s.version!==2||s.kind!=='multipart'||s.partBytes!==partBytes||
    typeof s.key!=='string'||!new RegExp('^uploads/'+uuid+'/'+uuid+'$').test(s.key)||
    typeof s.uploadId!=='string'||!s.uploadId||s.uploadId.length>2048||
    typeof s.approvedScope!=='string'||!/^[a-f0-9]{64}$/.test(s.approvedScope)||
    s.file?.filename!==spec.name||s.file.size!==spec.size||s.file.mime!==spec.mime||
    s.file.extension!==spec.name.split('.').pop()?.toLowerCase()||s.file.workspaceId!==0||s.file.parentId!==undefined)
    throw Error('direct_session_identity_unverified');
  // Copy allowlisted fields; a provider response never becomes arbitrary journal data.
  return {version:2,kind:'multipart',key:s.key,uploadId:s.uploadId,approvedScope:s.approvedScope,partBytes,
    ...(s.checkedCompletion==='v1'?{checkedCompletion:'v1' as const}:{}),
    file:{filename:spec.name,size:spec.size,mime:spec.mime,extension:s.file.extension,workspaceId:0}};
}
function matchesReservation(r:DirectReservation|DirectStarted|undefined,spec:DrimeUploadSpec,owner:string,partBytes:number){
  return Boolean(r?.version===2&&r.owner===owner&&r.partBytes===partBytes&&sameDrimeSpec(r.spec,spec));
}
function directBeginStatus(stage:string){
 return ['parts','completing','bytes_complete','registering','remote_saved','verified','catalogued'].includes(stage)?'ready':stage==='creating'?'creation_pending':'conflict';
}
// Recover an older false freeze only with positive evidence: every recorded
// part was confirmed and the provider now reports exactly those same parts.
// No unknown/issued part, completion attempt, registration or replacement.
async function recoverConfirmedConflict(storage:TxPort,service:DirectStartPort,j:DirectStarted,key:string,now:number){
 try{
  if(j.stage!=='conflict'||!service.directV2List||j.completionAttempts!==undefined||j.registered||j.item||
    j.id!==j.spec.id||j.sourceHash!==j.spec.sha256||j.geometry?.size!==j.spec.size||
    j.geometry.partBytes!==j.partBytes||j.geometry.count!==Math.ceil(j.spec.size/j.partBytes))return false;
  const session=validatedSession(j.providerSession,j.spec,j.partBytes);
  if(j.remote?.key!==session.key||j.remote.uploadId!==session.uploadId||j.approvedScope!==session.approvedScope)return false;
  const parts=Object.entries(j.parts??{}).map(([key,p])=>({n:Number(key),key,p})).sort((a,b)=>a.n-b.n);
  if(!parts.length||parts.length>j.geometry.count||parts.some(({n,key,p})=>
    !Number.isSafeInteger(n)||n<1||n>j.geometry.count||String(n)!==key||p.phase!=='confirmed'||
    p.size!==Math.min(j.partBytes,j.spec.size-(n-1)*j.partBytes)||!/^"[^"\r\n]{1,128}"$/.test(p.etag??'')))return false;
  const list=await service.directV2List(session);
  if(!Array.isArray(list)||list.length!==parts.length||!list.every((r,i)=>
    r?.PartNumber===parts[i].n&&r.Size===parts[i].p.size&&r.ETag===parts[i].p.etag))return false;
  return storage.transaction(async tx=>{
   const current=await tx.get<DirectStarted>(key);
   if(!current||JSON.stringify(current)!==JSON.stringify(j))return false;
   await tx.put(key,{...current,stage:'parts',updatedAt:now});
   return true;
  });
 }catch{return false;}
}
// Creation only allocates an empty multipart session, not a file or bytes.
// Before a session is durably published, no grant can be returned to Android.
// A stale creation-only reservation can be claimed once, with the same
// identity and quota reservation. A late first result cannot win the CAS.
// An orphan EMPTY multipart session is possible, never a second original.
const CREATION_RETRY_AFTER_MS=300_000;
async function claimEmptyCreationRetry(storage:TxPort,existing:DirectReservation,key:string,now:number,mediaPrefix:string){
 if(existing.stage!=='creating'||!Number.isSafeInteger(existing.updatedAt)||now-existing.updatedAt<CREATION_RETRY_AFTER_MS||
   (existing.creationAttempts??1)!==1||
   Object.keys(existing).some(k=>!['version','owner','spec','partBytes','stage','updatedAt','creationAttempts'].includes(k)))return false;
 return storage.transaction(async tx=>{
  const r=await tx.get<DirectReservation>(key);
  if(!r||JSON.stringify(r)!==JSON.stringify(existing)||
   await tx.get(DRIME_UPLOAD_PREFIX+existing.spec.id)||await tx.get(mediaPrefix+'drime:'+existing.spec.id))return false;
  await tx.put(key,{...r,updatedAt:now,creationAttempts:2});
  return true;
 });
}
// Existing journals can be inspected even when admission is switched off.
export async function beginDirectV2(storage:TxPort & ReadPort,service:DirectStartPort|undefined,enabled:boolean,
 spec:DrimeUploadSpec,owner:string,partBytes:number,folderPrefix:string,mediaPrefix:string,now=Date.now(),prepared?:PreparedDirectWindows){
 if(!validDrimeSpec(spec)||spec.id!==spec.id.toLowerCase()||! /^[a-f0-9]{64}$/.test(owner))
   return {status:'invalid'} as const;
 const key=DRIME_DIRECT_V2_PREFIX+spec.id;
 const existing=await storage.get<DirectReservation|DirectStarted>(key);
 if(existing){
  if(!matchesReservation(existing,spec,owner,partBytes))return {status:'conflict'} as const;
  if(existing.stage==='conflict'&&enabled&&service&&'providerSession' in existing&&
    await recoverConfirmedConflict(storage,service,existing,key,now))return {status:'ready'} as const;
  if(existing.stage!=='creating'||!enabled||!service?.directV2Start||
    !await claimEmptyCreationRetry(storage,existing as DirectReservation,key,now,mediaPrefix))
    return {status:directBeginStatus(existing.stage)} as const;
 }else{
 if(!enabled||!service?.directV2Start)return {status:'disabled'} as const;
 const claim=await reserveDirectV2(storage,service,enabled,spec,owner,partBytes,folderPrefix,mediaPrefix,now);
 if(claim.status==='existing'){
   const current=await storage.get<DirectReservation|DirectStarted>(key);
   return {status:matchesReservation(current,spec,owner,partBytes)&&current?directBeginStatus(current.stage):'conflict'} as const;
 }
 if(claim.status!=='reserved')return claim;
 }
 if(!service?.directV2Start)return {status:'disabled'} as const;
 try{
   const raw=await service.directV2Start({name:spec.name,size:spec.size,mime:spec.mime},partBytes,!existing&&Boolean(prepared));
   const s=validatedSession(raw,spec,partBytes);
   const result=await storage.transaction(async tx=>{
     const r=await tx.get<DirectReservation>(key);
     if(!r||r.stage!=='creating'||r.updatedAt!==now||!matchesReservation(r,spec,owner,partBytes))
       return {status:'creation_pending'} as const;
     const started:DirectStarted={...r,stage:'parts',id:spec.id,sourceHash:spec.sha256,
       geometry:{size:spec.size,partBytes,count:Math.ceil(spec.size/partBytes)},
       remote:{key:s.key,uploadId:s.uploadId},approvedScope:s.approvedScope,providerSession:s,parts:{}};
     await tx.put(key,started);
     // Only the initial successful creator receives this ephemeral hint.
     // No grant has been exposed; it is not stored or replayed on begin.
     return !existing&&r.creationAttempts===undefined
       ? {status:'ready',freshEmptySession:true} as const : {status:'ready'} as const;
   });
   if(result.status==='ready'&&'freshEmptySession' in result&&result.freshEmptySession===true&&prepared){
    // Cache failure cannot invalidate an already-durable session.
    try{prepared.remember(spec.id,owner,s,(raw as {preparedFirstWindow?:unknown}).preparedFirstWindow,now);}catch{}
   }
   return result;
 }catch{
   // Reservation is retained; only an empty creation claim may be retried once.
   return {status:'creation_pending'} as const;
 }
}
