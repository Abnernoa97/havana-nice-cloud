import "./native-photo-queue-handoff.test.mjs";
import "./native-photo-transfer.test.mjs";
import './native-photo-planning.test.mjs';
import './native-offline-access.test.mjs';
import './native-photo-sync-journal.test.mjs';
import './native-device-credential.test.mjs';
import './native-offline-preferences.test.mjs';
import './native-catalog-authority.test.mjs';
import './native-retention-report.test.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { webcrypto } from 'node:crypto';

const source = readFileSync(new URL('../src/features/offline/native-photo-port.ts', import.meta.url), 'utf8');
const start = source.indexOf('async function catalogMessage(');
const end = source.indexOf('async function readNativePhoto(', start);
assert.ok(start >= 0 && end > start);
const catalogCode = stripTypeScriptTypes(source.slice(start, end), {mode:'strip'})
  .replaceAll('export async function', 'async function');

function catalogLab() {
  let saved = null;
  let staging = null;
  let failPart = -1;
  let inventoryRows = [];
  const send = async request => {
    switch (request.op) {
      case 'catalog-start':
        staging = {etag:request.etag,sha:request.sha,parts:[]};
        return {ok:true};
      case 'catalog-append':
        if (request.part === failPart) return {ok:false};
        assert.equal(request.part, staging.parts.length);
        staging.parts.push(request.data);
        return {ok:true};
      case 'catalog-commit':
        saved = staging;
        staging = null;
        return {ok:true};
      case 'catalog-info':
        return saved ? {ok:true,etag:saved.etag,sha:saved.sha,parts:saved.parts.length} : {ok:false};
      case 'catalog-part':
        return {ok:true,data:saved.parts[request.part]};
      case 'catalog-inventory': {
        const index = request.after ? Number(request.after) : 0;
        const rows = inventoryRows.slice(index,index+32);
        const next = index+rows.length;
        return {ok:true,rows,after:String(next).padStart(64,'0'),done:next>=inventoryRows.length};
      }
      default:
        assert.fail('Unexpected bridge operation');
    }
  };
  const functions = new Function('bridge','send','crypto','TextEncoder','TextDecoder','btoa','atob',
    'let blocked=false,epoch=0;const limit=1024*1024,maxImage=15*1024*1024;const streamingSupported=()=>true;'+catalogCode+';return {saveNativePhotoCatalog,loadNativePhotoCatalog,loadNativeOfflineCatalogVersion,loadNativePhotoInventory,hasNativePhotoCatalog};')(
    () => true,send,webcrypto,TextEncoder,TextDecoder,btoa,atob);
  return {...functions, failAt(part){failPart=part}, corrupt(){saved.parts[0]=btoa('tampered')}, setRows(rows){inventoryRows=rows}};
}

test('native inventory pages retain account and revision identity and reject invalid metadata', async () => {
  const lab = catalogLab();
  await lab.saveNativePhotoCatalog({items:[]},'"hn-catalog-inventory"');
  const rows = Array.from({length:70},(_,i)=>({accountId:'account',key:'photo-'+i,
    revision:'v1',kind:'thumbnail',bytes:100+i}));
  lab.setRows(rows);
  const inventory = await lab.loadNativePhotoInventory();
  assert.equal(inventory.size,70);
  assert.equal(inventory.get(JSON.stringify(['account','photo-69','v1','thumbnail'])),169);
  lab.setRows([{...rows[0],bytes:2*1024*1024}]);
  assert.equal((await lab.loadNativePhotoInventory()).get(JSON.stringify(['account','photo-0','v1','thumbnail'])),2*1024*1024);
  lab.setRows([{...rows[0],bytes:0}]);
  await assert.rejects(lab.loadNativePhotoInventory(),/native_inventory_invalid/);
});

test('opt-in preview receipt digests are preserved across pages and legacy replies stay unknown',async()=>{
  const lab=catalogLab();
  await lab.saveNativePhotoCatalog({items:[]},'"hn-catalog-inventory"');
  const rows=Array.from({length:34},(_,i)=>({accountId:'a',key:'photo-'+i,revision:'v1',kind:'preview',bytes:100,
    sha256:'a'.repeat(64)}));
  rows[1].sha256='invalid';
  delete rows[2].sha256;
  rows[3].kind='thumbnail';
  lab.setRows(rows);
  const digests=new Map();
  const inventory=await lab.loadNativePhotoInventory(digests);
  assert.equal(inventory.size,34);
  assert.equal(digests.size,31);
  assert.equal(digests.get(JSON.stringify(['a','photo-33','v1','preview'])),'a'.repeat(64));
  lab.setRows([rows[2]]);
  await lab.loadNativePhotoInventory(digests);
  assert.equal(digests.size,0);
});

test('a multi-part native catalog survives a failed replacement and rejects corrupted bytes', async () => {
  const lab = catalogLab();
  const catalog = {items:Array.from({length:9000},(_,index)=>({
    key:'drime:'+index,accountId:'drime:primary',mimeType:'image/jpeg',
    uploadedAt:'2026-12-21T00:00:00Z',name:'photo-'+index,
  }))};
  assert.ok(JSON.stringify(catalog).length > 65536);
  assert.equal(await lab.hasNativePhotoCatalog(),false);
  assert.equal(await lab.saveNativePhotoCatalog(catalog,'"hn-catalog-first"'),true);
  assert.equal(await lab.hasNativePhotoCatalog('"hn-catalog-first"'),true);
  assert.equal(await lab.hasNativePhotoCatalog('"hn-catalog-next"'),false);
  assert.deepEqual(await lab.loadNativePhotoCatalog(),{data:catalog,etag:'"hn-catalog-first"'});
  lab.failAt(2);
  assert.equal(await lab.saveNativePhotoCatalog({items:[...catalog.items,{key:'new'}]},'"hn-catalog-next"'),false);
  assert.deepEqual(await lab.loadNativePhotoCatalog(),{data:catalog,etag:'"hn-catalog-first"'});
  lab.corrupt();
  assert.equal(await lab.loadNativePhotoCatalog(),null);
});

test('simultaneous gallery tiles queue native reads instead of losing all but one', async () => {
  const readSource = stripTypeScriptTypes(source.slice(
    source.indexOf('async function readNativePhoto('),
    source.indexOf('async function importPhotoBlob('),
  ), {mode:'strip'});
  let inFlight = 0;
  let peak = 0;
  const readNative = new Function('bridge','identity','send','Response','Uint8Array',
    'let blocked=false,active=false,epoch=0,readLocked=false,readWaiters=[];const limit=1024*1024;function streamingSupported(){return false}'+
      readSource+';return readNativePhoto;')(
    () => true, (item,kind,bytes) => ({key:item.key,kind,bytes}),
    async request => {
      inFlight++;
      peak = Math.max(peak,inFlight);
      await new Promise(resolve => setTimeout(resolve, 5));
      inFlight--;
      return {ok:true,mime:'image/jpeg',bytes:request.key.length,
        data:btoa(request.key)};
    }, Response, Uint8Array);
  const items = ['one','two','six','seven'].map(key => ({key,accountId:'account',uploadedAt:'v1'}));
  const result = await Promise.all(items.map(item => readNative(item,'thumbnail',-1)));
  assert.deepEqual(await Promise.all(result.map(async response => response.text())),
    items.map(item => item.key));
  assert.equal(peak,1);
});

test('large native photo crosses the bridge in bounded ordered parts and reads back exactly', async () => {
  const start = source.indexOf('async function readNativePhoto(');
  const end = source.indexOf('async function importPhotoBlob(',start);
  const code = stripTypeScriptTypes(source.slice(start,end),{mode:'strip'});
  const original = new Uint8Array(2*1024*1024+17);
  for(let i=0;i<original.length;i++) original[i]=i%251;
  let staged=[], readOffset=0, maxPart=0;
  const send = async request => {
    if(request.op==='photo-start') { staged=[]; return {ok:true}; }
    if(request.op==='photo-append') {
      const bytes=Buffer.from(request.data,'base64');
      assert.equal(request.offset,staged.reduce((sum,part)=>sum+part.length,0));
      maxPart=Math.max(maxPart,bytes.length);staged.push(bytes);return {ok:true};
    }
    if(request.op==='photo-commit')return {ok:true};
    if(request.op==='photo-read-start') { readOffset=0;return {ok:true,token:'local',mime:'image/jpeg',bytes:original.length}; }
    if(request.op==='photo-read-next') {
      assert.equal(request.offset,readOffset);
      const chunk=original.subarray(readOffset,readOffset+65536);
      readOffset+=chunk.length;
      return {ok:true,data:Buffer.from(chunk).toString('base64'),done:readOffset===original.length};
    }
    assert.fail('unexpected '+request.op);
  };
  const factory = new Function('send','Blob','Response','Uint8Array','DOMException',
    'const partSize=65536,maxImage=15*1024*1024,limit=1024*1024;let blocked=false,active=false,epoch=0,readLocked=false,readWaiters=[];'+
    'function bridge(){return true}function streamingSupported(){return true}'+
    'function identity(item,kind,bytes){return {key:item.key,kind,bytes}}'+
    'async function catalogMessage(request){return send(request)}'+code+';return {importPhotoChunks,readNativePhoto};');
  const port=factory(send,Blob,Response,Uint8Array,DOMException);
  const item={key:'large',accountId:'account',uploadedAt:'v1'};
  assert.equal(await port.importPhotoChunks(item,'preview',new Blob([original],{type:'image/jpeg'}),0),true);
  assert.equal(staged.length,33);
  assert.ok(maxPart<=65536);
  assert.deepEqual(Buffer.concat(staged),Buffer.from(original));
  const response=await port.readNativePhoto(item,'preview',-1);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),Buffer.from(original));
});

