import { strippedOfflineEngineForLab } from './helpers/load-offline-engine.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

// Execute the REAL Offline engine with an in-memory IndexedDB/Cache Storage
// implementation, retaining the same stores across simulated restarts/days.
// This does not prove that Android/iOS will preserve browser storage for 72 h.
const ts=readFileSync(new URL('../src/features/offline/engine.ts',import.meta.url),'utf8');
const engineCode=strippedOfflineEngineForLab();
const engineUrl='data:text/javascript;base64,'+Buffer.from(engineCode).toString('base64');
const guardCode=stripTypeScriptTypes(
  readFileSync(new URL('../src/features/offline/guard.ts',import.meta.url),'utf8'),
  {mode:'strip'},
).replace(/import type \{ OfflineProgress \} from '\.\/engine';/, '');
const guardUrl='data:text/javascript;base64,'+Buffer.from(guardCode).toString('base64');

const RealDate=globalThis.Date;
const ownedGlobals=['window','indexedDB','location','navigator','caches','fetch','Date'];
const initialDescriptors=new Map(ownedGlobals.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
function setSyntheticGlobal(key,value) {
  Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
}
function newLab() {
  const origin='https://havana.test';
  const requests=[];
  const actions=[];
  const dbStores={
    meta:new Map(),
    files:new Map(),
  };
  const photoCache=new Map();
  const shellCache=new Map();
  const cachesByName=new Map([
    ['hn-cloud-private-photos-v1',photoCache],
    ['hn-cloud-shell-v1',shellCache],
  ]);
  const normalize=(key)=>new URL(typeof key==='string'?key:key.url,origin).href;
  const caches={
    async open(name) {
      if(!cachesByName.has(name))cachesByName.set(name,new Map());
      const rows=cachesByName.get(name);
      return {
        async keys(){return [...rows.keys()].map(url=>new Request(url));},
        async match(key){return rows.get(normalize(key))?.clone();},
        async put(key,response){
          actions.push(['put',name,normalize(key)]);
          rows.set(normalize(key),response.clone());
        },
        async delete(key){
          actions.push(['delete-entry',name,normalize(key)]);
          return rows.delete(normalize(key));
        },
      };
    },
    async keys(){return [...cachesByName.keys()];},
    async delete(name){
      actions.push(['delete-cache',name]);
      return cachesByName.delete(name);
    },
  };
  const db={
    objectStoreNames:{contains(name){return Object.hasOwn(dbStores,name);}},
    createObjectStore(name){dbStores[name]=new Map();},
    close(){},
    transaction(name,mode){
      const tx={oncomplete:null,onabort:null,onerror:null};
      const tasks=[];
      tx.objectStore=(store)=>{
        assert.equal(store,name);
        const map=dbStores[name];
        const op=(kind,key,value)=>{
          const req={result:undefined,error:null,onsuccess:null,onerror:null};
          tasks.push({req,kind,key,value});
          queueMicrotask(()=>{
            try{
              if(kind==='get')req.result=map.get(key);
              else if(kind==='getAll')req.result=[...map.values()];
              else if(kind==='put')map.set(value.id,structuredClone(value));
              else if(kind==='delete')map.delete(key);
              else if(kind==='clear')map.clear();
              req.onsuccess?.({target:req});
            }catch(error){req.error=error;req.onerror?.({target:req});tx.onerror?.({target:tx});}
            queueMicrotask(()=>tx.oncomplete?.({target:tx}));
          });
          return req;
        };
        return {
          get(key){return op('get',key);},
          getAll(){return op('getAll');},
          put(value){return op('put',null,value);},
          delete(key){return op('delete',key);},
          clear(){return op('clear');},
        };
      };
      return tx;
    },
  };
  const indexedDB={
    open(name,version) {
      assert.equal(name,'hn-cloud-private-offline-v1');
      if(version===undefined)assert.ok(db.__initialized,'read-only open must not create the store');
      else assert.equal(version,1);
      const req={result:db,error:null,onsuccess:null,onerror:null,onupgradeneeded:null};
      queueMicrotask(()=>{
        if(!db.__initialized){db.__initialized=true;req.onupgradeneeded?.({target:req});}
        req.onsuccess?.({target:req});
      });
      return req;
    },
  };
  let now=RealDate.parse('2026-11-04T00:00:00.000Z');
  class VirtualDate extends RealDate {
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now;}
  }
  const fetch=async(resource,opts)=>{
    const url=new URL(resource,origin);
    requests.push({url:url.pathname+url.search,headers:opts?.headers,credentials:opts?.credentials});
    if(!url.pathname.includes('/api/media/'))throw Error('Unexpected external fetch');
    const bytes=new TextEncoder().encode('PHOTO-RETAINED:'+url.pathname+url.search);
    return new Response(bytes,{status:200,headers:{
      'content-type':'image/jpeg','content-length':String(bytes.length),
    }});
  };
  return {
    install(){
      setSyntheticGlobal('window',{indexedDB});
      setSyntheticGlobal('indexedDB',indexedDB);
      setSyntheticGlobal('location',{href:origin+'/'});
      // Node 22 exposes a getter-only navigator. Replace its descriptor only
      // inside this test, restoring the exact native descriptor afterward.
      setSyntheticGlobal('navigator',{onLine:true,connection:{type:'wifi',saveData:false}});
      setSyntheticGlobal('caches',caches);
      setSyntheticGlobal('fetch',fetch);
      setSyntheticGlobal('Date',VirtualDate);
    },
    travel(hours){now+=hours*60*60*1000;},
    requests,actions,dbStores,photoCache,shellCache,
    clock(){return new VirtualDate().toISOString();},
  };
}
const photo=(key)=>({key,accountId:'test-account',mimeType:'image/jpeg',
  uploadedAt:'2026-11-04T00:00:00Z'});
const items=[photo('sample-photo-A'),photo('sample-photo-B')];
const snapshot={folders:[],items,accounts:[{id:'test-account'}],google:{configured:true}};
const restoreGlobals=()=>{
  for(const key of ownedGlobals){
    const original=initialDescriptors.get(key);
    if(original)Object.defineProperty(globalThis,key,original);
    else delete globalThis[key];
  }
};

