import type {MediaRecord} from '../../src/services/media-types';
import {DRIME_INDEX_MEDIA_PREFIX,DrimePersistentReadIndex,type PrivateIndexBucket} from './persistent-read-index';
import {DrimeCatalogHead} from './persistent-catalog-head';

export const DRIME_AUDIT_PAGE_LIMIT=50;
const MAX_ROWS=100000,MAX_DRIME=40000,MAX_AGE=10*60_000;
type IndexPage={objects:{key:string}[];truncated:boolean;cursor?:string};
export type AuditBucket=PrivateIndexBucket&{list(options:{prefix:string;limit:number;cursor?:string}):Promise<IndexPage>};
export function supportsDrimeIndexAudit(bucket:PrivateIndexBucket):bucket is AuditBucket{
 return typeof (bucket as Partial<AuditBucket>).list==='function';
}
export type CanonicalPage=(cursor:string|null)=>Promise<{rows:[string,MediaRecord][];more:boolean}>;
type RevisionReader=()=>Promise<string>;
type Session={token:string;epoch:string;revision:string;expires:number;phase:'canonical'|'reverse';cursor:string|null;seen:Set<string>;reverseSeen:Set<string>;counts:{canonical:number;visible:number;hidden:number;other:number;indexed:number;extraHidden:number}};
/** Read-only, two-way coverage audit. Server owns both cursors and never
 * accepts client-supplied counts or skips pages. An audit result is evidence
 * only, NOT an activation credential or persistent publication certificate. */
export class DrimeIndexCoverageAudit{
 private session:Session|null=null;
 private busy=false;
 async start(bucket:AuditBucket,revision:RevisionReader){
  if(this.busy||this.session&&Date.now()<this.session.expires)return {status:'busy' as const};
  this.busy=true;this.session=null;
  try{
   const head=new DrimeCatalogHead(bucket),epoch=await head.auditEpoch();
   if(!epoch)return {status:'unavailable' as const};
   const r=await revision();
   if(await head.auditEpoch()!==epoch)return {status:'stale' as const};
   const token=crypto.randomUUID();
   this.session={token,epoch,revision:r,expires:Date.now()+MAX_AGE,phase:'canonical',cursor:null,seen:new Set(),reverseSeen:new Set(),counts:{canonical:0,visible:0,hidden:0,other:0,indexed:0,extraHidden:0}};
   return {status:'started' as const,token,revision:r};
  }finally{this.busy=false;}
 }
 async step(bucket:AuditBucket,token:string,readPage:CanonicalPage,revision:RevisionReader,prefix:string){
  if(this.busy)return {status:'busy' as const};
  const s=this.session;
  if(!s||s.token!==token)return {status:'unknown' as const};
  this.busy=true;
  const stop=(reason:string)=>{this.session=null;return {status:'blocked' as const,reason,counts:{...s.counts}};};
  try{
   const head=new DrimeCatalogHead(bucket),index=new DrimePersistentReadIndex(bucket);
   const current=async()=>Date.now()<s.expires&&await head.auditEpoch()===s.epoch&&await revision()===s.revision&&await head.auditEpoch()===s.epoch;
   if(!await current())return stop('revision_changed');
   if(s.phase==='canonical'){
    const page=await readPage(s.cursor);
    if(page.rows.length>DRIME_AUDIT_PAGE_LIMIT||page.more&&!page.rows.length)return stop('invalid_canonical_page');
    let last=s.cursor;
    for(const [key,row] of page.rows){
     if(!key.startsWith(prefix)||last!==null&&key<=last)return stop('invalid_canonical_order');
     last=key;s.counts.canonical++;
     if(s.counts.canonical>MAX_ROWS)return stop('canonical_budget');
     const drime=key.startsWith(prefix+'drime:')||row?.storageProvider==='drime'||row?.accountId?.startsWith('drime:');
     if(!drime){s.counts.other++;continue;}
     if(!row||key!==prefix+row.key||s.seen.has(row.key)||s.seen.size>=MAX_DRIME)return stop('invalid_canonical_identity');
     const status=await index.auditCanonical(row.key,row);
     if(status!=='visible'&&status!=='hidden')return stop('canonical_'+status);
     s.seen.add(row.key);s.counts[status]++;
    }
    s.cursor=last;
    if(!page.more){s.phase='reverse';s.cursor=null;}
   }else{
    const page=await bucket.list({prefix:DRIME_INDEX_MEDIA_PREFIX,limit:DRIME_AUDIT_PAGE_LIMIT,...(s.cursor?{cursor:s.cursor}:{})});
    if(page.objects.length>DRIME_AUDIT_PAGE_LIMIT||page.truncated&&(!page.cursor||page.cursor===s.cursor||!page.objects.length))return stop('invalid_index_page');
    for(const object of page.objects){
     if(!object.key.startsWith(DRIME_INDEX_MEDIA_PREFIX))return stop('invalid_index_prefix');
     const key=object.key.slice(DRIME_INDEX_MEDIA_PREFIX.length);
     if(s.reverseSeen.has(key)||s.reverseSeen.size>=MAX_DRIME)return stop('index_budget_or_duplicate');
     s.reverseSeen.add(key);s.counts.indexed++;
     if(!s.seen.has(key)){
      const status=await index.auditCanonical(key,null);
      if(status!=='hidden')return stop('extra_'+status);
      s.counts.extraHidden++;
     }
    }
    s.cursor=page.cursor??null;
    if(!page.truncated){
     if(s.counts.indexed-s.counts.extraHidden!==s.seen.size||!await current())return stop('coverage_or_revision_changed');
     this.session=null;
     return {status:'verified' as const,revision:s.revision,counts:{...s.counts}};
    }
   }
   if(!await current())return stop('revision_changed');
   return {status:'page' as const,phase:s.phase,counts:{...s.counts}};
  }catch{return stop('audit_unavailable');}
  finally{this.busy=false;}
 }
}
