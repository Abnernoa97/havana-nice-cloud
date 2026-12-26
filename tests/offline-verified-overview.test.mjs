import { readAppImplementation } from './helpers/app-source.mjs';
import { strippedOfflineEngineForLab } from './helpers/load-offline-engine.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const source = read('src/features/offline/engine.ts');
const offline = await import('data:text/javascript;base64,' +
  Buffer.from(strippedOfflineEngineForLab()).toString('base64'));
const ui = read('src/features/offline/OfflineProfileSection.tsx');
const runtime = read('src/features/offline/useOfflineRuntimeState.ts');
const app = readAppImplementation();

const photo = (key, version='v1') => ({
  key, mimeType:'image/jpeg', uploadedAt:version,
});
function memoryIndexedDb() {
  const data = new Map([['settings', {
    id:'settings', enabled:true, autoWifi:false,
    maxBytes:10*1024**3, lastSyncedAt:null,
  }]]);
  const makeRequest = fn => {
    const request = {};
    queueMicrotask(() => {
      try {request.result=fn();request.onsuccess?.();}
      catch(error) {request.error=error;request.onerror?.();}
    });
    return request;
  };
  const db = {
    objectStoreNames:{contains:()=>true},
    close(){},
    transaction(store, mode) {
      const tx={oncomplete:null,onabort:null,onerror:null,error:null};
      tx.objectStore = () => ({
        get: key=>makeRequest(()=>store==='meta'?data.get(key):undefined),
        put(value) {
          queueMicrotask(()=>{
            if(store==='meta') data.set(value.id,value);
            tx.oncomplete?.();
          });
          return {};
        },
        delete(key){
          queueMicrotask(()=>{if(store==='meta')data.delete(key);tx.oncomplete?.();});
        },
        clear(){
          queueMicrotask(()=>{if(store==='meta')data.clear();tx.oncomplete?.();});
        },
      });
      return tx;
    },
  };
  const idb={open(){
    const request={};
    queueMicrotask(()=>{request.result=db;request.onsuccess?.();});
    return request;
  }};
  return {data,idb};
}

test('checkpoint fingerprint is order-independent and rejects changed versions/folders',()=>{
  const original=[photo('a'),photo('b')];
  assert.equal(offline.offlineCatalogSignature(original),
    offline.offlineCatalogSignature([...original].reverse()));
  assert.notEqual(offline.offlineCatalogSignature(original),
    offline.offlineCatalogSignature([photo('a'),photo('b','v2')]));
  assert.notEqual(offline.offlineCatalogSignature(original),
    offline.offlineCatalogSignature([...original,photo('c')]));
  assert.equal(offline.offlineCatalogSignature(original),
    offline.offlineCatalogSignature([...original,{key:'clip',mimeType:'video/mp4',uploadedAt:'v1'}]));
});

