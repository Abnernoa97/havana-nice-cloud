import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const policy = read('worker/bootstrap-catalog.ts');
const code = stripTypeScriptTypes(policy, { mode: 'strip' });
const { classifyBootstrapStorageFailure, buildBootstrapCatalogIntegrity, buildBootstrapCatalogResponse } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
);

test('bootstrap error policy preserves all historical safe public categories', () => {
  const cases = [
    [new Error('free tier daily storage quota reached'), 'daily_quota'],
    [new Error('row.read.limit exceeded'), 'daily_quota'],
    [new Error('row.write.limit exceeded'), 'daily_quota'],
    [new Error('too many rows'), 'daily_quota'],
    [new Error('database or disk is full'), 'storage_full'],
    [new Error('SQLITE_FULL'), 'storage_full'],
    [new Error('too many concurrent reads; back off'), 'overloaded'],
    [{ overloaded: true }, 'overloaded'],
    [{ cause: new Error('daily quota') }, 'daily_quota'],
    [new Error('unclassified I/O failure'), 'storage_error'],
    [null, 'storage_error'],
    [undefined, 'storage_error'],
  ];
  for (const [input, expected] of cases) {
    assert.equal(classifyBootstrapStorageFailure(input), expected);
  }
});

test('quota precedence remains higher than overloaded and no internal error text escapes', () => {
  const secret = 'TOKEN_NEVER_RETURN_THIS';
  const error = Object.assign(new Error('quota exceeded ' + secret), {
    overloaded: true, cause: new Error('database or disk is full'),
  });
  assert.equal(classifyBootstrapStorageFailure(error), 'daily_quota');
  assert.equal(classifyBootstrapStorageFailure(new Error('database or disk is full ' + secret)), 'storage_full');
  assert.equal(classifyBootstrapStorageFailure({ overloaded: 1 }), 'overloaded');
  assert.ok(!classifyBootstrapStorageFailure(error).includes(secret));
});

test('catalog attestation retains exact etag slicing and item counts', () => {
  const etag = '"hn-catalog-rev-123"';
  const counts = Object.freeze({ accounts: 3, folders: 62, items: 3302 });
  const result = buildBootstrapCatalogIntegrity(etag, counts);
  assert.deepEqual(result, {
    consistent: true, revision: 'rev-123', accounts: 3, folders: 62, items: 3302,
  });
  assert.equal(Object.isFrozen(counts), true);
  assert.equal(buildBootstrapCatalogIntegrity('', { accounts: 0, folders: 0, items: 0 }).consistent, true);
});