test('SO-01 restores exact orphan thumbnail receipts without network or rewriting surviving bodies',async()=>{
  const lab=newLab();lab.install();
  try {
    const engine=await import(engineUrl+'#so01-orphans');
    const bytes=new Uint8Array([255,216,11,22,33,255,217]);
    const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
    const item={...photo('drime:orphan'),accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'original',size:5000,
      drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:bytes.length,sha256:sha}};
    await engine.changeOfflineSettings({enabled:true});
    await engine.saveOfflineCatalog({...snapshot,items:[item]},'"hn-catalog-orphan"');
    const url=engine.offlinePhotoUrl(item,'thumbnail');
    const cache=await caches.open(engine.CACHE);
    await cache.put(url,new Response(bytes,{headers:{'content-type':'image/jpeg'}}));
    lab.actions.length=0;
    assert.equal(await engine.recoverMissingOfflinePhotoReceipts(()=>true),1);
    assert.equal(lab.dbStores.files.size,1);
    assert.equal((await engine.offlineProgress([item])).thumbnailsReady,1);
    assert.equal(await engine.recoverMissingOfflinePhotoReceipts(()=>true),0);
    assert.equal(lab.requests.length,0);assert.deepEqual(lab.actions,[]);
    assert.deepEqual(new Uint8Array(await (await cache.match(url)).arrayBuffer()),bytes);
    const fresh=await import(engineUrl+'#so01-reopen');
    assert.equal((await fresh.offlineProgress([item])).thumbnailsReady,1);
  } finally {restoreGlobals();}
});

test('SO-01 never adopts unproven, conflicting, corrupt or revoked cache entries',async()=>{
  const lab=newLab();lab.install();
  try {
    const engine=await import(engineUrl+'#so01-denials');
    const bytes=new Uint8Array([255,216,11,22,33,255,217]);
    const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
    const item={...photo('drime:orphan-denial'),accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'original',size:5000,
      drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:bytes.length,sha256:sha}};
    await engine.changeOfflineSettings({enabled:true});
    const cache=await caches.open(engine.CACHE),url=engine.offlinePhotoUrl(item,'thumbnail');
    await cache.put(url,new Response(bytes,{headers:{'content-type':'image/jpeg'}}));
    for(const records of [[{...item,accountId:'other'}],[{...item,trashedAt:'now'}],[{...item,driveTrashed:true}],
      [{...item,drimeThumbnail:undefined}],[{...item,drimeThumbnail:{...item.drimeThumbnail,sha256:'a'.repeat(64)}}],
      [item,{...item,remoteHash:'conflict'}]]){
      await engine.saveOfflineCatalog({...snapshot,items:records},'"hn-catalog-denial"');
      assert.equal(await engine.recoverMissingOfflinePhotoReceipts(()=>true),0);
    }
    await engine.saveOfflineCatalog({...snapshot,items:[item]},'"hn-catalog-denial"');
    assert.equal(await engine.recoverMissingOfflinePhotoReceipts(()=>false),0);
    let release;const lock=new Promise(resolve=>release=resolve);
    navigator.locks={request:async(name,op)=>{await lock;return op({});}};
    let valid=true;
    const pending=engine.recoverMissingOfflinePhotoReceipts(()=>valid);
    await Promise.resolve();valid=false;release();assert.equal(await pending,0);
    assert.equal(lab.dbStores.files.size,0);assert.equal(lab.requests.length,0);
    assert.ok(await cache.match(url),'Unverifiable files must remain intact');
  }finally{restoreGlobals();}
});

test('SO-01 repairs 1502 surviving thumbnails, preserves unknown files and never treats quota as physical disk space',async()=>{
  const lab=newLab();lab.install();
  try{
    const engine=await import(engineUrl+'#so01-1502');
    const bytes=new Uint8Array([255,216,11,22,33,255,217]);
    const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
    const records=Array.from({length:1502},(_,i)=>({...photo('drime:survivor-'+i),storageProvider:'drime',accountId:'drime:primary',remoteId:String(i+1),remoteHash:'original-'+i,
      drimeThumbnail:{remoteId:'9999',remoteHash:'thumb',size:bytes.length,sha256:sha}}));
    await engine.changeOfflineSettings({enabled:true});
    await engine.saveOfflineCatalog({...snapshot,items:records},'"hn-catalog-1502"');
    const cache=await caches.open(engine.CACHE);
    for(const item of records)await cache.put(engine.offlinePhotoUrl(item,'thumbnail'),new Response(bytes,{headers:{'content-type':'image/jpeg'}}));
    await cache.put('/api/media/unknown/thumbnail',new Response('unknown',{headers:{'content-type':'image/jpeg'}}));
    lab.actions.length=0;
    assert.equal(await engine.recoverMissingOfflinePhotoReceipts(()=>true),1502);
    assert.equal(lab.photoCache.size,1503);
    assert.equal(lab.requests.length,0);assert.deepEqual(lab.actions,[]);
    assert.equal((await engine.offlineProgress(records)).thumbnailsReady,1502);
    await engine.changeOfflineSettings({enabled:false});
    assert.equal(await engine.recoverMissingOfflinePhotoReceipts(()=>true),0);
  }finally{restoreGlobals();}
});

