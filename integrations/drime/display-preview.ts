import type { MediaRecord } from '../../src/services/media-types';
import type { DrimeIdentity, DrimeRemoteEntry } from './coordinator';

/** Independent HD derivative. The durable owner is reached only through gated routes.
 * Persist claim and reservation atomically BEFORE storeSmall; ambiguous writes are never repeated. */

// Section 1 — pure identity, JPEG contract and lifecycle projections.
export const DISPLAY_LIMIT=1024*1024;
const HASH=/^[a-f0-9]{64}$/;
const ID=/^[1-9][0-9]*$/;
const LOCATOR=/^[A-Za-z0-9_-]{1,512}$/;
export type DisplayIdentity=DrimeIdentity&{sha256:string;width:number;height:number};
type Parent=DrimeIdentity&{key:string;sha256:string;revision:string};
type Intent=Omit<DisplayIdentity,'remoteId'|'remoteHash'>;
export type DisplayJournal={parent:Parent;intent:Intent;stage:'creating'|'saved'|'verified'|'attached';remote?:DrimeRemoteEntry};
export type DisplayCatalogRecord=MediaRecord&{drimeDisplayPreview?:DisplayIdentity};
function validIdentity(x:DrimeIdentity):boolean{
 return !!x&&ID.test(x.remoteId)&&Number.isSafeInteger(Number(x.remoteId))&&LOCATOR.test(x.remoteHash)&&Number.isSafeInteger(x.size)&&x.size>0;
}
function parent(record:DisplayCatalogRecord):Parent|null{
 if(record.storageProvider!=='drime'||record.accountId!=='drime:primary'||!record.key.startsWith('drime:')||record.trashedAt||record.driveTrashed||!record.mimeType.startsWith('image/')||!record.remoteHash||!record.sha256Checksum||!HASH.test(record.sha256Checksum))return null;
 const p={key:record.key,remoteId:record.remoteId,remoteHash:record.remoteHash,size:record.size,sha256:record.sha256Checksum,revision:record.driveModifiedAt||record.uploadedAt};
 return validIdentity(p)&&p.revision?p:null;
}
function matches(p:Parent,r:DisplayCatalogRecord):boolean{
 const a=parent(r);return !!a&&Object.keys(p).every(k=>p[k as keyof Parent]===a[k as keyof Parent]);
}
function separate(r:DisplayCatalogRecord,x:DrimeIdentity):boolean{
 return x.remoteId!==r.remoteId&&x.remoteHash!==r.remoteHash&&(!r.drimeThumbnail||(x.remoteId!==r.drimeThumbnail.remoteId&&x.remoteHash!==r.drimeThumbnail.remoteHash));
}
/** Parse a bounded JPEG SOF without trusting client dimensions. The encoder
 * and browser decode test separately establish actual decodability. */