test('worker retains auth, Drive and Durable Object ownership; pure policy has no I/O', () => {
  const worker = readWorkerImplementation();
  const sw = read('public/sw.js');
  const src = read('scripts/production-separation-audit.mjs');
  assert.match(worker, /if \(!authenticated\) \{/);
  assert.match(worker, /const revision = await store\.getCatalogRevision\(\)/);
  assert.match(worker, /if \(await store\.getCatalogRevision\(\) !== revision\)/);
  assert.match(worker, /await store\.listBootstrapAccounts\(revision\)/);
  assert.match(worker, /await store\.listBootstrapFolders\(revision\)/);
  assert.match(worker, /await store\.listBootstrapMedia\(revision\)/);
  assert.match(worker, /classifyBootstrapStorageFailure\(error\)/);
  assert.match(worker, /buildBootstrapCatalogResponse\(\{/);
  assert.match(policy, /catalogIntegrity: buildBootstrapCatalogIntegrity\(etag,/);
  assert.match(worker, /clientHasCurrentCatalogVersion\(request\.headers, etag\)/);
  assert.match(sw, /const PHOTOS = 'hn-cloud-private-photos-v1'/);
  assert.doesNotMatch(policy, /fetch\(|\bindexedDB\b|\bcaches\.|getByName\(|\.storage\.|\.put\(|\.delete\(|localStorage/);
  assert.match(src, /"worker\/bootstrap-catalog\.ts":/);
});

test('bootstrap response preserves exact JSON shape, reference identity and integrity counts', () => {
  const etag = '"hn-catalog-2026-11-revision"';
  const google=Object.freeze({configured:true,callback:'https://example.invalid/api/oauth/google/callback',scope:'https://www.googleapis.com/auth/drive'});
  const accounts=Object.freeze([{id:'main',email:'test@example.invalid'}]);
  const folders=Object.freeze([{key:'folder-1',parentKey:null}]);
  const items=Object.freeze([{key:'photo-1'},{key:'photo-2'}]);
  const payload=buildBootstrapCatalogResponse(google,accounts,folders,items,etag);
  assert.deepEqual(Object.keys(payload),['google','accounts','folders','items','catalogIntegrity']);
  assert.deepEqual(payload.catalogIntegrity,{
    consistent:true,revision:'2026-11-revision',accounts:1,folders:1,items:2,
  });
  assert.strictEqual(payload.google,google);
  assert.strictEqual(payload.accounts,accounts);
  assert.strictEqual(payload.folders,folders);
  assert.strictEqual(payload.items,items);
  assert.equal(Object.isFrozen(accounts),true);
  assert.equal(Object.isFrozen(items),true);
  const empty=buildBootstrapCatalogResponse(
    {configured:false,callback:'https://example.invalid/api/oauth/google/callback',scope:'drive'},
    [],[],[],'"hn-catalog-empty"',
  );
  assert.deepEqual(empty.catalogIntegrity,{
    consistent:true,revision:'empty',accounts:0,folders:0,items:0,
  });
});

test('bootstrap route retains sole auth gate, conditional 304 and unchanged no-cache response headers', () => {
  const worker=readWorkerImplementation();
  const start=worker.indexOf("if (url.pathname === '/api/bootstrap' && request.method === 'GET')");
  const end=worker.indexOf("if (url.pathname === '/api/opfs/google/status')",start);
  const flow=worker.slice(start,end);
  assert.ok(start>0&&end>start);
  assert.match(worker,/if \(!authenticated\) \{/);
  assert.match(flow,/const revision = await store\.getCatalogRevision\(\)/);
  assert.match(flow,/if \(await store\.getCatalogRevision\(\) !== revision\)/);
  assert.match(flow,/clientHasCurrentCatalogVersion\(request\.headers, etag\)/);
  assert.match(flow,/status: 304, headers: \{ etag, 'cache-control': 'no-store' \}/);
  assert.match(flow,/buildBootstrapCatalogResponse\(\{/);
  assert.match(flow,/'cache-control': 'private, no-cache'/);
  assert.match(flow,/\}, accounts, folders, items, etag\)/);
  assert.doesNotMatch(policy,/\bfetch\(|\bindexedDB\b|\bcaches\.|getByName\(|\.storage\.|\.put\(|\.delete\(|localStorage/);
});


test('shared catalog push is authenticated, same-origin, read-only and after persisted revisions',()=>{
 const worker=readWorkerImplementation(),app=readAppImplementation();
 assert.match(worker,/ctx\.acceptWebSocket\(pair\[1\],\['catalog'\]\)/);
 assert.match(worker,/await isAuthenticated\(request,this.env\)/);
 assert.match(worker,/await this\.ctx\.storage\.put\(CATALOG_REVISION_KEY, crypto\.randomUUID\(\)\);\s+this\.auditPoint\('shared','catalog-revision','writeKeys'\);\s+this\.notifyCatalogChanged\(\)/);
 assert.match(worker,/ws.send\('catalog-changed'\)/);
 assert.match(worker,/ws.close\(1008,'Read-only channel'\)/);
 assert.match(worker,/if\(done\)\{this\.driveRunCache\.clear\(\);this\.notifyCatalogChanged\(\);\}/);
 const route=worker.indexOf("if(url.pathname==='/api/catalog/events'");
 assert.ok(route>worker.indexOf('if (!authenticated) {'));
 assert.match(app,/event.data==='catalog-changed'\)\{owner.pendingFresh=true;queueRefresh\(\)/);
 assert.match(app,/const after=liveCatalogRef.current\?\.etag;/);
 assert.match(app,/showStorageInfo&&showTrash&&!trashBusy&&trashCatalogRevisionRef.current!==\s*\(after\?\?null\)\)void loadTrashItems\(\)/);
 assert.match(app,/const requestedRevision=liveCatalogRef.current\?\.etag\?\?null;/);
 assert.match(app,/if \(readVersion !== trashReadVersionRef.current \|\| !Array.isArray\(data\?\.items\)\) return;\s*setTrashItems[\s\S]*?trashCatalogRevisionRef.current=requestedRevision;/);
 assert.match(app,/showStorageInfo&&!showTrash&&before!==after\)window.dispatchEvent\(new Event\('hn-drime-quota-refresh'\)\)/);
 assert.match(app,/window.clearInterval\(fallback\)/);
 assert.match(app,/window.removeEventListener\('offline',disconnect\)/);
});


const coalescerSource=read('worker/catalog-read-coalescer.ts');
const {CatalogReadCoalescer}=await import('data:text/javascript;base64,'+
 Buffer.from(stripTypeScriptTypes(coalescerSource,{mode:'strip'})).toString('base64'));

test('twenty simultaneous bootstrap callers share a single read, without retaining completed data',async()=>{
 const c=new CatalogReadCoalescer();
 let reads=0, release;
 const pending=new Promise(resolve=>{release=resolve;});
 const load=async()=>{reads++;return pending;};
 const calls=Array.from({length:20},()=>c.run('r1',load));
 assert.equal(new Set(calls).size,1);
 await Promise.resolve();
 assert.equal(reads,1);
 release(['file']);
 assert.deepEqual(await Promise.all(calls),Array.from({length:20},()=>['file']));
 assert.deepEqual(await c.run('r1',async()=>{reads++;return ['updated'];}),['updated']);
 assert.equal(reads,2);
});

test('different revisions never share a read and old completion cannot evict a newer read',async()=>{
 const c=new CatalogReadCoalescer();
 let a,b,reads=0;
 const first=c.run('old',()=>new Promise(resolve=>{a=resolve;}));
 const second=c.run('new',()=>new Promise(resolve=>{b=resolve;}));
 assert.notStrictEqual(first,second);
 await Promise.resolve();
 a(['old']);await first;
 const joined=c.run('new',async()=>{reads++;return ['unexpected'];});
 assert.strictEqual(joined,second);
 b(['new']);
 assert.deepEqual(await joined,['new']);
 assert.equal(reads,0);
});

test('failed shared read propagates to every caller and next call retries',async()=>{
 const c=new CatalogReadCoalescer();
 const fail=()=>Promise.reject(new Error('SQL unavailable'));
 const a=c.run('r',fail),b=c.run('r',fail);
 assert.strictEqual(a,b);
 assert.deepEqual((await Promise.allSettled([a,b])).map(x=>x.status),['rejected','rejected']);
 assert.equal(await c.run('r',async()=>7),7);
});

test('coalescing preserves 304 fast path and final revision attestation',()=>{
 const w=readWorkerImplementation();
 const start=w.indexOf("if (url.pathname === '/api/bootstrap' && request.method === 'GET')");
 const end=w.indexOf("if (url.pathname === '/api/opfs/google/status')",start);
 const flow=w.slice(start,end);
 for(const [field,method,original] of [['Account','Accounts','listGoogleAccounts'],['Folder','Folders','listFolders'],['Media','Media','listMedia']]){
   assert.ok(w.includes('return this.bootstrap'+field+'Reads.run(revision, () => this.'+original+'());'));
   assert.ok(flow.indexOf('status: 304')<flow.indexOf('store.listBootstrap'+method+'(revision)'));
   assert.ok(flow.indexOf('store.listBootstrap'+method+'(revision)')<flow.lastIndexOf('if (await store.getCatalogRevision() !== revision)'));
 }
 assert.match(flow,/bootstrap_catalog_changed_during_read/);
 assert.doesNotMatch(coalescerSource,/\.storage\.|fetch\(|localStorage|indexedDB/);
});


const journalSource=read('worker/catalog-revision-journal.ts');
const {CatalogRevisionJournal}=await import('data:text/javascript;base64,'+
 Buffer.from(stripTypeScriptTypes(journalSource,{mode:'strip'})).toString('base64'));

test('catalog revision journal folds repeated keys across committed registrations and quota revisions',()=>{
 const j=new CatalogRevisionJournal();
 j.record('r0','r1',{media:['one'],accounts:[]},1);
 j.record('r1','r2',{media:['one','two'],accounts:[]},2);
 j.record('r2','r3',{media:[],accounts:['account-a']},3);
 assert.deepEqual(j.collect('r0','r3',4),{media:['one','two'],accounts:['account-a']});
 assert.deepEqual(j.collect('r1','r2',4),{media:['one','two'],accounts:[]});
 assert.equal(j.collect('r0','untracked',4),null);
 assert.equal(j.collect('r3','r3',4),null);
});

test('unknown mutations, out-of-order commits and eviction never synthesize a complete chain',()=>{
 const j=new CatalogRevisionJournal();
 j.record('a','b',{media:['a'],accounts:[]},0);
 j.record('untracked-folder-revision','c',{media:['b'],accounts:[]},1);
 assert.equal(j.collect('a','c',2),null);
 assert.deepEqual(j.collect('untracked-folder-revision','c',2),{media:['b'],accounts:[]});
 j.record('older','a',{media:['old'],accounts:[]},3);
 assert.equal(j.collect('untracked-folder-revision','c',4),null);
 assert.equal(new CatalogRevisionJournal().collect('a','c',4),null);
});

test('revision chains expire and fail closed when history or key budgets are exceeded',()=>{
 const j=new CatalogRevisionJournal();
 j.record('a','b',{media:['one'],accounts:[]},1);
 assert.equal(j.collect('a','b',300001),null);
 j.record('b','c',{media:Array.from({length:129},(_,i)=>String(i)),accounts:[]},300002);
 assert.equal(j.collect('b','c',300003),null);
 const k=new CatalogRevisionJournal();
 for(let i=0;i<129;i++)k.record(String(i),String(i+1),{media:['same'],accounts:[]},i);
 assert.equal(k.collect('0','129',129),null);
 assert.deepEqual(k.collect('1','129',129),{media:['same'],accounts:[]});
 const m=new CatalogRevisionJournal();
 m.record('a','b',{media:Array.from({length:100},(_,i)=>'a'+i),accounts:[]},0);
 m.record('b','c',{media:Array.from({length:30},(_,i)=>'b'+i),accounts:[]},1);
 assert.equal(m.collect('a','c',2),null);
});

test('registration and changed quota revisions are atomic; journal has only one gated private HTTP caller',()=>{
 const w=readWorkerImplementation();
 const register=w.slice(w.indexOf('  async registerMedia('),w.indexOf('  /** Internal maintenance RPC only.'));
 const quota=w.slice(w.indexOf('  async applyGoogleQuotaObservations('),w.indexOf('  async listGoogleAccounts('));
 for(const s of [register,quota]){
   assert.match(s,/const from = await tx.get<string>\(CATALOG_REVISION_KEY\) \?\? 'legacy'/);
   assert.match(s,/await tx.put\(writes\);\s+if\(this.env\?\.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1'\)await writeTrackedCatalogRevision\(tx,CATALOG_REVISION_KEY,from,to,/);
   assert.match(s,/else await tx.put\(CATALOG_REVISION_KEY, to\)/);
   assert.ok(s.indexOf('await tx.put(CATALOG_REVISION_KEY, to)')<s.indexOf('this.catalogRevisionJournal.record('));
   assert.ok(s.indexOf('this.catalogRevisionJournal.record(')<s.indexOf('this.notifyCatalogChanged()'));
 }
 const fresh=w.slice(w.indexOf('  async registerFreshNativeGoogleMedia('),w.indexOf('  async registerNativeMediaRecoverable('));
 assert.ok(fresh.includes('this.ctx.storage.transaction(async tx =>'));
 assert.match(fresh,/await tx.put\(projectMediaRegistrationWrites\(item, MEDIA_PREFIX, indexKey\)\);\s+if\(this.env\?\.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1'\)await writeTrackedCatalogRevision\(tx,CATALOG_REVISION_KEY,from,to,\{media:\[item.key\],accounts:\[\]\}\);\s+else await tx.put\(CATALOG_REVISION_KEY, to\);\s+await tx.delete\(receiptKey\);/);
 assert.ok(fresh.indexOf('await tx.put(CATALOG_REVISION_KEY, to)')<fresh.indexOf("if (transition.kind === 'committed')"));
 assert.ok(fresh.indexOf("if (transition.kind === 'committed')")<fresh.indexOf('this.catalogRevisionJournal.record('));
 assert.ok(fresh.indexOf('this.catalogRevisionJournal.record(')<fresh.indexOf('this.notifyCatalogChanged()'));
 assert.doesNotMatch(fresh,/\.list\(/);
 const drime=w.slice(w.indexOf('  async finishDrimeUpload('),w.indexOf('  async abortDrimeUpload('));
 assert.match(drime,/const from=await tx.get<string>\(CATALOG_REVISION_KEY\)\?\?'legacy'/);
 assert.match(drime,/if\(this.env\?\.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1'\)await writeTrackedCatalogRevision\(tx,CATALOG_REVISION_KEY,from,to,\{media:\[record.key\],accounts:\[\]\}\);\s*else await tx.put\(CATALOG_REVISION_KEY,to\);\s*return \{kind:'committed' as const/);
 assert.ok(drime.indexOf('await tx.put(CATALOG_REVISION_KEY,to)')<drime.indexOf("if(commit.kind==='committed')"));
 assert.ok(drime.indexOf("if(commit.kind==='committed')")<drime.indexOf('this.catalogRevisionJournal.record('));
 assert.ok(drime.indexOf('this.catalogRevisionJournal.record(')<drime.indexOf('this.notifyCatalogChanged()'));
 const hd=w.slice(w.indexOf('  async finishDrimeDisplayPreview('),w.indexOf('  private readonly drimeDisplayRecoveryAdmission='));
 const hdOwner=read('integrations/drime/display-preview.ts');
 assert.match(hd,/DRIME_DISPLAY_PREVIEW_ENABLED!==\s*'1'/);
 assert.ok(hd.indexOf('await finishDisplay(')<hd.indexOf('if(result.transition)'));
 assert.ok(hd.indexOf('if(result.transition)')<hd.indexOf('this.catalogRevisionJournal.record('));
 assert.ok(hd.indexOf('this.catalogRevisionJournal.record(')<hd.indexOf('this.notifyCatalogChanged()'));
 assert.match(hdOwner,/await tx.put\(keys.media,next.record\);await tx.put\(keys.journal,next.journal\);\s*await tx.put\(keys.reservation,next.reserved\);\s*if\(keys.writeRevision\)await keys.writeRevision\(tx,from,to,next.record.key\);else await tx.put\(keys.revision,to\);/);
 const recovery=w.slice(w.indexOf('  async recoverDrimeDisplayPreview('),w.indexOf('  async beginDrimeUpload('));
 assert.match(recovery,/DRIME_DISPLAY_PREVIEW_ENABLED!==\s*'1'/);
 assert.match(recovery,/confirmed\?\.stage!=='catalogued'/);
 assert.match(recovery,/confirmed.item.sha256Checksum!==sourceSha256/);
 assert.ok(recovery.indexOf('await recoverDisplayReceipt(')<recovery.indexOf('if(result.transition)'));
 assert.ok(recovery.indexOf('if(result.transition)')<recovery.indexOf('this.catalogRevisionJournal.record('));
 assert.ok(recovery.indexOf('this.catalogRevisionJournal.record(')<recovery.indexOf('this.notifyCatalogChanged()'));
 assert.match(hdOwner,/return resumeDisplay\(storage,keys,sourceSha256,service,journal.intent.sha256\)/);
 // Seventh revision owner: gated direct-v2 completion. Assert its exact
 // atomic writes and that notification is reachable only after the commit.
 const v2=w.slice(w.indexOf('  async controlDrimeDirectV2('),w.indexOf('  async getDrimeUpload('));
 const v2Owner=read('integrations/drime/direct/finish.ts');
 const v2Control=read('integrations/drime/direct/control.ts');
 assert.match(v2,/this\.env\.DRIME_WRITE_ENABLED==='1'&&this\.env\.DRIME_DIRECT_V2_ENABLED==='1'/);
 assert.match(v2,/changed:\(from,to,key\)=>\{this\.drimeReadCatalog\.begin\(key\)\(\);this\.driveRunCache\.clearForAccount\('drime:primary'\);this\.catalogRevisionJournal\.record\(from,to,\{media:\[key\],accounts:\[\]\}\);this\.notifyCatalogChanged\(\);\}/);
 const thumb=v2Owner.slice(v2Owner.indexOf('export async function attachDirectThumbnail('));
 assert.match(thumb,/const attached=await storage\.transaction\(async tx=>\{/);
 assert.match(thumb,/await tx\.put\(recordKey,record\);[\s\S]*?await tx\.put\(catalog\.revisionKey,to\);/);
 assert.ok(thumb.indexOf('await tx.put(catalog.revisionKey,to)')<thumb.indexOf('catalog.changed(attached.from,attached.to,mediaKey)'));
 assert.match(v2Control,/command\?\.action==='thumbnail'&&catalog\)\{\s*const result=await attachDirectThumbnail\(storage,service,enabled,id,owner,command\.bytes,catalog\)/);
 assert.match(v2Control,/await confirmedDirectSource\(storage,id,owner,catalog\)/);
 assert.match(v2Control,/await finishDisplay\(storage,\{/);
 assert.match(v2Control,/source\.sha256,command\.bytes,service as DisplayMutationPort,DRIME_DISPLAY_PILOT/);
 assert.match(v2Control,/command\?\.action==='finish'&&catalog\)return finishDirect\(storage,service,enabled,id,owner,catalog,clock\)/);
 assert.match(v2Owner,/const commit=await storage\.transaction\(async tx=>\{/);
 assert.match(v2Owner,/await tx\.put\(catalog\.mediaPrefix\+record\.key,record\);await tx\.put\(index,record\.key\);\s*await tx\.put\(key,next\);await tx\.put\(DRIME_RESERVATION_KEY,reserved-record\.size\);\s*if\(catalog.writeRevision\)await catalog.writeRevision\(tx,from,to,record.key\);else await tx\.put\(catalog\.revisionKey,to\);/);
 assert.match(v2Owner,/if\(commit\.change\)catalog\.changed\(commit\.change\.from,commit\.change\.to,commit\.change\.key\)/);
 assert.ok(v2Owner.indexOf('await tx.put(catalog.revisionKey,to)')<v2Owner.indexOf('if(commit.change)catalog.changed('));
 assert.doesNotMatch(w,/store\.controlDrimeDirectV2\(/);
 const directRoute=w.indexOf("if(url.pathname==='/api/drime/upload/direct-v2')");
 assert.ok(directRoute>w.indexOf('if (!authenticated)'));
 assert.match(w,/handleDirectV2Request\(request,env\.DRIME_WRITE_ENABLED==='1'&&env\.DRIME_NATIVE_WRITE_ENABLED==='1'&&env\.DRIME_DIRECT_V2_ENABLED==='1',googleStore\(env\)\)/);
 assert.match(v2Control,/request\.headers\.get\('x-hn-direct-proof'\)/);
 assert.match(v2Control,/crypto\.subtle\.digest\('SHA-256',new TextEncoder\(\)\.encode\('hn-direct-v2:'\+id\+':'\+secret\)\)/);
 assert.match(v2Control,/store\.controlDrimeDirectV2\(id,owner,command\)/);
 assert.equal((w.match(/this\.catalogRevisionJournal\.record\(/g)||[]).length,7);
 // The only raw history consumer is the internal, server-owned trash snapshot.
 // Its base cannot be supplied by the HTTP caller. Delta negotiation still
 // requires the original certificate and retains the single gated HTTP owner.
 const trashStart=w.indexOf('  async listTrashedMedia():');
 const trashEnd=w.indexOf('  // Drime-specific transactional journal.',trashStart);
 assert.ok(trashStart>=0&&trashEnd>trashStart);
 const trashOwner=w.slice(trashStart,trashEnd);
 assert.equal((w.match(/this\.catalogRevisionJournal\.collect\(/g)||[]).length,1);
 assert.match(trashOwner,/this\.trashSnapshot\.reuse\(generation, revision,\s*from => this\.catalogRevisionJournal\.collect\(from, revision\)\?\.media \?\? null/);
 assert.match(trashOwner,/if \(!this\.catalogRevisionJournal\.isQuiescent\(generation\)\) return read\(\)/);
 assert.match(trashOwner,/await this\.getCatalogRevision\(\) !== revision/);
 assert.ok(trashOwner.indexOf('this.trashSnapshot.remember(')>trashOwner.indexOf('await this.getCatalogRevision() !== revision'));
 assert.doesNotMatch(w.slice(0,trashStart)+w.slice(trashEnd),/this\.catalogRevisionJournal\.collect\(/);
 assert.equal((w.match(/readCatalogDelta\(/g)||[]).length,2);
 assert.doesNotMatch(journalSource,/\.storage\.|fetch\(|localStorage|indexedDB/);
});


test('certified deltas require a recorded base, reject unknown gaps and block overlapping legacy mutations',()=>{
 const j=new CatalogRevisionJournal();
 j.record('unknown','r1',{media:['one'],accounts:[]},1);
 j.record('r1','r2',{media:['two'],accounts:[]},2);
 assert.equal(j.collectCertified('unknown','r2',3),null);
 assert.deepEqual(j.collectCertified('r1','r2',3),{media:['two'],accounts:[]});
 const generation=j.generation;
 const endA=j.beginUntrackedMutation(),endB=j.beginUntrackedMutation();
 assert.equal(j.isQuiescent(generation),false);
 j.record('r2','r3',{media:['three'],accounts:[]},4);
 assert.equal(j.collectCertified('r1','r3',4),null);
 endA();endA();
 assert.equal(j.isQuiescent(j.generation),false);
 endB();
 assert.equal(j.isQuiescent(j.generation),true);
 j.record('r3','r4',{media:['four'],accounts:[]},5);
 j.record('r4','r5',{media:['five'],accounts:[]},6);
 assert.equal(j.collectCertified('r3','r5',7),null);
 assert.deepEqual(j.collectCertified('r4','r5',7),{media:['five'],accounts:[]});
 j.record('untracked','r6',{media:['six'],accounts:[]},8);
 assert.equal(j.collectCertified('r4','r6',9),null);
 assert.equal(j.collectCertified('untracked','r6',9),null);
});

test('internal delta reads only certified changed keys, rejects missing folders and strips Google tokens',()=>{
 const w=readWorkerImplementation();
 const reader=w.slice(w.indexOf('  async readCatalogDelta('),w.indexOf('  async renewCatalogProof('));
 assert.match(reader,/this.ctx.storage.transaction\(async tx =>/);
 assert.match(reader,/collectFromSnapshot\(baseRevision, revision, snapshotProof\)/);
 assert.match(reader,/if\(signed&&\(!secret\|\|!await verifyDurableSnapshotProof\(snapshotProof,baseRevision,'havana-cloud',secret\)\)\)return null/);
 assert.match(reader,/signed\?await collectDurableCertifiedChange\(tx,CATALOG_REVISION_KEY,baseRevision,revision,true,allowFolders,large\):this.catalogRevisionJournal.collectFromSnapshot/);
 assert.match(reader,/signed&&secret\?await issueDurableSnapshotProof\(result.revision,'havana-cloud',secret\)/);
 assert.match(reader,/readDeltaRows<MediaRecord>\(tx,MEDIA_PREFIX,change.media\)/);
 assert.match(reader,/readDeltaRows<StoredGoogleAccount>\(tx,ACCOUNT_PREFIX,change.accounts\)/);
 const projection=read('worker/catalog-views.ts').split('export function projectDeltaMedia')[1];
 assert.match(reader,/projectDeltaMedia\(change,media,MEDIA_PREFIX,allowFolders\)/);
 assert.match(reader,/projectDeltaFolders\(folders,FOLDER_PREFIX,folderKeys,addedFolderKeys\)/);
 assert.match(projection,/if \(!record \|\| record.key !== key/);
 assert.match(projection,/if \(record.trashedAt\) \{ removedMediaKeys.push\(key\); continue; \}/);
 assert.match(projection,/if\(folders.get\(prefix\+key\)\?.key!==key\)return null/);
 assert.match(reader,/accountUpserts: projectPublicGoogleAccounts\(publicAccounts\)/);
 assert.match(reader,/await this.getCatalogRevision\(\) !== result.revision/);
 assert.equal((reader.match(/isQuiescent\(generation\)/g)||[]).length,6);
 assert.doesNotMatch(reader,/\.list\(|\.put\(|\.delete\(|notifyCatalogChanged/);
 assert.equal((w.match(/readCatalogDelta\(/g)||[]).length,2);
});

test('every non-atomic catalog writer and orphan repair has a complete incremental barrier',()=>{
 const w=readWorkerImplementation();
 for(const name of ["upsertGoogleAccount","markDriveFoldersHidden","registerFolder","updateFolder","updateFolders","deleteFolders","updateMedia","deleteMedia","trashMediaFast","moveMedia","syncDriveBatch","finishDriveSync"]){
   const start=w.indexOf('  async '+name+'(');
   const stop=w.indexOf('\n  }',start);
   assert.ok(start>0&&stop>start,name);
   const s=w.slice(start,stop);
   if(name==='syncDriveBatch'){
    assert.match(s,/beginUntrackedMutation\(account\.id\.startsWith\('drime:'\)\?'all':'google-only'\)/);
    assert.match(s,/finally \{ endDrimeMutation\?\.\(\); endCatalogMutation\(\); \}/);
    assert.ok(s.indexOf("key.startsWith(MEDIA_PREFIX+'drime:')")<s.indexOf('await this.ctx.storage.put(pendingWrites)'));
   }else if(name==='finishDriveSync'){
    assert.match(s,/beginUntrackedMutation\(accountId\.startsWith\('drime:'\)\?'all':'google-only'\)/);
    assert.match(s,/finally \{ endDrimeMutation\?\.\(\); endCatalogMutation\(\); \}/);
    assert.ok(s.indexOf("storageKey.startsWith(MEDIA_PREFIX+'drime:')")<s.indexOf('await this.ctx.storage.delete(storageKey)'));
   }else if(name==='upsertGoogleAccount'||name==='deleteMedia'){
    assert.match(s,/beginUntrackedMutation\((?:account\.id|key)\.startsWith\('drime:'\)\?'all':'google-only'\)/);
    assert.match(s,/finally \{ endCatalogMutation\(\); \}/);
   }else{
    assert.match(s,/const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation\(\);\s+try \{/);
    assert.match(s,/finally \{ endCatalogMutation\(\); \}/);
   }
   assert.ok(s.indexOf('beginUntrackedMutation(')<s.indexOf('await '),name);
   assert.ok(s.lastIndexOf('endCatalogMutation()')>s.lastIndexOf('await '),name);
 }
 const list=w.slice(w.indexOf('  async listMedia('),w.indexOf('  async listTrashedMedia('));
 assert.match(list,/if \(repairEntries.length\) \{\s+const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation\(\)/);
 assert.ok(list.indexOf('beginUntrackedMutation()')<list.indexOf('await this.ctx.storage.put('));
 assert.ok(list.indexOf('await this.catalogChanged()')<list.indexOf('finally { endCatalogMutation(); }'));
});


test('a complete certified snapshot can anchor the first change, but a guessed revision cannot',()=>{
 const j=new CatalogRevisionJournal();
 const proof=j.certifySnapshot('base',j.generation,0);
 assert.ok(proof);
 j.record('base','next',{media:['new-photo'],accounts:[]},1);
 assert.deepEqual(j.collectFromSnapshot('base','next',proof,2),{media:['new-photo'],accounts:[]});
 assert.equal(j.collectFromSnapshot('base','next','unknown',2),null);
 assert.equal(j.collectFromSnapshot('other','next',proof,2),null);
 assert.equal(new CatalogRevisionJournal().collectFromSnapshot('base','next',proof,2),null);
 assert.equal(j.collectFromSnapshot('base','next',proof,300000),null);
 const nextProof=j.certifySnapshot('next',j.generation,2);
 j.record('next','later',{media:[],accounts:['a']},3);
 assert.deepEqual(j.collectFromSnapshot('next','later',nextProof,4),{media:[],accounts:['a']});
 const end=j.beginUntrackedMutation();
 assert.equal(j.certifySnapshot('later',j.generation,5),null);
 end();
 assert.equal(j.collectFromSnapshot('next','later',nextProof,6),null);
});

test('snapshot certificates are bounded and cannot bridge untracked revision gaps',()=>{
 const j=new CatalogRevisionJournal();
 const first=j.certifySnapshot('base',j.generation,0);
 for(let i=0;i<128;i++)j.certifySnapshot('base',j.generation,0);
 j.record('base','next',{media:['one'],accounts:[]},1);
 assert.equal(j.collectFromSnapshot('base','next',first,2),null);
 const proof=j.certifySnapshot('next',j.generation,2);
 j.record('unknown','latest',{media:['two'],accounts:[]},3);
 assert.equal(j.collectFromSnapshot('next','latest',proof,4),null);
});

test('internal snapshot checks revision, mutation generation and shape before minting proof',()=>{
 const w=readWorkerImplementation();
 const s=w.slice(w.indexOf('  async readCertifiedCatalogSnapshot('),w.indexOf('  async readCatalogDelta('));
 assert.match(s,/const revision = await this.getCatalogRevision\(\)/);
 for(const method of ['listGoogleAccounts','listFolders']) assert.ok(s.includes('await this.'+method+'()'));
 assert.ok(s.includes("await this.listMedia('catalog-media-list', folders)"));
 assert.ok(s.indexOf('await this.getCatalogRevision() !== revision')>s.indexOf('await this.listMedia('));
 assert.match(s,/hasReadableCatalogShape\(\{ google: \{\}, accounts, folders, items \}\)/);
 assert.match(s,/certifySnapshot\(revision, generation\)/);
 assert.equal((s.match(/isQuiescent\(generation\)/g)||[]).length,6);
 assert.match(s,/certifyDurableFullSnapshot\(this.ctx.storage,CATALOG_REVISION_KEY,revision,!cached,this.historyEnabled\(\)\?'enabled':'arm',secret/);
 assert.match(s,/if\(!durable\)return null/);
 assert.match(s,/const readStamp = this\.drimeReadCatalog\.stamp/);
 assert.match(s,/if\(snapshotProof&&!cached\)\{\s*this\.certifiedSnapshotReads\.rememberVerified\(cacheKey,snapshot\);\s*this\.drimeReadCatalog\.seed\(snapshot\.items,this\.catalogRevisionJournal\.drimeGeneration,readStamp,\(\)=>this\.catalogRevisionJournal\.isQuiescent\(generation\)\)/);
 assert.ok(s.indexOf('this.drimeReadCatalog.seed(')>s.indexOf('certifySnapshot(revision, generation)'));
 assert.match(s,/certifiedSnapshotReads\.run\(JSON\.stringify\(\[generation, revision\]\)/);
 assert.ok(s.indexOf('if (!snapshot || await this.getCatalogRevision() !== revision')>s.indexOf('return { accounts, folders, items }'));
 assert.equal((w.match(/readCertifiedCatalogSnapshot\(/g)||[]).length,3);
 assert.match(w,/certifySnapshot\(result.revision, generation\)/);
});


test('incremental HTTP negotiation is private, double opt-in and preserves legacy bootstrap',()=>{
 const w=readWorkerImplementation();
 const start=w.indexOf("if (url.pathname === '/api/bootstrap' && request.method === 'GET')");
 const end=w.indexOf("if (url.pathname === '/api/opfs/google/status')",start);
 const flow=w.slice(start,end);
 const gate=flow.indexOf("if (env.CATALOG_DELTA_ENABLED === '1'");
 const delta=flow.indexOf('await store.readCatalogDelta(');
 const full=flow.indexOf('await store.readCertifiedCatalogSnapshot()');
 const legacy=flow.indexOf('await store.listBootstrapAccounts(revision)');
 assert.ok(start>w.indexOf('if (!authenticated) {'));
 assert.ok(flow.indexOf('status: 304')<gate && gate<delta && delta<full && full<legacy);
 assert.match(flow,/request\.headers\.get\('x-hn-catalog-delta'\) === '1'/);
 assert.match(flow,/applicationTag === standardTag/);
 assert.match(flow,/store\.readCatalogDelta\(baseMatch\[1\], snapshotProof, request.headers.get\('x-hn-catalog-folders'\)==='1', request.headers.get\('x-hn-catalog-large'\)==='1'\)/);
 assert.match(flow,/kind: 'catalog-delta-v1', \.\.\.delta/);
 assert.match(flow,/'x-hn-catalog-snapshot-proof': snapshot\.snapshotProof/);
 assert.match(flow,/snapshot\.accounts, snapshot\.folders, snapshot\.items, snapshotTag/);
 assert.match(flow,/if \(!snapshot\) \{\s*return json\(\{ error: 'bootstrap_catalog_changed_during_read' \}/);
 assert.match(flow,/'cache-control': 'private, no-store'/);
 assert.match(flow,/classifyBootstrapStorageFailure\(error\)/);
 assert.match(flow,/\}, accounts, folders, items, etag\)/);
 const negotiation=flow.slice(gate,legacy);
 const outcome="console.info('hn-catalog-delta-result',{ok:!!delta});";
 assert.equal(negotiation.split(outcome).length,2);
 assert.match(negotiation,/const delta = await store\.readCatalogDelta\(baseMatch\[1\], snapshotProof, request.headers.get\('x-hn-catalog-folders'\)==='1', request.headers.get\('x-hn-catalog-large'\)==='1'\);\s*console\.info\('hn-catalog-delta-result',\{ok:!!delta\}\);\s*if \(delta\)/);
 const skip="console.info('hn-catalog-delta-skip',{base:!!baseMatch,agree:!applicationTag||!standardTag||applicationTag===standardTag,proof:validSnapshotCertificate(snapshotProof)});";
 assert.equal(negotiation.split(skip).length,2);
 assert.doesNotMatch(negotiation.replace(outcome,'').replace(skip,''),/\.put\(|\.delete\(|fetch\(|console\./);
 assert.equal((w.match(/store\.readCatalogDelta\(/g)||[]).length,1);
 assert.equal((w.match(/store\.readCertifiedCatalogSnapshot\(/g)||[]).length,2);
 assert.ok(flow.includes('legacySnapshot.revision === revision'));
 const config=read('wrangler.jsonc');
 const vars=JSON.parse(config).vars;
 assert.deepEqual(vars,{CATALOG_DELTA_ENABLED:'1',DRIME_NATIVE_PILOT_MIB:'4096'},'only approved rollout flags may be set; catalog negotiation unchanged');
 assert.equal(JSON.parse(config).keep_vars,true);
 assert.doesNotMatch(config,/GOOGLE_INDEX_BACKFILL_ENABLED|DRIME_NATIVE_WRITE_ENABLED/);
});


// The real certified-snapshot method runs with a counted storage fixture.
// A simultaneous full-read fallback must not repeat the media scan.
test('two phones and twenty overlapping certified snapshot requests share exactly one full read',async()=>{
 const w=readWorkerImplementation();
 const method=w.slice(w.indexOf('  async readCertifiedCatalogSnapshot('),w.indexOf('  /** Internal candidate reader'));
 const js=stripTypeScriptTypes('class Store {\n'+method+'\n}',{mode:'strip'});
 const Store=new Function('hasReadableCatalogShape',js+'\nreturn Store;')(()=>true);
 const store=new Store();
 store.catalogRevisionJournal=new CatalogRevisionJournal();
 store.certifiedSnapshotReads=new CatalogReadCoalescer();
 const {DrimeReadCatalogMemory}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/read-catalog-memory.ts'),{mode:'transform'})).toString('base64'));
 store.drimeReadCatalog=new DrimeReadCatalogMemory();
 const item={key:'drime:00000000-0000-4000-8000-000000000001',storageProvider:'drime',accountId:'drime:primary',remoteId:'123',remoteHash:'abc123',size:1024,trashedAt:null,driveTrashed:false};
 const counts={accounts:0,folders:0,media:0};
 let revision='base';
 store.getCatalogRevision=async()=>revision;
 store.listGoogleAccounts=async()=>{counts.accounts++;return [];};
 store.listFolders=async()=>{counts.folders++;return [];};
 let release,entered;
 const started=new Promise(resolve=>{entered=resolve;});
 const wait=new Promise(resolve=>{release=resolve;});
 store.listMedia=async()=>{counts.media++;entered();await wait;return [item];};
 const requests=Array.from({length:20},()=>store.readCertifiedCatalogSnapshot());
 await started;
 assert.deepEqual(counts,{accounts:1,folders:1,media:1});
 release();
 const snapshots=await Promise.all(requests);
 assert.ok(snapshots.every(s=>s?.revision==='base'));
 assert.equal(new Set(snapshots.map(s=>s.snapshotProof)).size,20);
 assert.ok(snapshots.every(s=>s.items[0]===item));
 const generation=store.catalogRevisionJournal.generation;
 let quotaReads=0;
 const quota=async()=>{quotaReads++;throw new Error('daily quota');};
 const recovered=await store.drimeReadCatalog.read(item.key,generation,()=>store.catalogRevisionJournal.isQuiescent(generation),quota,()=>true);
 assert.deepEqual(recovered,{record:item,unavailable:false});
 assert.equal(quotaReads,0,'verified snapshot seeds a warm descriptor without SQL or quota probe');
 assert.deepEqual(counts,{accounts:1,folders:1,media:1});
 assert.ok(await store.readCertifiedCatalogSnapshot());
 assert.equal(counts.media,1,'same certified revision reuses the completed snapshot');
 // Change revision before the next cold read; no reuse across revision keys.
 revision='next';
 // The final revision is checked separately for every caller.
 let releaseNext,enteredNext;
 const nextStarted=new Promise(resolve=>{enteredNext=resolve;});
 const nextWait=new Promise(resolve=>{releaseNext=resolve;});
 store.listMedia=async()=>{counts.media++;enteredNext();await nextWait;return [];};
 const stale=[store.readCertifiedCatalogSnapshot(),store.readCertifiedCatalogSnapshot()];
 await nextStarted;
 revision='new';releaseNext();
 assert.deepEqual(await Promise.all(stale),[null,null]);
 // An untracked barrier must invalidate the snapshot even without a revision bump.
 let releaseBarrier,enteredBarrier;
 const barrierStarted=new Promise(resolve=>{enteredBarrier=resolve;});
 const barrierWait=new Promise(resolve=>{releaseBarrier=resolve;});
 store.listMedia=async()=>{counts.media++;enteredBarrier();await barrierWait;return [];};
 const interrupted=store.readCertifiedCatalogSnapshot();
 await barrierStarted;
 const end=store.catalogRevisionJournal.beginUntrackedMutation();end();releaseBarrier();
 assert.equal(await interrupted,null);
 const afterBarrier=store.catalogRevisionJournal.generation;
 const invalidated=await store.drimeReadCatalog.read(item.key,afterBarrier,()=>store.catalogRevisionJournal.isQuiescent(afterBarrier),quota,()=>true);
 assert.deepEqual(invalidated,{record:null,unavailable:true,quota:true});
 assert.equal(quotaReads,1,'invalidated descriptor must fall back to the catalog, never serve stale bytes');
});

test('SQL scan diagnostics contain only numeric counts and fixed operation names, not identities',()=>{
 const w=readWorkerImplementation();
 const lines=w.split('\n').filter(line=>line.includes("console.info('hn-sql-scan'"));
 assert.deepEqual(lines.map(line=>line.trim()),[
  "console.info('hn-sql-scan', { operation: 'legacy-remote-lookup', entries: entries.size });",
  "console.info('hn-sql-scan', { operation: 'catalog-media-list', entries: mediaEntries.size, folders: folderEntries.size });",
 ]);
});


test('one Drime HD or metadata mutation cannot black out unrelated warm catalog descriptors',async()=>{
 const {DrimeReadCatalogMemory}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/read-catalog-memory.ts'),{mode:'transform'})).toString('base64'));
 const cache=new DrimeReadCatalogMemory();
 const a={key:'drime:a',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100};
 const b={...a,key:'drime:b',remoteId:'2',remoteHash:'b'};
 const c={...a,key:'drime:c',remoteId:'3',remoteHash:'c'};
 const generation=0,stable=()=>true,now=Date.now();
 let reads=0;
 const quota=async()=>{reads++;throw Error('daily quota');};
 const readKey=(key,load=quota)=>cache.read(key,generation,stable,load,()=>true,now);
 cache.seed([a,b],generation,cache.stamp,stable,now);
 const end=cache.begin(a.key);
 assert.deepEqual(await readKey(a.key),{record:null,unavailable:true,scope:'item'});
 assert.deepEqual(await readKey(b.key),{record:b,unavailable:false});
 assert.equal(reads,0);
 const nested=cache.begin(a.key);
 end();end();
 assert.deepEqual(await readKey(a.key),{record:null,unavailable:true,scope:'item'});
 assert.deepEqual(await readKey(b.key),{record:b,unavailable:false});
 nested();
 assert.deepEqual(await readKey(a.key,async()=>({...a,remoteHash:'new'})),{record:{...a,remoteHash:'new'},unavailable:false});
 assert.deepEqual(await readKey(b.key),{record:b,unavailable:false});
 let release,started;
 const entered=new Promise(resolve=>{started=resolve;});
 const slow=readKey(c.key,async()=>{started();return new Promise(resolve=>{release=()=>resolve(c);});});
 await entered;
 const mutate=cache.begin(c.key);mutate();release();
 assert.deepEqual(await slow,{record:null,unavailable:true,scope:'item'});
 const global=cache.begin();
 // A mutation barrier is not a quota failure and must never allow historical edge recovery.
 assert.deepEqual(await readKey(b.key),{record:null,unavailable:true});
 global();
 assert.deepEqual(await cache.read(b.key,1,stable,quota,()=>true,now),{record:null,unavailable:true,quota:true});
 assert.equal(reads,1);
 const worker=readWorkerImplementation();
 assert.match(worker,/this.drimeReadCatalog.begin\(record.key\)/);
 assert.match(worker,/this.drimeReadCatalog.begin\('drime:'\+id\)/);
});

test('short certified snapshot reuse is bounded, does not extend lifetime and never crosses revision or generation',()=>{
 const c=new CatalogReadCoalescer();
 const value={accounts:[],folders:[],items:[{key:'sample'}]};
 c.rememberVerified('g0:r1',value,1000);
 assert.strictEqual(c.getVerified('g0:r1',1001),value);
 c.rememberVerified('g0:r1',value,29000);
 assert.equal(c.getVerified('g0:r1',31000),null);
 c.rememberVerified('g0:r1',value,32000);
 assert.equal(c.getVerified('g1:r1',32001),null);
 c.rememberVerified('g1:r1',value,32002);
 assert.equal(c.getVerified('g1:r2',32003),null);
 c.rememberVerified('g1:r2',{items:['x'.repeat(2_000_001)]},32004);
 assert.equal(c.getVerified('g1:r2',32005),null);
 c.rememberVerified('g1:r2',null,32006);
 assert.equal(c.getVerified('g1:r2',32007),null);
});
test('unchanged revision renews only a valid incremental proof without another SQL read',()=>{
 const j=new CatalogRevisionJournal();
 const proof=j.certifySnapshot('r0',j.generation,0);
 assert.equal(j.renewSnapshot('wrong',proof,1),false);
 assert.equal(j.renewSnapshot('r0','guessed',1),false);
 assert.equal(j.renewSnapshot('r0',proof,240000),true);
 j.record('r0','r1',{media:['photo'],accounts:[]},400000);
 assert.deepEqual(j.collectFromSnapshot('r0','r1',proof,400001),{media:['photo'],accounts:[]});
 assert.equal(j.renewSnapshot('r0',proof,540000),false);
 const end=j.beginUntrackedMutation();end();
 assert.equal(j.renewSnapshot('r0',proof,400002),false);
 const w=readWorkerImplementation();
 const branchStart=w.indexOf('if (clientHasCurrentCatalogVersion(request.headers, etag))');
 const branchEnd=w.indexOf("if (env.CATALOG_DELTA_ENABLED === '1'",branchStart);
 assert.ok(branchStart>=0&&branchEnd>branchStart,'304 branch boundaries must exist');
 const route=w.slice(branchStart,branchEnd);
 assert.match(route,/status: 304/);
 assert.match(route,/await store\.renewCatalogProof\(revision,proof\)/);
 assert.doesNotMatch(route,/\.storage\.|listMedia\(|listFolders\(/);
});

test('unchanged quota after trash deletion and identical duplicate metadata do not invalidate catalog',async()=>{
 const w=readWorkerImplementation();
 const quota=w.slice(w.indexOf('for (const accountId of affectedAccountIds)'),w.indexOf("console.error('Quota refresh after trash delete failed'"));
 assert.match(quota,/if \(googleQuotaChanged\(account, nextQuota\)\) \{\s*await store\.applyGoogleQuotaObservations\(\[\{ account, next: nextQuota \}\]\)/);
 assert.doesNotMatch(quota,/store\.upsertGoogleAccount\(/);
 const duplicate=w.slice(w.indexOf("if (url.pathname === '/api/media/duplicates' && request.method === 'GET')"),w.indexOf("if (url.pathname === '/api/media/duplicates' && request.method === 'POST')"));
 assert.match(duplicate,/if \(JSON\.stringify\(updated\) !== JSON\.stringify\(item\)\) \{\s*await store\.updateMedia\(updated\);\s*\}/);
 const branch=duplicate.slice(duplicate.indexOf('if (JSON.stringify(updated)'),duplicate.indexOf('return Boolean(updated.sha256Checksum'));
 const run=new Function('item','updated','store','return (async()=>{'+branch+'})()');
 const item={key:'same',name:'sample.jpg',size:12,sha256Checksum:null,md5Checksum:null};
 let writes=0;
 const store={updateMedia:async()=>{writes++;}};
 await run(item,{...item},store);
 assert.equal(writes,0);
 await run(item,{...item,sha256Checksum:'confirmed'},store);
 assert.equal(writes,1);
 const source=read('worker/account-quota.ts');
 const {googleQuotaChanged,mergeGoogleQuotaObservation}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
 const current={id:'a',email:'sample',refreshToken:'x',connectedAt:'now',quotaLimit:100,quotaUsage:50};
 assert.equal(googleQuotaChanged(current,{quotaLimit:100,quotaUsage:50}),false);
 assert.equal(mergeGoogleQuotaObservation({...current,quotaUsage:60},current,{quotaLimit:100,quotaUsage:40}),null);
 assert.equal(mergeGoogleQuotaObservation({...current,lastSyncAt:'latest'},current,{quotaLimit:100,quotaUsage:40}).lastSyncAt,'latest');
});

test('G3 large certified catalogs retain a bounded entry; default cap and invalidation remain',()=>{
 const large=new CatalogReadCoalescer(8_000_000);
 const value={items:['x'.repeat(3_000_000)]};
 large.rememberVerified('g0:r1',value,1000);
 assert.strictEqual(large.getVerified('g0:r1',1001),value);
 assert.equal(large.getVerified('g0:r2',1002),null);
 large.rememberVerified('g0:r2',{items:['x'.repeat(8_000_001)]},1003);
 assert.equal(large.getVerified('g0:r2',1004),null);
});
test('G1/G2 private catalog point lookup is read-only and excludes trash',()=>{
 const w=readWorkerImplementation();
 const start=w.indexOf("if (url.pathname === '/api/catalog/item'");
 const end=w.indexOf("if (url.pathname === '/api/bootstrap'",start);
 assert.ok(start>w.indexOf('if (!authenticated) {')&&end>start);
 const route=w.slice(start,end);
 assert.match(route,/kind === 'audio' \? await store\.getAudio\(key\) : await store\.getMedia\(key\)/);
 assert.match(route,/row\.key !== key \|\| row\.trashedAt/);
 assert.match(route,/'driveTrashed' in row && row\.driveTrashed/);
 assert.match(route,/status: 503/);
 assert.match(route,/private, no-store/);
 assert.doesNotMatch(route,/\.list|\.put\(|\.delete\(|fetch\(/);
});

test('G1/G2 execute actual point route: one read, no writes, trash and outage distinguished',async()=>{
 const w=readWorkerImplementation();
 const start=w.indexOf("if (url.pathname === '/api/catalog/item'");
 const end=w.indexOf("if (url.pathname === '/api/bootstrap'",start);
 const js=stripTypeScriptTypes('async (url,request,env)=>{'+w.slice(start,end)+'}',{mode:'strip'});
 const route=new Function('googleStore','json','classifyBootstrapStorageFailure','return ('+js+')')(
   env=>env.store,(data,init)=>new Response(JSON.stringify(data),init),()=> 'storage_unavailable');
 const row={key:'file-1',name:'video.mp4',accountId:'a',remoteId:'r',size:100,mimeType:'video/mp4',uploadedAt:'2026-12-08',trashedAt:null,accountEmail:'private'};
 let reads=0,audioReads=0,current=row,fail=false;
 const store={getMedia:async()=>{reads++;if(fail)throw Error('down');return current;},getAudio:async()=>{audioReads++;return {...row,mimeType:'audio/mpeg'};}};
 const call=async(kind,key='file-1')=>route(new URL('https://example.test/api/catalog/item?kind='+kind+'&key='+key),{method:'GET'},{store});
 let res=await call('video');assert.equal(res.status,200);assert.equal((await res.json()).item.accountEmail,undefined);assert.equal(reads,1);
 res=await call('photo');assert.equal((await res.json()).item,null);
 current={...row,trashedAt:'today'};res=await call('video');assert.equal((await res.json()).item,null);
 current={...row,driveTrashed:true};res=await call('video');assert.equal((await res.json()).item,null);
 current=null;res=await call('video');assert.equal((await res.json()).item,null);
 fail=true;res=await call('video');assert.equal(res.status,503);assert.equal((await res.json()).error,'catalog_item_unavailable');
 res=await call('audio');assert.equal((await res.json()).item.mimeType,'audio/mpeg');assert.equal(audioReads,1);
 res=await call('unknown');assert.equal(res.status,400);assert.equal(reads,6);
});

test('G6 certified snapshot uses its already-read folders; exceptional repair rereads the original namespaces',()=>{
 const w=readWorkerImplementation();
 const list=w.slice(w.indexOf('  async listMedia('),w.indexOf('  async listTrashedMedia('));
 assert.match(list,/knownFolders \? Promise.resolve\(new Map/);
 assert.match(list,/if \(!knownFolders\) this.auditScan\('shared',auditOperation\+'-folders',folderEntries\)/);
 assert.match(list,/if \(knownFolders && repairRecords.length\) return this.listMedia\(auditOperation\)/);
 const snapshot=w.slice(w.indexOf('  async readCertifiedCatalogSnapshot('),w.indexOf('  async readCatalogDelta('));
 assert.match(snapshot,/await this.listMedia\('catalog-media-list', folders\)/);
});

test('G8 delivery-only account cache reuses token only within the same untracked-mutation generation',async()=>{
 const w=readWorkerImplementation();
 const start=w.indexOf('  private readonly googleDeliveryAccounts');
 const end=w.indexOf('  async markDriveFoldersHidden(',start);
 const js=stripTypeScriptTypes('class Store {\n'+w.slice(start,end)+'\n}',{mode:'strip'});
 const Store=new Function(js+';return Store')();
 const store=new Store();
 store.catalogRevisionJournal=new CatalogRevisionJournal();
 let reads=0,token='old';
 store.getStoredGoogleAccount=async()=>{reads++;return {refreshToken:token};};
 assert.deepEqual(await store.getGoogleDeliveryAccount('a'),{refreshToken:'old'});
 assert.deepEqual(await store.getGoogleDeliveryAccount('a'),{refreshToken:'old'});
 assert.equal(reads,1);
 const endMutation=store.catalogRevisionJournal.beginUntrackedMutation();token='new';
 assert.deepEqual(await store.getGoogleDeliveryAccount('a'),{refreshToken:'new'});
 endMutation();
 assert.deepEqual(await store.getGoogleDeliveryAccount('a'),{refreshToken:'new'});
 assert.equal(reads,3);
});


test('SQL recovery full response retains an already-certified base; never certifies legacy mixed reads',async()=>{
 const w=readWorkerImplementation();
 const start=w.indexOf("if (url.pathname === '/api/bootstrap' && request.method === 'GET')");
 const end=w.indexOf('    // OPFS secondary Google Drive',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes('async function route(request,url,env){'+w.slice(start,end)+'}',{mode:'strip'});
 const {negotiateCatalogBootstrap,clientHasCurrentCatalogVersion,validSnapshotCertificate}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('src/services/catalog-conditional-version.ts')+'\n'+read('src/services/catalog-delta-merge.ts').replace("import { hasVerifiedBootstrapCatalog, validSnapshotCertificate } from './catalog-conditional-version';",''),{mode:'strip'})).toString('base64'));
 const proof='22222222-2222-4222-8222-222222222222';
 const nextProof='33333333-3333-4333-8333-333333333333';
 const previousProof='11111111-1111-4111-8111-111111111111';
 let rev='r1',scans=0,deltas=0,splitReads=0,certified=true,forceRace=false;
 const media={key:'drime:fixture',accountId:'drime:primary',folderKey:null,uploadedAt:'2026-12-12T08:00:00.000Z',name:'fixture'};
 const store={
  getCatalogRevision:async()=>rev,
  readCertifiedCatalogSnapshot:async()=>{scans++;if(!certified)return null;return {revision:forceRace?'other':rev,snapshotProof:proof,accounts:[],folders:[],items:[media]};},
  listBootstrapAccounts:async()=>{splitReads++;return [];},
  listBootstrapFolders:async()=>{splitReads++;return [];},
  listBootstrapMedia:async()=>{splitReads++;return [media];},
  readCatalogDelta:async(from,p)=>{deltas++;if(rev==='r1')return {baseRevision:'wrong',revision:rev,snapshotProof:proof,mediaUpserts:[],removedMediaKeys:[],accountUpserts:[]};assert.equal(from,'r1');assert.equal(p,proof);return {baseRevision:from,revision:rev,snapshotProof:nextProof,mediaUpserts:[{...media,name:'updated'}],removedMediaKeys:[],accountUpserts:[]};}
 };
 const route=new Function('googleStore','clientHasCurrentCatalogVersion','validSnapshotCertificate','buildBootstrapCatalogResponse','classifyBootstrapStorageFailure','json','DRIVE_SCOPE',js+';return route;')(()=>store,clientHasCurrentCatalogVersion,validSnapshotCertificate,buildBootstrapCatalogResponse,classifyBootstrapStorageFailure,(x,init)=>Response.json(x,init),'fixture');
 const url=new URL('https://fixture.invalid/api/bootstrap'),env={CATALOG_DELTA_ENABLED:'1'};
 const tag=r=>'"hn-catalog-'+r+'"';
 const base={data:buildBootstrapCatalogResponse({},[],[],[media],tag('r0')),etag:tag('r0')};
 const requests=[];
 const call=(b,p,e=env)=>async opt=>{
  requests.push(opt);
  const headers=opt?{'x-hn-catalog-delta':'1','x-hn-catalog-version':b.etag,'if-none-match':b.etag,'x-hn-catalog-snapshot-proof':p}:{};
  return route(new Request(url,{headers}),url,e);
 };
 const recovered=await negotiateCatalogBootstrap(base,previousProof,call(base,previousProof),()=>true,()=>{});
 assert.deepEqual(requests,[true,false]);
 assert.equal(recovered.snapshotProof,proof);
 assert.equal(recovered.usedDelta,false);
 assert.equal(scans,1);
 assert.equal(splitReads,0);
 rev='r2';
 const current={data:recovered.payload,etag:'W/'+tag('r1')};
 const next=await negotiateCatalogBootstrap(current,recovered.snapshotProof,call(current,recovered.snapshotProof),()=>true,()=>{});
 assert.equal(next.usedDelta,true);
 assert.equal(next.payload.items[0].name,'updated');
 assert.equal(scans,1,'next registration must not require a second complete catalog read');
 assert.equal(deltas,2);
 const weakCurrent=await route(new Request(url,{headers:{'x-hn-catalog-version':'W/'+tag('r2'),'if-none-match':tag('r2')}}),url,env);
 assert.equal(weakCurrent.status,304);assert.equal(scans,1);
 const conflict=await route(new Request(url,{headers:{'x-hn-catalog-delta':'1','x-hn-catalog-version':tag('r1'),'if-none-match':tag('other'),'x-hn-catalog-snapshot-proof':proof}}),url,env);
 assert.equal(conflict.status,200);assert.equal(deltas,2);assert.equal(scans,2);
 const legacy=()=>route(new Request(url),url,env);
 certified=false;
 assert.equal((await legacy()).headers.get('x-hn-catalog-snapshot-proof'),null);
 assert.equal(splitReads,3);
 certified=true;forceRace=true;
 assert.equal((await legacy()).headers.get('x-hn-catalog-snapshot-proof'),null);
 forceRace=false;
 assert.equal((await route(new Request(url),url,{})).headers.get('x-hn-catalog-snapshot-proof'),null);
});


test('SQL-05A scopes only Drime committed media invalidations to the Drime account',()=>{
 const worker=readWorkerImplementation();
 for(const [start,end] of [
  ['  async finishDrimeDisplayPreview(','  private readonly drimeDisplayRecoveryAdmission'],
  ['  async recoverDrimeDisplayPreview(','  // Read-only remote reconciliation'],
  ['  async controlDrimeDirectV2(','  async getDrimeUpload('],
  ['  async finishDrimeUpload(','  async abortDrimeUpload('],
 ]){
  const a=worker.indexOf(start),b=worker.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);
  const section=worker.slice(a,b);
  assert.equal((section.match(/this\.driveRunCache\.clearForAccount\('drime:primary'\)/g)||[]).length,1);
  assert.doesNotMatch(section,/this\.driveRunCache\.clear\(\)/);
  assert.match(section,/this\.catalogRevisionJournal\.record\(/);
  assert.match(section,/this\.notifyCatalogChanged\(\)/);
 }
 assert.equal((worker.match(/this\.driveRunCache\.clearForAccount\(/g)||[]).length,4);
 assert.match(worker,/if \(record\.accountId === account\.id && record\.remoteId\)/);
});


test('GEN02 Google page barriers preserve warm and in-flight Drime descriptors without weakening full catalog continuity',async()=>{
 const j=new CatalogRevisionJournal();const {DrimeReadCatalogMemory}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('integrations/drime/read-catalog-memory.ts'),{mode:'transform'})).toString('base64'));
 const cache=new DrimeReadCatalogMemory();const item={key:'drime:1',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'a',size:100};
 const cold={...item,key:'drime:2',remoteId:'2'};let loads=0,release;
 const readKey=(key,load)=>{const gen=j.drimeGeneration;return cache.read(key,gen,()=>j.isDrimeQuiescent(gen),()=>{loads++;return load();},()=>false,1000);};
 cache.seed([item],j.drimeGeneration,cache.stamp,()=>j.isQuiescent(j.generation),0);
 const proof=j.certifySnapshot('base',j.generation,0);const pending=readKey(cold.key,()=>new Promise(resolve=>release=resolve));
 for(let i=0;i<400;i++){
  const end=j.beginUntrackedMutation('google-only');assert.equal(j.isQuiescent(j.generation),false);assert.equal(j.isDrimeQuiescent(j.drimeGeneration),true);
  assert.deepEqual((await readKey(item.key,()=>{throw Error('warm lookup')})).record,item);end();end();
 }
 assert.equal(j.renewSnapshot('base',proof,1000),false);release(cold);assert.deepEqual((await pending).record,cold);assert.equal(loads,1);
 const google=j.beginUntrackedMutation('google-only'),global=j.beginUntrackedMutation();assert.equal(j.isDrimeQuiescent(j.drimeGeneration),false);assert.equal((await readKey(item.key,()=>{throw Error('global blocked')})).unavailable,true);
 google();assert.equal(j.isDrimeQuiescent(j.drimeGeneration),false);global();assert.equal(j.isDrimeQuiescent(j.drimeGeneration),true);
 assert.equal((await readKey(item.key,async()=>null)).missing,true);assert.equal(loads,2);
 const worker=readWorkerImplementation();const getter=worker.slice(worker.indexOf('  async getDrimeReadableMedia('),worker.indexOf('  async getMedia('));
 assert.match(getter,/catalogRevisionJournal\.drimeGeneration/);assert.match(getter,/isDrimeQuiescent\(generation\)/);
});


test('GEN02B actual finish, nested deletion and account writers preserve Drime only for Google keys',async()=>{
 const w=readWorkerImplementation();
 const extract=name=>{const start=w.indexOf('  async '+name+'(');return w.slice(start,w.indexOf('\n  }',start)+4);};
 const gateStart=w.indexOf('  protected historyEnabled()');
 assert.ok(gateStart>0);
 const gate=w.slice(gateStart,w.indexOf('\n',gateStart));
 const folderStart=w.indexOf('  protected async writeFolderCatalog(');
 assert.ok(folderStart>0);
 const folderWriter=w.slice(folderStart,w.indexOf('\n  }',folderStart)+4);
 const {writeFolderStructure,commitTrackedMediaChange,CATALOG_HISTORY_KEY,emptyHistory,collectHistory}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/catalog-durable-history.ts'),{mode:'strip'})).toString('base64'));
 const body=[gate,folderWriter,...['finishDriveSync','deleteMedia','upsertGoogleAccount'].map(extract)].join('\n');
 const js=stripTypeScriptTypes('class Store {\n'+body+'\n}',{mode:'strip'});
 const deps={writeFolderStructure,commitTrackedMediaChange,CATALOG_REVISION_KEY:'revision',MEDIA_PREFIX:'media:',FOLDER_PREFIX:'folder:',ACCOUNT_PREFIX:'account:',DRIVE_FOLDER_PARENT_PREFIX:'parent:',HIDDEN_DRIVE_FOLDER_PREFIX:'hidden:',expandHiddenDriveDescendants:()=>new Set(),projectHiddenDriveSyncFlags:()=>({}),shouldRemoveHiddenDriveMedia:r=>r.hidden===true,shouldRemoveStaleDriveMedia:r=>r.stale===true,shouldRemoveHiddenDriveFolder:()=>false,shouldRemoveStaleDriveFolder:()=>false,projectFinishedDriveSyncAccount:a=>a,projectMediaIndexedDeleteKeys:k=>[k],remoteMediaIndexKey:()=> 'index:x'};
 const Store=new Function(...Object.keys(deps),js+'\nreturn Store;')(...Object.values(deps));
 const simulate=async(rows,accountId='google-1',fail=false)=>{
  const store=new Store();const j=store.catalogRevisionJournal=new CatalogRevisionJournal(),original=j.drimeGeneration;
  const seen=[];const observe=(key)=>{assert.equal(j.isQuiescent(j.generation),false);seen.push([key,j.isDrimeQuiescent(j.drimeGeneration)]);};
  store.driveRunCache={clear(){}};store.auditPoint=()=>{};store.auditScan=()=>{};store.catalogChanged=async()=>observe('revision');store.notifyCatalogChanged=()=>observe('notify');store.getHiddenDriveFolderIds=async()=>new Set();store.getStoredGoogleAccount=async()=>({id:accountId});
  store.ctx={storage:{list:async({prefix})=>prefix==='media:'?rows:new Map(),get:async key=>rows.get(key),put:async key=>observe(key),delete:async key=>{observe(Array.isArray(key)?key[0]:key);if(fail)throw Error('storage failure');}}};
  if(fail)await assert.rejects(store.finishDriveSync(accountId,'root','run'),/storage failure/);else await store.finishDriveSync(accountId,'root','run');
  assert.equal(j.isQuiescent(j.generation),true);assert.equal(j.isDrimeQuiescent(j.drimeGeneration),true);return {seen,changed:j.drimeGeneration!==original};
 };
 const normal=await simulate(new Map([['media:g1',{key:'g1',hidden:true}],['media:g2',{key:'g2',stale:true}]]));assert.equal(normal.changed,false);assert.ok(normal.seen.every(([,stable])=>stable));
 const malformed=await simulate(new Map([['media:drime:x',{key:'other',stale:true}]]));assert.equal(malformed.changed,true);assert.ok(malformed.seen.some(([key,stable])=>key==='media:drime:x'&&!stable));
 const nested=await simulate(new Map([['media:drime:x',{key:'drime:x',hidden:true}]]));assert.equal(nested.changed,true);assert.ok(nested.seen.some(([key,stable])=>key==='media:drime:x'&&!stable));
 assert.equal((await simulate(new Map(), 'drime:primary')).changed,true);
 assert.equal((await simulate(new Map([['media:drime:x',{key:'other',stale:true}]]),'google-1',true)).changed,true);
 // Real gate-on stale catalog deletion: a later failed commit cannot leave
 // the earlier deletion with a stale durable revision, or touch other rows.
 const store=new Store();store.env={CATALOG_DURABLE_HISTORY_WRITE_ENABLED:'1'};
 store.catalogRevisionJournal=new CatalogRevisionJournal();store.driveRunCache={clear(){}};store.auditPoint=()=>{};store.auditScan=()=>{};store.getHiddenDriveFolderIds=async()=>new Set();store.getStoredGoogleAccount=async()=>null;
 let notices=0;store.notifyCatalogChanged=()=>notices++;store.catalogChanged=async()=>{throw Error('unexpected legacy revision');};
 const disk=new Map([['revision','r0'],[CATALOG_HISTORY_KEY,emptyHistory('r0')],['media:a',{key:'a',stale:true}],['media:b',{key:'b',stale:true}],['media:keep',{key:'keep'}]]);
 let fail=true;store.ctx={storage:{list:async({prefix})=>new Map([...disk].filter(([k])=>k.startsWith(prefix))),transaction:async fn=>{const copy=new Map(disk);await fn({get:async k=>copy.get(k),put:async(k,v)=>{if(typeof k==='string')copy.set(k,v);else for(const [key,value] of Object.entries(k))copy.set(key,value);},delete:async keys=>{for(const k of keys){if(fail&&k==='media:b')throw Error('second mutation failed');copy.delete(k);}}});disk.clear();for(const [k,v] of copy)disk.set(k,v);}}};
 await assert.rejects(store.finishDriveSync('google-1','root','run'),/second mutation failed/);assert.equal(disk.has('media:a'),false);assert.equal(disk.has('media:b'),true);assert.equal(disk.has('media:keep'),true);assert.equal(notices,1);assert.notEqual(disk.get('revision'),'r0');assert.equal(collectHistory(disk.get(CATALOG_HISTORY_KEY),'r0',disk.get('revision')),null);
 fail=false;const result=await store.finishDriveSync('google-1','root','run');assert.equal(result.removedMedia,1);assert.equal(disk.has('media:b'),false);assert.equal(disk.has('media:keep'),true);assert.equal(notices,2);
});


test('CAT01 unchanged certified catalog and duplicate projections retain exact revision without age expiry',()=>{
 const c=new CatalogReadCoalescer(8_000_000,true),snapshot={accounts:[],folders:[],items:[{key:'one'}]};
 c.rememberVerified('g0:r1',snapshot,1000);
 const later=1000+365*24*60*60*1000;
 for(let i=0;i<60;i++)assert.strictEqual(c.getVerified('g0:r1',later+i*60000),snapshot);
 assert.equal(c.getVerified('g0:r2',later),null);
 c.rememberVerified('g0:r2',snapshot,later);
 assert.equal(c.getVerified('g1:r2',later+1),null);
 c.rememberVerified('g1:r2',{items:['x'.repeat(8_000_001)]},later);assert.equal(c.getVerified('g1:r2',later+1),null);
 c.rememberVerified('g1:r2',snapshot,later);assert.equal(c.getVerified('g1:r2',later-1),null);
 const w=readWorkerImplementation();assert.match(w,/duplicateUploadReads = new CatalogReadCoalescer<MediaRecord\[\]>\(8_000_000,true\)/);
 assert.match(w,/certifiedSnapshotReads = new CatalogReadCoalescer<\{ accounts: PublicGoogleAccount\[\]; folders: FolderRecord\[\]; items: MediaRecord\[\] \} \| null>\(8_000_000,true\)/);
});

test('CAT01 trash exact revision survives age, but changed revision and generation remain fail closed',async()=>{
 const {TrashSnapshotCache}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/catalog-read-coalescer.ts'),{mode:'transform'})).toString('base64'));
 const cache=new TrashSnapshotCache();const rows=[{key:'trashed',trashedAt:'yesterday'}];let pointReads=0,chainReads=0;
 const chain=()=>{chainReads++;return ['live'];},points=async()=>{pointReads++;return [{key:'live'}];};
 cache.remember(1,'r1',rows,1000);
 assert.strictEqual(await cache.reuse(1,'r1',chain,points,365*86400000),rows);assert.equal(pointReads+chainReads,0);
 assert.equal(await cache.reuse(1,'r2',chain,points,365*86400000),null);
 assert.equal(await cache.reuse(2,'r1',chain,points,2000),null);
 assert.strictEqual(await cache.reuse(1,'r2',chain,points,2000),rows);assert.equal(pointReads,1);
 assert.equal(await cache.reuse(1,'r2',()=>['trashed'],points,2000),null);
 assert.equal(await cache.reuse(1,'r1',chain,points,999),null);
});


test('CAT02C2 quota writer stays identical by default, optional durable history is in its actual transaction',async()=>{
 const w=readWorkerImplementation();const s=w.indexOf('  async applyGoogleQuotaObservations('),e=w.indexOf('  async listGoogleAccounts(',s);
 const js=stripTypeScriptTypes('class Store {\n'+w.slice(s,e)+'\n}',{mode:'strip'});
 const {writeTrackedCatalogRevision,CATALOG_HISTORY_KEY,emptyHistory,collectHistory}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/catalog-durable-history.ts'),{mode:'strip'})).toString('base64'));
 const Store=new Function('ACCOUNT_PREFIX','CATALOG_REVISION_KEY','mergeGoogleQuotaObservation','writeTrackedCatalogRevision',js+';return Store;')('account:','revision',(current,account,next)=>current.quotaUsage===next.quotaUsage?null:{...current,...next},writeTrackedCatalogRevision);
 const store=new Store();let disk=new Map([['revision','r0'],['account:a',{id:'a',quotaUsage:1}],[CATALOG_HISTORY_KEY,emptyHistory('r0')]]),reads=0,historyWrites=0,events=0,fail=false;
 store.catalogRevisionJournal={record(){events++;}};store.notifyCatalogChanged=()=>events++;
 store.ctx={storage:{transaction:async callback=>{const copy=new Map(disk);const result=await callback({get:async k=>{if(k===CATALOG_HISTORY_KEY)reads++;return Array.isArray(k)?new Map(k.map(id=>[id,copy.get(id)])):copy.get(k);},put:async(k,v)=>{if(typeof k==='string')copy.set(k,v);else for(const [id,value] of Object.entries(k)){if(id===CATALOG_HISTORY_KEY){historyWrites++;if(fail)throw Error('history rollback');}copy.set(id,value);}}});disk=copy;return result;}}};
 const observe=async n=>store.applyGoogleQuotaObservations([{account:{id:'a'},next:{quotaUsage:n}}]);
 await observe(1);assert.equal(events,0);await observe(2);assert.equal(reads+historyWrites,0);assert.equal(events,2);
 const base=disk.get('revision');disk.set(CATALOG_HISTORY_KEY,emptyHistory(base));store.env={CATALOG_DURABLE_HISTORY_WRITE_ENABLED:'1'};
 await observe(2);assert.equal(reads,0);await observe(3);assert.equal(reads,1);assert.equal(historyWrites,1);assert.deepEqual(collectHistory(disk.get(CATALOG_HISTORY_KEY),base,disk.get('revision')),{media:[],accounts:['a']});
 const before=new Map(disk);fail=true;await assert.rejects(observe(4),/history rollback/);assert.deepEqual(disk,before);assert.equal(events,4);
});


test('CAT02D4 real snapshot/delta reader after simulated restart: six changes in 12000 rows, no full scan',async()=>{
 const load=async path=>import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read(path),{mode:'strip'})).toString('base64'));
 const history=await load('worker/catalog-durable-history.ts');
 const {hasReadableCatalogShape,applyCertifiedCatalogDelta}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('src/services/catalog-conditional-version.ts')+'\n'+read('src/services/catalog-delta-merge.ts').replace("import { hasVerifiedBootstrapCatalog, validSnapshotCertificate } from './catalog-conditional-version';",''),{mode:'strip'})).toString('base64'));
 const {projectPublicGoogleAccounts}=await load('worker/account-views.ts');
 const {projectDeltaMedia,projectDeltaFolders}=await load('worker/catalog-views.ts');
 const w=readWorkerImplementation();
 const methods=w.slice(w.indexOf('  async readCertifiedCatalogSnapshot('),w.indexOf('  async renewCatalogProof('));
 const gate=w.slice(w.indexOf('  protected historyEnabled()'),w.indexOf('\n',w.indexOf('  protected historyEnabled()')));
 const js=stripTypeScriptTypes('class Store {\n'+methods+'\n'+gate+'\n}',{mode:'strip'});
 const deps={hasReadableCatalogShape,projectPublicGoogleAccounts,projectDeltaMedia,projectDeltaFolders,readDeltaRows:history.readDeltaRows,CATALOG_REVISION_KEY:'revision',MEDIA_PREFIX:'media:',ACCOUNT_PREFIX:'account:',FOLDER_PREFIX:'folder:',certifyDurableFullSnapshot:history.certifyDurableFullSnapshot,verifyDurableSnapshotProof:history.verifyDurableSnapshotProof,collectDurableCertifiedChange:history.collectDurableCertifiedChange,issueDurableSnapshotProof:history.issueDurableSnapshotProof};
 const Store=new Function(...Object.keys(deps),js+'\nreturn Store;')(...Object.values(deps));
 const secret='synthetic-dedicated-secret-for-catalog-tests-123';
 let disk=new Map([['revision','r0']]);
 const account={id:'a',email:'a@example.invalid',refreshToken:'synthetic-secret',quotaLimit:100000,quotaUsage:1};
 disk.set('account:a',account);
 for(let i=0;i<12000;i++){const key='m'+i;disk.set('media:'+key,{key,accountId:'a',folderKey:null,uploadedAt:new Date(Date.UTC(2026,0,1)+i*1000).toISOString(),name:key});}
 const counts={reads:0,scans:0,rows:0,writes:0};
 const readKey=async(keys,map=disk)=>{if(Array.isArray(keys)){counts.reads+=keys.length;return new Map(keys.filter(k=>map.has(k)).map(k=>[k,map.get(k)]));}counts.reads++;return map.get(keys);};
 const scan=prefix=>{counts.scans++;const rows=[...disk].filter(([k])=>k.startsWith(prefix)).map(([,v])=>v);counts.rows+=rows.length;return rows;};
 const storage={get:k=>readKey(k),transaction:async fn=>{const copy=new Map(disk);const out=await fn({get:k=>readKey(k,copy),put:async(k,v)=>{if(typeof k==='string'){counts.writes++;copy.set(k,v);}else for(const [key,value] of Object.entries(k)){counts.writes++;copy.set(key,value);}},delete:async keys=>{for(const k of keys)copy.delete(k);}});disk=copy;return out;}};
 const make=env=>{const store=new Store();store.env=env;store.ctx={storage};store.catalogRevisionJournal=new CatalogRevisionJournal();store.certifiedSnapshotReads=new CatalogReadCoalescer(8_000_000,true);store.drimeReadCatalog={stamp:0,seed(){}};store.getCatalogRevision=()=>storage.get('revision');store.listGoogleAccounts=async()=>projectPublicGoogleAccounts(scan('account:'));store.listFolders=async()=>scan('folder:');store.listMedia=async()=>scan('media:').filter(r=>!r.trashedAt).sort((a,b)=>b.uploadedAt.localeCompare(a.uploadedAt));return store;};
 const off=make({CATALOG_DURABLE_ARM_ENABLED:'1',CATALOG_DURABLE_PROOF_SECRET:secret});
 const armed=await off.readCertifiedCatalogSnapshot();assert.equal(armed.revision,'r0');assert.match(armed.snapshotProof,/^[0-9a-f-]{36}$/);assert.equal(disk.get(history.CATALOG_HISTORY_KEY).blocked,true);
 const env={CATALOG_DURABLE_HISTORY_WRITE_ENABLED:'1',CATALOG_DURABLE_PROOF_SECRET:secret};
 const first=await make(env).readCertifiedCatalogSnapshot();assert.ok(first);assert.match(first.snapshotProof,/^c1\.[a-f0-9]{64}$/);assert.equal(first.items.length,12000);
 const base=buildBootstrapCatalogResponse({},first.accounts,first.folders,first.items,'"hn-catalog-'+first.revision+'"');
 const changed=Array.from({length:6},(_,i)=>'m'+i);
 await history.commitTrackedMediaChange(storage,'revision',changed,async tx=>{for(const k of changed){const r=await tx.get('media:'+k);await tx.put('media:'+k,{...r,name:'updated-'+k});}});
 const before={...counts};const restarted=make(env);
 const delta=await restarted.readCatalogDelta(first.revision,first.snapshotProof);
 assert.ok(delta);assert.equal(delta.mediaUpserts.length,6);assert.equal(counts.scans,before.scans);assert.equal(counts.rows,before.rows);assert.equal(counts.writes,before.writes);assert.equal(counts.reads-before.reads,12);
 const tag='"hn-catalog-'+delta.revision+'"';const applied=applyCertifiedCatalogDelta(base,'"hn-catalog-'+first.revision+'"',first.snapshotProof,{kind:'catalog-delta-v1',...delta},tag);assert.ok(applied);
 const full=await make(env).readCertifiedCatalogSnapshot();assert.deepEqual(applied.data.items,full.items);
 assert.equal(await restarted.readCatalogDelta(first.revision,'c1.'+'0'.repeat(64)),null);
 disk.set(history.CATALOG_BARRIER_KEY,{version:1,active:['pending']});assert.equal(await restarted.readCatalogDelta(first.revision,first.snapshotProof),null);
 disk.set(history.CATALOG_BARRIER_KEY,{version:1,active:[]});
 // Exercise the real atomic folder writer and the negotiated reader.
 const added={key:'11111111-1111-4111-8111-111111111111',name:'New',parentKey:null,createdAt:'2026-12-13T12:00:00Z',sortOrder:1};
 const folderBase=disk.get('revision');const folderProof=await history.issueDurableSnapshotProof(folderBase,'havana-cloud',secret);
 await history.writeFolderCreation(storage,'revision','folder:',added,true);
 const beforeFolder={...counts};
 assert.equal(await restarted.readCatalogDelta(folderBase,folderProof),null);
 const folderDelta=await restarted.readCatalogDelta(folderBase,folderProof,true);
 assert.ok(folderDelta);assert.deepEqual(folderDelta.folderUpserts,[added]);assert.deepEqual(folderDelta.mediaUpserts,[]);
 assert.equal(counts.scans,beforeFolder.scans);assert.equal(counts.rows,beforeFolder.rows);assert.equal(counts.writes,beforeFolder.writes);
 const mergedFolder=applyCertifiedCatalogDelta(applied.data,tag,delta.snapshotProof,{kind:'catalog-delta-v1',...folderDelta},'"hn-catalog-'+folderDelta.revision+'"');
 assert.ok(mergedFolder);assert.deepEqual(mergedFolder.data.folders,[added]);assert.equal(mergedFolder.data.items.length,12000);
 const largeBase=disk.get('revision');const largeProof=folderDelta.snapshotProof;
 const moved=Array.from({length:400},(_,i)=>'m'+i);
 await history.applyTrackedMediaProjection(storage,'revision','media:',moved,r=>({...r,folderKey:added.key}),async()=>true,()=>{},32);
 assert.equal(await restarted.readCatalogDelta(largeBase,largeProof,true),null);
 const beforeLarge={...counts};
 const largeDelta=await restarted.readCatalogDelta(largeBase,largeProof,true,true);
 assert.ok(largeDelta);assert.equal(largeDelta.largeDelta,true);assert.equal(largeDelta.mediaUpserts.length,400);
 assert.equal(counts.scans,beforeLarge.scans);assert.equal(counts.writes,beforeLarge.writes);assert.equal(counts.reads-beforeLarge.reads,407);
 const mergedLarge=applyCertifiedCatalogDelta(mergedFolder.data,mergedFolder.etag,largeProof,{kind:'catalog-delta-v1',...largeDelta},'"hn-catalog-'+largeDelta.revision+'"');
 assert.ok(mergedLarge);assert.equal(mergedLarge.data.items.filter(r=>r.folderKey===added.key).length,400);
 assert.equal(mergedLarge.data.items.length,12000);
 await history.writeFolderStructure(storage,'revision',{'folder:new':{key:'new'}},true);
 assert.equal(await restarted.readCatalogDelta(first.revision,first.snapshotProof),null);
 console.info('CAT02D4 synthetic delta: 6 changed records, 12 point reads, 0 scans, 0 writes; full media rows 12000');
});


test('CAT02E1 authenticated readiness route returns only boolean, no scan or mutation',async()=>{
 const w=readWorkerImplementation();
 const begin=w.indexOf("    if(url.pathname==='/api/admin/catalog-history-status'");
 const end=w.indexOf("    if(url.pathname==='/api/catalog/events'",begin);
 assert.ok(begin>w.indexOf('if (!authenticated) {')&&end>begin);
 assert.match(w,/async durableArmReady\(\)\{return this.ctx.storage.transaction\(inspectDurableArm\);\}/);
 const source=w.slice(begin,end);
 assert.doesNotMatch(source,/\.list\(|\.put\(|\.delete\(|fetch\(/);
 let state=true,fail=false,calls=0;
 const route=new Function('googleStore','json','return async function(request,url,env){'+source+'}')(()=>({durableArmReady:async()=>{calls++;if(fail)throw Error('private');return state;}}),(body,init)=>Response.json(body,init));
 const url=new URL('https://fixture.invalid/api/admin/catalog-history-status');
 const call=()=>route(new Request(url),url,{});
 let response=await call();assert.deepEqual(await response.json(),{ready:true});assert.match(response.headers.get('cache-control'),/no-store/);
 state=false;response=await call();assert.deepEqual(await response.json(),{ready:false});
 fail=true;response=await call();assert.equal(response.status,503);assert.deepEqual(await response.json(),{ready:false});assert.equal(calls,3);
});


test('SQL06B2B catalog diagnostic exposes only fixed proof category and header presence',()=>{
 const w=readWorkerImplementation();
 const line=w.split('\n').find(x=>x.includes("console.info('hn-catalog-request'"));
 assert.ok(line);
 const samples=[];
 const emit=new Function('request','console',line);
 for(const [headers,expected] of [
 [{},{delta:false,base:false,proof:'absent',native:false}],
 [{'x-hn-catalog-delta':'1','x-hn-catalog-version':'private-revision','x-hn-catalog-snapshot-proof':'c1.private-proof'},{delta:true,base:true,proof:'signed',native:false}],
 [{'if-none-match':'private-revision','x-hn-catalog-snapshot-proof':'private-proof'},{delta:false,base:true,proof:'other',native:false}],
 [{'user-agent':'okhttp/private-agent-version'},{delta:false,base:false,proof:'absent',native:true}]
 ]){
  emit(new Request('https://fixture.invalid/api/bootstrap',{headers}),{info:(name,payload)=>samples.push({name,payload})});
  assert.deepEqual(samples.at(-1),{name:'hn-catalog-request',payload:expected});
 }
 assert.doesNotMatch(JSON.stringify(samples),/private-revision|private-proof/);
 const outcome=w.split('\n').find(x=>x.includes("console.info('hn-catalog-delta-result'"));
 assert.ok(outcome);
 const report=new Function('delta','console',outcome);
 for(const delta of [null,{revision:'private-revision'}]){
  report(delta,{info:(name,payload)=>samples.push({name,payload})});
  assert.deepEqual(samples.at(-1),{name:'hn-catalog-delta-result',payload:{ok:!!delta}});
 }
 assert.doesNotMatch(JSON.stringify(samples),/private-revision|private-proof|private-agent-version/);
 const history=read('worker/catalog-durable-history.ts');
 assert.match(history,/console.info\('hn-catalog-proof-issued',\{signed:!!snapshotProof,mode\}\)/);
});


const nativeMaintenance = await import('data:text/javascript;base64,' + Buffer.from(
 stripTypeScriptTypes(read('worker/native-maintenance.ts'),{mode:'strip'})
).toString('base64'));

test('NAT-SQL-01 exact saved identities: bounded reads, no scan, no write, unchanged old absence semantics',async()=>{
 const {readNativeMaintenance}=nativeMaintenance;
 const data=new Map();
 for(let i=1;i<=9155;i++)data.set('media:key-'+i,{
  key:'key-'+i,accountId:'a',remoteId:'r-'+i,name:'clip.mp4',mimeType:'video/mp4',
  size:500,uploadedAt:'2026-12-01',accountEmail:'private@example.invalid',folderKey:null
 });
 data.set('revision','r1');data.set('barrier',true);
 data.delete('media:key-3');
 data.set('media:key-4',{...data.get('media:key-4'),trashedAt:'2026-12-02'});
 data.set('media:key-5',{...data.get('media:key-5'),driveTrashed:true});
 data.set('media:key-6',{...data.get('media:key-6'),mimeType:'image/png'});
 let reads=0,mediaReads=0,transactions=0;
 const get=async keys=>{
  if(Array.isArray(keys)){
   assert.ok(keys.length<=64);assert.ok(keys.every(k=>k.startsWith('media:key-')));
   mediaReads+=keys.length;reads+=keys.length;
   return new Map(keys.filter(k=>data.has(k)).map(k=>[k,data.get(k)]));
  }
  reads++;return data.get(keys);
 };
 const storage={get,transaction:async f=>{transactions++;return f({get});}};
 const keys=Array.from({length:400},(_,i)=>'key-'+(i+1));
 let revision=null;const items=[];
 for(let offset=0;offset<keys.length;offset+=64){
  const result=await readNativeMaintenance(storage,'revision','media:',{keys:keys.slice(offset,offset+64),revision},
   ()=>true,async tx=>await tx.get('barrier')===true);
  assert.ok(result);revision=result.revision;items.push(...result.items);
 }
 assert.equal(transactions,7);assert.equal(mediaReads,400);assert.equal(reads,421);
 assert.equal(items.length,400);
 assert.deepEqual(items[2],{key:'key-3',state:'absent'});
 assert.deepEqual(items[3],{key:'key-4',state:'absent'});
 assert.equal(items[4].state,'present');assert.equal(items[4].item.driveTrashed,true);
 assert.equal(items[5].state,'present');assert.equal(items[5].item.mimeType,'image/png');
 assert.equal(items[0].item.accountEmail,undefined);
 assert.equal(items[0].item.folderKey,undefined);
});

test('NAT-SQL-01 rejects corruption, conflicting revision, barriers and failures without negative evidence',async()=>{
 const {readNativeMaintenance}=nativeMaintenance;
 const data=new Map([['revision','r1'],['media:a',{key:'a',accountId:'a'}]]);
 let changed=false,corrupt=false,stable=true,clear=true,fail=false;
 const get=async keys=>{
  if(fail)throw Error('storage down');
  if(Array.isArray(keys))return new Map([['media:a',corrupt?{key:'wrong'}:data.get('media:a')]]);
  return data.get(keys);
 };
 const storage={get,transaction:async f=>{const result=await f({get});if(changed)data.set('revision','r2');return result;}};
 const call=(revision=null)=>readNativeMaintenance(storage,'revision','media:',{keys:['a'],revision},()=>stable,async()=>clear);
 assert.equal((await call()).items[0].state,'present');
 assert.equal(await call('stale'),null);
 corrupt=true;assert.equal(await call(),null);corrupt=false;
 clear=false;assert.equal(await call(),null);clear=true;
 stable=false;assert.equal(await call(),null);stable=true;
 changed=true;assert.equal(await call(),null);changed=false;
 fail=true;await assert.rejects(call(),/storage down/);
});

test('NAT-SQL-01 endpoint is authenticated, origin-bound, bounded and fail-closed',async()=>{
 const {handleNativeMaintenance,parseMaintenanceQuery}=nativeMaintenance;
 const worker=readWorkerImplementation();
 const route=worker.indexOf("if(url.pathname==='/api/catalog/maintenance')");
 assert.ok(route>worker.indexOf('if (!authenticated) {'));
 assert.match(worker,/readNativeMaintenance\(this\.ctx\.storage,CATALOG_REVISION_KEY,MEDIA_PREFIX,query,\(\)=>this\.historyEnabled\(\)&&this\.catalogRevisionJournal\.isQuiescent\(g\),async tx=>canRecoverCatalogHistory\(await tx\.get\(CATALOG_BARRIER_KEY\)\)\)/);
 const url='https://fixture.invalid/api/catalog/maintenance';
 let calls=0;
 const call=(body,origin='https://fixture.invalid',method='POST')=>handleNativeMaintenance(
  new Request(url,{method,headers:{origin,'content-type':'application/json'},...(method==='POST'?{body}: {})}),
  async q=>{calls++;return q.revision==='wrong'?null:{revision:'r1',items:q.keys.map(key=>({key,state:'absent'}))};});
 for(const input of [null,{}, {keys:[],revision:null},{keys:['a','a'],revision:null},
  {keys:['bad\u0000'],revision:null},{keys:Array.from({length:65},(_,i)=>String(i)),revision:null},
  {keys:['a']},{keys:['a'],revision:'bad rev'}]){
  assert.equal(parseMaintenanceQuery(input),null);
  assert.equal((await call(JSON.stringify(input))).status,400);
 }
 assert.equal((await call('x'.repeat(210001))).status,400);
 assert.equal((await call('{}','https://other.invalid')).status,403);
 assert.equal((await call('',undefined,'GET')).status,405);
 assert.equal(calls,0);
 const ok=await call(JSON.stringify({keys:['a'],revision:null}));
 assert.equal(ok.status,200);assert.match(ok.headers.get('cache-control'),/private, no-store/);
 assert.deepEqual(await ok.json(),{revision:'r1',items:[{key:'a',state:'absent'}]});
 assert.equal((await call(JSON.stringify({keys:['a'],revision:'wrong'}))).status,503);
 assert.equal(calls,2);
});

test('SQL07B3 registerFolder owns the existing live mutation barrier and notification; updates retain structural path',()=>{
 const w=readWorkerImplementation();
 const create=w.slice(w.indexOf('  async registerFolder('),w.indexOf('  async updateFolder('));
 assert.match(create,/beginUntrackedMutation\(\)/);
 assert.match(create,/await writeFolderCreation\(this.ctx.storage,CATALOG_REVISION_KEY,FOLDER_PREFIX,record,this.historyEnabled\(\)\)/);
 assert.ok(create.indexOf('await writeFolderCreation(')<create.indexOf('this.notifyCatalogChanged()'));
 assert.match(create,/finally \{ endCatalogMutation\(\); \}/);
 const update=w.slice(w.indexOf('  async updateFolder('),w.indexOf('  async updateFolders('));
 assert.match(update,/await this.writeFolderCatalog\(/);
 assert.doesNotMatch(update,/writeFolderCreation\(/);
});
