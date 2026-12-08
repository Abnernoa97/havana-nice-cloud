import type {DrimeIndexEnvironment} from './persistent-read-runtime';
import type {PrivateIndexBucket} from './persistent-read-index';
import {DrimeCatalogReadOwner} from './persistent-catalog-reader';
import {DrimeCatalogHead} from './persistent-catalog-head';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const DRIME_HTTP_PAGE_ROWS=100;
export const DRIME_HTTP_PAGE_BYTES=256*1024;
const owners=new WeakMap<PrivateIndexBucket,DrimeCatalogReadOwner>();
const encoder=new TextEncoder();
const headers={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','vary':'Cookie'};
function reply(status:number,data:unknown){return new Response(JSON.stringify(data),{status,headers});}
/** Authentication MUST already have succeeded. No SQL/DO/provider fallback.
 * Partial scope means visible Drime files and referenced folders only.
 * It must never be treated as a complete application bootstrap.
 * Every subsequent page is bound to one durable head epoch, not only revision.
 * A cold materialization may still hit runtime CPU limits; rollout remains OFF. */
export async function handleDrimeCatalogPage(env:DrimeIndexEnvironment,request:Request,url:URL):Promise<Response|null>{
 if(url.pathname!=='/api/storage/drime/catalog')return null;
 if(request.method!=='GET')return reply(405,{error:'method_not_allowed'});
 if(env.DRIME_READ_INDEX_MODE!=='active'||env.DRIME_READ_INDEX_READY!=='v1-verified'||env.DRIME_CATALOG_WRITE_ENABLED!=='1'||env.DRIME_CATALOG_READ_ENABLED!=='1'||!env.DRIME_READ_INDEX)return reply(503,{error:'drime_catalog_not_ready'});
 const bucket=env.DRIME_READ_INDEX;
 const raw=url.searchParams.get('offset'),epoch=url.searchParams.get('epoch');
 if(url.searchParams.getAll('offset').length>1||url.searchParams.getAll('epoch').length>1||
    raw!==null&&!/^(0|[1-9][0-9]{0,4})$/.test(raw)||epoch!==null&&!UUID.test(epoch))return reply(400,{error:'invalid_catalog_cursor'});
 const offset=Number(raw??0);
 if(offset>20000||offset>0&&!epoch||offset===0&&epoch)return reply(400,{error:'invalid_catalog_cursor'});
 try{
  const head=new DrimeCatalogHead(bucket);
  if(epoch&&!await head.stillCurrent(epoch))return reply(409,{error:'drime_catalog_changed'});
  let owner=owners.get(bucket);
  if(!owner){owner=new DrimeCatalogReadOwner(bucket);owners.set(bucket,owner);}
  const data=await owner.read();
  if(!data)return reply(epoch?409:503,{error:epoch?'drime_catalog_changed':'drime_catalog_unavailable'});
  if(epoch&&data.epoch!==epoch)return reply(409,{error:'drime_catalog_changed'});
  const total=data.folders.length+data.items.length;
  if(offset>=total&&offset!==0)return reply(400,{error:'invalid_catalog_cursor'});
  const base={schema:1,scope:data.scope,epoch:data.epoch,revision:data.revision,offset,total,media:data.items.length,folders:data.folders.length};
  const rows:Array<{kind:'folder'|'media';record:unknown}>=[];
  // Reserve space for envelope and next cursor; byte count is UTF-8.
  let size=encoder.encode(JSON.stringify({...base,rows:[],nextOffset:20000})).byteLength;
  for(let at=offset;at<total&&rows.length<DRIME_HTTP_PAGE_ROWS;at++){
   const row=at<data.folders.length?{kind:'folder' as const,record:data.folders[at]}:{kind:'media' as const,record:data.items[at-data.folders.length]};
   const n=encoder.encode(JSON.stringify(row)).byteLength+(rows.length?1:0);
   if(size+n>DRIME_HTTP_PAGE_BYTES){if(!rows.length)return reply(503,{error:'drime_catalog_row_too_large'});break;}
   size+=n;rows.push(row);
  }
  const next=offset+rows.length;
  const body=JSON.stringify({...base,rows,nextOffset:next<total?next:null});
  if(encoder.encode(body).byteLength>DRIME_HTTP_PAGE_BYTES)return reply(503,{error:'drime_catalog_page_too_large'});
  if(!await head.stillCurrent(data.epoch))return reply(409,{error:'drime_catalog_changed'});
  return new Response(body,{status:200,headers});
 }catch{return reply(503,{error:'drime_catalog_unavailable'});}
}