test('365-day simulated retention: verified photos, private receipts, catalog and sync date survive restarts without timed eviction',async()=>{
  const lab=newLab();lab.install();
  try{
    const engine=await import(engineUrl+'#72h');
    const guard=await import(guardUrl+'#72h');
    await engine.changeOfflineSettings({enabled:true,autoWifi:true});
    await engine.saveOfflineCatalog(snapshot,'"hn-catalog-synthetic-retention"');
    const first=await engine.runOfflinePhotoSync(items,()=>{},new AbortController().signal);
    assert.deepEqual(first,{completed:true,errors:0,outOfSpace:false});
    assert.equal(await engine.pruneOfflineFiles(items,()=>true),true);
    const starting=await engine.offlineProgress(items);
    assert.equal(starting.photoCount,2);
    assert.equal(starting.thumbnailsReady,2);
    assert.equal(starting.previewsReady,2);
    assert.equal(lab.photoCache.size,4);
    assert.equal(lab.requests.length,4);
    assert.ok(starting.lastSyncedAt);
    assert.equal(guard.canSkipPreparedAutoPhotoSync(starting),true);
    const originalBytes=[...lab.photoCache.entries()].map(([url,response])=>url);
    for(const elapsed of [24,24,24,24*27,24*150,24*185]){
      lab.travel(elapsed);
      // A logical app restart has no right to delete browser stores.
      const fresh=await import(engineUrl+'#day-'+lab.clock());
      const progress=await fresh.offlineProgress(items);
      const saved=await fresh.loadOfflineCatalogVersion();
      assert.equal(progress.photoCount,2);
      assert.equal(progress.thumbnailsReady,2);
      assert.equal(progress.previewsReady,2);
      assert.equal(progress.lastSyncedAt,starting.lastSyncedAt);
      assert.equal(guard.canSkipPreparedAutoPhotoSync(progress),true);
      assert.deepEqual(saved?.data,snapshot);
      assert.equal(saved?.etag,'"hn-catalog-synthetic-retention"');
      assert.deepEqual([...lab.photoCache.keys()],originalBytes);
      assert.equal(lab.requests.length,4,'No extra media downloads for complete verified receipts');
    }
    assert.ok(!lab.actions.some(x=>x[0].startsWith('delete')));
  }finally{restoreGlobals();}
});

test('partial external cache eviction after 48h is detected without purging surviving photos; sync restores only missing copy',async()=>{
  const lab=newLab();lab.install();
  try{
    const engine=await import(engineUrl+'#partial-eviction');
    await engine.changeOfflineSettings({enabled:true});
    assert.equal((await engine.runOfflinePhotoSync(items,()=>{},new AbortController().signal)).completed,true);
    await engine.pruneOfflineFiles(items,()=>true);
    lab.travel(48);
    // Simulate OS evicting one cached preview while IndexedDB receipts survive.
    const missing=[...lab.photoCache.keys()].find(url=>url.includes('sample-photo-B/preview'));
    assert.ok(missing);
    lab.photoCache.delete(missing);
    const partial=await engine.offlineProgress(items);
    assert.equal(partial.thumbnailsReady,2);
    assert.equal(partial.previewsReady,1);
    assert.equal(lab.photoCache.size,3);
    assert.ok(partial.storedBytes>0);
    const before=lab.requests.length;
    const result=await engine.runOfflinePhotoSync(items,()=>{},new AbortController().signal);
    assert.equal(result.completed,true);
    await engine.pruneOfflineFiles(items,()=>true);
    assert.equal(lab.requests.length,before+1,'Only one missing derivative re-fetched');
    const restored=await engine.offlineProgress(items);
    assert.equal(restored.thumbnailsReady,2);
    assert.equal(restored.previewsReady,2);
    assert.equal(lab.photoCache.size,4);
  }finally{restoreGlobals();}
});

test('transient zero-photo catalog cannot erase saved offline copies or authorize cleanup after 72h',async()=>{
  const lab=newLab();lab.install();
  try{
    const engine=await import(engineUrl+'#empty');
    await engine.changeOfflineSettings({enabled:true});
    assert.equal((await engine.runOfflinePhotoSync(items,()=>{},new AbortController().signal)).completed,true);
    await engine.pruneOfflineFiles(items,()=>true);
    const savedCount=lab.photoCache.size;
    const oldSuccessfulSyncAt=(await engine.offlineSettings()).lastSyncedAt;
    assert.ok(oldSuccessfulSyncAt);
    lab.travel(72);
    const emptyResult=await engine.runOfflinePhotoSync([],()=>{},new AbortController().signal);
    assert.equal(emptyResult.completed,false,'Empty server catalog cannot be trusted as deletion proof');
    assert.equal(lab.photoCache.size,savedCount);
    assert.equal((await engine.offlineSettings()).lastSyncedAt,oldSuccessfulSyncAt,
      'A rejected empty catalog cannot reset the prior successful synchronization');
    const plan=engine.planOfflineReconciliation([],
      [...lab.dbStores.files.values()]);
    assert.equal(plan.hold,true);
    assert.equal(await engine.pruneOfflineFiles([],()=>true),false);
    const original=await engine.offlineProgress(items);
    assert.equal(original.thumbnailsReady,2);
    assert.equal(original.previewsReady,2);
    assert.ok(!lab.actions.some(a=>a[0].startsWith('delete')));
  }finally{restoreGlobals();}
});


test('offline preparation stops after the first 503 and retains the verified local library',async()=>{
  const lab=newLab();lab.install();
  try{
    const engine=await import(engineUrl+'#503-stop');
    await engine.changeOfflineSettings({enabled:true});
    await engine.saveOfflineCatalog(snapshot,'"hn-catalog-synthetic-retention"');
    assert.equal((await engine.runOfflinePhotoSync(items,()=>{},new AbortController().signal)).completed,true);
    await engine.pruneOfflineFiles(items,()=>true);
    const existing=[...lab.photoCache.keys()];
    const additions=[...items,photo('new-photo-C'),photo('new-photo-D')];
    await engine.saveOfflineCatalog({...snapshot,items:additions},'"hn-catalog-synthetic-next"');
    const calls=[],progress=[];
    setSyntheticGlobal('fetch',async(url,opts)=>{
      calls.push({url,opts});
      return new Response('unavailable',{status:503});
    });
    const result=await engine.runOfflinePhotoSync(additions,v=>progress.push(v),new AbortController().signal);
    assert.deepEqual(result,{completed:false,errors:1});
    assert.equal(calls.length,1,'Do not scan every missing derivative when cloud is unavailable');
    assert.deepEqual([...lab.photoCache.keys()],existing);
    assert.equal(lab.dbStores.files.size,4);
    assert.equal((await engine.loadOfflineCatalogVersion()).data.items.length,4);
    assert.equal(progress.at(-1).kind,'Nube no disponible; sincronización conservada');
    assert.ok(!lab.actions.some(x=>x[0].startsWith('delete')));
  }finally{restoreGlobals();}
});