test('tiny private IndexedDB checkpoint is based on real verified inventory, not a fake counter',async()=>{
  const {idb,data}=memoryIndexedDb();
  const previousWindow=globalThis.window,previousIndexedDB=globalThis.indexedDB;
  const previousCaches=globalThis.caches;
  globalThis.window={indexedDB:idb};
  globalThis.indexedDB=idb;
  globalThis.caches={delete:async()=>true};
  try {
    const items=[photo('a'),photo('b')];
    const physicalCount={enabled:true,autoWifi:false,maxBytes:10*1024**3,
      lastSyncedAt:null,photoCount:2,thumbnailsReady:2,previewsReady:1,storedBytes:197};
    const savedAt=new Date().toISOString();
    await offline.saveLastVerifiedOfflineOverview(items,physicalCount,savedAt);
    const restored=await offline.loadLastVerifiedOfflineOverview([...items].reverse());
    assert.deepEqual(restored, {verifiedAt:savedAt,
      progress:{photoCount:2,thumbnailsReady:2,previewsReady:1,storedBytes:197}});
    assert.equal(await offline.loadLastVerifiedOfflineOverview([photo('a'),photo('b','v2')]),null);
    assert.equal(await offline.loadLastVerifiedOfflineOverview([photo('a')]),null);
    // Browser eviction cannot be conclusively detected from saved metadata.
    // Keep the fast verified reading without showing a redundant status box;
    // physical inventory still replaces the previous display in the background.
    assert.doesNotMatch(ui,/Último recuento verificado|Copias comprobadas en este dispositivo|hnOfflineVerification/);
    assert.match(runtime,/const inventory = await inventoryPromise/);
    const checkpoint=data.get('last-verified-overview-v1');
    data.set('last-verified-overview-v1',{...checkpoint,
      progress:{...checkpoint.progress,previewsReady:9}});
    assert.equal(await offline.loadLastVerifiedOfflineOverview(items),null,
      'corrupted or impossible count is never shown');
    data.set('last-verified-overview-v1',{...checkpoint,
      verifiedAt:new Date(Date.now()-9*86400000).toISOString()});
    assert.equal(await offline.loadLastVerifiedOfflineOverview(items),null,
      'a too-old historical checkpoint cannot be presented as current');
    data.set('last-verified-overview-v1',checkpoint);
    await offline.clearOfflinePhotoCopies();
    assert.equal(await offline.loadLastVerifiedOfflineOverview(items),null,
      'user clearing local photos must invalidate the last verified display');
  } finally {
    globalThis.window=previousWindow;
    globalThis.indexedDB=previousIndexedDB;
    globalThis.caches=previousCaches;
  }
});

test('a new sync preflight never replaces physical copy counters with 0/0',()=>{
  assert.match(ui,/offlineSyncDetail\.total > 0/);
  assert.match(ui,/const counts = liveCopies \?\? verifiedOverview/);
  assert.doesNotMatch(ui,/offlineSyncDetail\?\.thumbnailsReady \?\? verifiedOverview/);
  assert.match(ui,/tareas revisadas \(miniaturas \+ fotos\)/);
  assert.match(ui,/Última preparación completa/);
  assert.doesNotMatch(ui,/Primera sincronización pendiente/);
  assert.doesNotMatch(app,/offlineOverviewSource|offlineOverviewVerifiedAt/);
  assert.doesNotMatch(ui,/usingPreviousCheck|lastCheckedLabel/);
  assert.match(ui,/const counts = liveCopies \?\? verifiedOverview/);
});

test('verified display checkpoint cannot grant gallery access or authorize a destructive prune',()=>{
  const writer=source.slice(source.indexOf('export async function saveLastVerifiedOfflineOverview('),
    source.indexOf('export function offlinePhotoUrl('));
  assert.doesNotMatch(writer,/caches\.|fetch\(|deleteMedia|removeRecord|pruneOfflineFiles/);
  assert.match(runtime,/setOfflineStats\(state\)/);
  assert.match(runtime,/if \(readId !== offlineOverviewReadRef\.current\) return/);
  assert.match(runtime,/saveLastVerifiedOfflineOverview\(items, state, verifiedAt\)/);
  assert.match(app,/if \(!auth\?\.authenticated\) return/);
});

test('status-band cleanup keeps the last real checkpoint and live task progress unchanged', () => {
  const css=read('src/styles/offline/profile.css');
  assert.doesNotMatch(css,/\.hnOfflineVerification(?:Dot|\.is-previous|\s*\{)/);
  assert.doesNotMatch(ui,/offlineOverviewSource|offlineOverviewVerifiedAt|Último recuento verificado/);
  assert.match(ui,/thumbnailCount \?\? '—'/);
  assert.match(ui,/previewCount \?\? '—'/);
  assert.match(ui,/offlineSyncDetail\.total > 0/);
  assert.match(runtime,/loadLastVerifiedOfflineOverview\(items\)/);
  assert.match(runtime,/saveLastVerifiedOfflineOverview\(items, state, verifiedAt\)/);
  assert.match(css,/\.hnOfflineRunning > small/);
});