test('interrupted chunk transfer aborts without confirming a partial photo', async () => {
  const start=source.indexOf('async function importPhotoChunks(');
  const end=source.indexOf('async function importPhotoBlob(',start);
  const code=stripTypeScriptTypes(source.slice(start,end),{mode:'strip'});
  let aborted=0,committed=0;
  const send=async request=>{
    if(request.op==='photo-start')return {ok:true};
    if(request.op==='photo-append')return {ok:request.offset===0};
    if(request.op==='photo-abort'){aborted++;return {ok:true};}
    if(request.op==='photo-commit'){committed++;return {ok:true};}
    assert.fail(request.op);
  };
  const importChunks=new Function('send','DOMException',
    'let blocked=false,epoch=0;const partSize=65536;'+
    'function identity(item,kind,bytes){return {key:item.key,kind,bytes}}'+
    'async function catalogMessage(request){return send(request)}'+code+';return importPhotoChunks;')(send,DOMException);
  assert.equal(await importChunks({key:'photo',accountId:'a',uploadedAt:'v1'},'preview',
    new Blob([new Uint8Array(140000)],{type:'image/jpeg'}),0),false);
  assert.equal(aborted,1);
  assert.equal(committed,0);
});

function nativeReaderLab(port, readBlob = async response => response.blob()) {
  const source = readFileSync(new URL('../src/features/offline/native-photo-reader.ts',import.meta.url),'utf8');
  const identity = readFileSync(new URL('../src/features/offline/native-photo-identity.ts',import.meta.url),'utf8');
  const state = readFileSync(new URL('../src/features/offline/native-photo-reader-state.ts',import.meta.url),'utf8');
  const policy = readFileSync(new URL('../src/features/offline/receipt-policy.ts',import.meta.url),'utf8');
  const code = stripTypeScriptTypes(policy+'\n'+identity+'\n'+state.replace(/^import .*$/gm,'')+'\n'+source.replace(/^import .*$/gm,''),{mode:'strip'})
    .replaceAll('export function','function').replaceAll('export async function','async function').replaceAll('export const','const');
  return new Function('nativePort','window','readBoundedImageBlob',
    code+';return {readNativePhotoBlob:(item,kind,access,options)=>readNativePhotoBlob(item,kind,access,nativePort,options),resetNativePhotoReader};')(
    port,{HavanaNativePhotos:{}},readBlob);
}

test('native reader recognizes coincident keys in distinct accounts and refuses foreign/stale records', async () => {
  const item={key:'photo',accountId:'account',mimeType:'image/jpeg',uploadedAt:'v1'};
  const other={...item,accountId:'other'};
  const access={mode:'offline',offlineOptIn:true};
  let reads=0, catalogs=0;
  const lab=nativeReaderLab({
    loadNativePhotoCatalog:async()=>{catalogs++;return {data:{items:[item,other]},etag:'"hn-catalog-test"'};},
    readConfirmedNativePhoto:async()=>{reads++;return new Response('native bytes',{headers:{'content-type':'image/jpeg'}});},
  });
  for(const record of [item,other]) {
    const result=await lab.readNativePhotoBlob(record,'thumbnail',access);
    assert.equal(result.status,'hit');assert.equal(result.blob.size,12);
  }
  for(const record of [{...item,accountId:'foreign'},{...item,uploadedAt:'v2'},{...item,trashedAt:'yes'}])
    assert.equal((await lab.readNativePhotoBlob(record,'thumbnail',access)).status,'miss');
  assert.equal((await lab.readNativePhotoBlob(item,'preview',{mode:'authenticated',sessionConfirmed:true,catalogItem:other})).status,'miss');
  assert.equal((await lab.readNativePhotoBlob(item,'preview',{mode:'authenticated',sessionConfirmed:true,catalogItem:item})).status,'hit');
  assert.equal(reads,3);assert.equal(catalogs,1);
});

test('generated native thumbnail is bound to the exact original and never replaces an official preview',async()=>{
 const item={key:'drime:fixture',accountId:'drime:primary',storageProvider:'drime',remoteId:'123',remoteHash:'abc',size:100,mimeType:'image/jpeg',uploadedAt:'v1'};
 const queried=[],blob=new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'});
 const lab=nativeReaderLab({
   loadNativePhotoCatalog:async()=>({data:{items:[item]},etag:'"hn-catalog-grid"'}),
   readConfirmedNativePhoto:async(record,kind)=>{
     queried.push([record.key,record.uploadedAt,kind]);
     if(record.key.startsWith('grid-preview:'))return new Response(blob,{headers:{'content-type':'image/jpeg'}});
   },
 });
 const offline={mode:'offline',offlineOptIn:true};
 const hit=await lab.readNativePhotoBlob(item,'thumbnail',offline);
 assert.equal(hit.status,'hit');assert.deepEqual(await hit.blob.arrayBuffer(),await blob.arrayBuffer());
 assert.equal(queried[0][0],item.key);assert.match(queried[1][0],/^grid-preview:[a-f0-9]{64}$/);
 assert.deepEqual(queried[1].slice(1),['grid-v1','thumbnail']);
 const key=queried[1][0];
 assert.equal((await lab.readNativePhotoBlob(item,'preview',offline)).status,'miss');
 assert.equal((await lab.readNativePhotoBlob({...item,remoteHash:'changed'},'thumbnail',offline)).status,'miss');
 assert.equal((await lab.readNativePhotoBlob({...item,accountId:'other'},'thumbnail',offline)).status,'miss');
 lab.resetNativePhotoReader();
 assert.equal((await lab.readNativePhotoBlob(item,'thumbnail',offline)).status,'hit');
 assert.equal(queried.at(-1)[0],key);
 assert.equal(queried.filter(([key])=>key.startsWith('grid-preview:')).length,2);
});
test('reset during decoding invalidates native read before exposing bytes', async () => {
  const item={key:'photo',accountId:'account',mimeType:'image/jpeg',uploadedAt:'v1'};
  let started, resume;
  const decoding=new Promise(resolve=>{started=resolve;});
  const release=new Promise(resolve=>{resume=resolve;});
  const lab=nativeReaderLab({readConfirmedNativePhoto:async()=>new Response('image',{headers:{'content-type':'image/jpeg'}})},
    async response=>{started();await release;return response.blob();});
  const pending=lab.readNativePhotoBlob(item,'preview',{mode:'authenticated',sessionConfirmed:true,catalogItem:item});
  await decoding;lab.resetNativePhotoReader();resume();
  assert.deepEqual(await pending,{status:'invalidated'});
});

test('lost WebView settings and catalog restore from opted-in Android inventory', async () => {
  const engine = readFileSync(new URL('../src/features/offline/engine.ts',import.meta.url),'utf8');
  const settings = engine.slice(engine.indexOf('export async function offlineSettings('),
    engine.indexOf('export async function changeOfflineSettings('));
  const load = engine.slice(engine.indexOf('export async function loadOfflineCatalogVersion<'),
    engine.indexOf('export async function loadOfflineCatalog<'));
  const code = stripTypeScriptTypes(settings+load,{mode:'strip'})
    .replaceAll('export async function','async function')
    .replaceAll("import('./native-photo-port')",'Promise.resolve(nativePort)');
  const data = {folders:[],items:[{key:'saved'}],accounts:[]};
  const lab=catalogLab();
  await lab.saveNativePhotoCatalog(data,'"hn-catalog-saved"');
  const nativePort = {
    ...lab,
    readNativePhotoQuota:async()=>({quota:5*1024**3}),
  };
  const restore = new Function('nativePort','window','getRecord',
    'const DEFAULT_BYTES=512*1024*1024;'+code+';return {offlineSettings,loadOfflineCatalogVersion};')(
    nativePort,{HavanaNativePhotos:{}},async()=>undefined);
  assert.equal((await restore.offlineSettings()).enabled,true);
  assert.equal((await restore.offlineSettings()).maxBytes,5*1024**3);
  assert.deepEqual(await restore.loadOfflineCatalogVersion(),
    {data,etag:'"hn-catalog-saved"'});
  await lab.saveNativePhotoCatalog(data,'"hn-catalog-saved"',null);
  assert.deepEqual(await restore.loadOfflineCatalogVersion(),{data,etag:null});
  await lab.saveNativePhotoCatalog(data,'"hn-catalog-saved"','W/"hn-catalog-saved"');
  assert.deepEqual(await restore.loadOfflineCatalogVersion(),{data,etag:'W/"hn-catalog-saved"'});
  await lab.saveNativePhotoCatalog(data,'"hn-catalog-saved"','"wrong"');
  assert.deepEqual(await restore.loadOfflineCatalogVersion(),{data,etag:null});
});

test('Android reader stays in the existing lazy port and catalog invalidation wins during module load', async()=>{
  const source=readFileSync(new URL('../src/features/offline/thumbnails.ts',import.meta.url),'utf8');
  const start=source.indexOf('export async function readLocalPhotoObjectUrl(');
  const end=source.indexOf('/** Backwards-compatible thumbnail entry point.',start);
  const js=stripTypeScriptTypes(source.slice(start,end),{mode:'strip'})
    .replace('export async function','async function')
    .replaceAll("import('./native-photo-port')",'loadPort()');
  assert.doesNotMatch(source,/from '\.\/native-photo-reader';/);
  const portSource=readFileSync(new URL('../src/features/offline/native-photo-port.ts',import.meta.url),'utf8');
  assert.match(portSource,/from '\.\/native-photo-reader';/);
  let epoch=0,loads=0,reads=0,release;
  const pending=new Promise(resolve=>{release=resolve;});
  const host={};
  const lab=new Function('window','nativePhotoReadEpoch','loadPort','readVerifiedLocalPhoto','normalPorts','readGeneratedDrimePreview','browserLocalCachePorts',
    js+';return readLocalPhotoObjectUrl;')(host,()=>epoch,()=>{loads++;return pending;},
      async()=>({status:'missing'}),{},async()=>null,{});
  const item={key:'photo',accountId:'a',mimeType:'image/jpeg',uploadedAt:'v1'};
  const access={mode:'offline',offlineOptIn:true};
  assert.deepEqual(await lab(item,'thumbnail',access),{status:'miss',reason:'missing'});
  assert.equal(loads,0,'PWA must not request the Android module');
  host.HavanaNativePhotos={};
  const result=lab(item,'thumbnail',access);
  epoch++;
  release({readNativePhotoBlob:async()=>{reads++;return {status:'miss'};}});
  assert.deepEqual(await result,{status:'miss',reason:'catalog-changed'});
  assert.equal(reads,0,'logout or a catalog change invalidates pending lazy loads');
});

