import type {MediaRecord} from '../../src/services/media-types';
import type {FolderRecord} from '../../src/services/folder-types';
import {projectDrimeIndexRecord,type PrivateIndexBucket} from './persistent-read-index';
import {catalogDigest,folderProjection,DRIME_CATALOG_PAGE_BYTES} from './persistent-catalog-stage';
import {validCatalogPointer,DRIME_CATALOG_DELTA_MAX_DEPTH,type CatalogPointer} from './persistent-catalog-head';

const PREFIX='drime-read/v1/catalog-delta/';
const MEDIA=/^drime:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REV=/^[a-f0-9]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const DRIME_DELTA_CHANGE_LIMIT=100;
type Change=
 |{kind:'media';key:string;record:MediaRecord|null}
 |{kind:'folder';key:string;record:FolderRecord|null};
type Delta={schema:1;scope:'drime-referenced-folders';revision:string;previous:CatalogPointer;changes:Change[]};
const bytes=(s:string)=>new TextEncoder().encode(s).byteLength;
const normalized=(p:CatalogPointer):CatalogPointer=>({revision:p.revision,sha256:p.sha256,...(p.depth===undefined?{}:{depth:p.depth})});
/** Caller supplies complete canonical affected rows, including necessary
 * folder ancestry changes. No inferred deletes; no provider or SQL calls.
 * Null means confirmed absence from the scoped visible catalog. */
export async function buildDrimeCatalogDelta(previous:CatalogPointer,revision:string,changes:readonly Change[]){
 if(!validCatalogPointer(previous)||!REV.test(revision)||revision===previous.revision||
    (previous.depth??0)>=DRIME_CATALOG_DELTA_MAX_DEPTH||changes.length<1||changes.length>DRIME_DELTA_CHANGE_LIMIT)throw Error('invalid_drime_catalog_delta');
 const seen=new Set<string>(),rows:Change[]=[];
 for(const c of changes){
  if(!c||!['media','folder'].includes(c.kind)||typeof c.key!=='string'||!c.key||c.key.length>1024||seen.has(c.kind+':'+c.key))throw Error('invalid_drime_delta_change');
  seen.add(c.kind+':'+c.key);
  if(c.kind==='media'){
   if(!MEDIA.test(c.key))throw Error('invalid_drime_delta_media');
   const record=c.record===null?null:projectDrimeIndexRecord(c.record,c.key);
   if(c.record!==null&&!record)throw Error('invalid_drime_delta_media');
   rows.push({kind:'media',key:c.key,record});
  }else{
   const record=c.record===null?null:folderProjection(c.record);
   if(c.record!==null&&(!record||record.key!==c.key))throw Error('invalid_drime_delta_folder');
   rows.push({kind:'folder',key:c.key,record});
  }
 }
 rows.sort((a,b)=>{const x=a.kind+':'+a.key,y=b.kind+':'+b.key;return x<y?-1:x>y?1:0;});
 const delta:Delta={schema:1,scope:'drime-referenced-folders',revision,previous:normalized(previous),changes:rows};
 const body=JSON.stringify(delta);
 if(bytes(body)>DRIME_CATALOG_PAGE_BYTES)throw Error('drime_delta_too_large');
 const pointer:CatalogPointer={revision,sha256:await catalogDigest(body),depth:(previous.depth??0)+1};
 return {delta,body,pointer};
}
const key=(p:CatalogPointer)=>PREFIX+p.revision+'/'+p.sha256;
/** Write one immutable content-addressed object per bounded mutation batch.
 * Head CAS is a separate final step; no public serving or automatic retries. */
export async function stageDrimeCatalogDelta(bucket:PrivateIndexBucket,previous:CatalogPointer,revision:string,changes:readonly Change[]){
 const built=await buildDrimeCatalogDelta(previous,revision,changes);
 const objectKey=key(built.pointer);
 const saved=await bucket.put(objectKey,built.body,{onlyIf:new Headers({'if-none-match':'*'}),httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}});
 if(saved===null){const found=await bucket.get(objectKey);if(!found||found.size!==bytes(built.body)||await found.text()!==built.body)throw Error('drime_delta_conflict');}
 return built.pointer;
}
/** A cold reader must check every link and digest, from current head
 * backwards to a base manifest. Never treat a broken chain as complete. */
export async function readDrimeCatalogDeltaChain(bucket:PrivateIndexBucket,head:CatalogPointer){
 if(!validCatalogPointer(head))throw Error('invalid_drime_delta_pointer');
 let pointer=normalized(head);
 const deltas:Delta[]=[];
 while(pointer.depth!==undefined){
  const obj=await bucket.get(key(pointer));
  if(!obj||!Number.isSafeInteger(obj.size)||obj.size<1||obj.size>DRIME_CATALOG_PAGE_BYTES)throw Error('drime_delta_missing');
  const raw=await obj.text();
  if(bytes(raw)!==obj.size||await catalogDigest(raw)!==pointer.sha256)throw Error('drime_delta_digest');
  const v=JSON.parse(raw) as Delta;
  if(!v||v.schema!==1||v.scope!=='drime-referenced-folders'||v.revision!==pointer.revision||!validCatalogPointer(v.previous)||!Array.isArray(v.changes))throw Error('invalid_drime_catalog_delta');
  const built=await buildDrimeCatalogDelta(v.previous,v.revision,v.changes);
  if(built.body!==raw||built.pointer.depth!==pointer.depth)throw Error('drime_delta_chain');
  deltas.push(built.delta);pointer=normalized(v.previous);
 }
 return {base:pointer,deltas:deltas.reverse()};
}
