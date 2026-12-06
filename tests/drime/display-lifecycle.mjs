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
 const w=readFileSync('worker/index.ts','utf8');const owner=w.slice(w.indexOf('  async deleteDrimeMedia('),w.indexOf('  async finishDrimeDisplayPreview('));
 assert.ok(owner.indexOf('await tx.put(DRIME_DELETE_PREFIX+key,intent)')<owner.indexOf('await service.deleteDisplayEntry'));
 assert.ok(owner.indexOf('displayDone:true')<owner.indexOf('firstThumbnail?await service.deleteCatalogEntry(thumb)'));
 assert.ok(owner.indexOf('firstThumbnail?await service.deleteCatalogEntry(thumb)')<owner.indexOf('firstOriginal?await service.deleteCatalogEntry(claim.intent.identity)'));
 assert.match(owner,/claim.first&&service.deleteDisplayEntry\?await service.deleteDisplayEntry\(claim.intent.identity,preview\):await service.confirmCatalogAbsence\(preview\)/);
 assert.match(owner,/await tx.delete\(DISPLAY_JOURNAL_PREFIX\+key\)/);
});

test('HD upload pilot is bounded and follows confirmed original only, with no automatic retries',()=>{
 const w=readFileSync('worker/index.ts','utf8');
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
