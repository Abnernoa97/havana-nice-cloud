import { readWorkerImplementation } from '../helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DrimeTransport} from '../../integrations/drime/transport.mjs';
import {m,item,intent,remote,claim,saved,port,store,keys,buffer,run,mutation} from './display-fixture.mjs';

test('durable owner reserves and attaches only once across simultaneous clients',async()=>{
 const db=store(),{calls,service}=mutation();
 const r=await Promise.all([run(db,service),run(db,service)]);
 assert.ok(r.some(x=>x.status==='attached'));assert.equal(calls.writes,1);
 assert.equal(db.data.get('journal').stage,'attached');assert.equal(db.data.get('reserved'),1000000);
 assert.equal((await run(db,service)).status,'already');assert.equal(calls.writes,1);
 const {drimeDisplayPreview,...original}=db.data.get('media');assert.deepEqual(original,item);
});
test('lost write receipt is never retried; original remains catalogued',async()=>{
 const db=store();let writes=0;const {service}=mutation({storeSmall:async()=>{writes++;throw Error('lost receipt');}});
 assert.equal((await run(db,service)).status,'pending');
 assert.equal((await run(db,service)).status,'pending');assert.equal(writes,1);
 assert.equal(db.data.get('journal').stage,'creating');assert.deepEqual(db.data.get('media'),item);
 assert.equal(db.data.get('reserved'),1000000+intent.size);
});
test('known receipt survives verification failure and resumes read-only',async()=>{
 const db=store();let verify=0;const {calls,service}=mutation({verifyDisplayReceipt:async()=>({verified:++verify>1})});
 assert.equal((await run(db,service)).status,'pending');assert.equal(db.data.get('journal').stage,'saved');
 assert.equal((await run(db,service)).status,'attached');assert.equal(calls.writes,1);
});
test('trash race preserves exact receipt but prevents attach; restoration resumes without new upload',async()=>{
 const db=store();let writes=0;
 const {service}=mutation({storeSmall:async()=>{writes++;await db.transaction(async tx=>tx.put('media',{...item,trashedAt:'today'}));return remote;}});
 assert.equal((await run(db,service)).status,'pending');assert.equal(db.data.get('journal').stage,'saved');
 assert.equal(db.data.get('media').drimeDisplayPreview,undefined);
 await db.transaction(async tx=>tx.put('media',item));
 assert.equal((await run(db,service)).status,'attached');assert.equal(writes,1);
});
test('wrong source digest, insufficient space and permanent deletion intent cannot claim',async()=>{
 const db=store(),{calls,service}=mutation();
 assert.equal((await m.finishDisplay(db,keys,'c'.repeat(64),buffer(),service)).status,'rejected');
 assert.equal((await run(db,{...service,getQuota:async()=>({connected:true,availableBytes:1000000})})).status,'pending');
 db.data.set('deletion',true);assert.equal((await run(db,service)).status,'rejected');assert.equal(calls.writes,0);
});
test('private receipt transport checks exact names and digest without fetching original',async()=>{
 const p=port(),transport=new DrimeTransport('synthetic',()=>{throw Error('unexpected network');});
 transport.verifyCatalogEntry=p.verifyCatalogEntry;transport.download=p.download;
 assert.deepEqual(await transport.verifyDisplayReceipt(item,remote,intent.sha256),{verified:true});
 assert.deepEqual(p.calls,['1','3','preview-bytes']);
 await assert.rejects(()=>transport.verifyDisplayReceipt(item,{...remote,remoteId:'1'},intent.sha256));
 const bad=port({privateEntry:false});transport.verifyCatalogEntry=bad.verifyCatalogEntry;
 await assert.rejects(()=>transport.verifyDisplayReceipt(item,remote,intent.sha256));
});

