import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {DrimeTransport} from '../../integrations/drime/transport.mjs';
const m=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('integrations/drime/display-preview.ts','utf8'),{mode:'strip'})).toString('base64'));
import {syntheticDisplayJpeg as bytes} from '../../integrations/drime/display-probe.mjs';
const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'original',size:1000000,mimeType:'image/jpeg',sha256Checksum:'a'.repeat(64),uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:100,sha256:'b'.repeat(64)}};
const intent=await m.displayIntent(bytes);assert.ok(intent);const remote={remoteId:'3',remoteHash:'preview',size:bytes.length,name:'HAVANA-DRIME-PREVIEW-1.jpg',mimeType:'image/jpeg'};
const claim=()=>m.claimDisplay(item,intent,undefined,2000000,1000000);
const saved=()=>m.recordDisplayReceipt(claim(),item,remote);
function port({privateEntry=true,body=bytes,name=remote.name}={}){
 const calls=[];const transport=new DrimeTransport('synthetic',()=>{throw Error('no network');});
 return {calls,verifyCatalogEntry:async x=>{calls.push(x.remoteId);return {public:!privateEntry,type:'image',mime:'image/jpeg',name:x.remoteId==='3'?name:'original.jpg'};},download:async hash=>{assert.equal(hash,'preview');calls.push('preview-bytes');return new Response(body,{headers:{'content-type':'image/jpeg','content-length':String(body.length)}});},readBoundedThumbnailResponse:transport.readBoundedThumbnailResponse.bind(transport)};
}
function store(record=item){
 const data=new Map([['media',structuredClone(record)],['reserved',1000000],['revision','v1']]);
 let tail=Promise.resolve();
 return {data,transaction(fn){const work=tail.then(async()=>{
  const copy=new Map([...data].map(([k,v])=>[k,structuredClone(v)]));
  const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>{if(typeof k==='string')copy.set(k,structuredClone(v));else for(const [id,value] of Object.entries(k))copy.set(id,structuredClone(value));}});
  data.clear();for(const [k,v] of copy)data.set(k,v);return result;
 });tail=work.catch(()=>{});return work;}};
}
const keys={media:'media',journal:'journal',deletion:'deletion',reservation:'reserved',revision:'revision'};
const buffer=()=>Uint8Array.from(bytes).buffer;
const run=(db,service)=>m.finishDisplay(db,keys,item.sha256Checksum,buffer(),service);
function mutation(overrides={}){
 const calls={writes:0,verifications:0};
 const service={getQuota:async()=>({connected:true,availableBytes:2000000}),
 storeSmall:async()=>{calls.writes++;return remote;},
 verifyDisplayReceipt:async()=>{calls.verifications++;return {verified:true};},...overrides};
 return {calls,service};
}

export {m,bytes,item,intent,remote,claim,saved,port,store,keys,buffer,run,mutation};

const {writeTrackedCatalogRevision,CATALOG_HISTORY_KEY,emptyHistory,collectHistory}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('worker/catalog-durable-history.ts','utf8'),{mode:'strip'})).toString('base64'));
export {writeTrackedCatalogRevision,CATALOG_HISTORY_KEY,emptyHistory,collectHistory};
