import type {MediaRecord} from '../../src/services/media-types';
import type {FolderRecord} from '../../src/services/folder-types';
import {projectDrimeIndexRecord,type PrivateIndexBucket} from './persistent-read-index';

// An immutable staging format, NOT a live read authority. An old catalog
// must never authorize bytes, resurrection or a complete online bootstrap.
// The owner must fence publication against mutations before serving it.
export const DRIME_CATALOG_PAGE_LIMIT=100;
export const DRIME_CATALOG_PAGE_BYTES=256*1024;
export const DRIME_CATALOG_RECORD_LIMIT=20000;
export const DRIME_CATALOG_MAX_PAGES=512;
export const DRIME_CATALOG_MAX_BASE_BYTES=16*1024*1024;
const PREFIX='drime-read/v1/catalog-stage/';
const REV=/^(?:legacy|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
const SHA=/^[a-f0-9]{64}$/;
const text=(s:unknown,n:number):s is string=>typeof s==='string'&&s.length>0&&s.length<=n;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
type CatalogRow={kind:'folder';record:FolderRecord}|{kind:'media';record:MediaRecord};
export type DrimeCatalogPage={schema:1;revision:string;number:number;rows:CatalogRow[]};
export type DrimeCatalogManifest={schema:1;revision:string;scope:'drime-referenced-folders';media:number;folders:number;pages:{number:number;sha256:string;bytes:number;rows:number}[]};
const encoder=new TextEncoder();
export function folderProjection(f:FolderRecord):FolderRecord|null{
 if(!f||!text(f.key,1024)||!text(f.name,1024)||!text(f.createdAt,128)||
    !(f.parentKey===null||text(f.parentKey,1024))||
    (f.sortOrder!==undefined&&!Number.isSafeInteger(f.sortOrder)))return null;
 // Only shared navigation fields; no Google account identifiers or locators.
 return {key:f.key,name:f.name,parentKey:f.parentKey,createdAt:f.createdAt,
   ...(f.sortOrder!==undefined?{sortOrder:f.sortOrder}:{})};
}
export async function catalogDigest(body:string):Promise<string>{
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(body))),x=>x.toString(16).padStart(2,'0')).join('');
}
/** Input must be one server-certified canonical revision, not client records.
 * A partial scope is explicit: empty shared folders are NOT claimed complete.
 * Deterministic ordering and bounded pages make cold-load cost measurable. */
export async function buildDrimeCatalogStage(revision:string,media:readonly MediaRecord[],folders:readonly FolderRecord[]){
 if(!REV.test(revision))throw Error('invalid_drime_catalog_revision');
 const byFolder=new Map<string,FolderRecord>();
 for(const f of folders){if(byFolder.has(f.key))throw Error('duplicate_catalog_folder');byFolder.set(f.key,f);}
 const chosen=new Map<string,FolderRecord>(),items=new Map<string,MediaRecord>(),remotes=new Set<string>();
 for(const r of media){
  const drime=r.key.startsWith('drime:')||r.storageProvider==='drime'||r.accountId.startsWith('drime:');
  if(!drime||r.trashedAt||r.driveTrashed)continue;
  const item=projectDrimeIndexRecord(r,r.key);
  if(!item)throw Error('invalid_drime_catalog_media');
  if(items.has(item.key)||remotes.has(item.remoteId))throw Error('duplicate_drime_catalog_media');
  items.set(item.key,item);remotes.add(item.remoteId);
  let key=item.folderKey;const chain=new Set<string>();
  while(key!==null&&!chosen.has(key)){
   if(chain.has(key)||chain.size>=256)throw Error('invalid_drime_folder_chain');
   chain.add(key);
   const raw=byFolder.get(key),folder=raw&&folderProjection(raw);
   if(!folder)throw Error('missing_drime_catalog_folder');
   key=folder.parentKey;
  }
  for(const k of chain)chosen.set(k,folderProjection(byFolder.get(k)!)!);
  if(items.size+chosen.size>DRIME_CATALOG_RECORD_LIMIT)throw Error('drime_catalog_stage_limit');
 }
 const rows:CatalogRow[]=[
  ...[...chosen.values()].sort((a,b)=>cmp(a.key,b.key)).map(record=>({kind:'folder' as const,record})),
  ...[...items.values()].sort((a,b)=>cmp(b.uploadedAt,a.uploadedAt)||cmp(a.key,b.key)).map(record=>({kind:'media' as const,record})),
 ];
 const pages:DrimeCatalogPage[]=[];
 let current:CatalogRow[]=[];
 const emptyBytes=(n:number)=>encoder.encode(JSON.stringify({schema:1,revision,number:n,rows:[]})).byteLength;
 let used=emptyBytes(0);
 for(const row of rows){
  const size=encoder.encode(JSON.stringify(row)).byteLength;
  if(current.length&&(current.length>=DRIME_CATALOG_PAGE_LIMIT||used+1+size>DRIME_CATALOG_PAGE_BYTES)){
   pages.push({schema:1,revision,number:pages.length,rows:current});current=[];
   used=emptyBytes(pages.length);
  }
  used+=size+(current.length?1:0);
  if(used>DRIME_CATALOG_PAGE_BYTES)throw Error('drime_catalog_row_too_large');
  current.push(row);
 }
 if(current.length)pages.push({schema:1,revision,number:pages.length,rows:current});
 if(pages.length>DRIME_CATALOG_MAX_PAGES)throw Error('drime_catalog_page_budget');
 let totalBytes=0;
 const descriptors=await Promise.all(pages.map(async page=>{
  const raw=JSON.stringify(page);
  const size=encoder.encode(raw).byteLength;
  totalBytes+=size;
  if(totalBytes>DRIME_CATALOG_MAX_BASE_BYTES)throw Error('drime_catalog_byte_budget');
  return {number:page.number,sha256:await catalogDigest(raw),bytes:size,rows:page.rows.length};
 }));
 const manifest:DrimeCatalogManifest={schema:1,revision,scope:'drime-referenced-folders',media:items.size,folders:chosen.size,pages:descriptors};
 return {manifest,pages};
}
/** Each call stages ONE immutable page; no pointer, no auto-publish, no
 * SQL/network on reads. CAS failure may only mean exact same content. */
