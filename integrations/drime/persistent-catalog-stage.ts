import type {MediaRecord} from '../../src/services/media-types';
import type {FolderRecord} from '../../src/services/folder-types';
import {projectDrimeIndexRecord,type PrivateIndexBucket} from './persistent-read-index';

// An immutable staging format, NOT a live read authority. An old catalog
// must never authorize bytes, resurrection or a complete online bootstrap.
// The owner must fence publication against mutations before serving it.
export const DRIME_CATALOG_PAGE_LIMIT=100;
export const DRIME_CATALOG_PAGE_BYTES=256*1024;
export const DRIME_CATALOG_RECORD_LIMIT=20000;
const PREFIX='drime-read/v1/catalog-stage/';
const REV=/^(?:legacy|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
const SHA=/^[a-f0-9]{64}$/;
const text=(s:unknown,n:number):s is string=>typeof s==='string'&&s.length>0&&s.length<=n;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
type CatalogRow={kind:'folder';record:FolderRecord}|{kind:'media';record:MediaRecord};
export type DrimeCatalogPage={schema:1;revision:string;number:number;rows:CatalogRow[]};
export type DrimeCatalogManifest={schema:1;revision:string;scope:'drime-referenced-folders';media:number;folders:number;pages:{number:number;sha256:string;bytes:number;rows:number}[]};
const encoder=new TextEncoder();
function folderProjection(f:FolderRecord):FolderRecord|null{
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
 const body=(number:number,rows:CatalogRow[])=>JSON.stringify({schema:1,revision,number,rows});
 for(const row of rows){
  const next=[...current,row];
  if(current.length&&(next.length>DRIME_CATALOG_PAGE_LIMIT||encoder.encode(body(pages.length,next)).byteLength>DRIME_CATALOG_PAGE_BYTES)){
   pages.push({schema:1,revision,number:pages.length,rows:current});current=[];
  }
  current.push(row);
  if(encoder.encode(body(pages.length,current)).byteLength>DRIME_CATALOG_PAGE_BYTES)throw Error('drime_catalog_row_too_large');
 }
 if(current.length)pages.push({schema:1,revision,number:pages.length,rows:current});
 const descriptors=await Promise.all(pages.map(async page=>{
  const raw=JSON.stringify(page);
  return {number:page.number,sha256:await catalogDigest(raw),bytes:encoder.encode(raw).byteLength,rows:page.rows.length};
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
