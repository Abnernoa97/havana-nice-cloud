import type {PrivateIndexBucket} from './persistent-read-index';

// Durable publication fence for a future live catalog. It is deliberately
// not enabled or connected to production writers until all are audited.
// A dirty/locked or unreadable head never authorizes a catalog read.
const HEAD='drime-read/v1/catalog-head';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const REV=/^(?:legacy|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
const SHA=/^[a-f0-9]{64}$/;
type Pointer={revision:string;sha256:string};
type State={schema:1;epoch:string;state:'dirty'|'writing'}|{schema:1;epoch:string;state:'ready';pointer:Pointer};
type Stored={etag:string;value:State};
const validPointer=(p:Pointer|undefined):p is Pointer=>Boolean(p&&typeof p.revision==='string'&&REV.test(p.revision)&&typeof p.sha256==='string'&&SHA.test(p.sha256));
export class DrimeCatalogHead {
 constructor(private readonly bucket:PrivateIndexBucket){}
 private async load():Promise<Stored|null>{
  const obj=await this.bucket.get(HEAD);
  if(!obj)return null;
  if(!Number.isSafeInteger(obj.size)||obj.size<1||obj.size>1024||!/^"[^"\r\n]+"$/.test(obj.httpEtag))throw Error('invalid_drime_catalog_head');
  const v=JSON.parse(await obj.text()) as State;
  if(!v||v.schema!==1||!UUID.test(v.epoch)||!(v.state==='dirty'||v.state==='writing'||v.state==='ready'&&validPointer(v.pointer)))throw Error('invalid_drime_catalog_head');
  return {etag:obj.httpEtag,value:v};
 }
 private async replace(previous:Stored|null,value:State){
  return await this.bucket.put(HEAD,JSON.stringify(value),{onlyIf:new Headers(previous?{'if-match':previous.etag}:{'if-none-match':'*'}),httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}})!==null;
 }
 /** Reserve before any canonical write. No expiry may clear an uncertain
  * owner, even after restart. Until reconciled, only old offline copies
  * may be shown under their existing consent, never as a live catalog. */
 async begin():Promise<string|null>{
  const prior=await this.load();
  if(prior?.value.state==='writing')return null;
  const epoch=crypto.randomUUID();
  return await this.replace(prior,{schema:1,state:'writing',epoch})?epoch:null;
 }
 /** Only after a confirmed mutation outcome. A dirty head remains
  * unreadable until an independently verified revision is rebuilt. */
 async finish(epoch:string):Promise<boolean>{
  const prior=await this.load();
  if(!prior||prior.value.state!=='writing'||prior.value.epoch!==epoch)return false;
  return this.replace(prior,{schema:1,state:'dirty',epoch:crypto.randomUUID()});
 }
 /** A builder captures this epoch BEFORE obtaining its canonical snapshot.
  * Any intervening mutation changes the epoch and makes publication fail. */
 async capture():Promise<string|null>{
  const prior=await this.load();
  if(prior?.value.state==='writing')return null;
  if(prior)return prior.value.epoch;
  const epoch=crypto.randomUUID();
  return await this.replace(null,{schema:1,state:'dirty',epoch})?epoch:null;
 }
 /** Caller MUST have certified completeness, manifest, pages, index and
  * writer coverage. This CAS alone is not a certification mechanism. */
 async publish(expected:string,pointer:Pointer):Promise<boolean>{
  if(!validPointer(pointer))return false;
  const prior=await this.load();
  if(!prior||prior.value.state==='writing'||prior.value.epoch!==expected)return false;
  return this.replace(prior,{schema:1,state:'ready',epoch:crypto.randomUUID(),pointer:{revision:pointer.revision,sha256:pointer.sha256}});
 }
 async read():Promise<{epoch:string;pointer:Pointer}|null>{
  try{
   const v=(await this.load())?.value;
   if(v?.state==='ready')return {epoch:v.epoch,pointer:v.pointer};
  }catch{/* Fail closed. */}
  return null;
 }
 /** Read the head again after collecting all immutable pages, before
  * returning a combined snapshot; a page from an old revision is not live. */
 async stillCurrent(epoch:string):Promise<boolean>{
  return (await this.read())?.epoch===epoch;
 }
}
