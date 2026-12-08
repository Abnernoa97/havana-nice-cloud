import type { MediaRecord } from '../../src/services/media-types';

/**
 * Persistent private read authority for Drime. This module deliberately has
 * no SQL, cache, public URL, provider credential, or Google dependency.
 * Production activation requires ALL Drime mutations to reserve a durable
 * pending marker BEFORE touching the canonical record; see Plan 72.
 */
export const DRIME_INDEX_MEDIA_PREFIX='drime-read/v1/media/';
const PREFIX=DRIME_INDEX_MEDIA_PREFIX;
const MAX_BYTES=16*1024;
const KEY=/^drime:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOKEN=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HASH=/^[A-Za-z0-9_-]{1,512}$/;
const SHA=/^[a-f0-9]{64}$/;
type Entry =
 | { schema:1; key:string; nonce:string; state:'visible'; record:MediaRecord }
 | { schema:1; key:string; nonce:string; state:'pending'|'hidden' };
type Stored={etag:string;entry:Entry};
export type DrimeSeedResult='createdVisible'|'createdHidden'|'verifiedVisible'|'verifiedHidden'|'pending'|'conflict'|'invalid';
export type DrimeIndexedRead=
 | {state:'visible';record:MediaRecord}
 | {state:'hidden'|'unavailable';record:null};

/** ETag must be HTTP-quoted for If-Match. Missing entries use If-None-Match:*.
 * A failed conditional write is never silently turned into success. */
export interface PrivateIndexBucket {
 get(key:string):Promise<{httpEtag:string;size:number;text():Promise<string>}|null>;
 put(key:string,value:string,options:{onlyIf:Headers;httpMetadata:{contentType:string;cacheControl:string}}):Promise<unknown|null>;
}

function positive(value:unknown):value is number {
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>0;
}
function remoteId(value:unknown):value is string {
 return typeof value==='string'&&/^[1-9][0-9]*$/.test(value)&&positive(Number(value));
}
function text(value:unknown,max:number):value is string {
 return typeof value==='string'&&value.length<=max;
}
function sidecar(value:unknown,original:MediaRecord,display=false) {
 if(!value||typeof value!=='object')return null;
 const t=value as NonNullable<MediaRecord['drimeDisplayPreview']>;
 if(!remoteId(t.remoteId)||t.remoteId===original.remoteId||!HASH.test(t.remoteHash||'')||
    t.remoteHash===original.remoteHash||!positive(t.size)||t.size>1024*1024||!SHA.test(t.sha256||''))return null;
 const base={remoteId:t.remoteId,remoteHash:t.remoteHash,size:t.size,sha256:t.sha256};
 if(!display)return base;
 if(!positive(t.width)||!positive(t.height)||t.width>16384||t.height>16384)return null;
 return {...base,width:t.width,height:t.height};
}
/** Only fields needed by the private gallery and existing delivery engine.
 * No spreading untrusted or secret fields into the durable projection. */