test('received Drime sidecars survive restart without another request, never replace other identities or survive clear',async()=>{
  const lab=newLab();lab.install();
  try{
    const engine=await import(engineUrl+'#drime-retain');
    const bytes=new Uint8Array([255,216,11,22,33,255,217]);
    const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
    const blob=new Blob([bytes],{type:'image/jpeg'});
    const item={...photo('drime:fixture'),accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'remote-a',size:5000,drimeThumbnail:{remoteId:'2',remoteHash:'remote-b',size:bytes.length,sha256:sha}};
    const offer=(record=item,value=blob,epoch=0,current=()=>true)=>({item:record,blob:value,epoch,current});
    await engine.changeOfflineSettings({enabled:true});
    await engine.saveOfflineCatalog({...snapshot,items:[item]},'"hn-catalog-drime-fixture"');
    assert.equal(await engine.retainVerifiedDrimeThumbnails([offer({...item,remoteHash:'other'})]),0);
    assert.equal(await engine.retainVerifiedDrimeThumbnails([offer(item,new Blob([new Uint8Array([255,216,11,22,34,255,217])],{type:'image/jpeg'}))]),0);
    assert.equal(await engine.retainVerifiedDrimeThumbnails([offer(item,blob,0,()=>false)]),0);
    assert.equal(await engine.retainVerifiedDrimeThumbnails([offer()]),1);
    assert.equal(await engine.retainVerifiedDrimeThumbnails([offer()]),0);
    assert.equal(lab.requests.length,0);
    const fresh=await import(engineUrl+'#drime-retain-restart');
    assert.equal((await fresh.offlineProgress([item])).thumbnailsReady,1);
    assert.equal(lab.dbStores.files.size,1);
    assert.deepEqual(new Uint8Array(await [...lab.photoCache.values()][0].arrayBuffer()),bytes);
    await engine.clearOfflinePhotoCopies();
    assert.equal(lab.dbStores.files.size,0);
    assert.equal(await engine.retainVerifiedDrimeThumbnails([offer()]),0,'pre-clear work cannot resurrect a copy');
    await engine.changeOfflineSettings({enabled:false});
    assert.equal(await engine.retainVerifiedDrimeThumbnails([offer(item,blob,2)]),0);
    assert.equal(lab.requests.length,0);
  }finally{restoreGlobals();}
});


test('generated Drime display copies survive restart without claiming official preparation or making network requests',async()=>{
 const lab=newLab();lab.install();
 try{
  const engine=await import(engineUrl+'#grid-retain');
  const item={...photo('drime:grid'),key:'drime:grid',accountId:'drime:primary',storageProvider:'drime',remoteId:'123',remoteHash:'hash',size:100,mimeType:'image/jpeg'};
  const descriptor=engine.drimeGridReceipt(item),proof=JSON.stringify([descriptor.id,descriptor.version]);
  const blob=new Blob([new Uint8Array([255,216,1,2,255,217])],{type:'image/jpeg'});
  const offer=(record=item,value=blob,epoch=0,current=()=>true)=>({item:record,gridProof:proof,blob:value,epoch,current});
  await engine.changeOfflineSettings({enabled:true});await engine.saveOfflineCatalog({...snapshot,items:[item]},'"hn-catalog-grid"');
  assert.equal(await engine.retainVerifiedDrimeThumbnails([offer({...item,remoteHash:'other'})]),0);
  assert.equal(await engine.retainVerifiedDrimeThumbnails([offer(item,blob,0,()=>false)]),0);
  assert.equal(await engine.retainVerifiedDrimeThumbnails([offer()]),1);
  assert.equal(lab.dbStores.files.size,1);assert.equal(lab.dbStores.files.has(engine.idFor(item,'thumbnail')),false);
  assert.equal((await engine.offlineProgress([item])).thumbnailsReady,0);
  assert.equal((await engine.offlineProgress([item])).previewsReady,0);
  lab.travel(365*24);
  const asUrl=source=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64');
  const policy=asUrl(readFileSync(new URL('../src/features/offline/receipt-policy.ts',import.meta.url),'utf8'));
  const validation=asUrl(readFileSync(new URL('../src/features/offline/photo-source-validation.ts',import.meta.url),'utf8'));
  const cache=asUrl(readFileSync(new URL('../src/features/offline/cache.ts',import.meta.url),'utf8')
   .replace("'./engine'",JSON.stringify(engineUrl+'#grid-restart'))
   .replace("'./receipt-policy'",JSON.stringify(policy))
   .replace("'./photo-source-validation'",JSON.stringify(validation)));
  const fresh=await import(cache);
  assert.deepEqual(await (await fresh.readGeneratedDrimePreview(item,()=>true)).arrayBuffer(),await blob.arrayBuffer());
  assert.equal(await fresh.readGeneratedDrimePreview({...item,remoteHash:'other'},()=>true),null);
  assert.equal(await fresh.readGeneratedDrimePreview({...item,accountId:'other'},()=>true),null);
  assert.equal(await fresh.readGeneratedDrimePreview({...item,trashedAt:'now'},()=>true),null);
  assert.equal(await fresh.readGeneratedDrimePreview(item,()=>false),null);
  assert.equal(await fresh.readGeneratedDrimePreview({...item,mimeType:'video/mp4'},()=>true),null);
  const [url]=lab.photoCache.keys();const saved=lab.photoCache.get(url);
  lab.photoCache.set(url,new Response(new Uint8Array([255,216,1,3,255,217]),{headers:{'content-type':'image/jpeg'}}));
  assert.equal(await fresh.readGeneratedDrimePreview(item,()=>true),null);
  lab.photoCache.set(url,saved);
  assert.equal(engine.planOfflineReconciliation([],[...lab.dbStores.files.values()]).hold,true);
  assert.equal(engine.planOfflineReconciliation([{...item,remoteHash:'next'}],[...lab.dbStores.files.values()]).superseded.length,1);
  assert.deepEqual(engine.planOfflineReconciliation([item],[...lab.dbStores.files.values()],{deleted:[{...item,accountId:'other'}],savedItems:[item]}).confirmedDeleted,[]);
  assert.equal(engine.planOfflineReconciliation([item],[...lab.dbStores.files.values()],{deleted:[item],savedItems:[item]}).confirmedDeleted.length,1);
  await engine.clearOfflinePhotoCopies();assert.equal(lab.dbStores.files.size,0);assert.equal(await fresh.readGeneratedDrimePreview(item,()=>true),null);
  assert.equal(await engine.retainVerifiedDrimeThumbnails([offer()]),0);
  assert.equal(lab.requests.length,0);
 }finally{restoreGlobals();}
});