export function displayJpegDimensions(bytes:Uint8Array):{width:number;height:number}|null{
 if(bytes.length<12||bytes.length>DISPLAY_LIMIT||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return null;
 let i=2;
 while(i+4<bytes.length){
  if(bytes[i++]!==255)return null;
  while(bytes[i]===255)i++;
  const marker=bytes[i++];if(marker===0xda||marker===0xd9)return null;
  if(i+2>bytes.length)return null;
  const length=bytes[i]*256+bytes[i+1];if(length<2||i+length>bytes.length)return null;
  if([0xc0,0xc1,0xc2].includes(marker)){
   if(length<8||bytes[i+2]!==8)return null;
   const height=bytes[i+3]*256+bytes[i+4],width=bytes[i+5]*256+bytes[i+6];
   return width>0&&height>0&&width<=1600&&height<=1600?{width,height}:null;
  }
  i+=length;
 }
 return null;
}
export async function displayIntent(bytes:Uint8Array):Promise<Intent|null>{
 const dims=displayJpegDimensions(bytes);if(!dims)return null;
 const copy=new Uint8Array(bytes.length);copy.set(bytes);
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',copy)),b=>b.toString(16).padStart(2,'0')).join('');
 return {size:copy.length,sha256,...dims};
}
function validIntent(x:Intent):boolean{return !!x&&Number.isSafeInteger(x.size)&&x.size>=12&&x.size<=DISPLAY_LIMIT&&HASH.test(x.sha256)&&Number.isSafeInteger(x.width)&&Number.isSafeInteger(x.height)&&x.width>0&&x.height>0&&x.width<=1600&&x.height<=1600;}
export function displayName(p:Parent):string{return 'HAVANA-DRIME-PREVIEW-'+p.remoteId+'.jpg';}
/** Return a claim ONLY for an already catalogued original and adequate free
 * capacity. Caller must own one durable journal per original identity.
 * Existing/ambiguous claims do not authorize a second write. */
export function claimDisplay(record:DisplayCatalogRecord,intent:Intent,existing:DisplayJournal|undefined,available:number,reserved:number):DisplayJournal|null{
 const p=parent(record);
 if(!p||record.drimeDisplayPreview||existing||!validIntent(intent)||!Number.isSafeInteger(available)||!Number.isSafeInteger(reserved)||reserved<0||available-reserved<intent.size)return null;
 return {parent:p,intent:{...intent},stage:'creating'};
}
export function recordDisplayReceipt(j:DisplayJournal,record:DisplayCatalogRecord,remote:DrimeRemoteEntry):DisplayJournal|null{
 if(j.stage!=='creating'||!matches(j.parent,record)||!validIdentity(remote)||!separate(record,remote)||remote.name!==displayName(j.parent)||remote.mimeType!=='image/jpeg'||remote.size!==j.intent.size)return null;
 return {...j,stage:'saved',remote:{...remote}};
}
/** Uses the existing transport's private metadata checks and bounded SHA
 * verified JPEG reader, not a new provider SDK. No original download. */
export interface DisplayReadPort {
 verifyCatalogEntry(identity:DrimeIdentity):Promise<{public?:boolean|number;name?:string;mime?:string;type?:string}>;
 download(hash:string):Promise<Response>;
 readBoundedThumbnailResponse(response:Response,limit:number,expectedSize:number,expectedHash:string):Promise<Response>;
}
export async function verifyDisplay(j:DisplayJournal,record:DisplayCatalogRecord,port:DisplayReadPort):Promise<DisplayJournal|null>{
 if(j.stage!=='saved'||!j.remote||!matches(j.parent,record)||!separate(record,j.remote)||!validIdentity(j.remote)||!validIntent(j.intent)||j.remote.name!==displayName(j.parent)||j.remote.size!==j.intent.size)return null;
 const p=await port.verifyCatalogEntry(j.parent);
 if(!(p.public===false||p.public===0)||p.type!=='image')return null;
 const r=await port.verifyCatalogEntry(j.remote);
 if(!(r.public===false||r.public===0)||r.name!==displayName(j.parent)||r.mime!=='image/jpeg'||r.type!=='image')return null;
 const response=await port.readBoundedThumbnailResponse(await port.download(j.remote.remoteHash),DISPLAY_LIMIT,j.intent.size,j.intent.sha256);
 if(response.status!==200||response.headers.get('content-type')!=='image/jpeg'||Number(response.headers.get('content-length'))!==j.intent.size){await response.body?.cancel().catch(()=>{});return null;}
 const reader=response.body?.getReader();if(!reader)return null;
 const bytes=new Uint8Array(j.intent.size);let offset=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>bytes.length)return null;bytes.set(value,offset);offset+=value.length;}}
 finally{await reader.cancel().catch(()=>{});}
 if(offset!==bytes.length)return null;
 const actual=await displayIntent(bytes);
 if(!actual||actual.sha256!==j.intent.sha256||actual.width!==j.intent.width||actual.height!==j.intent.height)return null;
 return {...j,stage:'verified',remote:{...j.remote,privateEntry:true}};
}
/** Transactional projection only: no original field changed. Recheck live
 * parent + reservation before attaching, and never overwrite a derivative. */
export function attachDisplay(j:DisplayJournal,record:DisplayCatalogRecord,reserved:number):{record:DisplayCatalogRecord;journal:DisplayJournal;reserved:number}|null{
 if(j.stage!=='verified'||!j.remote||j.remote.privateEntry!==true||!matches(j.parent,record)||!validIdentity(j.remote)||!validIntent(j.intent)||!separate(record,j.remote)||record.drimeDisplayPreview||j.remote.size!==j.intent.size||j.remote.name!==displayName(j.parent)||j.remote.mimeType!=='image/jpeg'||!Number.isSafeInteger(reserved)||reserved<j.intent.size)return null;
 return {record:{...record,drimeDisplayPreview:{remoteId:j.remote.remoteId,remoteHash:j.remote.remoteHash,...j.intent}},journal:{...j,stage:'attached'},reserved:reserved-j.intent.size};
}
/** A receipt may be lost or a parent deleted after storage. Keep the claim
 * for reconciliation, never guess an ID or retry an ambiguous mutation.
 * An attached preview may be deleted only by its exact verified identity
 * and its own private entry/name verification in the future deletion owner. */
