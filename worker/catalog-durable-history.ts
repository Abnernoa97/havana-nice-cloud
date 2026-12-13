/** CAT02B: storage-independent, bounded change history. No runtime caller yet.
 * A history is only a plan of changed keys, NEVER a snapshot certificate.
 * Its head must be compared with the revision read in the same transaction.
 * Unknown/non-atomic writers require a durable blocked marker BEFORE writing.
 */
export const HISTORY_LIMITS = { transitions: 1024, serializedBytes: 256*1024, keysPerTransition: 128, keysPerDelta: 128, largeDelta: 512, keyUnits: 65_536 } as const;
export type DurableChange = { media: readonly string[]; accounts: readonly string[]; folders?: readonly string[] };
type CollectedChange = {media:string[];accounts:string[];folders?:string[]};
type Edge = { from: string; to: string } & CollectedChange;
export type DurableCatalogHistory = { version: 1; head: string; blocked: boolean; edges: Edge[] };
const revision = (v: unknown): v is string => typeof v==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const key = (v: unknown): v is string => typeof v==='string' && v.length>0 && v.length<=1024 && !/[\u0000-\u001f\u007f]/.test(v);
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
function normalizedChange(value: unknown): CollectedChange|null {
 if(!value || typeof value!=='object')return null;
 const c=value as Partial<DurableChange>;
 if(!Array.isArray(c.media)||!Array.isArray(c.accounts)||(c.folders!==undefined&&!Array.isArray(c.folders)))return null;
 const rawFolders=c.folders??[];
 if(c.media.length+c.accounts.length+rawFolders.length>HISTORY_LIMITS.keysPerTransition)return null;
 if(!c.media.every(key)||!c.accounts.every(key)||!rawFolders.every(key))return null;
 const media=[...new Set(c.media)],accounts=[...new Set(c.accounts)],folders=[...new Set(rawFolders)],keys=[...media,...accounts,...folders];
 if(!keys.length||keys.reduce((n,k)=>n+k.length,0)>HISTORY_LIMITS.keyUnits)return null;
 return {media,accounts,...(folders.length?{folders}:{})};
}
export function emptyHistory(head:string,blocked=false):DurableCatalogHistory {
 if(!revision(head))throw Error('invalid_catalog_history_revision');
 return {version:1,head,blocked,edges:[]};
}
export function parseHistory(value:unknown,authoritativeRevision:string):DurableCatalogHistory|null {
 if(!revision(authoritativeRevision)||!value||typeof value!=='object')return null;
 const v=value as Partial<DurableCatalogHistory>;
 if(v.version!==1||v.head!==authoritativeRevision||typeof v.blocked!=='boolean'||!Array.isArray(v.edges)||v.edges.length>HISTORY_LIMITS.transitions||(v.blocked&&v.edges.length))return null;
 const edges:Edge[]=[];const seen=new Set<string>();let previous:string|undefined;
 for(const raw of v.edges){
  if(!raw||typeof raw!=='object'||!revision(raw.from)||!revision(raw.to)||raw.from===raw.to||(previous!==undefined&&raw.from!==previous)||seen.has(raw.to))return null;
  if(previous===undefined)seen.add(raw.from);
  if(seen.has(raw.to))return null;
  const change=normalizedChange(raw);
  if(!change||change.media.length!==raw.media.length||change.accounts.length!==raw.accounts.length||change.folders?.length!==raw.folders?.length)return null;
  edges.push({from:raw.from,to:raw.to,...change});seen.add(raw.to);previous=raw.to;
 }
 if(edges.length&&previous!==v.head)return null;
 const parsed:DurableCatalogHistory={version:1,head:authoritativeRevision,blocked:v.blocked,edges};
 // Reject unknown fields as well as oversize data. Never import provider data.
 try{if(bytes(value)>HISTORY_LIMITS.serializedBytes||bytes(parsed)>HISTORY_LIMITS.serializedBytes||Object.keys(v).some(k=>!['version','head','blocked','edges'].includes(k))||v.edges.some(e=>Object.keys(e).some(k=>!['from','to','media','accounts','folders'].includes(k))))return null;}catch{return null;}
 return parsed;
}
/** Pure append; caller must atomically commit the metadata, revision and this
 * result. A missing/corrupt/gapped history starts at the NEW head, not the old
 * revision. A blocked history stays blocked until explicitly recovered. */