export async function stageDrimeCatalogPage(bucket:PrivateIndexBucket,manifest:DrimeCatalogManifest,page:DrimeCatalogPage):Promise<'created'|'verified'>{
 const d=manifest.pages[page.number];
 if(manifest.schema!==1||manifest.scope!=='drime-referenced-folders'||!REV.test(manifest.revision)||page.schema!==1||page.revision!==manifest.revision||
    !Number.isSafeInteger(page.number)||page.number<0||!d||d.number!==page.number||!SHA.test(d.sha256)||
    page.rows.length<1||page.rows.length>DRIME_CATALOG_PAGE_LIMIT||page.rows.length!==d.rows)throw Error('invalid_drime_catalog_page');
 const raw=JSON.stringify(page),size=encoder.encode(raw).byteLength;
 if(size!==d.bytes||size>DRIME_CATALOG_PAGE_BYTES||await catalogDigest(raw)!==d.sha256)throw Error('drime_catalog_page_digest');
 // Content address prevents two concurrent builders from overwriting each other.
 const key=PREFIX+manifest.revision+'/'+page.number+'/'+d.sha256;
 const result=await bucket.put(key,raw,{onlyIf:new Headers({'if-none-match':'*'}),httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}});
 if(result!==null)return 'created';
 const existing=await bucket.get(key);
 if(!existing||existing.size!==size||await existing.text()!==raw)throw Error('drime_catalog_stage_conflict');
 return 'verified';
}

type StagedCatalog=Awaited<ReturnType<typeof buildDrimeCatalogStage>>;
type CatalogStageSession={token:string;generation:number;expires:number;stage:StagedCatalog;next:number};
const SESSION_MS=5*60_000;
/** Explicit staging coordinator, single in-memory session per canonical owner.
 * Restarts discard the session, not immutable pages. No active read pointer.
 * Every page and final manifest recheck the original revision and generation.
 * Stale manifests, even if physically written during a race, are not authority. */
export class DrimeCatalogStageSessionOwner {
 private session:CatalogStageSession|null=null;
 private busy=false;
 async start(snapshot:()=>Promise<{revision:string;items:MediaRecord[];folders:FolderRecord[]}|null>,generation:()=>number,current:(revision:string,generation:number)=>Promise<boolean>){
  if(this.busy)return {status:'busy' as const};
  this.busy=true;
  try{
   if(this.session&&Date.now()<this.session.expires)return {status:'busy' as const};
   this.session=null;
   const g=generation(),data=await snapshot();
   if(!data||!await current(data.revision,g))return {status:'stale' as const};
   const stage=await buildDrimeCatalogStage(data.revision,data.items,data.folders);
   if(!await current(data.revision,g))return {status:'stale' as const};
   const token=crypto.randomUUID();
   this.session={token,generation:g,expires:Date.now()+SESSION_MS,stage,next:0};
   return {status:'started' as const,token,revision:data.revision,pages:stage.pages.length,media:stage.manifest.media,folders:stage.manifest.folders};
  }finally{this.busy=false;}
 }
 async step(bucket:PrivateIndexBucket,token:string,current:(revision:string,generation:number)=>Promise<boolean>){
  if(this.busy)return {status:'busy' as const};
  const s=this.session;
  if(!s||s.token!==token)return {status:'unknown' as const};
  this.busy=true;
  try{
   const valid=()=>Date.now()<s.expires&&current(s.stage.manifest.revision,s.generation);
   if(!await valid()){this.session=null;return {status:'stale' as const};}
   if(s.next<s.stage.pages.length){
    await stageDrimeCatalogPage(bucket,s.stage.manifest,s.stage.pages[s.next]);
    if(!await valid()){this.session=null;return {status:'stale' as const};}
    s.next++;
    return {status:'page' as const,completed:s.next,pages:s.stage.pages.length};
   }
   const raw=JSON.stringify(s.stage.manifest),digest=await catalogDigest(raw);
   const key=PREFIX+s.stage.manifest.revision+'/manifest/'+digest;
   const put=await bucket.put(key,raw,{onlyIf:new Headers({'if-none-match':'*'}),httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}});
   if(put===null){const existing=await bucket.get(key);if(!existing||await existing.text()!==raw)throw Error('drime_catalog_manifest_conflict');}
   const fresh=await valid();
   this.session=null;
   if(!fresh)return {status:'stale' as const};
   // A staged result is explicitly NOT a certificate of current availability.
   return {status:'staged' as const,revision:s.stage.manifest.revision,sha256:digest,pages:s.next,media:s.stage.manifest.media,folders:s.stage.manifest.folders};
  }finally{this.busy=false;}
 }
}