function nativeAdmissionLab(lab) {
 const text=readFileSync(new URL('../src/features/offline/native-catalog-admission.ts',import.meta.url),'utf8');
 const validator=readFileSync(new URL('../src/services/catalog-conditional-version.ts',import.meta.url),'utf8');
 const engine=readFileSync(new URL('../src/features/offline/engine.ts',import.meta.url),'utf8');
 const save=engine.slice(engine.indexOf('export async function saveOfflineCatalog('),engine.indexOf('export async function loadOfflineCatalogVersion<'));
 const body=stripTypeScriptTypes(validator+'\n'+save+'\n'+text.slice(text.indexOf('export async function confirmNativeCatalog')),{mode:'strip'})
  .replaceAll('export async function','async function').replaceAll('export function','function')
  .replaceAll("await import('./native-photo-port')",'nativePort');
 const port={...lab,streamingSupported:()=>true};
 let saves=0,record=null;
 const wrapped={...port,saveNativePhotoCatalog:async(data,etag,httpEtag)=>{saves++;return lab.saveNativePhotoCatalog(data,etag,httpEtag);}};
 const funcs=new Function('window','nativePort','serializeOfflineWrite','offlineSettings','setRecord',body+';return {confirmNativeCatalog,recoverProfileInventory};')(
   {HavanaNativePhotos:{}},wrapped,async fn=>fn(),async()=>({enabled:true}),async(_store,value)=>{record=value;});
 return {...funcs,saves:()=>saves,record:()=>record};
}
function attestedCatalog(items,revision='profile'){
 return {items,accounts:[{id:'account'}],folders:[],google:{},catalogIntegrity:{consistent:true,revision,accounts:1,folders:0,items:items.length}};
}
test('SO-A03 profile metadata repair recognizes existing native copies without downloading bodies or admitting a revoked session',async()=>{
 const lab=catalogLab(),admission=nativeAdmissionLab(lab);
 const rows=Array.from({length:432},(_,i)=>({accountId:'account',key:'photo-'+i,revision:'v1',kind:'thumbnail',bytes:100}));
 lab.setRows(rows);
 const data=attestedCatalog(rows);
 const catalog={data,etag:'"hn-catalog-profile"'};
 const ctx={liveCatalogRef:{current:catalog},offlineCatalogSaveRef:{current:Promise.resolve()}};
 let reads=0,authorized=true;
 const current=()=>authorized;
 const read=async()=>{reads++;return lab.loadNativePhotoInventory();};
 const failure=new Error('native_inventory_unconfirmed');
 assert.equal(await lab.loadNativePhotoInventory(),null);
 assert.equal((await admission.recoverProfileInventory(ctx,current,read,failure)).size,432);
 assert.equal(admission.saves(),1);assert.equal(reads,1);
 assert.equal((await admission.recoverProfileInventory(ctx,current,read,failure)).size,432);
 assert.equal(admission.saves(),1);assert.equal(reads,2);
 authorized=false;
 await assert.rejects(admission.recoverProfileInventory(ctx,current,read,failure),/native_inventory_unconfirmed/);
 assert.equal(admission.saves(),1);assert.equal(reads,2);
});

test('SO-A02 exact Android admission accepts verified catalog without HTTP ETag or with weak ETag, never fabricates HTTP proof',async()=>{
 for(const header of [null,'W/"hn-catalog-profile"','"hn-catalog-profile"']){
   const lab=catalogLab(),admission=nativeAdmissionLab(lab);
   const data=attestedCatalog([{key:'photo',accountId:'account',mimeType:'image/jpeg'}]);
   const ctx={liveCatalogRef:{current:{data,etag:header}},offlineCatalogSaveRef:{current:Promise.resolve()}};
   assert.equal(await admission.confirmNativeCatalog(ctx,data.items,()=>true),true);
   assert.equal(admission.saves(),1);
   const native=await lab.loadNativePhotoCatalog();
   assert.equal(native.etag,'"hn-catalog-profile"');
   assert.deepEqual(native.data,header==='"hn-catalog-profile"'?data:{...data,nativeCatalogHttpEtag:header});
   assert.equal(admission.record().etag,header==='"hn-catalog-profile"'?header:undefined);
   assert.equal(await admission.confirmNativeCatalog(ctx,data.items,()=>true),true);
   assert.equal(admission.saves(),1);
 }
});

test('SO-A02 rejects superseded identity, mismatched revision and incomplete or unverified catalog before any native write',async()=>{
 const lab=catalogLab(),admission=nativeAdmissionLab(lab);
 const data=attestedCatalog([{key:'photo',accountId:'account'}]);
 const ctx={liveCatalogRef:{current:{data,etag:null}},offlineCatalogSaveRef:{current:Promise.resolve()}};
 assert.equal(await admission.confirmNativeCatalog(ctx,data.items,()=>false),false);
 await assert.rejects(admission.confirmNativeCatalog(ctx,[...data.items],()=>true),/catálogo activo cambió/);
 ctx.liveCatalogRef.current={data,etag:'"hn-catalog-wrong"'};
 await assert.rejects(admission.confirmNativeCatalog(ctx,data.items,()=>true),/revisión completa verificada/);
 ctx.liveCatalogRef.current={data:{...data,catalogIntegrity:{...data.catalogIntegrity,items:2}},etag:null};
 await assert.rejects(admission.confirmNativeCatalog(ctx,data.items,()=>true),/revisión completa verificada/);
 ctx.liveCatalogRef.current={data:{...data,catalogIntegrity:undefined},etag:null};
 await assert.rejects(admission.confirmNativeCatalog(ctx,data.items,()=>true),/revisión completa verificada/);
 assert.equal(admission.saves(),0);
 assert.equal(await lab.loadNativePhotoCatalog(),null);
});

test('explicit native sync waits for a transient local reader without bypassing cancellation or clear', async()=>{
  const start=source.indexOf('export async function saveNewNativePhoto(');
  const end=source.indexOf('/** Copy a verified web receipt',start);
  const code=stripTypeScriptTypes(source.slice(start,end),{mode:'strip'}).replace('export async function','async function');
  function lab(){
    let writes=0;
    const port=new Function('importPhotoChunks',
      'let active=true,blocked=false,epoch=0;const maxImage=15*1024*1024,limit=1024*1024;'+
      'const bridge=()=>true,streamingSupported=()=>true;'+code+
      ';return {saveNewNativePhoto,release:()=>{active=false},clear:()=>{blocked=true;epoch++;active=false}};')(
        async()=>{writes++;return true;});
    return {...port,writes:()=>writes};
  }
  const item={key:'fixture',accountId:'account',uploadedAt:'v1'};
  const photo=new Blob([new Uint8Array([1])],{type:'image/jpeg'});
  const first=lab(), controller=new AbortController();
  const pending=first.saveNewNativePhoto(item,'thumbnail',photo,controller.signal);
  first.release();
  assert.equal(await pending,true);
  assert.equal(first.writes(),1);
  const second=lab(),cancel=new AbortController();
  const canceled=second.saveNewNativePhoto(item,'thumbnail',photo,cancel.signal);
  cancel.abort();second.release();
  assert.equal(await canceled,false);
  assert.equal(second.writes(),0);
  const third=lab();
  const cleared=third.saveNewNativePhoto(item,'thumbnail',photo,new AbortController().signal);
  third.clear();
  assert.equal(await cleared,false);
  assert.equal(third.writes(),0);
});

test('physical capacity denial at start, append or commit is surfaced and never clears confirmed photos', async () => {
 const start=source.indexOf('async function importPhotoChunks(');
 const end=source.indexOf('async function importPhotoBlob(',start);
 const code=stripTypeScriptTypes(source.slice(start,end),{mode:'strip'});
 for(const denied of ['photo-start','photo-append','photo-commit']){
   let events=[], saved=new Map([['confirmed','existing body']]);
   const send=async request=>{
     events.push(request.op);
     if(request.op===denied)return {ok:false,capacityDenied:true};
     if(request.op==='photo-start'||request.op==='photo-append'||request.op==='photo-abort')return {ok:true};
     if(request.op==='photo-commit'){saved.set('new','body');return {ok:true};}
     assert.fail(request.op);
   };
   const importChunks=new Function('send','DOMException',
     'let blocked=false,epoch=0;const partSize=65536;'+
     'function identity(item,kind,bytes){return {key:item.key,kind,bytes}}'+
     'async function catalogMessage(request){return send(request)}'+code+';return importPhotoChunks;')(send,DOMException);
   await assert.rejects(importChunks({key:'new',accountId:'a',uploadedAt:'v1'},'preview',
     new Blob([new Uint8Array(140000)],{type:'image/jpeg'}),0),{name:'QuotaExceededError'});
   assert.deepEqual([...saved],[['confirmed','existing body']]);
   assert.equal(events.includes('photo-abort'),denied!=='photo-start');
   assert.equal(events.includes('photo-commit'),denied==='photo-commit');
 }
});

