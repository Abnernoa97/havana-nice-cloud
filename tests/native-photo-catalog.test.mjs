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
