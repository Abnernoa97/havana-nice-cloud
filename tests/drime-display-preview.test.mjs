import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {DrimeTransport} from '../integrations/drime/transport.mjs';
const m=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('integrations/drime/display-preview.ts','utf8'),{mode:'strip'})).toString('base64'));
const bytes=Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAkGBwgHBgkIBwgKCgkLDRYPDQwMDRsUFRAWIB0iIiAdHx8kKDQsJCYxJx8fLT0tMTU3Ojo6Iys/RD84QzQ5Ojf/2wBDAQoKCg0MDRoPDxo3JR8lNzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzf/wAARCAAIAAwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDWooorsOE//9k=','base64'));
const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'original',size:1000000,mimeType:'image/jpeg',sha256Checksum:'a'.repeat(64),uploadedAt:'v1',drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:100,sha256:'b'.repeat(64)}};
const intent=await m.displayIntent(bytes);assert.ok(intent);const remote={remoteId:'3',remoteHash:'preview',size:bytes.length,name:'HAVANA-DRIME-PREVIEW-1.jpg',mimeType:'image/jpeg'};
const claim=()=>m.claimDisplay(item,intent,undefined,2000000,1000000);
const saved=()=>m.recordDisplayReceipt(claim(),item,remote);
function port({privateEntry=true,body=bytes,name=remote.name}={}){
 const calls=[];const transport=new DrimeTransport('synthetic',()=>{throw Error('no network');});
 return {calls,verifyCatalogEntry:async x=>{calls.push(x.remoteId);return {public:!privateEntry,type:'image',mime:'image/jpeg',name:x.remoteId==='3'?name:'original.jpg'};},download:async hash=>{assert.equal(hash,'preview');calls.push('preview-bytes');return new Response(body,{headers:{'content-type':'image/jpeg','content-length':String(body.length)}});},readBoundedThumbnailResponse:transport.readBoundedThumbnailResponse.bind(transport)};
}
test('display JPEG contract checks actual dimensions, rejects malformed or oversized bytes',async()=>{
 assert.deepEqual(m.displayJpegDimensions(bytes),{width:12,height:8});
 assert.equal(await m.displayIntent(new Uint8Array(1024*1024+1)),null);
 assert.equal(await m.displayIntent(Uint8Array.of(255,216,255,217)),null);
 assert.equal(m.claimDisplay(item,{...intent,width:1601},undefined,2000000,0),null);
});
test('only a live confirmed Drime original can claim separate capacity once',()=>{
 assert.ok(claim());assert.equal(m.claimDisplay(item,intent,claim(),2000000,0),null);
 assert.equal(m.claimDisplay(item,intent,undefined,1000000+intent.size-1,1000000),null);
 for(const patch of [{storageProvider:'google-drive'},{accountId:'wrong'},{trashedAt:'now'},{driveTrashed:true},{sha256Checksum:null},{mimeType:'video/mp4'}])assert.equal(m.claimDisplay({...item,...patch},intent,undefined,2000000,0),null);
 for(const patch of [{remoteId:'1'},{remoteHash:'thumb'},{remoteId:'2'},{name:'other.jpg'},{size:bytes.length+1}])assert.equal(m.recordDisplayReceipt(claim(),item,{...remote,...patch}),null);
 assert.equal(m.recordDisplayReceipt(claim(),{...item,uploadedAt:'changed'},remote),null);
});
test('receipt verification uses private parent and derivative, exact bytes and actual dimensions',async()=>{
 const p=port();const v=await m.verifyDisplay(saved(),item,p);assert.equal(v.stage,'verified');assert.deepEqual(p.calls,['1','3','preview-bytes']);
 assert.equal(await m.verifyDisplay(saved(),item,port({privateEntry:false})),null);
 assert.equal(await m.verifyDisplay(saved(),item,port({name:'wrong.jpg'})),null);
 const corrupt=bytes.slice();corrupt[corrupt.length-3]^=1;assert.equal(await m.verifyDisplay(saved(),item,port({body:corrupt})),null);
 assert.equal(await m.verifyDisplay({...saved(),intent:{...intent,width:13}},item,port()),null);
 assert.equal(await m.verifyDisplay(saved(),{...item,trashedAt:'today'},port()),null);
});
test('verified attach is atomic projection, never overwrites or alters original; deletion identity independent',async()=>{
 const v=await m.verifyDisplay(saved(),item,port());
 const a=m.attachDisplay(v,item,1000000+intent.size);assert.equal(a.reserved,1000000);assert.equal(a.journal.stage,'attached');const {drimeDisplayPreview,...original}=a.record;assert.deepEqual(original,item);assert.deepEqual(m.displayDeletionIdentity(a.record),drimeDisplayPreview);
 assert.equal(m.attachDisplay(saved(),item,2000000),null);assert.equal(m.attachDisplay(v,item,intent.size-1),null);assert.equal(m.attachDisplay(v,a.record,2000000),null);assert.equal(m.attachDisplay(v,{...item,remoteHash:'changed'},2000000),null);
 assert.equal(m.displayDeletionIdentity({...a.record,drimeDisplayPreview:{...drimeDisplayPreview,remoteId:'2'}}),null);
 assert.equal(m.claimDisplay(item,intent,claim(),2000000,0),null,'ambiguous claim must not authorize repeat');
});