// SN-01: run the entire actual TypeScript port with a simulated Android
// dispatcher. These are ACK/lifecycle tests, not physical-device evidence.
function clearLifecycleLab(activated = false) {
  const raw = source.replace(/^import .*;$/gm, '');
  const js = stripTypeScriptTypes(raw,{mode:'strip'})
    .replace(/export (async function|function|const)/g,'$1');
  const calls = [];
  let handler, saved = false, token = null, nativeBlocked = false, rejectClear = false;
  const deferred = new Map();
  const bridge = {
    set onmessage(value){handler=value;},
    postMessage(raw){
      const req=JSON.parse(raw); calls.push(req.op);
      const ack=(data)=>handler({data:JSON.stringify({id:req.id,...data})});
      if (deferred.has(req.op)) { deferred.get(req.op)(ack); return; }
      if(req.op==='clear'){
        nativeBlocked=true; token=null; saved=false;
        if(rejectClear){ack({ok:false});return;}
        token=req.release?'release-test':null;
        ack({ok:true, releaseToken:token});return;
      }
      if(req.op==='resume-clear'){
        const ok=nativeBlocked && token!==null && req.token===token;
        if(ok){nativeBlocked=false;token=null;}
        ack({ok});return;
      }
      if(nativeBlocked){ack({ok:false});return;}
      if(req.op==='photo-retain-thumbnail'){ack({ok:true,state:'stored'});return;}
      if(req.op==='quota-read'){ack({ok:true,quota:32*1024*1024,used:saved?3:0,reserved:0});return;}
      if(req.op==='catalog-info'){ack({ok:saved,etag:'"hn-catalog-test"'});return;}
      if(req.op==='photo-commit')saved=true;
      ack({ok:true});
    }
  };
  const old=globalThis.HavanaNativeUploads;
  globalThis.HavanaNativeUploads={supportsNativePhotoStreaming:()=>true};
  const port=new Function('window',js+';return {clearNativePhotoCopies,readNativePhotoQuota,hasNativePhotoCatalog,saveNewNativePhoto,retainNativeThumbnail};')(
    {HavanaNativePhotos:bridge,HavanaNativeUploads:{supportsNativePhotoRepair:()=>!activated,supportsNativePhotoQueue:()=>activated}});
  const save=()=>port.saveNewNativePhoto({accountId:'acct',key:'photo',uploadedAt:'1'},'thumbnail',
    new Blob(['abc'],{type:'image/jpeg'}),new AbortController().signal);
  return {port,save,calls,deferred,failClear(){rejectClear=true;},dispose(){globalThis.HavanaNativeUploads=old;}};
}

test('SN-01 release remains blocked until explicit ACK then writes a fresh native copy without reload',async()=>{
  const l=clearLifecycleLab();
  try{
    assert.equal(await l.save(),true);
    const resume=await l.port.clearNativePhotoCopies(true);
    assert.equal(await l.port.readNativePhotoQuota(),null);
    assert.equal(await l.save(),false);
    await resume();
    assert.equal((await l.port.readNativePhotoQuota()).used,0);
    assert.equal(await l.save(),true);
    assert.equal((await l.port.readNativePhotoQuota()).used,3);
    await assert.rejects(resume(),/stale/);
  }finally{l.dispose();}
});

test('SN-01 failed clear, revoke and stale release receipt never reopen',async()=>{
  const l=clearLifecycleLab();
  try{
    const resume=await l.port.clearNativePhotoCopies(true);
    await l.port.clearNativePhotoCopies(false);
    await assert.rejects(resume(),/stale/);
    assert.equal(await l.save(),false);
    l.failClear();
    await assert.rejects(l.port.clearNativePhotoCopies(true),/clear_failed/);
    assert.equal(await l.port.readNativePhotoQuota(),null);
  }finally{l.dispose();}
});

test('SN-01 late old import ACK cannot commit in a new generation',async()=>{
  const l=clearLifecycleLab();
  try{
    let reply;
    const pending=new Promise(resolve=>l.deferred.set('photo-start',ack=>{reply=ack;resolve();}));
    const old=l.save();
    await pending;
    const resume=await l.port.clearNativePhotoCopies(true);
    await resume();
    l.deferred.delete('photo-start');
    reply({ok:true});
    assert.equal(await old,false);
    assert.equal(l.calls.filter(op=>op==='photo-commit').length,0);
    assert.equal(await l.save(),true);
  }finally{l.dispose();}
});

test('SN-01 late clear ACK from a revoked generation does not issue a resume message',async()=>{
  const l=clearLifecycleLab();
  try{
    let reply;
    const dispatched=new Promise(resolve=>l.deferred.set('clear',ack=>{reply=ack;resolve();}));
    const release=l.port.clearNativePhotoCopies(true);
    const rejected=assert.rejects(release,/clear_failed/);
    await dispatched;
    l.deferred.delete('clear');
    await l.port.clearNativePhotoCopies(false);
    reply({ok:true,releaseToken:'old-token'});
    await rejected;
    assert.equal(l.calls.includes('resume-clear'),false);
    assert.equal(await l.save(),false);
  }finally{l.dispose();}
});

test('SN-01 native release receipt is never consumed when browser cleanup fails',async()=>{
  const cleanup=readFileSync(new URL('../src/features/offline/thumbnails.ts',import.meta.url),'utf8');
  const start=cleanup.indexOf('export async function clearPhotoCopiesIncludingNative');
  const end=cleanup.indexOf('export async function setPhotoRepairWifi',start);
  const js=stripTypeScriptTypes(cleanup.slice(start,end),{mode:'strip'}).replace('export async function','async function')
    .replace("import('./native-photo-port')","loadPort()");
  let resumed=0,clearMode=null;
  const clear=new Function('window','clearThumbnailManifest','loadPort',js+';return clearPhotoCopiesIncludingNative;')(
    {HavanaNativePhotos:{}},()=>{},async()=>({clearNativePhotoCopies:async release=>{
      clearMode=release; return release?async()=>{resumed++;}:undefined;
    }}));
  await assert.rejects(clear(async()=>{throw Error('disk failure');},true),/offline_clear_failed/);
  assert.equal(resumed,0);
  await clear(async()=>{},true);
  assert.equal(resumed,1);
  await clear(async()=>{});
  assert.equal(clearMode,false);
  assert.equal(resumed,1);
});

test('native queue builds can read authoritative quota even with the legacy repair scheduler disabled',async()=>{
  const l=clearLifecycleLab(true);
  try{
    assert.equal((await l.port.readNativePhotoQuota()).used,0);
    assert.deepEqual(l.calls,['quota-read']);
  }finally{l.dispose();}
});