test('offline manifest callback only runs after committed opt-in snapshot, never before commit or with offline disabled',async()=>{
 const lab=newLab();lab.install();
 try{
  const engine=await import(engineUrl+'#manifest-commit');let callbacks=0;
  await engine.saveOfflineCatalog(snapshot,'"hn-catalog-disabled"',()=>callbacks++);assert.equal(callbacks,0);
  await engine.changeOfflineSettings({enabled:true});
  await engine.saveOfflineCatalog(snapshot,'"hn-catalog-committed"',()=>{callbacks++;assert.equal(lab.dbStores.meta.get('catalog').etag,'"hn-catalog-committed"');});
  assert.equal(callbacks,1);assert.equal(lab.requests.length,0);
 }finally{restoreGlobals();}
});


test('Google provider-versioned JPEG shares existing durable thumbnail store with no requests; identity, opt-in and revocation stay exact',async()=>{
 const lab=newLab();lab.install();
 try{
  const engine=await import(engineUrl+'#google-retain');
  const item={...photo('google-fixture'),remoteId:'remote-fixture',storageProvider:'google-drive',driveModifiedAt:'2026-11-04T00:00:00Z'};
  const proof=engine.googleThumbnailProof(item),blob=new Blob([new Uint8Array([255,216,1,2,255,217])],{type:'image/jpeg'});
  assert.ok(proof);assert.equal(engine.googleThumbnailProof({...item,trashedAt:'now'}),null);assert.equal(engine.googleThumbnailProof({...item,driveModifiedAt:undefined}),null);
  const offer=(record=item,googleProof=proof,value=blob,epoch=0)=>({item:record,googleProof,blob:value,epoch,current:()=>true});
  await engine.changeOfflineSettings({enabled:true});await engine.saveOfflineCatalog({...snapshot,items:[item]},'"hn-catalog-google-fixture"');
  assert.equal(await engine.retainVerifiedDrimeThumbnails([offer(item,'wrong')]),0);
  assert.equal(await engine.retainVerifiedDrimeThumbnails([offer({...item,accountId:'different'})]),0);
  assert.equal(await engine.retainVerifiedDrimeThumbnails([offer(item,proof,new Blob(['bad-jpeg'],{type:'image/jpeg'}))]),0);
  assert.equal(await engine.retainVerifiedDrimeThumbnails([offer()]),1);assert.equal(await engine.retainVerifiedDrimeThumbnails([offer()]),0);
  lab.travel(365*24);const fresh=await import(engineUrl+'#google-restart');assert.equal((await fresh.offlineProgress([item])).thumbnailsReady,1);assert.equal(lab.requests.length,0);
  await engine.clearOfflinePhotoCopies();assert.equal(await engine.retainVerifiedDrimeThumbnails([offer()]),0);assert.equal(lab.dbStores.files.size,0);
 }finally{restoreGlobals();}
});


test('GAL-N02 preserves 400 admitted photos across a busy tab, duplicate offers and one transient receipt write failure',async()=>{
  const lab=newLab();lab.install();
  try{
    const engine=await import(engineUrl+'#gal-n02-burst');
    const bytes=new Uint8Array([255,216,11,22,33,255,217]);
    const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
    const blob=new Blob([bytes],{type:'image/jpeg'});
    const records=Array.from({length:400},(_,i)=>({...photo('drime:burst-'+i),accountId:'drime:primary',storageProvider:'drime',remoteId:String(i+1),remoteHash:'remote-'+i,size:5000,drimeThumbnail:{remoteId:'999',remoteHash:'sidecar',size:bytes.length,sha256:sha}}));
    await engine.changeOfflineSettings({enabled:true});
    await engine.saveOfflineCatalog({...snapshot,items:records},'"hn-catalog-gal-n02"');
    let unlock;
    const gate=new Promise(resolve=>unlock=resolve);
    let requested=0;
    navigator.locks={request:async(name,operation)=>{
      assert.equal(typeof operation,'function','queued retention waits for a lock rather than probing and discarding');
      requested++;await gate;return operation({});
    }};
    const open=caches.open.bind(caches);
    let fault=true;
    caches.open=async name=>{
      const cache=await open(name),put=cache.put.bind(cache);
      cache.put=async(url,response)=>{
        if(fault&&String(url).includes('burst-4/')){fault=false;throw Error('transient write failure');}
        return put(url,response);
      };
      return cache;
    };
    for(const item of records){engine.offerVerifiedDrimeThumbnail(item,blob,()=>true);engine.offerVerifiedDrimeThumbnail(item,blob,()=>true);}
    await new Promise(resolve=>setTimeout(resolve,150));
    assert.equal(requested,1);assert.equal(lab.dbStores.files.size,0);
    unlock();
    const until=RealDate.now()+10000;
    while(lab.dbStores.files.size<400&&RealDate.now()<until)await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(lab.dbStores.files.size,400);
    assert.equal(lab.photoCache.size,400);assert.equal(fault,false);assert.equal(lab.requests.length,0);
    assert.equal(lab.actions.filter(a=>a[0]==='put').length,400);
  }finally{restoreGlobals();}
});

test('GAL-N02 revocation while queued behind a different tab never restores old bytes',async()=>{
  const lab=newLab();lab.install();
  try{
    const engine=await import(engineUrl+'#gal-n02-revocation');
    const bytes=new Uint8Array([255,216,11,22,33,255,217]);
    const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
    const item={...photo('drime:revoked'),accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'remote-a',size:5000,drimeThumbnail:{remoteId:'2',remoteHash:'remote-b',size:bytes.length,sha256:sha}};
    await engine.changeOfflineSettings({enabled:true});
    await engine.saveOfflineCatalog({...snapshot,items:[item]},'"hn-catalog-gal-revoked"');
    let unlock;
    let valid=true;
    const gate=new Promise(resolve=>unlock=resolve);
    navigator.locks={request:async(name,operation)=>{await gate;return operation({});}};
    engine.offerVerifiedDrimeThumbnail(item,new Blob([bytes],{type:'image/jpeg'}),()=>valid);
    await new Promise(resolve=>setTimeout(resolve,150));
    valid=false;unlock();
    await new Promise(resolve=>setTimeout(resolve,150));
    assert.equal(lab.dbStores.files.size,0);assert.equal(lab.requests.length,0);
  }finally{restoreGlobals();}
});