export function displayDeletionIdentity(record:DisplayCatalogRecord):DisplayIdentity|null{
 const p=record.drimeDisplayPreview;
 if(record.storageProvider!=='drime'||record.accountId!=='drime:primary'||!record.key.startsWith('drime:')||!p||!validIdentity(p)||!validIntent(p)||!separate(record,p))return null;
 return {...p};
}

// Section 2 — canonical durable storage and recovery admission.
export const DISPLAY_JOURNAL_PREFIX='drime-display:';
// A deliberately small first production pilot. This is a monotonic allowance
// (including pending/ambiguous writes), not an estimate of live HD storage.
// No automatic reset on deletion or restart, and no reads during gallery use.
export const DISPLAY_PILOT_BUDGET_KEY='drime-display-pilot-budget:v1';
export const DISPLAY_PILOT_BUDGET=64*1024*1024;
export const DISPLAY_ORIGINAL_HEADROOM=2*1024*1024*1024;
type DisplayBudget={key:string;maxBytes:number;minFreeBytes:number};
export const DRIME_DISPLAY_PILOT:Readonly<DisplayBudget>=Object.freeze({
 key:DISPLAY_PILOT_BUDGET_KEY,maxBytes:DISPLAY_PILOT_BUDGET,minFreeBytes:DISPLAY_ORIGINAL_HEADROOM,
});
export type DisplayTx={get<T>(key:string):Promise<T|undefined>;put<T>(key:string,value:T):Promise<void>;put(entries:Record<string,unknown>):Promise<void>};
type Tx=DisplayTx;
export interface DisplayStorage {transaction<T>(fn:(tx:Tx)=>Promise<T>):Promise<T>}
export interface DisplayMutationPort {
 getQuota():Promise<unknown>;
 storeSmall(file:{name:string;size:number;mime:string},bytes:ArrayBuffer):Promise<DrimeRemoteEntry>;
 verifyDisplayReceipt(parent:DrimeIdentity,remote:DrimeRemoteEntry,sha256:string):Promise<{verified:boolean}>;
}
type DisplayKeys={media:string;journal:string;deletion:string;reservation:string;revision:string;writeRevision?:(tx:DisplayTx,from:string,to:string,key:string)=>Promise<unknown>};
/** Exactly one read-only snapshot of the three related keys per operation.
 * Mutation paths still re-read their own guards within their transactions. */
function readDisplayState(storage:DisplayStorage,keys:DisplayKeys){
 return storage.transaction(async tx=>({
  record:await tx.get<DisplayCatalogRecord>(keys.media),
  journal:await tx.get<DisplayJournal>(keys.journal),
  deletion:await tx.get<unknown>(keys.deletion),
 }));
}
export type DisplayRecoveryPort=Pick<DisplayMutationPort,'verifyDisplayReceipt'>&{findDisplayReceipt(parent:DrimeIdentity,intent:Intent):Promise<DrimeRemoteEntry|null>};
/** One explicit maintenance operation per catalog instance; no queue, timer,
 * persistence, or startup activity. Cooldown starts after completion. */
export class DisplayRecoveryAdmission {
 private active=false;
 private next=0;
 private readonly now:()=>number;
 constructor(now:()=>number=Date.now){this.now=now;}
 async run(work:()=>Promise<DisplayResult>):Promise<DisplayResult>{
  if(this.active||this.now()<this.next)return {status:'pending'};
  this.active=true;
  try{return await work();}
  finally{this.active=false;this.next=this.now()+30000;}
 }
}
export type DisplayResult={status:'attached'|'already'|'rejected'|'pending';transition?:{from:string;to:string}};
// Section 3 — create, resume and reconcile through the single catalog owner.
/** Existing catalog Durable Object is the single owner. No transaction spans
 * a network operation. A saved receipt is durable even if the live record
 * becomes trashed during storage; it may be verified after restore.
 * The caller must retain the permanent-delete guard until cleanup is ready. */