test('activated retention uses one bounded thumbnail-only message, never the legacy importer',async()=>{
  const l=clearLifecycleLab(true);
  const item={accountId:'acct',key:'photo',uploadedAt:'1',mimeType:'image/jpeg'};
  const jpeg=new Blob([Uint8Array.of(255,216,255,217)],{type:'image/jpeg'});
  try{
    assert.equal(await l.port.retainNativeThumbnail(item,jpeg,'grid','proof',()=>true),'stored');
    assert.deepEqual(l.calls,['photo-retain-thumbnail']);
    assert.equal(await l.port.retainNativeThumbnail(item,jpeg,'drime',undefined,()=>false),'denied');
    assert.equal(await l.port.retainNativeThumbnail(item,new Blob([new Uint8Array(131073)],{type:'image/jpeg'}),'drime',undefined,()=>true),'denied');
    l.deferred.set('photo-retain-thumbnail',ack=>ack({ok:false,state:'retry'}));
    assert.equal(await l.port.retainNativeThumbnail(item,jpeg,'google','proof',()=>true),'retry');
    l.deferred.set('photo-retain-thumbnail',ack=>ack({ok:false,state:'capacity'}));
    assert.equal(await l.port.retainNativeThumbnail(item,jpeg,'google','proof',()=>true),'capacity');
    assert.equal(l.calls.every(c=>c==='photo-retain-thumbnail'),true);
  }finally{l.dispose();}
});
test('candidate retention has exclusive local writer admission and never falls back to browser persistence',()=>{
 const bridge=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt',import.meta.url),'utf8');
 const controller=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/photos/NativePhotoQueueController.kt',import.meta.url),'utf8');
 const native=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/photos/NativeThumbnailRetention.kt',import.meta.url),'utf8');
 const engine=readFileSync(new URL('../src/features/offline/engine.ts',import.meta.url),'utf8');
 const start=engine.indexOf('supportsNativePhotoQueue?.()===true',engine.indexOf('export async function retainVerifiedDrimeThumbnails'));
 const branch=engine.slice(start,engine.indexOf('const settings = await offlineSettings();',start));
 assert.match(branch,/return retainNativeBatch/);
 assert.match(branch,/retainNativeThumbnail/);
 assert.doesNotMatch(branch,/saveNewNativePhoto|caches\.|loadOfflineCatalogVersion|loadNativePhotoInventory|fetch\(/);
 assert.match(controller,/retentionActive \|\| old!=null/);
 assert.match(controller,/beginRetention\(\)[\s\S]*?run.done.count!=0L&&!run.handoffComplete/);
 assert.match(controller,/clearStaging\(app\)\)\s*session.handoffComplete=true/);
 assert.match(bridge,/NativePhotoQueueController.beginRetention\(\)/);
 assert.match(bridge,/finally \{ NativePhotoQueueController.endRetention\(\) \}/);
 assert.match(native,/cachedCatalog!=catalog/);
 assert.match(native,/catalogRows\(store,catalog,scanning\)/);
 assert.match(native,/stillAuthorized=current/);
 assert.match(native,/BitmapFactory.Options\(\).apply\{inJustDecodeBounds=true\}/);
 assert.doesNotMatch(native,/newCall\(|fetch\(|CookieManager|clearPilot/);
});

test('native batch retries only transient failures, never writes after generation changes or counts an existing receipt',async()=>{
 const code=readFileSync(new URL('../src/features/offline/thumbnail-retention-queue.ts',import.meta.url),'utf8');
 const stripped=stripTypeScriptTypes(code,{mode:'strip'}).replaceAll('export ','');
 const run=new Function(stripped+';return retainNativeBatch;')();
 const blob=new Blob([Uint8Array.of(255,216,255,217)],{type:'image/jpeg'});
 let epoch=1,saved=0;const retry=[],calls=[];
 const batch=['stored','present','retry','capacity','denied','revoked','late'].map(item=>({item,blob,epoch:1,current:()=>true}));
 const count=await run(batch,()=>epoch,async item=>{
   calls.push(item);if(item==='revoked'){epoch++;return 'retry';}return item;
 },()=>saved++,candidate=>retry.push(candidate.item));
 assert.equal(count,1);assert.equal(saved,1);
 assert.deepEqual(retry,['retry']);
 assert.deepEqual(calls,['stored','present','retry','capacity','denied','revoked']);
});

test('activated Android photo reader never substitutes WebView receipts for missing native copies',async()=>{
 const source=readFileSync(new URL('../src/features/offline/thumbnails.ts',import.meta.url),'utf8');
 const js=stripTypeScriptTypes(source.slice(source.indexOf('export async function readLocalPhotoObjectUrl('),
   source.indexOf('/** Backwards-compatible thumbnail entry point.')),{mode:'strip'})
   .replace('export async function','async function').replaceAll("import('./native-photo-port')",'loadPort()');
 const item={key:'drime:1',accountId:'drime:primary',mimeType:'image/jpeg',uploadedAt:'v1'};
 const access={mode:'offline',offlineOptIn:true};
 const blob=new Blob(['native-body'],{type:'image/jpeg'});
 for(const scenario of ['native-hit','native-miss','native-denied','bridge-missing','port-error','legacy','pwa']){
  let browserReads=0,gridReads=0,nativeReads=0;
  const activated=!['legacy','pwa'].includes(scenario);
  const host=scenario==='pwa'?{}:{HavanaNativeUploads:{supportsNativePhotoQueue:()=>activated}};
  if(!['bridge-missing','pwa'].includes(scenario))host.HavanaNativePhotos={};
  const load=async()=>{
   if(scenario==='port-error')throw Error('module unavailable');
   return {readNativePhotoBlob:async()=>{nativeReads++;return scenario==='native-hit'?{status:'hit',blob}:
     scenario==='native-denied'?{status:'invalidated'}:{status:'miss'}}};
  };
  const fn=new Function('window','nativePhotoReadEpoch','loadPort','readVerifiedLocalPhoto','normalPorts','readGeneratedDrimePreview','browserLocalCachePorts',
   js+';return readLocalPhotoObjectUrl;')(host,()=>0,load,async()=>{browserReads++;return {status:'missing'};},{},
     async()=>{gridReads++;return blob;},{});
  const result=await fn(item,'thumbnail',access,{createObjectUrl:body=>{assert.equal(body,blob);return 'blob:verified'}});
  if(activated){
   assert.equal(browserReads,0,scenario);assert.equal(gridReads,0,scenario);
   assert.equal(result.status,scenario==='native-hit'?'hit':'miss',scenario);
  }else{
   assert.equal(browserReads,1);assert.equal(gridReads,1);assert.equal(result.status,'hit');
  }
  assert.equal(nativeReads,['native-hit','native-miss','native-denied','legacy'].includes(scenario)?1:0);
 }
});

test('online grid recovery uses authorized native reader only and discards stale responses',async()=>{
 const source=readFileSync(new URL('../src/features/offline/thumbnails.ts',import.meta.url),'utf8');
 const js=stripTypeScriptTypes(source.slice(source.indexOf('export async function readLocalGeneratedDrimePreview(')),{mode:'strip'})
   .replace('export async function','async function').replaceAll("import('./native-photo-port')",'loadPort()');
 const item={key:'drime:1',accountId:'drime:primary',mimeType:'image/jpeg',uploadedAt:'v1'};
 const blob=new Blob(['native-grid'],{type:'image/jpeg'});
 for(const scenario of ['hit','miss','invalidated','cancelled','superseded','port-error','bridge-missing','legacy']){
  let reads=0,browser=0,epoch=0,valid=true;
  const host={HavanaNativeUploads:{supportsNativePhotoQueue:()=>scenario!=='legacy'}};
  if(scenario!=='bridge-missing')host.HavanaNativePhotos={};
  const load=async()=>{
   if(scenario==='port-error')throw Error('module unavailable');
   return {readNativePhotoBlob:async(record,kind,access)=>{
    reads++;assert.equal(record,item);assert.equal(kind,'thumbnail');
    assert.deepEqual(access,{mode:'authenticated',sessionConfirmed:true,catalogItem:item});
    if(scenario==='cancelled')valid=false;
    if(scenario==='superseded')epoch++;
    return scenario==='miss'?{status:'miss'}:scenario==='invalidated'?{status:'invalidated'}:{status:'hit',blob};
   }};
  };
  const fn=new Function('window','nativePhotoReadEpoch','loadPort','readGeneratedDrimePreview','normalPorts','browserLocalCachePorts',
    js+';return readLocalGeneratedDrimePreview;')(host,()=>epoch,load,async()=>{browser++;return blob},{},{});
  assert.equal(await fn(item,()=>valid),['hit','legacy'].includes(scenario)?blob:null,scenario);
  assert.equal(browser,scenario==='legacy'?1:0,scenario);
  assert.equal(reads,['hit','miss','invalidated','cancelled','superseded'].includes(scenario)?1:0,scenario);
 }
});


// SN-05A: actual bridge client, bounded one-reply thumbnail + old streaming compatibility.
test('native thumbnail inline opt-in uses one exchange and rejects invalidated or malformed bodies', async()=>{
 const start=source.indexOf('async function readNativePhoto('),end=source.indexOf('async function importPhotoChunks(',start);
 const code=stripTypeScriptTypes(source.slice(start,end),{mode:'strip'});
 const item={accountId:'a',key:'photo',uploadedAt:'v1'};
 const data=btoa(String.fromCharCode(1,2,3,4));
 for(const scenario of ['inline','old','truncated','oversize','token','preview','invalidated']){
  const calls=[];
  let invalidate=()=>{};
  const send=async req=>{
   calls.push(req);
   if(req.op==='photo-read-start'){
    if(scenario==='invalidated')invalidate();
    if(scenario==='old')return {ok:true,mime:'image/jpeg',bytes:4,token:'ticket'};
    return {ok:true,mime:'image/jpeg',bytes:scenario==='oversize'?131073:scenario==='truncated'?5:4,
      inline:true,data,...(scenario==='token'?{token:'unexpected'}:{})};
   }
   if(req.op==='photo-read-next')return {ok:true,done:true,data};
   assert.fail(req.op);
  };
  const lab=new Function('send','let epoch=0,blocked=false,active=false,readLocked=false,readWaiters=[]; const maxImage=15*1024*1024,limit=1024*1024,partSize=65536; function streamingSupported(){return true} function bridge(){return {}} function identity(item,kind,bytes){return {kind,bytes}}'+code+';return {readNativePhoto,invalidate:()=>epoch++};')(send);
  invalidate=lab.invalidate;
  const response=await lab.readNativePhoto(item,scenario==='preview'?'preview':'thumbnail',-1);
  assert.equal(calls[0].inlineThumbnail,scenario!=='preview');
  if(['inline','old'].includes(scenario)){
   assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],[1,2,3,4]);
   assert.equal(response.headers.get('content-length'),'4');
   assert.equal(calls.length,scenario==='inline'?1:2);
  }else {assert.equal(response,undefined);assert.equal(calls.length,1);}
 }
 const bridge=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt',import.meta.url),'utf8');
 assert.match(bridge,/inlineRequested && identity.kind == "thumbnail"/);
 assert.match(bridge,/opened.second in 1L\.\.131072L/);
 assert.match(bridge,/check\(stream.read\(\) == -1\)/);
 assert.match(bridge,/readGrant==accessGeneration && readCredential==credentialGeneration/);
 const store=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/photos/NativePhotoStore.kt',import.meta.url),'utf8');
 const read=store.slice(store.indexOf('fun openChunkRead('),store.indexOf('fun needsRepair('));
 assert.equal((read.match(/receipt\(identity\)/g)||[]).length,1);
 assert.match(read,/verifiedFile\(saved\)/);
 assert.doesNotMatch(read,/openVerified\(identity\)/);
});