test('HD deletion plan rejects unknown receipt and only releases uncommitted reservation',async()=>{
 const trash={...item,trashedAt:'now'};
 assert.equal(m.planDisplayDeletion(trash,claim()),null);
 assert.equal(m.planDisplayDeletion(item,saved()),null);
 const known=m.planDisplayDeletion(trash,saved());assert.equal(known.identity.remoteId,'3');assert.equal(known.releaseBytes,intent.size);
 const verified=await m.verifyDisplay(saved(),item,port());
 const attached=m.attachDisplay(verified,item,1000000+intent.size);
 const plan=m.planDisplayDeletion({...attached.record,trashedAt:'now'},attached.journal);
 assert.equal(plan.releaseBytes,0);assert.deepEqual(plan.identity,attached.record.drimeDisplayPreview);
 assert.equal(m.planDisplayDeletion({...attached.record,trashedAt:'now',drimeDisplayPreview:{...plan.identity,remoteId:'2'}},attached.journal),null);
 assert.equal(m.planDisplayDeletion({...trash,remoteHash:'changed'},saved()),null);
});
test('HD delete transport checks private exact parent and name before mutating only preview',async()=>{
 const transport=new DrimeTransport('synthetic',()=>{throw Error('unexpected network');});
 const p=port();transport.verifyCatalogEntry=p.verifyCatalogEntry;const mutations=[];
 transport.deleteVerifiedEntry=async x=>{mutations.push(x.remoteId);return {deleted:true};};
 assert.deepEqual(await transport.deleteDisplayEntry(item,remote),{deleted:true});assert.deepEqual(mutations,['3']);
 await assert.rejects(()=>transport.deleteDisplayEntry(item,{...remote,remoteId:'1'}));
 transport.verifyCatalogEntry=port({name:'wrong.jpg'}).verifyCatalogEntry;
 await assert.rejects(()=>transport.deleteDisplayEntry(item,remote));assert.deepEqual(mutations,['3']);
});
test('canonical deletion orders durable HD before thumbnail and original, preserves legacy branch',()=>{
 const w=readWorkerImplementation();const owner=w.slice(w.indexOf('  async deleteDrimeMedia('),w.indexOf('  async finishDrimeDisplayPreview('));
 assert.ok(owner.indexOf('await tx.put(DRIME_DELETE_PREFIX+key,intent)')<owner.indexOf('await service.deleteDisplayEntry'));
 assert.ok(owner.indexOf('displayDone:true')<owner.indexOf('firstThumbnail?await service.deleteCatalogEntry(thumb)'));
 assert.ok(owner.indexOf('firstThumbnail?await service.deleteCatalogEntry(thumb)')<owner.indexOf('firstOriginal?await service.deleteCatalogEntry(claim.intent.identity)'));
 assert.match(owner,/claim.first&&service.deleteDisplayEntry\?await service.deleteDisplayEntry\(claim.intent.identity,preview\):await service.confirmCatalogAbsence\(preview\)/);
 assert.match(owner,/await tx.delete\(DISPLAY_JOURNAL_PREFIX\+key\)/);
});

