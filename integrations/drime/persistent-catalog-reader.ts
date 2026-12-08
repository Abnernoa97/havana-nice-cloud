import type {MediaRecord} from '../../src/services/media-types';
import type {FolderRecord} from '../../src/services/folder-types';
import {projectDrimeIndexRecord,type PrivateIndexBucket} from './persistent-read-index';
import {catalogDigest,folderProjection,DRIME_CATALOG_PAGE_LIMIT,DRIME_CATALOG_PAGE_BYTES,DRIME_CATALOG_RECORD_LIMIT,DRIME_CATALOG_MAX_PAGES,DRIME_CATALOG_MAX_BASE_BYTES,type DrimeCatalogManifest,type DrimeCatalogPage} from './persistent-catalog-stage';
import {DrimeCatalogHead,validCatalogPointer,type CatalogPointer} from './persistent-catalog-head';
import {readDrimeCatalogDeltaChain} from './persistent-catalog-delta';

const PREFIX='drime-read/v1/catalog-stage/';
const SHA=/^[a-f0-9]{64}$/;
const bytes=(s:string)=>new TextEncoder().encode(s).byteLength;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
// This reader is NOT exposed by HTTP until the write fences, complete
// migration, and real R2 acceptance are in place.
async function readVerified(bucket:PrivateIndexBucket,key:string,digest:string,max:number,expected?:number){
 const obj=await bucket.get(key);
 if(!obj||!Number.isSafeInteger(obj.size)||obj.size<1||obj.size>max||(expected!==undefined&&obj.size!==expected))throw Error('drime_catalog_object_missing');
 const raw=await obj.text();
 if(bytes(raw)!==obj.size||await catalogDigest(raw)!==digest)throw Error('drime_catalog_object_digest');
 return JSON.parse(raw) as unknown;
}
function manifestShape(value:unknown,revision:string):value is DrimeCatalogManifest{
 if(!value||typeof value!=='object')return false;
 const m=value as DrimeCatalogManifest;
 if(m.schema!==1||m.scope!=='drime-referenced-folders'||m.revision!==revision||
    !Number.isSafeInteger(m.media)||m.media<0||!Number.isSafeInteger(m.folders)||m.folders<0||
    m.media+m.folders>DRIME_CATALOG_RECORD_LIMIT||!Array.isArray(m.pages)||m.pages.length>DRIME_CATALOG_MAX_PAGES)return false;
 let total=0,totalBytes=0;
 for(let i=0;i<m.pages.length;i++){
  const p=m.pages[i];
  if(!p||p.number!==i||typeof p.sha256!=='string'||!SHA.test(p.sha256)||
     !Number.isSafeInteger(p.bytes)||p.bytes<1||p.bytes>DRIME_CATALOG_PAGE_BYTES||
     !Number.isSafeInteger(p.rows)||p.rows<1||p.rows>DRIME_CATALOG_PAGE_LIMIT)return false;
  total+=p.rows;totalBytes+=p.bytes;
  if(totalBytes>DRIME_CATALOG_MAX_BASE_BYTES)return false;
 }
 return total===m.media+m.folders;
}
/** Resolve only current, complete, authenticated-by-digest staged metadata.
 * Returns null on missing pages, revocation, inconsistent folder graph,
 * duplicate identities, dirty head or a concurrent head change.
 * No SQL, provider requests, writes or per-file R2 scans. */