export function appendHistory(value:unknown,from:string,to:string,change:DurableChange):DurableCatalogHistory {
 if(!revision(from)||!revision(to)||from===to)throw Error('invalid_catalog_history_transition');
 // A durable block remains sticky even if an older writer advanced the
 // revision without advancing history. Only explicit recovery may clear it.
 if(value&&typeof value==='object'&&(value as {blocked?:unknown}).blocked===true)return emptyHistory(to,true);
 const prior=parseHistory(value,from);
 const next=normalizedChange(change);
 if(!prior||!next||prior.edges.some(e=>e.from===to||e.to===to))return emptyHistory(to);
 const edges=[...prior.edges,{from,to,...next}].slice(-HISTORY_LIMITS.transitions);
 const result:DurableCatalogHistory={version:1,head:to,blocked:false,edges};
 // Drop only complete oldest edges; never split a committed transaction.
 while(result.edges.length&&bytes(result)>HISTORY_LIMITS.serializedBytes)result.edges.shift();
 return result;
}
/** Before the first untracked write, commit blocked state with the existing
 * revision. Recovery MUST rotate the revision and re-certify a full snapshot
 * after all durable barriers are resolved. This is not a barrier counter. */
export function blockHistory(currentRevision:string):DurableCatalogHistory {
 return emptyHistory(currentRevision,true);
}
export function resetHistoryAfterRecovery(previousRevision:string,newRevision:string):DurableCatalogHistory {
 if(!revision(previousRevision)||previousRevision===newRevision)throw Error('catalog_history_recovery_requires_new_revision');
 return emptyHistory(newRevision);
}
/** Only the current head is a target. No intermediate fictional snapshots.
 * A complete chain is necessary but not sufficient: caller verifies a
 * separate authenticated snapshot certificate and durable mutation barrier.
 */
// Folder additions require explicit client negotiation. Old callers must fall
// back to a complete snapshot rather than silently omit a folder change.
export function collectHistory(value:unknown,base:string,current:string,allowFolders=false,large=false):CollectedChange|null {
 if(!revision(base)||base===current)return null;
 const history=parseHistory(value,current);
 if(!history||history.blocked)return null;
 const start=history.edges.findIndex(e=>e.from===base);
 if(start<0)return null;
 const media=new Set<string>(),accounts=new Set<string>(),folders=new Set<string>();
 for(const edge of history.edges.slice(start)){
  if(edge.folders?.length&&!allowFolders)return null;
  edge.media.forEach(k=>media.add(k));edge.accounts.forEach(k=>accounts.add(k));edge.folders?.forEach(k=>folders.add(k));
  if(media.size+accounts.size+folders.size>(large?HISTORY_LIMITS.largeDelta:HISTORY_LIMITS.keysPerDelta)||[...media,...accounts,...folders].reduce((n,k)=>n+k.length,0)>HISTORY_LIMITS.keyUnits)return null;
 }
 return {media:[...media],accounts:[...accounts],...(folders.size?{folders:[...folders]}:{})};
}

/** CAT02C1: transaction adapter, not yet called by production writers.
 * The caller owns the storage.transaction and must read from inside it,
 * write the changed metadata inside it, and await this operation before
 * returning. Never invoke with the root storage outside a transaction.
 * No provider access, scans, timers, callbacks or second transaction.
 */