test('storage pressure pauses new saves and keeps prepared photos readable after reopening offline', async () => {
  const lab = newLab();
  lab.install();
  try {
    const engine = await import(engineUrl + '#before-pressure');
    await engine.changeOfflineSettings({enabled: true});
    await engine.saveOfflineCatalog(snapshot, '"before-pressure"');
    const sync = list => engine.runOfflinePhotoSync(list, () => {}, new AbortController().signal);
    assert.equal((await sync(items)).completed, true);
    const saved = new Map();
    for (const [url, response] of lab.photoCache) saved.set(url, await response.clone().text());
    assert.equal(saved.size, 4);
    const receipts = structuredClone([...lab.dbStores.files]);
    const expanded = [...items, photo('new-during-pressure')];
    await engine.saveOfflineCatalog({...snapshot, items: expanded}, '"during-pressure"');
    navigator.storage = {estimate: async () => ({usage: 1024 ** 3, quota: 1024 ** 3})};
    const result = await sync(expanded);
    assert.equal(result.outOfSpace, true);
    assert.equal(result.completed, false);
    assert.deepEqual([...lab.dbStores.files], receipts);
    assert.equal(lab.photoCache.size, saved.size);

    navigator.onLine = false;
    setSyntheticGlobal('fetch', () => assert.fail('offline reads must stay local'));
    const reopened = await import(engineUrl + '#after-pressure');
    const progress = await reopened.offlineProgress(expanded);
    assert.equal(progress.thumbnailsReady, 2);
    assert.equal(progress.previewsReady, 2);
    const cache = await caches.open('hn-cloud-private-photos-v1');
    for (const [url, bytes] of saved) assert.equal(await (await cache.match(url)).text(), bytes);
  } finally {
    restoreGlobals();
  }
});

test('full WebView quota does not prevent Android from admitting a verified new photo', async () => {
  const lab = newLab(); lab.install();
  const oldBridge = Object.getOwnPropertyDescriptor(globalThis, 'HavanaNativeUploads');
  const oldSaves = Object.getOwnPropertyDescriptor(globalThis, '__nativePhotoSaves');
  const oldBodies = Object.getOwnPropertyDescriptor(globalThis, '__nativePhotoBodies');
  try {
    const saved = [];
    setSyntheticGlobal('__nativePhotoSaves', saved);
    setSyntheticGlobal('__nativePhotoBodies', new Map());
    setSyntheticGlobal('HavanaNativeUploads', {supportsConfirmedPhotoWrites: () => true});
    window.HavanaNativePhotos = {};
    const code = strippedOfflineEngineForLab(`
      export async function saveNativePhotoCatalog() { return true; }
      export async function alignNativePhotoQuota() { return; }
      export async function loadNativePhotoInventory() {
        return new Map([...globalThis.__nativePhotoBodies].map(([id,body]) => {
          const [key,kind] = id.split(':');
          return [JSON.stringify(['test-account',key,'2026-11-04T00:00:00Z',kind]),body.size];
        }));
      }
      export async function saveNewNativePhoto(item, kind, blob) {
        globalThis.__nativePhotoSaves.push([item.key, kind, blob.size]);
        globalThis.__nativePhotoBodies.set(item.key + ':' + kind, blob);
        return true;
      }
      export async function readConfirmedNativePhoto(item, kind) {
        const body = globalThis.__nativePhotoBodies.get(item.key + ':' + kind);
        return body && new Response(body, {headers:{'content-type':body.type}});
      }
    `);
    const engine = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
    await engine.changeOfflineSettings({enabled:true});
    await engine.saveOfflineCatalog(snapshot, '"hn-catalog-native-quota"');
    navigator.storage = {estimate: async () => ({usage:1024 ** 3, quota:1024 ** 3})};
    const result = await engine.runOfflinePhotoSync([items[0]], () => {}, new AbortController().signal);
    assert.equal(result.completed, true);
    assert.equal(saved.length, 2);
    assert.deepEqual(saved[0].slice(0, 2), [items[0].key, 'thumbnail']);
    assert.equal(lab.photoCache.size, 0);
    assert.equal(lab.dbStores.files.size, 0);
    const progress = await engine.offlineProgress([items[0]]);
    assert.equal(progress.thumbnailsReady, 1);
    assert.equal(progress.previewsReady, 1);
    assert.equal(progress.storedBytes, saved.reduce((sum,row)=>sum+row[2],0));
    const newer = await engine.offlineProgress([{...items[0],uploadedAt:'2026-11-05T00:00:00Z'}]);
    assert.equal(newer.thumbnailsReady, 0);
    assert.equal(newer.previewsReady, 0);
    const requests = lab.requests.length;
    const retry = await engine.runOfflinePhotoSync([items[0]], () => {}, new AbortController().signal);
    assert.equal(retry.completed, true);
    assert.equal(saved.length, 2);
    assert.equal(lab.requests.length, requests, 'confirmed native body must avoid a second cloud fetch');
  } finally {
    restoreGlobals();
    if (oldBridge) Object.defineProperty(globalThis,'HavanaNativeUploads',oldBridge);
    else delete globalThis.HavanaNativeUploads;
    if (oldSaves) Object.defineProperty(globalThis,'__nativePhotoSaves',oldSaves);
    else delete globalThis.__nativePhotoSaves;
    if (oldBodies) Object.defineProperty(globalThis,'__nativePhotoBodies',oldBodies);
    else delete globalThis.__nativePhotoBodies;
  }
});