export async function readDrimePersistentCatalog(bucket:PrivateIndexBucket){
 const head=new DrimeCatalogHead(bucket),start=await head.read();
 if(!start)return null;
 try{
  const {base,deltas}=await readDrimeCatalogDeltaChain(bucket,start.pointer);
  if(!validCatalogPointer(base)||base.depth!==undefined)throw Error('invalid_drime_base_pointer');
  const raw=await readVerified(bucket,PREFIX+base.revision+'/manifest/'+base.sha256,base.sha256,DRIME_CATALOG_PAGE_BYTES);
  if(!manifestShape(raw,base.revision))throw Error('invalid_drime_catalog_manifest');
  // Cap I/O for a single materialization. The HTTP rollout will require
  // measured pagination and a budget; no large unbounded fanout.
  if(raw.pages.length>DRIME_CATALOG_MAX_PAGES)throw Error('drime_catalog_read_budget');
  const media=new Map<string,MediaRecord>(),folders=new Map<string,FolderRecord>();
  for(const d of raw.pages){
   const p=await readVerified(bucket,PREFIX+base.revision+'/'+d.number+'/'+d.sha256,d.sha256,DRIME_CATALOG_PAGE_BYTES,d.bytes) as DrimeCatalogPage;
   if(!p||p.schema!==1||p.revision!==base.revision||p.number!==d.number||!Array.isArray(p.rows)||p.rows.length!==d.rows)throw Error('invalid_drime_catalog_page');
   for(const row of p.rows){
    if(row?.kind==='media'){
     const r=projectDrimeIndexRecord(row.record,row.record?.key);
     if(!r||media.has(r.key)||JSON.stringify(r)!==JSON.stringify(row.record))throw Error('invalid_drime_catalog_media');
     media.set(r.key,r);
    }else if(row?.kind==='folder'){
     const r=folderProjection(row.record);
     if(!r||folders.has(r.key)||JSON.stringify(r)!==JSON.stringify(row.record))throw Error('invalid_drime_catalog_folder');
     folders.set(r.key,r);
    }else throw Error('invalid_drime_catalog_row');
   }
  }
  if(media.size!==raw.media||folders.size!==raw.folders)throw Error('drime_catalog_count_mismatch');
  for(const d of deltas){
   for(const c of d.changes){
    if(c.kind==='media'){if(c.record===null)media.delete(c.key);else media.set(c.key,c.record);}
    else{if(c.record===null)folders.delete(c.key);else folders.set(c.key,c.record);}
   }
   if(media.size+folders.size>DRIME_CATALOG_RECORD_LIMIT)throw Error('drime_catalog_read_limit');
  }
  const chosen=new Set<string>(),remotes=new Set<string>();
  for(const r of media.values()){
   if(remotes.has(r.remoteId))throw Error('duplicate_drime_catalog_remote');
   remotes.add(r.remoteId);
   const chain=new Set<string>();
   let key=r.folderKey;
   while(key!==null&&!chosen.has(key)){
    if(chain.has(key)||chain.size>=256)throw Error('invalid_drime_folder_chain');
    const f=folders.get(key);if(!f)throw Error('missing_drime_catalog_folder');
    chain.add(key);key=f.parentKey;
   }
   for(const k of chain)chosen.add(k);
  }
  // The scoped catalog contains only referenced folders and ancestors.
  // Prune unreferenced folders after a confirmed move/deletion.
  const items=[...media.values()].sort((a,b)=>cmp(b.uploadedAt,a.uploadedAt)||cmp(a.key,b.key));
  const resultFolders=[...chosen].map(k=>folders.get(k)!).sort((a,b)=>cmp(a.key,b.key));
  if(!await head.stillCurrent(start.epoch))return null;
  return {scope:'drime-referenced-folders' as const,epoch:start.epoch,revision:start.pointer.revision,items,folders:resultFolders};
 }catch{return null;}
}

type CatalogRead=Awaited<ReturnType<typeof readDrimePersistentCatalog>>;
type CachedRead={epoch:string;result:Promise<CatalogRead>;expires:number};
/** Optional single-owner memoization. Every caller checks the durable head
 * before and after use, including coalesced requests. No stale TTL fallback.
 * Only one revision retained; callers must treat the result as read-only.
 * Not yet exposed to public HTTP; runtime CPU must be measured separately. */
export class DrimeCatalogReadOwner{
 private cached:CachedRead|null=null;
 constructor(private readonly bucket:PrivateIndexBucket){}
 async read():Promise<CatalogRead>{
  const head=new DrimeCatalogHead(this.bucket),start=await head.read();
  if(!start){this.cached=null;return null;}
  let entry=this.cached;
  if(!entry||entry.epoch!==start.epoch||Date.now()>=entry.expires){
   entry={epoch:start.epoch,expires:Date.now()+30_000,result:readDrimePersistentCatalog(this.bucket)};
   this.cached=entry;
  }
  const result=await entry.result;
  if(!result||result.epoch!==start.epoch||result.revision!==start.pointer.revision||!await head.stillCurrent(start.epoch)){
   if(this.cached===entry)this.cached=null;
   return null;
  }
  return result;
 }
}