export const CATALOG_HISTORY_KEY = 'meta:catalog-history-v1';
export interface CatalogHistoryTransaction {
 get<T>(key:string):Promise<T|undefined>;
 put(entries:Record<string,unknown>):Promise<void>;
}
export async function writeTrackedCatalogRevision(
 tx:CatalogHistoryTransaction,revisionKey:string,from:string,to:string,change:DurableChange
):Promise<DurableCatalogHistory>{
 if(!revisionKey||revisionKey===CATALOG_HISTORY_KEY||!revision(from)||!revision(to)||from===to)throw Error('invalid_catalog_history_transition');
 const prior=await tx.get<unknown>(CATALOG_HISTORY_KEY);
 const next=appendHistory(prior,from,to,change);
 // One multi-key put in the SAME existing transaction. Errors propagate
 // and roll back the metadata together with both revision and history.
 await tx.put({[revisionKey]:to,[CATALOG_HISTORY_KEY]:next});
 return next;
}

/** CAT02C3A: durable mutation admission, currently unwired.
 * Call within a transaction BEFORE any untracked mutation; rotate revision
 * and discard continuity atomically. A failed admission MUST prevent work.
 * Completion removes only its own token. History stays blocked even when
 * all tokens are removed, until separately verified recovery.
 */
export const CATALOG_BARRIER_KEY='meta:catalog-barrier-v1';
const MAX_BARRIERS=128;
type DurableBarrier={version:1;active:string[]};
export function parseCatalogBarrier(value:unknown):DurableBarrier|null{
 if(!value||typeof value!=='object')return null;
 const v=value as Partial<DurableBarrier>;
 if(v.version!==1||!Array.isArray(v.active)||v.active.length>MAX_BARRIERS||
  !v.active.every(revision)||new Set(v.active).size!==v.active.length||
  Object.keys(v).some(k=>!['version','active'].includes(k)))return null;
 return {version:1,active:[...v.active]};
}
function validBarrierRevisionKey(key:string){return !!key&&key!==CATALOG_HISTORY_KEY&&key!==CATALOG_BARRIER_KEY;}
/** No auto-initialization: missing marker is not evidence of quiescence.
 * Initialization is owned by the future verified full-snapshot recovery.
 * Tokens must be newly generated unique IDs, never reused on retry.
 */
export async function beginDurableCatalogMutation(tx:CatalogHistoryTransaction,revisionKey:string,token:string,newRevision:string):Promise<void>{
 if(!validBarrierRevisionKey(revisionKey)||!revision(token)||!revision(newRevision))throw Error('invalid_catalog_barrier');
 const previous=await tx.get<string>(revisionKey);
 const barrier=parseCatalogBarrier(await tx.get<unknown>(CATALOG_BARRIER_KEY));
 if(!revision(previous)||previous===newRevision||!barrier||barrier.active.includes(token)||barrier.active.length>=MAX_BARRIERS)throw Error('catalog_barrier_unavailable');
 await tx.put({[revisionKey]:newRevision,[CATALOG_HISTORY_KEY]:blockHistory(newRevision),[CATALOG_BARRIER_KEY]:{version:1,active:[...barrier.active,token]}});
}
/** Successful completion only, after all writes finish. Interrupted or
 * failed writers leave their token for explicit reconciliation; no timer.
 * A late closer cannot clear a newer token or revive old continuity.
 */
export async function finishDurableCatalogMutation(tx:CatalogHistoryTransaction,token:string):Promise<boolean>{
 if(!revision(token))throw Error('invalid_catalog_barrier');
 const barrier=parseCatalogBarrier(await tx.get<unknown>(CATALOG_BARRIER_KEY));
 if(!barrier)throw Error('catalog_barrier_unavailable');
 if(!barrier.active.includes(token))return false;
 await tx.put({[CATALOG_BARRIER_KEY]:{version:1,active:barrier.active.filter(id=>id!==token)}});
 return true;
}
export function canRecoverCatalogHistory(value:unknown):boolean{
 const barrier=parseCatalogBarrier(value);
 return !!barrier&&barrier.active.length===0;
}
// canRecover is ONLY a durable-barrier prerequisite. Recovery also requires
// no live writer, a fresh verified complete snapshot, a new revision, and
// transactionally rechecking all guards. Never use it as a snapshot proof.