export async function finishDisplay(
 storage:DisplayStorage,keys:DisplayKeys,sourceSha256:string,buffer:ArrayBuffer,service:DisplayMutationPort,budget?:Readonly<DisplayBudget>,
):Promise<DisplayResult>{
 const pending:DisplayResult={status:'pending'},rejected:DisplayResult={status:'rejected'};
 if(!HASH.test(sourceSha256)||buffer.byteLength>DISPLAY_LIMIT)return rejected;
 const intent=await displayIntent(new Uint8Array(buffer));if(!intent)return rejected;
 try{
  const state=await readDisplayState(storage,keys);
  if(!state.record||state.deletion||!parent(state.record)||state.record.sha256Checksum!==sourceSha256)return rejected;
  if(state.record.drimeDisplayPreview)return {status:'already'};
  if(!state.journal){
   const quota=await service.getQuota() as {connected?:boolean;availableBytes?:number}|null;
   if(!quota?.connected||!Number.isSafeInteger(quota.availableBytes))return rejected;
   const claim=await storage.transaction(async tx=>{
    const record=await tx.get<DisplayCatalogRecord>(keys.media);
    if(!record||record.sha256Checksum!==sourceSha256||await tx.get(keys.deletion))return null;
    const existing=await tx.get<DisplayJournal>(keys.journal);
    if(existing)return null;
    const reserved=await tx.get<number>(keys.reservation)??0;
    const journal=claimDisplay(record,intent,existing,quota.availableBytes!,reserved);
    if(!journal)return null;
    if(budget){
     const spent=await tx.get<number>(budget.key)??0;
     if(!Number.isSafeInteger(spent)||spent<0||
        !Number.isSafeInteger(budget.maxBytes)||budget.maxBytes<0||
        !Number.isSafeInteger(budget.minFreeBytes)||budget.minFreeBytes<0||
        intent.size>budget.maxBytes-spent||
        quota.availableBytes!-reserved-intent.size<budget.minFreeBytes)return null;
     // Atomic with claim and shared reservation: concurrent devices cannot
     // consume the same pilot allowance. An ambiguous receipt keeps its cost.
     await tx.put(budget.key,spent+intent.size);
    }
    await tx.put(keys.journal,journal);await tx.put(keys.reservation,reserved+intent.size);
    return {record,journal};
   });
   if(!claim)return pending;
   // Exactly one remote mutation per claim. A lost response leaves creating.
   const remote=await service.storeSmall({name:displayName(claim.journal.parent),size:intent.size,mime:'image/jpeg'},buffer);
   const saved=recordDisplayReceipt(claim.journal,claim.record,remote);
   if(!saved)return pending;
   await storage.transaction(async tx=>{
    const current=await tx.get<DisplayJournal>(keys.journal);
    if(current?.stage==='creating'&&current.intent.sha256===saved.intent.sha256&&current.parent.key===saved.parent.key)await tx.put(keys.journal,saved);
   });
  }
  return await resumeDisplay(storage,keys,sourceSha256,service,intent.sha256);
 }catch{return pending;}
}

/** Resume a known durable HD receipt without retaining or re-reading the
 * original or the JPEG. Unknown creating claims remain fail-closed; this path
 * cannot call storeSmall, reserve again, or infer a remote identity. */
export async function resumeDisplay(
 storage:DisplayStorage,keys:DisplayKeys,sourceSha256:string,
 service:Pick<DisplayMutationPort,'verifyDisplayReceipt'>,expectedDigest?:string,
):Promise<DisplayResult>{
 const pending:DisplayResult={status:'pending'};
 if(!HASH.test(sourceSha256)||(expectedDigest!==undefined&&!HASH.test(expectedDigest)))return {status:'rejected'};
 try{
  const state=await readDisplayState(storage,keys);
  let journal=state.journal;
  if(!state.record||!journal||state.deletion||!matches(journal.parent,state.record)||journal.parent.sha256!==sourceSha256||!validIntent(journal.intent)||(expectedDigest!==undefined&&journal.intent.sha256!==expectedDigest))return pending;
  if(journal.stage==='attached')return state.record.drimeDisplayPreview?{status:'already'}:pending;
  if(journal.stage==='creating'||!journal.remote)return pending;
  if(journal.stage==='saved'){
   const checked=await service.verifyDisplayReceipt(journal.parent,journal.remote,journal.intent.sha256);
   if(!checked.verified)return pending;
   const verified={...journal,stage:'verified' as const,remote:{...journal.remote,privateEntry:true}};
   const committed=await storage.transaction(async tx=>{
    const current=await tx.get<DisplayJournal>(keys.journal);
    if(current?.stage!=='saved'||!current.remote||current.remote.remoteId!==verified.remote.remoteId||current.remote.remoteHash!==verified.remote.remoteHash||current.intent.sha256!==verified.intent.sha256)return false;
    await tx.put(keys.journal,verified);return true;
   });
   if(!committed)return pending;
   journal=verified;
  }
  return await storage.transaction(async tx=>{
   const record=await tx.get<DisplayCatalogRecord>(keys.media);
   const current=await tx.get<DisplayJournal>(keys.journal);
   if(!record||!current||await tx.get(keys.deletion))return pending;
   if(record.drimeDisplayPreview&&current.stage==='attached')return {status:'already'} as DisplayResult;
   const next=attachDisplay(current,record,await tx.get<number>(keys.reservation)??0);
   if(!next)return pending;
   const from=await tx.get<string>(keys.revision)??'legacy',to=crypto.randomUUID();
   await tx.put(keys.media,next.record);await tx.put(keys.journal,next.journal);
   await tx.put(keys.reservation,next.reserved);
   if(keys.writeRevision)await keys.writeRevision(tx,from,to,next.record.key);else await tx.put(keys.revision,to);
   return {status:'attached',transition:{from,to}} as DisplayResult;
  });
 }catch{return pending;}
}