test('web thumbnail retention and orphan repair never enumerate Android inventory',async()=>{
  const lab=newLab();lab.install();
  try{
    window.HavanaNativePhotos={};
    const code=strippedOfflineEngineForLab(`
      export async function saveNativePhotoCatalog(){return true;}
      export async function loadNativePhotoInventory(){throw Error('unexpected native file scan');}
    `);
    const engine=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
    const bytes=new Uint8Array([255,216,11,22,33,255,217]);
    const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
    const blob=new Blob([bytes],{type:'image/jpeg'});
    const item={...photo('drime:web-only'),accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'remote-a',size:5000,drimeThumbnail:{remoteId:'2',remoteHash:'remote-b',size:bytes.length,sha256:sha}};
    await engine.changeOfflineSettings({enabled:true});
    await engine.saveOfflineCatalog({...snapshot,items:[item]},'"hn-catalog-web-only"');
    assert.equal(await engine.retainVerifiedDrimeThumbnails([{item,blob,epoch:0,current:()=>true}]),1);
    lab.dbStores.files.clear();
    assert.equal(await engine.recoverMissingOfflinePhotoReceipts(()=>true),1);
    assert.equal(lab.dbStores.files.size,1);
    assert.equal(lab.requests.length,0);
    await assert.rejects(engine.readOfflineCopyInventory(),/unexpected native file scan/);
  }finally{restoreGlobals();}
});

test('native sync migrates verified browser bodies without network and never treats a browser-only copy as ready', async()=>{
  const lab=newLab(); lab.install();
  const originalBridge=Object.getOwnPropertyDescriptor(globalThis,'HavanaNativeUploads');
  const originalBodies=Object.getOwnPropertyDescriptor(globalThis,'__nativeMigrationBodies');
  try{
    const browser=await import(engineUrl+'#pre-native-migration');
    await browser.changeOfflineSettings({enabled:true});
    await browser.saveOfflineCatalog(snapshot,'"hn-catalog-before-native"');
    assert.equal((await browser.runOfflinePhotoSync([items[0]],()=>{},new AbortController().signal)).completed,true);
    assert.equal(lab.photoCache.size,2);
    const originalRequests=lab.requests.length;
    const bodies=new Map();
    setSyntheticGlobal('__nativeMigrationBodies',bodies);
    setSyntheticGlobal('HavanaNativeUploads',{supportsConfirmedPhotoWrites:()=>true});
    window.HavanaNativePhotos={};
    const code=strippedOfflineEngineForLab(`
      const key=(item,kind)=>JSON.stringify([item.accountId,item.key,item.driveModifiedAt||item.uploadedAt,kind]);
      export async function alignNativePhotoQuota(){}
      export async function loadNativePhotoInventory(){return new Map([...globalThis.__nativeMigrationBodies].map(([key,body])=>[key,body.size]));}
      export async function readConfirmedNativePhoto(item,kind){
        const body=globalThis.__nativeMigrationBodies.get(key(item,kind));
        return body&&new Response(body,{headers:{'content-type':body.type}});
      }
      export async function saveNewNativePhoto(item,kind,blob,signal){
        if(signal.aborted)return false;globalThis.__nativeMigrationBodies.set(key(item,kind),blob);return true;
      }
    `);
    const engine=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
    let progress=await engine.offlineProgress([items[0]]);
    assert.equal(progress.thumbnailsReady,0);
    assert.equal(progress.previewsReady,0);
    assert.equal((await engine.runOfflinePhotoSync([items[0]],()=>{},new AbortController().signal)).completed,true);
    assert.equal(bodies.size,2);
    assert.equal(lab.requests.length,originalRequests,'migration must reuse the verified local bodies');
    progress=await engine.offlineProgress([items[0]]);
    assert.equal(progress.thumbnailsReady,1);
    assert.equal(progress.previewsReady,1);
    // New native files neither need nor create Cache Storage copies.
    assert.equal((await engine.runOfflinePhotoSync([items[1]],()=>{},new AbortController().signal)).completed,true);
    assert.equal(bodies.size,4);assert.equal(lab.photoCache.size,2);
    const added=photo('native-only-without-web-cache');
    caches.open=async()=>{throw new DOMException('Browser storage unavailable','QuotaExceededError');};
    const done=await engine.runOfflinePhotoSync([added],()=>{},new AbortController().signal);
    assert.equal(done.completed,true);assert.equal(bodies.size,6);
    progress=await engine.offlineProgress([added]);
    assert.equal(progress.thumbnailsReady,1);assert.equal(progress.previewsReady,1);
    // Drime small-preview fallback must reuse the native thumbnail, not
    // re-download it when the browser cache is unavailable.
    const jpeg=Uint8Array.of(255,216,1,2,255,217);
    const sha=Buffer.from(await crypto.subtle.digest('SHA-256',jpeg)).toString('hex');
    let downloads=0;
    setSyntheticGlobal('fetch',async()=>{downloads++;return new Response(jpeg,{headers:{'content-type':'image/jpeg','content-length':String(jpeg.length)}});});
    const drime={...photo('drime:native-sidecar'),accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'hash',size:5000,drimeThumbnail:{remoteId:'2',remoteHash:'thumb-hash',size:jpeg.length,sha256:sha}};
    const sidecar=await engine.runOfflinePhotoSync([drime],()=>{},new AbortController().signal,undefined,
      ()=>({url:'/fixture-sidecar',expected:{size:jpeg.length,sha256:sha}}));
    assert.equal(sidecar.completed,true);assert.equal(downloads,1);

  }finally{
    restoreGlobals();
    if(originalBridge)Object.defineProperty(globalThis,'HavanaNativeUploads',originalBridge);else delete globalThis.HavanaNativeUploads;
    if(originalBodies)Object.defineProperty(globalThis,'__nativeMigrationBodies',originalBodies);else delete globalThis.__nativeMigrationBodies;
  }
});