/** CAT02C3B1: structural changes cannot be represented by media/account delta. */
export async function writeAtomicStructureRevision(tx:CatalogHistoryTransaction,revisionKey:string,newRevision:string):Promise<void>{
 if(!validBarrierRevisionKey(revisionKey)||!revision(newRevision))throw Error('invalid_catalog_structure_revision');
 const from=await tx.get<string>(revisionKey)??'legacy';
 if(from===newRevision)throw Error('invalid_catalog_structure_revision');
 const prior=parseHistory(await tx.get<unknown>(CATALOG_HISTORY_KEY),from);
 await tx.put({[revisionKey]:newRevision,[CATALOG_HISTORY_KEY]:emptyHistory(newRevision,!prior||prior.blocked)});
}
export async function writeFolderStructure(storage:DurableObjectStorage,revisionKey:string,writes:Record<string,unknown>|string[],enabled:boolean):Promise<void>{
 const mutate=async(tx:Pick<DurableObjectTransaction,'put'|'delete'>)=>{if(Array.isArray(writes))await tx.delete(writes);else await tx.put(writes);};
 if(enabled)await storage.transaction(async tx=>{await mutate(tx);await writeAtomicStructureRevision(tx,revisionKey,crypto.randomUUID());});
 else{await mutate(storage);await storage.put(revisionKey,crypto.randomUUID());}
}

/** SQL07B3: a fresh app folder is the only structural change admitted to
 * the negotiated delta. Existing IDs, uncertain parents and other shapes
 * retain structural invalidation. The row, revision and history commit together. */
export async function writeFolderCreation<T extends {key:string;name:string;parentKey:string|null;createdAt:string;sortOrder?:number}>(
 storage:DurableObjectStorage,revisionKey:string,prefix:string,record:T,enabled:boolean
):Promise<void>{
 const storageKey=prefix+record.key;
 if(!enabled){await writeFolderStructure(storage,revisionKey,{[storageKey]:record},false);return;}
 await storage.transaction(async tx=>{
  const eligible=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(record.key)&&
    typeof record.name==='string'&&record.name.length>0&&
    typeof record.createdAt==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(record.createdAt)&&
    Number.isFinite(record.sortOrder)&&Object.keys(record).every(k=>['key','name','parentKey','createdAt','sortOrder'].includes(k))&&
    (record.parentKey===null||key(record.parentKey)&&record.parentKey!==record.key);
  const absent=eligible&&await tx.get(storageKey)===undefined;
  const parent=absent&&record.parentKey!==null?await tx.get<{key:string}>(prefix+record.parentKey):null;
  const tracked=absent&&(record.parentKey===null||parent?.key===record.parentKey);
  await tx.put(storageKey,record);
  const to=crypto.randomUUID();
  if(!tracked){await writeAtomicStructureRevision(tx,revisionKey,to);return;}
  const from=await tx.get<string>(revisionKey)??'legacy';
  await writeTrackedCatalogRevision(tx,revisionKey,from,to,{media:[],accounts:[],folders:[record.key]});
 });
}

/** CAT02C3B2: existing atomic media mutations, no extra work if gate off.
 * An actual missing row needs structural invalidation, not a fictitious upsert. */
export async function writeAtomicMediaRevision(tx:DurableObjectTransaction,revisionKey:string,enabled:boolean,keys:string[]|null):Promise<void>{
 const to=crypto.randomUUID();
 if(!enabled){await tx.put(revisionKey,to);return;}
 if(keys===null){await writeAtomicStructureRevision(tx,revisionKey,to);return;}
 const from=await tx.get<string>(revisionKey)??'legacy';
 await writeTrackedCatalogRevision(tx,revisionKey,from,to,{media:keys,accounts:[]});
}