/** Explicit bounded recovery of an unknown receipt. The private transport
 * must return a positively verified candidate; absence never proves that a
 * failed write did not occur. No quota release, re-upload, or deletion here. */
export async function recoverDisplayReceipt(
 storage:DisplayStorage,keys:DisplayKeys,sourceSha256:string,
 service:DisplayRecoveryPort,
):Promise<DisplayResult>{
 const pending:DisplayResult={status:'pending'};
 if(!HASH.test(sourceSha256))return {status:'rejected'};
 try{
  const snapshot=await readDisplayState(storage,keys);
  const {record,journal}=snapshot;
  if(!record||!journal||snapshot.deletion||!matches(journal.parent,record)||journal.parent.sha256!==sourceSha256||!validIntent(journal.intent))return pending;
  if(journal.stage!=='creating')return resumeDisplay(storage,keys,sourceSha256,service);
  const remote=await service.findDisplayReceipt(journal.parent,journal.intent);
  if(!remote)return pending;
  const saved=recordDisplayReceipt(journal,record,remote);
  if(!saved)return pending;
  // Persist only against the same still-live claim; an in-flight writer may
  // already have saved its receipt. Never overwrite that receipt.
  const accepted=await storage.transaction(async tx=>{
   const live=await tx.get<DisplayCatalogRecord>(keys.media),current=await tx.get<DisplayJournal>(keys.journal);
   if(!live||!current||await tx.get(keys.deletion)||current.stage!=='creating'||!matches(current.parent,live)||!matches(journal.parent,live)||current.intent.sha256!==journal.intent.sha256||current.intent.size!==journal.intent.size||current.intent.width!==journal.intent.width||current.intent.height!==journal.intent.height)return false;
   await tx.put(keys.journal,saved);return true;
  });
  if(!accepted)return pending;
  return resumeDisplay(storage,keys,sourceSha256,service,journal.intent.sha256);
 }catch{return pending;}
}

// Section 4 — deletion plan; the existing original intent remains the lock.
/** Plan deletion only for a trashed parent with an exact known receipt.
 * Unknown creating receipts are held for reconciliation, never guessed.
 * The original deletion intent is the durable lock for all three levels. */
export type DisplayDeletionPlan={identity:DisplayIdentity;releaseBytes:number};
export function planDisplayDeletion(record:DisplayCatalogRecord,journal:DisplayJournal|undefined):DisplayDeletionPlan|null{
 if(!record.trashedAt||!journal||journal.stage==='creating'||!journal.remote)return null;
 const live={...record,trashedAt:null};
 if(!matches(journal.parent,live)||!validIntent(journal.intent)||!validIdentity(journal.remote)||!separate(record,journal.remote)||journal.remote.name!==displayName(journal.parent)||journal.remote.mimeType!=='image/jpeg'||journal.remote.size!==journal.intent.size)return null;
 const identity={remoteId:journal.remote.remoteId,remoteHash:journal.remote.remoteHash,...journal.intent};
 if(journal.stage==='attached'){
  const actual=displayDeletionIdentity(record);
  if(!actual||Object.keys(identity).some(k=>identity[k as keyof DisplayIdentity]!==actual[k as keyof DisplayIdentity])||journal.remote.privateEntry!==true)return null;
 }else if(record.drimeDisplayPreview)return null;
 return {identity,releaseBytes:journal.stage==='attached'?0:journal.intent.size};
}
