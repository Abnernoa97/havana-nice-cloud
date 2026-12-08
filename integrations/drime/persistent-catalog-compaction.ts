import type {PrivateIndexBucket} from './persistent-read-index';
import {DrimeCatalogHead} from './persistent-catalog-head';
import {readDrimePersistentCatalog} from './persistent-catalog-reader';
import {DrimeCatalogStageSessionOwner} from './persistent-catalog-stage';

export const DRIME_COMPACT_MIN_DEPTH=16;
// Explicit maintenance on a previously certified, current R2 catalog only.
// A dirty head requires canonical reconciliation, not compaction.
// Keep all old immutable objects; no automatic deletion or expiry.
export class DrimeCatalogCompactionOwner {
 private stage=new DrimeCatalogStageSessionOwner();
 private session:{token:string;epoch:string;revision:string;expires:number}|null=null;
 private busy=false;
 async start(bucket:PrivateIndexBucket){
  if(this.busy)return {status:'busy' as const};
  if(this.session&&Date.now()<this.session.expires)return {status:'busy' as const};
  this.busy=true;this.session=null;this.stage=new DrimeCatalogStageSessionOwner();
  try{
   const head=new DrimeCatalogHead(bucket),start=await head.read();
   if(!start)return {status:'unavailable' as const};
   if((start.pointer.depth??0)<DRIME_COMPACT_MIN_DEPTH)return {status:'not_needed' as const};
   const data=await readDrimePersistentCatalog(bucket);
   if(!data||data.revision!==start.pointer.revision||!await head.stillCurrent(start.epoch))return {status:'stale' as const};
   const revision=crypto.randomUUID();
   const result=await this.stage.start(async()=>({revision,items:data.items,folders:data.folders}),()=>0,
     async(r,g)=>r===revision&&g===0&&await head.stillCurrent(start.epoch));
   if(result.status==='started')this.session={token:result.token,epoch:start.epoch,revision,expires:Date.now()+5*60_000};
   return result;
  }finally{this.busy=false;}
 }
 async step(bucket:PrivateIndexBucket,token:string){
  if(this.busy)return {status:'busy' as const};
  const s=this.session;
  if(!s||s.token!==token)return {status:'unknown' as const};
  this.busy=true;
  try{
   const head=new DrimeCatalogHead(bucket);
   const result=await this.stage.step(bucket,token,async(r,g)=>r===s.revision&&g===0&&await head.stillCurrent(s.epoch));
   if(result.status==='page')return result;
   this.session=null;
   if(result.status!=='staged')return result;
   // CAS only against the head verified before the first read. An upload
   // that completes even during manifest creation invalidates this result.
   if(!await head.publish(s.epoch,{revision:result.revision,sha256:result.sha256}))return {status:'stale' as const};
   return {status:'compacted' as const,revision:result.revision,pages:result.pages,media:result.media,folders:result.folders};
  }finally{this.busy=false;}
 }
}