/** CAT02C3B2B / SQL07D1: bounded point transactions, no scan or provider I/O.
 * Default preserves per-row trash semantics. Move alone may opt into 32 rows
 * per atomic group. Notify only after commit; prior groups survive failures. */
export async function applyTrackedMediaProjection<T extends {key:string}>(storage:DurableObjectStorage,revisionKey:string,prefix:string,keys:readonly string[],project:(record:T)=>T,allowed:(tx:DurableObjectTransaction,record:T,key:string)=>Promise<boolean>,notify:()=>void,batch=1):Promise<T[]>{
 const result:T[]=[];
 const size=batch===32?32:1;
 for(let i=0;i<keys.length;i+=size){
  const group=keys.slice(i,i+size);
  const next=await storage.transaction(async tx=>{
   const updated:T[]=[];
   for(const key of group){
    const current=await tx.get<T>(prefix+key);
    if(!current||current.key!==key||!await allowed(tx,current,key))continue;
    const row=project(current);
    await tx.put(prefix+key,row);
    updated.push(row);
   }
   if(updated.length)await writeAtomicMediaRevision(tx,revisionKey,true,updated.map(row=>row.key));
   return updated;
  });
  if(next.length){result.push(...next);notify();}
 }
 return result;
}

/** CAT02C3B3: metadata and index removal commit with revision. No provider I/O. */
export async function commitTrackedMediaChange(storage:DurableObjectStorage,revisionKey:string,keys:string[]|null,mutate:(tx:DurableObjectTransaction)=>Promise<unknown>):Promise<void>{
 await storage.transaction(async tx=>{await mutate(tx);await writeAtomicMediaRevision(tx,revisionKey,true,keys);});
}

/** CAT02C4A: only exact, bounded media-only sync pages are incremental.
 * Folder/parent changes, malformed keys and larger batches rotate the chain. */
export function projectSyncHistoryKeys(writes:Record<string,unknown>,mediaPrefix:string):string[]|null{
 const entries=Object.entries(writes);
 if(!entries.length||entries.length>HISTORY_LIMITS.keysPerTransition)return null;
 const keys:string[]=[];
 for(const [storageKey,value] of entries){
  if(!storageKey.startsWith(mediaPrefix)||!value||typeof value!=='object')return null;
  const id=storageKey.slice(mediaPrefix.length);
  if(!key(id)||(value as {key?:unknown}).key!==id)return null;
  keys.push(id);
 }
 return keys;
}

/** CAT02D1: atomic recovery primitive, not a snapshot certificate.
 * Caller MUST have completed a fresh authoritative snapshot at expected
 * revision and hold an admission covering every catalog writer. Never
 * invoke merely because a request supplied a revision or an empty barrier.
 * Initialization is explicit and only for a truly uninitialized store.
 * A corrupt/missing barrier on a previously initialized store fails closed.
 */
export async function recoverDurableCatalogHead(tx:CatalogHistoryTransaction,revisionKey:string,expected:string,next:string,mode:'initialize'|'recover',stillExclusive:()=>boolean):Promise<boolean>{
 if(!validBarrierRevisionKey(revisionKey)||!revision(expected)||!revision(next)||expected===next||!stillExclusive())return false;
 const current=await tx.get<string>(revisionKey)??'legacy';
 const barrier=await tx.get<unknown>(CATALOG_BARRIER_KEY);
 const history=await tx.get<unknown>(CATALOG_HISTORY_KEY);
 if(current!==expected||!stillExclusive())return false;
 if(mode==='initialize'){
  if(barrier!==undefined||history!==undefined)return false;
 }else if(mode==='recover'){
  if(!canRecoverCatalogHistory(barrier))return false;
  const prior=parseHistory(history,current);
  if(prior&&!prior.blocked)return false;
 }else return false;
 await tx.put({[revisionKey]:next,[CATALOG_HISTORY_KEY]:resetHistoryAfterRecovery(expected,next),[CATALOG_BARRIER_KEY]:{version:1,active:[]}});
 // A lost admission after a staged write MUST abort the enclosing transaction.
 if(!stillExclusive())throw Error('catalog_recovery_admission_lost');
 return true;
}