// SN-05B: exact binary framing and origin-bound bridge client negotiation.
test('binary thumbnail bridge accepts exact bounded frames only for opted-in reads',async()=>{
 const sendCode=stripTypeScriptTypes(source.slice(source.indexOf('function decodeBinaryThumbnail('),source.indexOf('function identity(')),{mode:'strip'});
 const readCode=stripTypeScriptTypes(source.slice(source.indexOf('async function readNativePhoto('),source.indexOf('async function importPhotoChunks(')),{mode:'strip'});
 const makeLab=new Function('target','let serial=0,epoch=0,blocked=false,active=false,readLocked=false,readWaiters=[]; const pending=new Map(),maxImage=15*1024*1024,limit=1024*1024,partSize=65536; function streamingSupported(){return true} function bridge(){return target} function identity(item,kind,bytes){return {kind,bytes}}'+sendCode+readCode+';return {send,decodeBinaryThumbnail,readNativePhoto,invalidate:()=>epoch++};');
 const item={accountId:'a',key:'photo',uploadedAt:'v1'};
 const data=new Uint8Array([1,2,253,4]);
 function frame(meta,body=data){
  const header=new TextEncoder().encode(JSON.stringify(meta));
  const bytes=new Uint8Array(2+header.length+body.length);
  new DataView(bytes.buffer).setUint16(0,header.length);bytes.set(header,2);bytes.set(body,2+header.length);
  return bytes.buffer;
 }
 const base={id:'photo-1',ok:true,inline:true,mime:'image/jpeg',bytes:data.length};
 const target={onmessage:null,postMessage(raw){
  const req=JSON.parse(raw);assert.equal(req.binaryThumbnail,true);
  queueMicrotask(()=>target.onmessage({data:frame({...base,id:req.id})}));
 }};
 const lab=makeLab(target);
 const decoded=lab.decodeBinaryThumbnail(frame(base));
 assert.deepEqual([...decoded.binaryBody],[...data]);
 assert.equal(decoded.binaryBody.buffer.byteLength>decoded.binaryBody.byteLength,true);
 for(const metadata of [
  {...base,bytes:3},{...base,bytes:5},{...base,bytes:'4'},{...base,ok:false},
  {...base,inline:false},{...base,id:'arbitrary'},{...base,mime:'text/html'},
  {...base,token:'x'},{...base,data:'AQ=='},{...base,binaryBody:[]}
 ])assert.equal(lab.decodeBinaryThumbnail(frame(metadata)),null);
 assert.equal(lab.decodeBinaryThumbnail(frame({...base,bytes:131072},new Uint8Array(131072))).binaryBody.byteLength,131072);
 assert.equal(lab.decodeBinaryThumbnail(frame({...base,bytes:131073},new Uint8Array(131073))),null);
 assert.equal(lab.decodeBinaryThumbnail(frame(base,new Uint8Array())),null);
 assert.equal(lab.decodeBinaryThumbnail(new ArrayBuffer(2)),null);
 const oversizedHeader=frame({...base,padding:'x'.repeat(512)});
 assert.equal(lab.decodeBinaryThumbnail(oversizedHeader),null);
 const broken=frame(base);new DataView(broken).setUint16(0,65535);
 assert.equal(lab.decodeBinaryThumbnail(broken),null);
 const response=await lab.readNativePhoto(item,'thumbnail',-1);
 assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],[...data]);
 assert.equal(response.headers.get('content-type'),'image/jpeg');
 for(const req of [{op:'catalog-info'},{op:'photo-read-start',kind:'preview',binaryThumbnail:true},{op:'photo-read-start',kind:'thumbnail',binaryThumbnail:false}]){
  target.postMessage=raw=>{const r=JSON.parse(raw);queueMicrotask(()=>target.onmessage({data:frame({...base,id:r.id})}));};
  assert.equal(await lab.send(req,30),null);
 }
 // A valid but unrelated reply cannot complete another pending operation.
 target.postMessage=raw=>{const r=JSON.parse(raw);queueMicrotask(()=>{
  target.onmessage({data:frame({...base,id:'photo-99999'})});
  target.onmessage({data:JSON.stringify({id:r.id,ok:true})});
 });};
 assert.equal((await lab.send({op:'catalog-info'},30)).ok,true);
 // Revoked generation never yields a body even if bytes arrived intact.
 target.postMessage=raw=>{const r=JSON.parse(raw);queueMicrotask(()=>{
  lab.invalidate();target.onmessage({data:frame({...base,id:r.id})});
 });};
 assert.equal(await lab.readNativePhoto(item,'thumbnail',-1),undefined);
 const bridge=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt',import.meta.url),'utf8');
 assert.match(bridge,/WebViewFeature\.isFeatureSupported\(WebViewFeature\.WEB_MESSAGE_ARRAY_BUFFER\)/);
 assert.match(bridge,/if\(binaryRequested\) \{ binaryFrame=data; metadata \}/);
 assert.match(bridge,/if \(epoch == generation && !blocked && readCurrent\(\)\)/);
 assert.match(bridge,/reply\.postMessage\(frame\)/);
});

// SN-05B.2: real serialized native bridge admission with mutable visibility,
// FIFO ties, immediate pending cancellation and active read cleanup.
test('visible and active viewer reads overtake nearby reads; cancelled jobs never open disk',async()=>{
 const code=stripTypeScriptTypes(source.slice(source.indexOf('async function readNativePhoto('),source.indexOf('async function importPhotoChunks(')),{mode:'strip'});
 const create=new Function('send','let epoch=0,blocked=false,active=false,readLocked=false,readWaiters=[];const maxImage=15*1024*1024,limit=1024*1024,partSize=65536;function streamingSupported(){return true}function bridge(){return {}}function identity(item,kind,bytes){return {key:item.key,kind,bytes}}'+code+';return {readNativePhoto,waiting:()=>readWaiters.length};');
 const calls=[], data=btoa('abcd'), gate=Promise.withResolvers();
 const cancelled=new AbortController(), afterStart=new AbortController(), closed=Promise.withResolvers();
 let promoted=0;
 const lab=create(async req=>{
  calls.push([req.op,req.key??req.token??'']);
  if(req.op==='photo-read-start'){
   if(req.key==='first')await gate.promise;
   if(req.key==='active-cancel'){
    afterStart.abort();
    return {ok:true,mime:'image/jpeg',bytes:4,token:'must-close'};
   }
   return {ok:true,mime:'image/jpeg',bytes:4,inline:true,data};
  }
  if(req.op==='photo-read-close'){await closed.promise;return {ok:true};}
  assert.fail(req.op);
 });
 const read=(key,rank,signal)=>lab.readNativePhoto({key},'thumbnail',-1,{priority:typeof rank==='function'?rank:()=>rank,signal});
 const first=read('first',0);
 const obsolete=read('old-folder',0,cancelled.signal);
 const nearby=read('nearby',0);
 const promotedRead=read('became-visible',()=>promoted);
 const view=read('active-viewer',3);
 const visible=read('visible',1);
 await Promise.resolve();
 assert.equal(lab.waiting(),5);
 cancelled.abort();
 assert.equal(await obsolete,undefined);assert.equal(lab.waiting(),4);
 promoted=1;gate.resolve();
 const results=await Promise.all([first,nearby,promotedRead,view,visible]);
 assert(results.every(Boolean));
 assert.deepEqual(calls.map(x=>x[1]),['first','active-viewer','became-visible','visible','nearby']);
 assert.equal(lab.waiting(),0);
 const active=read('active-cancel',3,afterStart.signal);
 const next=read('next-folder',1);
 for(let i=0;i<10;i++)await Promise.resolve();
 assert.deepEqual(calls.slice(-2),[['photo-read-start','active-cancel'],['photo-read-close','']]);
 // The next caller may not take ownership until the aborted stream closes.
 closed.resolve();
 assert.equal(await active,undefined);assert.ok(await next);
 assert.deepEqual(calls.at(-1),['photo-read-start','next-folder']);
});

test('native read cancellation between chunks stops further reads and closes stream',async()=>{
 const code=stripTypeScriptTypes(source.slice(source.indexOf('async function readNativePhoto('),source.indexOf('async function importPhotoChunks(')),{mode:'strip'});
 const create=new Function('send','let epoch=0,blocked=false,active=false,readLocked=false,readWaiters=[];const maxImage=15*1024*1024,limit=1024*1024,partSize=65536;function streamingSupported(){return true}function bridge(){return {}}function identity(item,kind,bytes){return {key:item.key,kind,bytes}}'+code+';return readNativePhoto;');
 const controller=new AbortController(),calls=[];
 const read=create(async req=>{
  calls.push(req.op);
  if(req.op==='photo-read-start')return {ok:true,mime:'image/jpeg',bytes:8,token:'ticket'};
  if(req.op==='photo-read-next'){controller.abort();return {ok:true,data:btoa('abcd'),done:false};}
  if(req.op==='photo-read-close')return {ok:true};
  assert.fail(req.op);
 });
 assert.equal(await read({key:'photo'},'preview',-1,{signal:controller.signal}),undefined);
 assert.deepEqual(calls,['photo-read-start','photo-read-next','photo-read-close']);
 const result=await read({key:'already-aborted'},'thumbnail',-1,{signal:controller.signal});
 assert.equal(result,undefined);assert.equal(calls.length,3);
});

test('cancelled gallery read awaiting offline manifest never opens native file or derived fallback',async()=>{
 const item={key:'photo',accountId:'account',mimeType:'image/jpeg',uploadedAt:'v1'};
 const catalogue=Promise.withResolvers(),controller=new AbortController();
 let reads=0;
 const lab=nativeReaderLab({loadNativePhotoCatalog:()=>catalogue.promise,readConfirmedNativePhoto:async()=>{reads++;return new Response('x');}});
 const pending=lab.readNativePhotoBlob(item,'thumbnail',{mode:'offline',offlineOptIn:true},{signal:controller.signal});
 controller.abort();catalogue.resolve({data:{items:[item]},etag:'"hn-catalog-test"'});
 assert.deepEqual(await pending,{status:'invalidated'});
 assert.equal(reads,0);
});

test('activated gallery tracks exact viewport priority, measures Google local wait and aborts on disposal',async()=>{
 const file=readFileSync(new URL('../src/features/gallery/GalleryThumbnail.tsx',import.meta.url),'utf8');
 const start=file.indexOf('    if (!canReadLocal || sessionCandidateUrl) return;');
 const end=file.indexOf('  }, [identity, canReadLocal, readLocalPhoto, isDrime, localMode, sessionCandidateUrl,canRecoverDirect,fileSessionConfirmed]);',start);
 const code=stripTypeScriptTypes('function effect(){\n'+file.slice(start,end)+'\n}',{mode:'strip'})+';return effect();';
 const observers=[],metrics=[],urls=[],requests=[],reading=Promise.withResolvers();
 class Observer{
  constructor(fn,options){this.fn=fn;this.options=options;observers.push(this);}
  observe(){}
  disconnect(){this.disconnected=true;}
 }
 const run=new Function('canReadLocal','sessionCandidateUrl','isDrime','localMode','identity','readLocalPhoto','setLocalResult','recordCloudActivity','imageRef','window','IntersectionObserver','URL','DRIME_LOCAL_READ_GRACE_MS','canRecoverDirect','fileSessionConfirmed','navigator','performance','recordParity','acceptLateDrimeThumbnail',code);
 const cleanup=run(true,undefined,false,'offline','v1',(kind,opts)=>{requests.push([kind,opts]);return reading.promise;},()=>{},()=>{},{current:{}},{HavanaNativeUploads:{supportsNativePhotoQueue:()=>true},clearTimeout(){}},Observer,{revokeObjectURL:url=>urls.push(url)},250,false,true,{onLine:false},{now:()=>10},(...args)=>metrics.push(args),()=>false);
 assert.equal(observers.length,1);assert.equal(observers[0].options.rootMargin,'500px');
 observers[0].fn([{isIntersecting:true}]);assert.equal(observers.length,2);
 assert.equal(requests[0][0],'thumbnail');const opts=requests[0][1];assert.equal(opts.priority(),0);
 observers[1].fn([{isIntersecting:true}]);assert.equal(opts.priority(),1);
 observers[1].fn([{isIntersecting:false}]);assert.equal(opts.priority(),0);
 reading.resolve({status:'hit',url:'blob:verified'});
 for(let i=0;i<8;i++)await Promise.resolve();
 assert.deepEqual(metrics,[['google','thumbnail-local-wait','local',0]]);
 assert.equal(observers[1].disconnected,true);
 cleanup();assert.equal(opts.signal.aborted,true);assert.deepEqual(urls,['blob:verified']);
});