export function projectDrimeIndexRecord(record:MediaRecord,key:string):MediaRecord|null {
 if(!record||!KEY.test(key)||record.key!==key||record.storageProvider!=='drime'||
    record.accountId!=='drime:primary'||record.trashedAt||record.driveTrashed||
    !remoteId(record.remoteId)||typeof record.remoteHash!=='string'||!HASH.test(record.remoteHash)||
    !positive(record.size)||!text(record.name,1024)||!record.name||!text(record.mimeType,256)||
    !record.mimeType||!text(record.uploadedAt,128)||!record.uploadedAt||
    !text(record.eventName,1024)||!(record.folderKey===null||text(record.folderKey,1024)))return null;
 const t=record.drimeThumbnail===undefined?undefined:sidecar(record.drimeThumbnail,record);
 const d=record.drimeDisplayPreview===undefined?undefined:sidecar(record.drimeDisplayPreview,record,true);
 if(t===null||d===null||(t&&d&&(t.remoteId===d.remoteId||t.remoteHash===d.remoteHash)))return null;
 return {key,storageProvider:'drime',accountId:'drime:primary',accountEmail:'',
   remoteId:record.remoteId,remoteHash:record.remoteHash,size:record.size,name:record.name,
   mimeType:record.mimeType,eventName:record.eventName,folderKey:record.folderKey,uploadedAt:record.uploadedAt,
   trashedAt:null,driveTrashed:false,source:'app',
   ...(record.sha256Checksum&&SHA.test(record.sha256Checksum)?{sha256Checksum:record.sha256Checksum}:{}),
   ...(t?{drimeThumbnail:t}:{}),
   ...(d&&'width' in d?{drimeDisplayPreview:d as NonNullable<MediaRecord['drimeDisplayPreview']>}:{}),
 };
}
function decode(raw:string,key:string):Entry {
 if(raw.length>MAX_BYTES)throw Error('invalid_drime_index');
 const v=JSON.parse(raw) as Entry;
 if(!v||v.schema!==1||v.key!==key||typeof v.nonce!=='string'||!TOKEN.test(v.nonce))throw Error('invalid_drime_index');
 if(v.state==='pending'||v.state==='hidden')return {schema:1,key,nonce:v.nonce,state:v.state};
 if(v.state==='visible'){
  const record=projectDrimeIndexRecord(v.record,key);
  if(record)return {schema:1,key,nonce:v.nonce,state:'visible',record};
 }
 throw Error('invalid_drime_index');
}
export class DrimePersistentReadIndex {
 private readonly bucket:PrivateIndexBucket;
 constructor(bucket:PrivateIndexBucket){this.bucket=bucket;}
 private async load(key:string):Promise<Stored|null>{
  if(!KEY.test(key))throw Error('invalid_drime_key');
  const obj=await this.bucket.get(PREFIX+key);
  if(!obj)return null;
  if(!Number.isSafeInteger(obj.size)||obj.size<=0||obj.size>MAX_BYTES||!/^"[^"\\r\\n]+"$/.test(obj.httpEtag))throw Error('invalid_drime_index');
  return {etag:obj.httpEtag,entry:decode(await obj.text(),key)};
 }
 private async replace(key:string,previous:Stored|null,next:Entry):Promise<boolean>{
  const body=JSON.stringify(next);
  if(new TextEncoder().encode(body).byteLength>MAX_BYTES)throw Error('drime_index_too_large');
  const onlyIf=new Headers(previous?{'if-match':previous.etag}:{'if-none-match':'*'});
  return (await this.bucket.put(PREFIX+key,body,{onlyIf,httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}}))!==null;
 }
 async read(key:string):Promise<DrimeIndexedRead>{
  try{
   const entry=(await this.load(key))?.entry;
   if(entry?.state==='visible')return {state:'visible',record:entry.record};
   if(entry?.state==='hidden')return {state:'hidden',record:null};
  }catch{/* A corrupt/unreachable index never authorizes provider access. */}
  return {state:'unavailable',record:null};
 }
 /** Read-only exact comparison, including pending and corrupt entries.
  * An absent canonical row is acceptable only as an explicit tombstone. */
 async auditCanonical(key:string,record:MediaRecord|null):Promise<'visible'|'hidden'|'pending'|'missing'|'conflict'>{
  const found=(await this.load(key))?.entry;
  if(!found)return 'missing';
  if(found.state==='pending')return 'pending';
  if(record&&(record.key!==key||record.storageProvider!=='drime'||record.accountId!=='drime:primary'))return 'conflict';
  if(!record||record.trashedAt||record.driveTrashed)return found.state==='hidden'?'hidden':'conflict';
  const projected=projectDrimeIndexRecord(record,key);
  return projected&&found.state==='visible'&&JSON.stringify(projected)===JSON.stringify(found.record)?'visible':'conflict';
 }
 /** Historical import may only create missing entries. It never resurrects
  * an existing tombstone or overwrites an in-progress mutation. Caller must
  * obtain the canonical snapshot while all mutations use this same protocol. */
 async seedMissing(record:MediaRecord):Promise<boolean>{
  const key=record.key;
  const projected=projectDrimeIndexRecord(record,key);
  if(!projected)return false;
  return this.replace(key,null,{schema:1,key,nonce:crypto.randomUUID(),state:'visible',record:projected});
 }
 /** Explicit migration of a canonical row. Create-only, including tombstones.
  * A stale scan cannot overwrite a concurrent pending/hidden/visible entry.
  * A mismatch is reported; no guessed winner or automatic repair. */
 async seedCanonical(record:MediaRecord):Promise<DrimeSeedResult>{
  const key=record?.key;
  if(typeof key!=='string'||!KEY.test(key)||record.storageProvider!=='drime'||record.accountId!=='drime:primary')return 'invalid';
  const hidden=Boolean(record.trashedAt||record.driveTrashed);
  const projected=hidden?null:projectDrimeIndexRecord(record,key);
  if(!hidden&&!projected)return 'invalid';
  const nonce=crypto.randomUUID();
  const next:Entry=projected?{schema:1,key,nonce,state:'visible',record:projected}:{schema:1,key,nonce,state:'hidden'};
  if(await this.replace(key,null,next))return hidden?'createdHidden':'createdVisible';
  const existing=(await this.load(key))?.entry;
  if(existing?.state==='pending')return 'pending';
  if(hidden&&existing?.state==='hidden')return 'verifiedHidden';
  if(projected&&existing?.state==='visible'&&JSON.stringify(projected)===JSON.stringify(existing.record))return 'verifiedVisible';
  return 'conflict';
 }
 /** Must succeed BEFORE SQL or provider mutation starts. If interrupted,
  * pending survives a process restart; other keys remain readable. */
 async begin(key:string):Promise<string|null>{
  const previous=await this.load(key);
  if(previous?.entry.state==='pending')return null;
  const nonce=crypto.randomUUID();
  return await this.replace(key,previous,{schema:1,key,nonce,state:'pending'})?nonce:null;
 }
 /** Explicit recovery under the exclusive canonical owner. Read the
  * current row AFTER capturing the pending ETag; never adopt client data,
  * and never overwrite a newer reservation. A read failure leaves pending. */
 async recoverPending(key:string,readCanonical:(key:string)=>Promise<MediaRecord|null>):Promise<'visible'|'hidden'|'unchanged'|'conflict'>{
  const prior=await this.load(key);
  if(prior?.entry.state!=='pending')return 'unchanged';
  const record=await readCanonical(key);
  if(record&&(record.key!==key||record.storageProvider!=='drime'||record.accountId!=='drime:primary'))throw Error('drime_read_index_identity_mismatch');
  const nonce=crypto.randomUUID();
  if(!record||record.trashedAt||record.driveTrashed)
   return await this.replace(key,prior,{schema:1,key,nonce,state:'hidden'})?'hidden':'conflict';
  const projected=projectDrimeIndexRecord(record,key);
  if(!projected)throw Error('drime_read_index_identity_mismatch');
  return await this.replace(key,prior,{schema:1,key,nonce,state:'visible',record:projected})?'visible':'conflict';
 }
 /** Only a confirmed canonical result may finish its own reservation.
  * Use null for proven hidden/deleted state. An uncertain failure stays pending.
  * No timeout silently restores a stale record. */
 async finish(key:string,token:string,record:MediaRecord|null):Promise<boolean>{
  const previous=await this.load(key);
  if(previous?.entry.state!=='pending'||previous.entry.nonce!==token)return false;
  const nonce=crypto.randomUUID();
  if(record===null)return this.replace(key,previous,{schema:1,key,nonce,state:'hidden'});
  const projected=projectDrimeIndexRecord(record,key);
  if(!projected)return false;
  return this.replace(key,previous,{schema:1,key,nonce,state:'visible',record:projected});
 }
}