/** CAT02D2A: restart-safe certificate primitive. It is not authorization.
 * Issue ONLY after a verified full snapshot or continuous certified delta.
 * Use a dedicated high-entropy secret, stable across DO restarts, and
 * explicit deployment/catalog scope. No DB record or provider data in token.
 * No wall-clock expiry: current authenticated request, bounded history,
 * revision rotation and secret rotation independently limit reuse.
 */
const proofEncoder=new TextEncoder();
const proofDomain='hn-catalog-snapshot-v1';
function validProofContext(scope:string,secret:string):boolean{
 return typeof scope==='string'&&/^[A-Za-z0-9_:-]{1,128}$/.test(scope)&&typeof secret==='string'&&proofEncoder.encode(secret).length>=32;
}
function proofMessage(scope:string,base:string):Uint8Array<ArrayBuffer>{
 return new Uint8Array(proofEncoder.encode(JSON.stringify([proofDomain,scope,base])));
}
async function proofKey(secret:string):Promise<CryptoKey>{
 return crypto.subtle.importKey('raw',proofEncoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
export async function issueDurableSnapshotProof(base:string,scope:string,secret:string):Promise<string|null>{
 if(!revision(base)||!validProofContext(scope,secret))return null;
 const signature=new Uint8Array(await crypto.subtle.sign('HMAC',await proofKey(secret),proofMessage(scope,base)));
 return 'c1.'+Array.from(signature,x=>x.toString(16).padStart(2,'0')).join('');
}
export async function verifyDurableSnapshotProof(proof:unknown,base:string,scope:string,secret:string):Promise<boolean>{
 if(typeof proof!=='string'||proof.length!==67||!/^c1\.[a-f0-9]{64}$/.test(proof)||!revision(base)||!validProofContext(scope,secret))return false;
 const signature=Uint8Array.from(proof.slice(3).match(/../g)!,x=>parseInt(x,16));
 return crypto.subtle.verify('HMAC',await proofKey(secret),signature,proofMessage(scope,base));
}
/** Durable delta requires both exact authenticated certificate (verified
 * separately) and valid quiescent persisted barrier in the same read tx.
 * Caller also checks live writer generation and projects actual rows. */
export async function collectDurableCertifiedChange(tx:Pick<CatalogHistoryTransaction,'get'>,revisionKey:string,base:string,current:string,certificateVerified:boolean,allowFolders=false,large=false):Promise<CollectedChange|null>{
 if(!certificateVerified||!validBarrierRevisionKey(revisionKey)||!revision(base)||!revision(current)||base===current)return null;
 if(await tx.get<string>(revisionKey)!==current)return null;
 if(!canRecoverCatalogHistory(await tx.get<unknown>(CATALOG_BARRIER_KEY)))return null;
 return collectHistory(await tx.get<unknown>(CATALOG_HISTORY_KEY),base,current,allowFolders,large);
}

/** CAT02D3A: pre-arm before enabling writers; no certificate or new revision.
 * The blocked marker survives legacy writes between deployment phases.
 * Never repair a missing half of existing state or remove active tokens.
 * Called only with a verified fresh snapshot and the live generation guard.
 */
export async function armDurableCatalog(tx:CatalogHistoryTransaction,revisionKey:string,expected:string,stable:()=>boolean):Promise<boolean>{
 if(!validBarrierRevisionKey(revisionKey)||!revision(expected)||!stable())return false;
 const current=await tx.get<string>(revisionKey)??'legacy';
 const history=await tx.get<unknown>(CATALOG_HISTORY_KEY);
 const barrier=await tx.get<unknown>(CATALOG_BARRIER_KEY);
 if(current!==expected||history!==undefined||barrier!==undefined||!stable())return false;
 await tx.put({[CATALOG_HISTORY_KEY]:blockHistory(expected),[CATALOG_BARRIER_KEY]:{version:1,active:[]}});
 if(!stable())throw Error('catalog_recovery_admission_lost');
 return true;
}
/** Under enabled atomic writers, certify a freshly verified snapshot only
 * against the same authoritative revision. Recovery rotates the revision,
 * never reuses an old certificate or clears an active barrier.
 * The caller must check generation and revision again before returning data.
 * A cached snapshot may use a healthy head, never initialize/recover it.
 */
export async function prepareDurableSnapshotHead(tx:CatalogHistoryTransaction,revisionKey:string,expected:string,fresh:boolean,stable:()=>boolean):Promise<string|null>{
 if(!validBarrierRevisionKey(revisionKey)||!revision(expected)||!stable())return null;
 const current=await tx.get<string>(revisionKey)??'legacy';
 const barrier=await tx.get<unknown>(CATALOG_BARRIER_KEY);
 const history=await tx.get<unknown>(CATALOG_HISTORY_KEY);
 if(current!==expected||!stable()||!canRecoverCatalogHistory(barrier))return null;
 const parsed=parseHistory(history,current);
 if(parsed&&!parsed.blocked)return current;
 if(!fresh)return null;
 const next=crypto.randomUUID();
 return await recoverDurableCatalogHead(tx,revisionKey,expected,next,'recover',stable)?next:null;
}

/** CAT02D3B: full-snapshot handshake. Caller has already validated all rows.
 * No signed proof during pre-arm; no recovery from cached data. The final
 * point read prevents a race during asynchronous signing or initialization.
 * Null means the caller must not return the previous snapshot. A healthy
 * legacy fallback may return without a durable certificate.
 */
export async function certifyDurableFullSnapshot(storage:DurableObjectStorage,revisionKey:string,expected:string,fresh:boolean,mode:'arm'|'enabled',secret:string,stable:()=>boolean):Promise<{revision:string;snapshotProof:string|null}|null>{
 if(!validProofContext('havana-cloud',secret)||!stable())return null;
 let head=expected;
 let snapshotProof:string|null=null;
 if(mode==='arm'){
  if(fresh){
   const armed=await storage.transaction(async tx=>{
    if(await armDurableCatalog(tx,revisionKey,expected,stable))return true;
    return await inspectDurableArm(tx);
   });
   console.info('hn-catalog-durable-prearm',{ready:armed&&stable()});
  }
 }else{
  const prepared=await storage.transaction(tx=>prepareDurableSnapshotHead(tx,revisionKey,expected,fresh,stable));
  if(prepared){head=prepared;snapshotProof=await issueDurableSnapshotProof(head,'havana-cloud',secret);}
 }
 if((await storage.get<string>(revisionKey)??'legacy')!==head||!stable())return null;
 console.info('hn-catalog-proof-issued',{signed:!!snapshotProof,mode});
 return {revision:head,snapshotProof};
}

/** Operator confirmation after pre-arm, without exposing catalog contents. */
export async function inspectDurableArm(tx:Pick<CatalogHistoryTransaction,'get'>):Promise<boolean>{
 const barrier=await tx.get<unknown>(CATALOG_BARRIER_KEY);
 const raw=await tx.get<unknown>(CATALOG_HISTORY_KEY);
 if(!canRecoverCatalogHistory(barrier)||!raw||typeof raw!=='object')return false;
 const head=(raw as {head?:unknown}).head;
 return revision(head)&&parseHistory(raw,head)?.blocked===true;
}


/** SQL07D2: stay within the storage multi-get limit, in the same certified
 * read transaction. No prefix scans or revision reads between chunks. */
export async function readDeltaRows<T>(tx:DurableObjectTransaction,prefix:string,keys:readonly string[]):Promise<Map<string,T>>{
 const rows=new Map<string,T>();
 for(let i=0;i<keys.length;i+=128){
  const part=await tx.get<T>(keys.slice(i,i+128).map(key=>prefix+key));
  for(const [key,value] of part)rows.set(key,value);
 }
 return rows;
}