test('HD upload pilot is bounded and follows confirmed original only, with no automatic retries',()=>{
 const w=readWorkerImplementation();
 const route=w.slice(w.indexOf("if(path==='/api/drime/upload/display')"),w.indexOf("if(path==='/api/drime/upload/part')"));
 assert.match(route,/DRIME_DISPLAY_PREVIEW_ENABLED!=='1'/);
 assert.match(route,/expected>1024\*1024/);
 assert.match(route,/journal\?\.stage!=='catalogued'/);
 assert.match(route,/journal\.item\.sha256Checksum!==sha/);
 assert.match(route,/offset\+value.length>expected/);
 assert.ok(route.indexOf('offset!==expected')<route.indexOf('store.finishDrimeDisplayPreview('));
 const upload=readFileSync('src/features/drime/upload.ts','utf8');
 assert.ok(upload.indexOf("j.item.sha256Checksum!==sha256")<upload.indexOf("void import('./display-upload')"));
 assert.ok(upload.indexOf('release();onProgress(file.size)')<upload.indexOf("void import('./display-upload')"));
 const pilot=readFileSync('src/features/drime/display-upload.ts','utf8');
 assert.match(pilot,/if\(active\|\|/);assert.match(pilot,/finally\{active=false;\}/);
 assert.equal((pilot.match(/await fetch\(/g)||[]).length,1);
 assert.doesNotMatch(pilot,/localStorage|indexedDB|setInterval|\/content/);
});


test('HD create, resume and recovery share one read-only durable snapshot contract',()=>{
 const code=readFileSync('integrations/drime/display-preview.ts','utf8');
 const snapshot=code.slice(code.indexOf('function readDisplayState('),code.indexOf('export type DisplayRecoveryPort='));
 assert.match(snapshot,/storage.transaction\(async tx=>/);
 for(const key of ['media','journal','deletion'])assert.equal((snapshot.match(new RegExp('keys\\.'+key,'g'))||[]).length,1);
 assert.doesNotMatch(snapshot,/tx\.put|tx\.delete|service\./);
 assert.equal((code.match(/await readDisplayState\(storage,keys\)/g)||[]).length,3);
});

test('HD pilot protects originals and durable bounded allowance across devices and uncertain writes',async()=>{
 const budget={key:'pilot-budget',maxBytes:intent.size,minFreeBytes:2000000};
 const db=store(),{calls,service}=mutation();
 const execute=(k=keys,svc=service)=>m.finishDisplay(db,k,item.sha256Checksum,buffer(),svc,budget);
 assert.equal((await execute(keys,{...service,getQuota:async()=>({connected:true,availableBytes:3000000+intent.size-1})})).status,'pending');
 assert.equal(calls.writes,0);assert.equal(db.data.has('pilot-budget'),false);assert.equal(db.data.has('journal'),false);
 const second={...item,key:'drime:2',remoteId:'4',remoteHash:'original2'};
 const keys2={...keys,media:'media2',journal:'journal2',deletion:'deletion2'};
 db.data.set(keys2.media,second);
 const shared={...service,getQuota:async()=>({connected:true,availableBytes:4000000}),
 storeSmall:async(file)=>{calls.writes++;return {...remote,name:file.name};}};
 const results=await Promise.all([execute(keys,shared),execute(keys2,shared)]);
 assert.equal(results.filter(x=>x.status==='attached').length,1);assert.equal(calls.writes,1);
 assert.equal(db.data.get('pilot-budget'),intent.size);assert.equal(db.data.get('reserved'),1000000);
 assert.equal((await execute(keys,shared)).status,db.data.get('media').drimeDisplayPreview?'already':'pending');
 assert.equal(calls.writes,1);
 const lost=store();let writes=0;
 const lostSvc={...service,getQuota:async()=>({connected:true,availableBytes:4000000}),storeSmall:async()=>{writes++;throw Error('ambiguous');}};
 assert.equal((await m.finishDisplay(lost,keys,item.sha256Checksum,buffer(),lostSvc,budget)).status,'pending');
 assert.equal(lost.data.get('pilot-budget'),intent.size);assert.equal(lost.data.get('journal').stage,'creating');
 await m.finishDisplay(lost,keys,item.sha256Checksum,buffer(),lostSvc,budget);
 assert.equal(writes,1);assert.equal(lost.data.get('pilot-budget'),intent.size);
 const corrupt=store();corrupt.data.set('pilot-budget',NaN);
 assert.equal((await m.finishDisplay(corrupt,keys,item.sha256Checksum,buffer(),shared,budget)).status,'pending');
 assert.equal(calls.writes,1);
 assert.equal(m.DRIME_DISPLAY_PILOT.maxBytes,64*1024*1024);
 assert.equal(m.DRIME_DISPLAY_PILOT.minFreeBytes,2*1024*1024*1024);
 const worker=readWorkerImplementation();
 assert.match(worker,/service as DisplayMutationPort,DRIME_DISPLAY_PILOT/);
});


test('CAT02C2C2 HD attachment commits history with exact key, replay has no new revision',async()=>{
 const {writeTrackedCatalogRevision,CATALOG_HISTORY_KEY,emptyHistory,collectHistory}=await import('./display-fixture.mjs');
 const db=store(),{service}=mutation();db.data.set(CATALOG_HISTORY_KEY,emptyHistory('v1'));
 const k={...keys,writeRevision:(tx,from,to,key)=>writeTrackedCatalogRevision(tx,keys.revision,from,to,{media:[key],accounts:[]})};
 assert.equal((await m.finishDisplay(db,k,item.sha256Checksum,buffer(),service)).status,'attached');
 const rev=db.data.get('revision'),h=db.data.get(CATALOG_HISTORY_KEY);
 assert.deepEqual(collectHistory(h,'v1',rev),{media:[item.key],accounts:[]});
 assert.equal((await m.finishDisplay(db,k,item.sha256Checksum,buffer(),service)).status,'already');assert.equal(db.data.get('revision'),rev);assert.deepEqual(db.data.get(CATALOG_HISTORY_KEY),h);
 const plain=store();assert.equal((await run(plain,mutation().service)).status,'attached');assert.equal(plain.data.has(CATALOG_HISTORY_KEY),false);
});