test('native standalone library is candidate-only, offline, exact proof and read-only physical receipt', () => {
 const library=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibrary.kt','utf8');
 const access=readFileSync('android/app/src/main/java/com/havananice/cloud/security/NativeOfflineAccess.kt','utf8');
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 assert.match(library,/if\(!NativePhotoQueueFeature\.ENABLED\)return null/);
 assert.match(library,/NativeOfflineNetwork\(app\)\.connectionIdentity\(\)==null/);
 assert.match(library,/NativePhotoPlanner\.catalogRows/);
 assert.match(library,/store\.openChunkRead\(identity\)/);
 assert.match(library,/identity\.copy\(kind="thumbnail"\) !in allowedIdentities/);
 assert.doesNotMatch(library,/CookieManager|WebView\(|\.request\(|\.client\(|\.delete\(|importVerified\(/);
 assert.match(access,/credentialWitness/);
 assert.match(access,/entries\.single\(\)/);
 assert.match(lab,/SN07A_LIBRARY_REOPEN:24 exact verified JPEGs/);
});

test('standalone offline photo UI remains private, bounded, inactive in production and clears on revocation', () => {
 const ui=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibraryActivity.kt','utf8');
 const manifest=readFileSync('android/app/src/main/AndroidManifest.xml','utf8');
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 assert.match(manifest,/android:name="\.NativeOfflineLibraryActivity"\s+android:exported="false"/);
 assert.match(ui,/if\(!NativePhotoQueueFeature\.ENABLED\)\{finish\(\);return\}/);
 assert.match(ui,/PAGE_SIZE=48/);
 assert.match(ui,/GridView\(this\)/);
 assert.match(ui,/LruCache<NativePhotoIdentity,Bitmap>/);
 assert.match(ui,/first\+visible>=total-6/);
 assert.doesNotMatch(ui,/text="Siguiente"|text="Anterior"/);
 assert.match(ui,/FLAG_SECURE/);
 assert.match(ui,/library\?\.close\(\);library=null/);
 assert.match(ui,/rows\.clear\(\);pending\.clear\(\);misses\.clear\(\);cache\.evictAll\(\)/);
 assert.match(ui,/if\(!allowed\)replaceInvalid\(session\)/);
 assert.match(ui,/if\(!accepted\|\|opened==null\).*deny\(\)/);
 assert.doesNotMatch(ui,/WebView\(|\.request\(|\.client\(|File\(/);
 assert.match(lab,/SN07B_NATIVE_UI:24 tiles/);
});

test('native launcher chooses candidate standalone library before constructing a WebView', () => {
 const main=readFileSync('android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt','utf8');
 const library=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibrary.kt','utf8');
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 assert.match(main,/else if\(NativePhotoQueueFeature\.ENABLED\)chooseStartupSurface\(\)\s*else createCloudWebView\(\)/);
 assert.match(main,/NativeOfflineLibrary\.canOffer\(app\)/);
 assert.match(main,/Intent\(this,NativeOfflineLibraryActivity::class\.java\)/);
 assert.match(main,/else showNativeEnrollment\(hasCredential,disabled\)/);
 assert.match(main,/else if\(isOfflineNow\(\)\)showNativeLanding\(false\)/);
 assert.match(main,/if\(!routeOfflineIfNeeded\(\)\)resumeCloudRuntime\(\)/);
 assert.match(main,/if\(hasFocus&&nativeEntryResumed\)routeOfflineIfNeeded\(\)/);
 assert.match(main,/else if\(nativeEntryDeviceOwned\|\|isOfflineNow\(\)\)finish\(\)/);
 assert.match(main,/nativeLibraryLauncher\.launch\(Intent/);
 assert.match(main,/activityResultRegistry\.register\("hn\.offline\.library",this,ActivityResultContracts\.StartActivityForResult\(\)\)/);
 assert.ok(main.indexOf('NativeDocumentPickers(this, ::notifyWebStatus)')<main.indexOf('activityResultRegistry.register("hn.offline.library"'));
 assert.doesNotMatch(main,/startupMayHaveOfflineProof/);
 assert.match(library,/fun canOffer\(context:Context\):Boolean/);
 assert.match(lab,/SN07B_STARTUP: cold and warm native launcher/);
});

test('standalone video metadata has exact attested identity, no audio or playback admission', () => {
 const library=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibrary.kt','utf8');
 const planner=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoPlanner.kt','utf8');
 const media=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalMedia.kt','utf8');
 assert.match(planner,/catalogRows\(store,catalog,current,includeOfflineVideo=false\)/);
 assert.match(planner,/current:\(\)->Boolean\):List<NativePhotoPendingPlan.Row>/);
 assert.match(planner,/if\(includeOfflineVideo\)NativeOriginalMedia\.fromOfflineVideoCatalog/);
 assert.match(library,/includeOfflineVideo=true/);
 assert.match(library,/videos\[id\]\?\.takeIf\{current\(\)\}/);
 assert.match(media,/val revision=field\(modified\)\?:field\(uploaded\)\?:return null/);
 assert.match(media,/return fromCatalog\(NativeOfflineFiles\.Kind\.VIDEO/);
 assert.doesNotMatch(library,/NativeOriginalPlayback|\.playback\(|\.request\(|\.client\(/);
});

test('standalone video grants require exact current proof and physically verified receipt without read-side mutation',()=>{
 const library=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibrary.kt','utf8');
 const playback=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalPlayback.kt','utf8');
 const inventory=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalInventory.kt','utf8');
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 const read=inventory.slice(inventory.indexOf('fun offlinePlayback('),inventory.indexOf('private fun generation('));
 assert.match(library,/fun videoAdmission\(id:String\)/);
 assert.match(library,/proof==NativeOfflineAccess.readerProof\(app\)/);
 assert.match(playback,/library.videoAdmission\(id\)\?:return null/);
 assert.match(playback,/inventory.offlinePlayback\(admission.media,admission.binding\)/);
 assert.match(playback,/originals.offlinePlaybackCurrent\(snapshot\)/);
 assert.match(read,/saved.binding!=binding/);
 assert.match(read,/NativeOfflineFiles.verify\(snapshot.copy.file,saved.bytes,saved.sha,saved.bytes,::guard\)/);
 assert.match(read,/receipt\(owner.readableDatabase,copy.media\)==saved/);
 assert.doesNotMatch(read,/writableDatabase|pruneCopies|\.delete\(|\.update\(/);
 assert.match(lab,/SN07C2_VIDEO_REOPEN: exact verified body/);
});

test('native standalone video tab lists matching receipts and hands off only a verified token',()=>{
 const library=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibrary.kt','utf8');
 const ui=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibraryActivity.kt','utf8');
 const player=readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoActivity.kt','utf8');
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 assert.match(library,/store.originals.reconcileRows\(proof.grant.binding\)/);
 assert.match(library,/filter\{it.key in registered\}/);
 assert.match(ui,/session.videoPage\(start,PAGE_SIZE\)/);
 assert.match(ui,/NativeOriginalPlayback.authorizeOfflineVideo\(applicationContext,session,id\)/);
 assert.match(ui,/putExtra\(NativeVideoActivity.EXTRA_ORIGINAL_GRANT,token\)/);
 assert.doesNotMatch(ui,/EXTRA_PAYLOAD|EXTRA_COOKIE|WebView\(/);
 assert.match(player,/if\(grant.offlineVideo!=null\)window.addFlags\(android.view.WindowManager.LayoutParams.FLAG_SECURE\)/);
 assert.match(player,/hideStandaloneVideoSurface\(\)/);
 assert.match(lab,/SN07C3_NATIVE_VIDEO_UI: matching receipt only/);
});

test('standalone hierarchy is an optional exact catalog projection, never reparenting or a second network catalog',()=>{
 const hierarchy=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineHierarchy.kt','utf8');
 const planner=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoPlanner.kt','utf8');
 const library=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibrary.kt','utf8');
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 assert.match(planner,/readCatalog\(store,catalog,current,includeOfflineVideo,includeFolders=false\).rows/);
 assert.match(planner,/attestation.folders==folders/);
 assert.match(planner,/==catalog.sha/);
 assert.match(library,/NativePhotoPlanner.catalogRowsWithFolders/);
 assert.match(library,/hierarchy\?\.children\(parent,offset,limit\)\?\.takeIf\{current\(\)\}/);
 assert.match(hierarchy,/reached.size!=byKey.size/);
 assert.match(hierarchy,/orphaned.add\(item.mediaKey\)/);
 assert.doesNotMatch(hierarchy,/android\.|\.client\(|\.request\(|writableDatabase|\.delete\(/);
 assert.match(lab,/SN07D1_FOLDER_INDEX: exact nested tree/);
});

test('native folder navigation uses the same attested read-only catalog and bounded pages',()=>{
 const library=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibrary.kt','utf8');
 const ui=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibraryActivity.kt','utf8');
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 assert.match(library,/tree.entries\(parent,unplacedOnly,offset,limit\)/);
 assert.match(library,/FolderPage\(parent\?\.let\(tree::folder\),items,entries.more,tree.hasUnplaced\(\)\).takeIf\{current\(\)\}/);
 assert.match(ui,/session.folderViewPage\(key,orphan,start,PAGE_SIZE\)/);
 assert.match(ui,/folderParent=page.folder.parentKey/);
 assert.match(ui,/Sin copia local/);
 assert.match(lab,/SN07D2_FOLDER_UI: manual order/);
});

test('WebView loss laboratory never clears package data or native copies',()=>{
 const workflow=readFileSync('.github/workflows/native-photo-isolated-lab.yml','utf8');
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 assert.match(workflow,/library-web-loss-seed library-web-loss-reopen/);
 assert.match(workflow,/run-as \$PKG sh -c 'test -f app_webview\/snlab-loss-marker && rm -rf app_webview cache\/WebView && test ! -e app_webview'/);
 assert.doesNotMatch(workflow,/pm clear/);
 assert.match(lab,/SN07D3_WEB_LOSS_REOPEN: removed WebView data, same native proof, 24 exact JPEGs/);
});

test('native device bootstrap is independent of browser session and stages a verified conditional catalog',()=>{
 const session=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoRunSession.kt','utf8');
 const bootstrap=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeCatalogBootstrap.kt','utf8');
 const planner=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoPlanner.kt','utf8');
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 assert.match(session,/fun authenticateDevice\(/);
 assert.match(session,/NativeDeviceCredential\.recordWitness\(app\)==witness/);
 assert.match(bootstrap,/NativePhotoRunSession\.authenticateDevice/);
 assert.match(bootstrap,/header\("If-None-Match",base.etag\)/);
 assert.match(bootstrap,/if\(base==null\|\|tag!=base.etag\|\|!valid\(\)\)return null/);
 assert.match(bootstrap,/MAX_PARTS=512/);
 assert.match(bootstrap,/NativePhotoPlanner\.validateIncoming\(candidate,parts,::batchedValid\)/);
 assert.match(planner,/readCatalogParts\(catalog,current,includeOfflineVideo=false,includeFolders=false\)/);
 assert.doesNotMatch(bootstrap,/CookieManager|\.cookie\(\)|WebView\(|savePhotoCatalog\(|\.delete\(/);
 assert.match(lab,/SN09B_NATIVE_BOOTSTRAP: device only, one ETag request/);
});


test('device-owned admission bypasses browser binding and journals an exact native catalog',()=>{
 const access=readFileSync('android/app/src/main/java/com/havananice/cloud/security/NativeOfflineAccess.kt','utf8');
 const bootstrap=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeCatalogBootstrap.kt','utf8');
 const main=readFileSync('android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt','utf8');
 assert.match(access,/if\(proof.deviceOwned\)null else readerBinding\(context\)/);
 assert.match(access,/journal.putString\("nativePending",encodeProof\(proof\)\).commit\(\)/);
 assert.match(access,/remove\("nativeGrant"\).remove\("nativePending"\)/);
 assert.match(bootstrap,/NativeOfflineAccess.commitNative/);
 assert.match(main,/NativeOfflineAccess.promoteLegacy\(app\)/);
});

test('native device sync reuses authenticated bootstrap and excludes competing catalog writes',()=>{
 const controller=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoQueueController.kt','utf8');
 const bridge=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt','utf8');
 const run=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoRunSession.kt','utf8');
 const native=controller.slice(controller.indexOf('fun startDevice('),controller.indexOf('fun status('));
 assert.match(native,/NativeCatalogBootstrap.refreshForQueue/);
 assert.match(native,/NativePhotoRunSession.fromDevice/);
 assert.doesNotMatch(native,/currentBinding|NativeOfflineAccess.read\(|WebView|authenticateDevice/);
 assert.match(controller,/fun beginLegacyCatalogMutation/);
 assert.match(controller,/fun beginClear/);
 assert.match(bridge,/if\(lease\)check\(NativePhotoQueueController.beginLegacyCatalogMutation\(\)\)/);
 assert.match(run,/NativeOfflineAccess.nativeReaderProof\(app\)==nativeProof/);
});

test('native sync controls use device queue and replace only a same-device gallery',()=>{
 const ui=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibraryActivity.kt','utf8');
 const library=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibrary.kt','utf8');
 const controller=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoQueueController.kt','utf8');
 assert.match(ui,/NativePhotoQueueController.startDevice/);
 assert.match(ui,/NativePhotoQueueController.pauseDevice/);
 assert.match(ui,/optJSONObject\("overview"\)/);
 assert.match(ui,/root.visibility=View.INVISIBLE[\s\S]*?val accepted=opened\?\.let\(session::acceptsReplacement\)==true/);
 assert.match(library,/proof.credentialWitness==other.proof.credentialWitness/);
 assert.match(controller,/fun deviceTicketFor\(witness:String\)/);
 assert.doesNotMatch(ui,/WebView\(|\.request\(|\.client\(/);
});

test('device video work adopts one native authorization and durable local receipt binding',()=>{
 const worker=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalDownloadWorker.kt','utf8');
 const auth=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalAuthorization.kt','utf8');
 const resolver=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeCompressedVideo.kt','utf8');
 assert.match(worker,/NativeOriginalDeviceSession.open/);
 assert.match(worker,/NativeCompressedVideoResolver\(network,true,authorization/);
 const enqueue=worker.slice(worker.indexOf('fun enqueueDeviceSync'),worker.indexOf('private fun enqueueWork'));
 assert.match(enqueue,/proof.grant.binding,proof.credentialWitness/);
 assert.doesNotMatch(enqueue,/sessionCookie|WebView/);
 assert.match(auth,/if\(nativeSession!=null\)return nativeSession.cookie\(binding\)/);
 assert.match(auth,/NativePhotoRunSession.authenticateDevice/);
 assert.match(auth,/proof.grant.binding==binding/);
 assert.match(resolver,/private val authorization:NativeOriginalAuthorization/);
});

test('native video maintenance operates locally, before any legacy network admission',()=>{
 const worker=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalMaintenanceWorker.kt','utf8');
 const download=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalDownloadWorker.kt','utf8');
 const local=worker.slice(worker.indexOf('object NativeOriginalLocalMaintenance'),worker.indexOf('class NativeOriginalMaintenanceWorker'));
 assert.match(local,/inventory.pruneExpired\(\)/);
 assert.doesNotMatch(local,/NativeOfflineNetwork|sessionCookie|\.request\(|revokeSnapshot/);
 assert.ok(worker.indexOf('if(NativeOriginalLocalMaintenance.run(inventory))')<worker.indexOf('network.sessionCookie()'));
 assert.match(worker,/fun reconnect\(context: Context\)[\s\S]*?if\(NativePhotoQueueFeature.ENABLED\)return/);
 assert.match(download,/NativeOriginalMaintenance.ensure\(context\)/);
});

test('native video controls preserve the durable ticket and refresh only a local projection',()=>{
 const ui=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibraryActivity.kt','utf8');
 const library=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflineLibrary.kt','utf8');
 const worker=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalDownloadWorker.kt','utf8');
 const auth=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalAuthorization.kt','utf8');
 const controller=readFileSync('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoQueueController.kt','utf8');
 assert.match(ui,/NativeOriginalScheduler.enqueueDeviceSync/);
 assert.match(ui,/NativeOriginalScheduler.pauseDeviceSync/);
 assert.match(ui,/session.videoPrefix\(limit\)/);
 assert.match(library,/if\(limit in 1\.\.4096\)videoProjection\(0,limit\)/);
 assert.match(worker,/hn_native_video_ui_v1/);
 assert.match(worker,/var ready=alreadySaved.size/);
 assert.match(worker,/NativeOriginalDeviceSession.openWithCatalog/);
 assert.match(auth,/NativeCatalogBootstrap.refreshForQueue/);
 assert.match(auth,/finally\{NativePhotoQueueController.endExternalCatalog\(stop\)\}/);
 assert.match(controller,/externalCatalog\?\.stop\?\.cancel\(\)/);
 assert.doesNotMatch(ui,/WebView\(|\.client\(|\.request\(/);
});

test('explicit native enrollment uses deployed login and device bootstrap without browser credentials',()=>{
 const enrollment=readFileSync('android/app/src/main/java/com/havananice/cloud/security/NativeDeviceEnrollment.kt','utf8');
 const credentials=readFileSync('android/app/src/main/java/com/havananice/cloud/security/NativeDeviceCredential.kt','utf8');
 assert.match(enrollment,/AppConfig.BASE_URL\+"\/api\/auth\/login"/);
 assert.match(enrollment,/NativeCatalogBootstrap.refreshForQueue/);
 assert.match(enrollment,/NativeDeviceCredential.installFirst/);
 assert.match(enrollment,/finally\{password.fill/);
 assert.match(enrollment,/429->return Outcome.RATE_LIMITED/);
 assert.match(enrollment,/beginExternalCatalog\(stop\)/);
 assert.match(credentials,/revision\(context\)!=expectedRevision/);
 assert.doesNotMatch(enrollment,/CookieManager|sessionCookie\(|\.cookie\(|WebView\(/);
});

test('native launcher connects enrollment and recovery, with cloud only by explicit choice',()=>{
 const main=readFileSync('android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt','utf8');
 const view=readFileSync('android/app/src/main/java/com/havananice/cloud/security/NativeEnrollmentView.kt','utf8');
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 const startup=main.slice(main.indexOf('private fun chooseStartupSurface'),main.indexOf('private fun clearEnrollmentView'));
 const route=main.slice(main.indexOf('private fun routeOfflineIfNeeded'),main.indexOf('private fun createCloudWebView'));
 assert.match(startup,/if\(offer&&\(deviceOwned\|\|isOfflineNow\(\)\)\)/);
 assert.doesNotMatch(startup,/restoreCloudSurface\(|createCloudWebView\(/);
 assert.doesNotMatch(route,/restoreCloudSurface\(|createCloudWebView\(/);
 assert.match(main,/NativeDeviceEnrollment.recover/);
 assert.match(main,/NativeDeviceEnrollment.enroll/);
 assert.match(main,/nativeEnrollmentStop\?\.cancel\(\)/);
 assert.match(view,/isSaveEnabled=false/);
 assert.match(view,/clearPassword\(\)/);
 assert.doesNotMatch(view,/WebView|CookieManager/);
 assert.match(lab,/SN09B62_NATIVE_ENTRY: explicit password/);
});
