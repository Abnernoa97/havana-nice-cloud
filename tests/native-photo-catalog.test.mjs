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
      default:
        assert.fail('Unexpected bridge operation');
    }
  };
  const functions = new Function('bridge','send','crypto','TextEncoder','TextDecoder','btoa','atob',
    'let blocked=false;'+catalogCode+';return {saveNativePhotoCatalog,loadNativePhotoCatalog};')(
    () => true,send,webcrypto,TextEncoder,TextDecoder,btoa,atob);
  return {...functions, failAt(part){failPart=part}, corrupt(){saved.parts[0]=btoa('tampered')}};
}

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
    'let blocked=false,active=false,epoch=0,readTail=Promise.resolve();const limit=1024*1024;'+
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
