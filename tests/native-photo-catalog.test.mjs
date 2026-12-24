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
    'let blocked=false;const limit=1024*1024,maxImage=15*1024*1024;const streamingSupported=()=>true;'+catalogCode+';return {saveNativePhotoCatalog,loadNativePhotoCatalog,loadNativePhotoInventory};')(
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

test('a multi-part native catalog survives a failed replacement and rejects corrupted bytes', async () => {
  const lab = catalogLab();
  const catalog = {items:Array.from({length:9000},(_,index)=>({
    key:'drime:'+index,accountId:'drime:primary',mimeType:'image/jpeg',
    uploadedAt:'2026-12-21T00:00:00Z',name:'photo-'+index,
  }))};
  assert.ok(JSON.stringify(catalog).length > 65536);
  assert.equal(await lab.saveNativePhotoCatalog(catalog,'"hn-catalog-first"'),true);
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
    'let blocked=false,active=false,epoch=0,readTail=Promise.resolve();const limit=1024*1024;function streamingSupported(){return false}'+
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
    'const partSize=65536,maxImage=15*1024*1024,limit=1024*1024;let blocked=false,active=false,epoch=0,readTail=Promise.resolve();'+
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

test('offline gallery opens only account-bound native copies after browser receipts disappear', async () => {
  const thumbnails = readFileSync(new URL('../src/features/offline/thumbnails.ts',import.meta.url),'utf8');
  const start = thumbnails.indexOf('export async function readLocalPhotoObjectUrl(');
  const end = thumbnails.indexOf('/** Backwards-compatible thumbnail entry point.',start);
  const body = stripTypeScriptTypes(thumbnails.slice(start,end),{mode:'strip'})
    .replace('export async function','async function')
    .replaceAll("import('./native-photo-port')",'Promise.resolve(nativePort)');
  const item = {key:'photo',accountId:'account',mimeType:'image/jpeg',uploadedAt:'v1'};
  const response = new Response('native bytes',{headers:{'content-type':'image/jpeg','content-length':'12'}});
  let reads = 0;
  const port = {
    loadNativePhotoCatalog: async () => ({data:{items:[item]},etag:'"hn-catalog-test"'}),
    readConfirmedNativePhoto: async () => { reads++; return response.clone(); },
  };
  const create = new Function('nativePort','window','readBoundedImageBlob','readVerifiedLocalPhoto',
    'let nativeManifest=null,nativeManifestEpoch=0; const normalPorts={},LOCAL_FIRST_MAX_IMAGE_BYTES=15*1024*1024;'+
      body+';return readLocalPhotoObjectUrl;');
  const read = create(port,{HavanaNativePhotos:{}},async reply => reply.blob(),
    async () => ({status:'unauthorized'}));
  const options = {createObjectUrl:blob => 'local:'+blob.size};
  assert.deepEqual(await read(item,'thumbnail',{mode:'offline',offlineOptIn:true},options),
    {status:'hit',url:'local:12'});
  assert.equal(reads,1);
  assert.deepEqual(await read({...item,accountId:'other'},'thumbnail',
    {mode:'offline',offlineOptIn:true},options),{status:'miss',reason:'unauthorized'});
  assert.equal(reads,1);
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
  const nativePort = {
    hasNativePhotoCatalog:async()=>true,
    loadNativePhotoCatalog:async()=>({data,etag:'"hn-catalog-saved"'}),
  };
  const restore = new Function('nativePort','window','getRecord',
    'const DEFAULT_BYTES=512*1024*1024;'+code+';return {offlineSettings,loadOfflineCatalogVersion};')(
    nativePort,{HavanaNativePhotos:{}},async()=>undefined);
  assert.equal((await restore.offlineSettings()).enabled,true);
  assert.deepEqual(await restore.loadOfflineCatalogVersion(),
    {data,etag:'"hn-catalog-saved"'});
});
