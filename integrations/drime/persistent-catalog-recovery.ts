import type {MediaRecord} from '../../src/services/media-types';
import {DrimePersistentReadIndex,type PrivateIndexBucket} from './persistent-read-index';
import {DrimeCatalogHead} from './persistent-catalog-head';

const KEY=/^drime:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const DRIME_RECOVERY_LIMIT=20;
/** One instance belongs to the single canonical Durable Object. Never use
 * this as a distributed lock, or recover from a timer or another Worker.
 * All protected writers must enter before their first await. On DO restart
 * previous invocations cannot resume canonical writes in this incarnation. */
export class DrimeCatalogRecoveryOwner {
 private active=0;
 private recovering=false;
 async mutation<T>(fn:()=>Promise<T>):Promise<T>{
  if(this.recovering)throw Error('drime_catalog_recovery_busy');
  this.active++;
  try{return await fn();}finally{this.active--;}
 }
 async recover(bucket:PrivateIndexBucket,keys:readonly string[],readCanonical:(key:string)=>Promise<MediaRecord|null>){
  if(this.active||this.recovering)return {status:'busy' as const};
  if(keys.length>DRIME_RECOVERY_LIMIT||keys.some(k=>!KEY.test(k)))return {status:'invalid' as const};
  this.recovering=true;
  try{
   const index=new DrimePersistentReadIndex(bucket),head=new DrimeCatalogHead(bucket);
   const counts={visible:0,hidden:0,unchanged:0,conflict:0,failed:0};
   for(const key of new Set(keys)){
    try{counts[await index.recoverPending(key,readCanonical)]++;}
    catch{counts.failed++;}
   }
   // No old head may be restored. A failed individual recovery remains
   // pending and still needs reconciliation before certified publication.
   const catalog=await head.recoverInterrupted();
   return {status:'reconciled' as const,counts,catalog};
  }finally{this.recovering=false;}
 }
}