test('GAL-B confirmed native thumbnails and video posters survive loss of WebView cache for both providers',async()=>{
 const lab=newLab();lab.install();
 const oldBridge=Object.getOwnPropertyDescriptor(globalThis,'HavanaNativeUploads');
 const oldBodies=Object.getOwnPropertyDescriptor(globalThis,'__galleryNativeBodies');
 try{
  const bodies=new Map();setSyntheticGlobal('__galleryNativeBodies',bodies);
  setSyntheticGlobal('HavanaNativeUploads',{supportsConfirmedPhotoWrites:()=>true});window.HavanaNativePhotos={};
  const code=strippedOfflineEngineForLab(`
   export async function saveNativePhotoCatalog(){return true;}
   export async function alignNativePhotoQuota(){}
   export async function loadNativePhotoInventory(){return new Map([...globalThis.__galleryNativeBodies].map(([key,blob])=>[key,blob.size]));}
   export async function saveNewNativePhoto(item,kind,blob){
     globalThis.__galleryNativeBodies.set(JSON.stringify([item.accountId,item.key,item.driveModifiedAt||item.uploadedAt||'1',kind]),blob);return true;
   }
  `);
  const engine=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  const bytes=new Uint8Array([255,216,11,22,33,255,217]),blob=new Blob([bytes],{type:'image/jpeg'});
  const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
  const google={...photo('google-gallery'),remoteId:'g1',storageProvider:'google-drive',driveModifiedAt:'2026-11-04T00:00:00Z'};
  const drime={...photo('drime:gallery'),accountId:'drime:primary',storageProvider:'drime',remoteId:'1',remoteHash:'remote-a',size:5000,drimeThumbnail:{remoteId:'2',remoteHash:'remote-b',size:bytes.length,sha256:sha}};
  const records=[google,drime,{...google,key:'google-video',remoteId:'g2',mimeType:'video/mp4'},{...drime,key:'drime:video',remoteId:'3',mimeType:'video/mp4'}];
  await engine.changeOfflineSettings({enabled:true});
  await engine.saveOfflineCatalog({...snapshot,items:records},'"hn-catalog-gallery-native"');
  navigator.storage={estimate:async()=>({usage:1024**3,quota:1024**3})};
  const candidates=records.map(item=>({item,blob,epoch:0,current:()=>true,...(item.storageProvider==='google-drive'?{googleProof:engine.googleThumbnailProof(item)}:{})}));
  assert.equal(await engine.retainVerifiedDrimeThumbnails(candidates),4);
  assert.equal(await engine.retainVerifiedDrimeThumbnails(candidates),0);
  assert.equal(bodies.size,4);
  const gridProof=engine.gridRetentionIdentity(drime);
  assert.equal(await engine.retainVerifiedDrimeThumbnails([{item:drime,blob,epoch:0,current:()=>true,gridProof}]),1);
  assert.equal(await engine.retainVerifiedDrimeThumbnails([{item:drime,blob,epoch:0,current:()=>true,gridProof}]),0);
  assert.equal(bodies.size,5);
  const derived=await engine.nativeGridThumbnailRecord(drime);
  assert.match(derived.key,/^grid-preview:[a-f0-9]{64}$/);
  assert.ok(bodies.has(JSON.stringify([drime.accountId,derived.key,'grid-v1','thumbnail'])));
  assert.notEqual(derived.key,drime.key);
  assert.ok([...bodies.keys()].every(key=>JSON.parse(key)[3]==='thumbnail'));
  assert.equal(lab.photoCache.size,0);assert.equal(lab.dbStores.files.size,0);assert.equal(lab.requests.length,0);
  lab.photoCache.clear();lab.dbStores.files.clear();
  assert.equal((await engine.readOfflineCopyInventory()).native.size,5);
  assert.equal((await engine.offlineProgress(records)).thumbnailsReady,2,'video posters do not inflate photo progress');
 }finally{
  restoreGlobals();
  if(oldBridge)Object.defineProperty(globalThis,'HavanaNativeUploads',oldBridge);else delete globalThis.HavanaNativeUploads;
  if(oldBodies)Object.defineProperty(globalThis,'__galleryNativeBodies',oldBodies);else delete globalThis.__galleryNativeBodies;
 }
});

test('SO-A02 an unavailable Android inventory is not an empty library or a reason to fetch copies again',async()=>{
  const lab=newLab();lab.install();
  const oldBridge=Object.getOwnPropertyDescriptor(globalThis,'HavanaNativeUploads');
  const oldState=Object.getOwnPropertyDescriptor(globalThis,'__offlineInventoryState');
  try{
    const photos=Array.from({length:432},(_,i)=>photo('native-'+i));
    const bodies=new Map(photos.map(item=>[JSON.stringify([item.accountId,item.key,item.uploadedAt,'thumbnail']),18000]));
    setSyntheticGlobal('HavanaNativeUploads',{supportsConfirmedPhotoWrites:()=>true});
    setSyntheticGlobal('__offlineInventoryState',{available:false,bodies});window.HavanaNativePhotos={};
    const code=strippedOfflineEngineForLab(`
      export async function loadNativePhotoInventory(){const state=globalThis.__offlineInventoryState;return state.available?new Map(state.bodies):null;}
      export async function alignNativePhotoQuota(){}
      export async function saveNativePhotoCatalog(){globalThis.__offlineInventoryState.available=true;return true;}
    `);
    const engine=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
    await engine.changeOfflineSettings({enabled:true});
    const requests=lab.requests.length;
    await assert.rejects(engine.offlineProgress(photos),/native_inventory_unconfirmed/);
    await assert.rejects(engine.runOfflinePhotoSync(photos,()=>{},new AbortController().signal),/native_inventory_unconfirmed/);
    assert.equal(lab.requests.length,requests);
    assert.equal(bodies.size,432);
    await engine.saveOfflineCatalog({...snapshot,items:photos},'"hn-catalog-reconfirmed"');
    const restored=await engine.offlineProgress(photos);
    assert.equal(restored.thumbnailsReady,432);
    assert.equal(restored.storedBytes,432*18000);
    assert.equal(lab.requests.length,requests);
    bodies.clear();
    const empty=await engine.offlineProgress(photos);
    assert.equal(empty.thumbnailsReady,0,'an actually verified empty inventory may report zero');
  }finally{
    restoreGlobals();
    if(oldBridge)Object.defineProperty(globalThis,'HavanaNativeUploads',oldBridge);else delete globalThis.HavanaNativeUploads;
    if(oldState)Object.defineProperty(globalThis,'__offlineInventoryState',oldState);else delete globalThis.__offlineInventoryState;
  }
});