function store(record=item){
 const data=new Map([['media',structuredClone(record)],['reserved',1000000],['revision','v1']]);
 let tail=Promise.resolve();
 return {data,transaction(fn){const work=tail.then(async()=>{
  const copy=new Map([...data].map(([k,v])=>[k,structuredClone(v)]));
  const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>{copy.set(k,structuredClone(v));}});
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

test('HD receipt recovery needs no original or JPEG buffer and never writes remotely',async()=>{
 const db=store();let verify=0;
 const {calls,service}=mutation({verifyDisplayReceipt:async()=>({verified:++verify>1})});
 assert.equal((await run(db,service)).status,'pending');
 assert.equal(db.data.get('journal').stage,'saved');
 const readOnly={verifyDisplayReceipt:service.verifyDisplayReceipt};
 assert.equal((await m.resumeDisplay(db,keys,'c'.repeat(64),readOnly)).status,'pending');
 assert.equal((await m.resumeDisplay(db,keys,item.sha256Checksum,readOnly,'d'.repeat(64))).status,'pending');
 assert.equal(verify,1);
 assert.equal((await m.resumeDisplay(db,keys,item.sha256Checksum,readOnly)).status,'attached');
 assert.equal(calls.writes,1);assert.equal(verify,2);
 assert.equal(db.data.get('reserved'),1000000);
 assert.equal((await m.resumeDisplay(db,keys,item.sha256Checksum,readOnly)).status,'already');
 const {drimeDisplayPreview,...original}=db.data.get('media');assert.deepEqual(original,item);
});
test('HD read-only recovery cannot guess an unknown receipt or bypass deletion',async()=>{
 const db=store();let writes=0,reads=0;
 const {service}=mutation({storeSmall:async()=>{writes++;throw Error('lost receipt');}});
 assert.equal((await run(db,service)).status,'pending');
 const readOnly={verifyDisplayReceipt:async()=>{reads++;return {verified:true};}};
 assert.equal((await m.resumeDisplay(db,keys,item.sha256Checksum,readOnly)).status,'pending');
 assert.equal(db.data.get('journal').stage,'creating');
 assert.equal(writes,1);assert.equal(reads,0);
 db.data.set('journal',saved());db.data.set('deletion',true);
 assert.equal((await m.resumeDisplay(db,keys,item.sha256Checksum,readOnly)).status,'pending');
 assert.equal(reads,0);assert.equal(db.data.get('reserved'),1000000+intent.size);
 assert.deepEqual(db.data.get('media'),item);
});

test('bounded Drime receipt lookup verifies exact private name, identity and digest',async()=>{
 const entry={id:3,name:remote.name,hash:remote.remoteHash,file_size:remote.size,workspace_id:0,public:false,deleted_at:null,is_deleted:0,parent_id:null,type:'image',mime:'image/jpeg'};
 const listing=(entries,last=1,page=1)=>({current_page:page,last_page:last,data:entries});
 const probe=(pages)=>{let calls=0,verified=0;const t=new DrimeTransport('synthetic',async(url,init)=>{
  calls++;assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');assert.equal(new URL(url).pathname,'/api/v1/drive/file-entries');assert.equal(new URL(url).searchParams.get('perPage'),'50');assert.equal(new URL(url).searchParams.get('query'),remote.name);assert.equal(new URL(url).searchParams.get('workspaceId'),'0');
  return Response.json(pages[calls-1]);
 });t.verifyDisplayReceipt=async(a,b,sha)=>{verified++;assert.equal(a.remoteId,item.remoteId);assert.deepEqual(b,remote);assert.equal(sha,intent.sha256);return {verified:true};};return {t,counts:()=>[calls,verified]};};
 let q=probe([listing([entry])]);assert.deepEqual(await q.t.findDisplayReceipt(item,intent),remote);assert.deepEqual(q.counts(),[1,1]);
 q=probe([listing([],2),listing([entry],2,2)]);assert.deepEqual(await q.t.findDisplayReceipt(item,intent),remote);assert.deepEqual(q.counts(),[2,1]);
 for(const page of [listing([entry,{...entry,id:4}]),listing([entry],3),listing([{...entry,public:true}]),listing([{...entry,workspace_id:1}]),listing([{...entry,deleted_at:'today'}]),listing([{...entry,parent_id:8}]),listing([{...entry,hash:item.remoteHash}]),listing([{...entry,name:'unrelated.jpg'}]),listing([])]){
  q=probe([page]);assert.equal(await q.t.findDisplayReceipt(item,intent),null);assert.deepEqual(q.counts(),[1,0]);
 }
 q=probe([listing([entry])]);q.t.verifyDisplayReceipt=async()=>({verified:false});assert.equal(await q.t.findDisplayReceipt(item,intent),null);
 q=probe([listing([],2),listing([entry],2,1)]);assert.equal(await q.t.findDisplayReceipt(item,intent),null);assert.deepEqual(q.counts(),[2,0]);
});
test('explicit recovery adopts a verified lost receipt without another upload or quota reservation',async()=>{
 const db=store();let writes=0,lookups=0,checks=0;
 const {service}=mutation({storeSmall:async()=>{writes++;throw Error('lost');}});
 assert.equal((await run(db,service)).status,'pending');
 const port={findDisplayReceipt:async(p,i)=>{lookups++;assert.equal(p.remoteId,item.remoteId);assert.deepEqual(i,intent);return remote;},verifyDisplayReceipt:async()=>{checks++;return {verified:true};}};
 assert.equal((await m.recoverDisplayReceipt(db,keys,item.sha256Checksum,port)).status,'attached');
 assert.equal(writes,1);assert.equal(lookups,1);assert.equal(checks,1);assert.equal(db.data.get('reserved'),1000000);
 assert.equal((await m.recoverDisplayReceipt(db,keys,item.sha256Checksum,port)).status,'already');assert.equal(lookups,1);
});
test('inconclusive recovery holds reservation and refuses wrong identity or concurrent trash',async()=>{
 const db=store();const {service}=mutation({storeSmall:async()=>{throw Error('lost');}});
 await run(db,service);
 const port={findDisplayReceipt:async()=>null,verifyDisplayReceipt:async()=>{throw Error('unexpected');}};
 assert.equal((await m.recoverDisplayReceipt(db,keys,item.sha256Checksum,port)).status,'pending');
 assert.equal((await m.recoverDisplayReceipt(db,keys,item.sha256Checksum,{...port,findDisplayReceipt:async()=>({...remote,remoteId:'2'})})).status,'pending');
 assert.equal((await m.recoverDisplayReceipt(db,keys,item.sha256Checksum,{...port,findDisplayReceipt:async()=>{db.data.set('media',{...item,trashedAt:'now'});return remote;}})).status,'pending');
 assert.equal(db.data.get('journal').stage,'creating');assert.equal(db.data.get('reserved'),1000000+intent.size);
});

test('HD recovery searches by exact derivative name rather than scanning a large root',async()=>{
 const hit={id:3,name:remote.name,hash:remote.remoteHash,file_size:remote.size,workspace_id:0,public:false,deleted_at:null,is_deleted:0,parent_id:null,type:'image',mime:'image/jpeg'};
 let pages=0,checks=0;
 const t=new DrimeTransport('synthetic',async(url,init)=>{
  pages++;const p=new URL(url).searchParams;
  assert.equal(p.get('query'),remote.name);assert.equal(init.method,'GET');assert.equal(p.get('page'),'1');
  // Fixture: a large library can return a single matching search result.
  return Response.json({current_page:1,last_page:1,data:[{...hit,id:4,name:remote.name+'.bak'},hit]});
 });
 t.verifyDisplayReceipt=async(parent,entry,sha)=>{checks++;assert.deepEqual(entry,remote);assert.equal(sha,intent.sha256);return {verified:true};};
 assert.deepEqual(await t.findDisplayReceipt(item,intent),remote);
 assert.equal(pages,1);assert.equal(checks,1);
 const w=readFileSync('integrations/drime/worker.mjs','utf8');
 assert.match(w,/async findDisplayReceipt\(original,intent\)/);
 assert.match(w,/\.findDisplayReceipt\(original,intent\)/);
});

test('explicit HD recovery admission permits one operation and enforces cooldown without a queue',async()=>{
 let now=1000,calls=0,release;
 const gate=new m.DisplayRecoveryAdmission(()=>now);
 const work=()=>{calls++;return new Promise(resolve=>{release=resolve;});};
 const first=gate.run(work);
 assert.equal((await gate.run(work)).status,'pending');assert.equal(calls,1);
 now=90000;assert.equal((await gate.run(work)).status,'pending');assert.equal(calls,1);
 release({status:'attached'});assert.equal((await first).status,'attached');
 now=119999;assert.equal((await gate.run(work)).status,'pending');
 now=120000;assert.equal((await gate.run(async()=>({status:'already'}))).status,'already');
});
test('explicit HD recovery route is gated, authenticated by existing upload origin and resolves canonical original',()=>{
 const w=readFileSync('worker/index.ts','utf8');
 const route=w.slice(w.indexOf("if(path==='/api/drime/upload/display-recover')"),w.indexOf("const body=await request.json().catch(()=>null) as {id?:string;thumbnail?:string}"));
 assert.match(route,/DRIME_DISPLAY_PREVIEW_ENABLED!=='1'/);
 assert.match(route,/request.body!==null/);
 assert.match(route,/store.recoverDrimeDisplayPreview\(id,sha\)/);
 const section=w.slice(w.indexOf("url.pathname.startsWith('/api/drime/upload/')"),w.indexOf("if(path==='/api/drime/upload/display-recover')"));
 assert.match(section,/request.headers.get\('origin'\)!==url.origin/);
 const owner=w.slice(w.indexOf('  async recoverDrimeDisplayPreview('),w.indexOf('  async beginDrimeUpload('));
 assert.match(owner,/drimeDisplayRecoveryAdmission.run/);
 assert.match(owner,/confirmed\?\.stage!=='catalogued'/);
 assert.match(owner,/confirmed.item.sha256Checksum!==sourceSha256/);
 assert.match(owner,/recoverDisplayReceipt\(this.ctx.storage/);
 assert.match(owner,/this.notifyCatalogChanged\(\)/);
 assert.doesNotMatch(owner,/storeSmall|deleteDisplayEntry|setTimeout|setInterval/);
 assert.equal((w.match(/store.recoverDrimeDisplayPreview\(/g)||[]).length,1);
});

const historical=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('src/features/drime/historical-source.ts','utf8'),{mode:'strip'})).toString('base64'));
test('C14 admits only existing exact original bytes with live Drime identity, no network',async()=>{
 const source=new Blob([bytes],{type:'image/jpeg'});
 const photo={...item,key:'drime:00000000-0000-4000-8000-000000000001',size:source.size,sha256Checksum:intent.sha256};
 const file=await historical.verifiedHistoricalDrimeSource(photo,source,()=>photo,()=>true);
 assert.ok(file instanceof File);assert.equal(file.size,source.size);assert.equal(file.type,source.type);assert.deepEqual(new Uint8Array(await file.arrayBuffer()),bytes);
 for(const patch of [{storageProvider:'google-drive'},{accountId:'wrong'},{trashedAt:'now'},{driveTrashed:true},{remoteHash:'changed'},{uploadedAt:'changed'},{drimeDisplayPreview:{remoteId:'3'}},{sha256Checksum:'c'.repeat(64)}]){
  assert.equal(await historical.verifiedHistoricalDrimeSource(photo,source,()=>({...photo,...patch}),()=>true),undefined);
 }
 assert.equal(await historical.verifiedHistoricalDrimeSource(photo,source,()=>photo,()=>false),undefined);
 assert.equal(await historical.verifiedHistoricalDrimeSource(photo,source.slice(0,10,'image/jpeg'),()=>photo,()=>true),undefined);
 const corrupt=bytes.slice();corrupt[10]^=1;
 assert.equal(await historical.verifiedHistoricalDrimeSource(photo,new Blob([corrupt],{type:'image/jpeg'}),()=>photo,()=>true),undefined);
 let reads=0;assert.equal(await historical.verifiedHistoricalDrimeSource(photo,source,()=>++reads===1?photo:{...photo,trashedAt:'now'},()=>true),undefined);
 const tooLarge={...photo,size:historical.HISTORICAL_DRIME_SOURCE_MAX+1};
 assert.equal(await historical.verifiedHistoricalDrimeSource(tooLarge,source,()=>tooLarge,()=>true),undefined);
 const c=readFileSync('src/features/drime/historical-source.ts','utf8');
 assert.doesNotMatch(c,/fetch\(|localStorage|indexedDB|setTimeout|setInterval/);
});

test('historical HD bridge is lazy and only reuses decoded active Drime original, never requests content',()=>{
 const viewer=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const bridge=readFileSync('src/features/drime/historical-display.ts','utf8');
 const upload=readFileSync('src/features/drime/display-upload.ts','utf8');
 assert.match(viewer,/localMode==='online'/);
 assert.match(viewer,/decodedOriginal===originalSrc/);
 assert.match(viewer,/historicalAttempt.current===attempt/);
 const app=readFileSync('src/app/App.tsx','utf8');
 const carousel=readFileSync('src/features/viewer/ViewerMediaCarousel.tsx','utf8');
 assert.doesNotMatch(viewer,/import\([^\n]*drime\/historical-display/);
 assert.match(app,/import\('\.\.\/features\/drime\/historical-display'\)/);
 assert.match(app,/prepareHistoricalDisplay=\{prepareHistoricalDrimeDisplay\}/);
 assert.match(carousel,/prepareHistoricalDisplay=\{prepareHistoricalDisplay\}/);
 assert.match(viewer,/void prepareHistoricalDisplay\(item,originalSrc,/);
 assert.match(viewer,/return\(\)=>controller.abort\(\)/);
 assert.match(bridge,/ownedUrl.startsWith\('blob:'\+location.origin\+'\/'\)/);
 assert.match(bridge,/if\(!await canPrepare\(\)\|\|!valid\(\)\)return/);
 assert.match(bridge,/fetch\(ownedUrl,\{signal\}\)/);
 assert.match(bridge,/verifiedHistoricalDrimeSource\(item,source,readLive,valid\)/);
 assert.match(bridge,/tryDisplayUpload\(file,item.key.slice\('drime:'.length\),item.sha256Checksum,valid\)/);
 assert.equal((bridge.match(/await fetch\(/g)||[]).length,2);
 assert.doesNotMatch(bridge,/fetch\([^\n]*\/content|localStorage|indexedDB|setInterval/);
 assert.match(upload,/if\(!preview\|\|!stillCurrent\(\)\)return/);
});

test('C15 decoded HD is an independent visible layer, clears on identity or slide change and preserves original zoom',()=>{
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const layer=readFileSync('src/features/viewer/DrimeDisplayLayer.tsx','utf8');
 assert.match(v,/\[visibleHd,setVisibleHd\]=useState\(false\)/);
 assert.doesNotMatch(v,/import[^\n]*drime-display-proof/);
 assert.match(v,/onVisibilityChange=\{setVisibleHd\}/);
 assert.match(v,/!displayFailed \|\| visibleHd \|\| offlineMode/);
 assert.match(v,/!visibleDisplay && !visibleHd && !originalReady/);
 assert.match(layer,/visible=Boolean\(proof&&image.url&&decoded===image.url\)/);
 assert.match(v,/scale >= 2\.25 && !originalRequestedRef.current/);
 assert.match(v,/if\(hdRef.current\)hdRef.current.style.transform=value/);
 assert.match(layer,/await node.decode\(\)/);
 assert.match(layer,/onVisibilityChange\(visible\)/);
 assert.match(layer,/return\(\)=>onVisibilityChange\(false\)/);
 assert.match(layer,/\[visible,proof\?\.key,image.url,onVisibilityChange\]/);
});
