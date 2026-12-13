import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const source=readFileSync(new URL('../worker/catalog-durable-history.ts',import.meta.url),'utf8');
const {HISTORY_LIMITS,emptyHistory,parseHistory,appendHistory,blockHistory,resetHistoryAfterRecovery,collectHistory,CATALOG_HISTORY_KEY,writeTrackedCatalogRevision,CATALOG_BARRIER_KEY,parseCatalogBarrier,beginDurableCatalogMutation,finishDurableCatalogMutation,canRecoverCatalogHistory,writeAtomicStructureRevision,writeFolderStructure,writeFolderCreation,writeAtomicMediaRevision,applyTrackedMediaProjection,commitTrackedMediaChange,projectSyncHistoryKeys,recoverDurableCatalogHead,issueDurableSnapshotProof,verifyDurableSnapshotProof,collectDurableCertifiedChange,armDurableCatalog,prepareDurableSnapshotHead,certifyDurableFullSnapshot,inspectDurableArm,readDeltaRows}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
const change=(key='photo')=>({media:[key],accounts:[]});
const restart=value=>JSON.parse(JSON.stringify(value));

test('CAT02B durable history survives serialization and 800 commits, no time expiry',()=>{
 let h=emptyHistory('r0');
 for(let i=0;i<800;i++)h=appendHistory(h,'r'+i,'r'+(i+1),change('photo-'+(i%64)));
 h=restart(h);assert.equal(h.edges.length,800);assert.equal(h.head,'r800');
 assert.equal(collectHistory(h,'r0','r800').media.length,64);
 assert.equal(collectHistory(h,'r700','r800').media.length,64);
 assert.equal(collectHistory(h,'r0','r799'),null);
 assert.equal(collectHistory(h,'r800','r800'),null);
 assert.equal(collectHistory(h,'unknown','r800'),null);
 assert.ok(new TextEncoder().encode(JSON.stringify(h)).length<=HISTORY_LIMITS.serializedBytes);
});

test('CAT02B capacity prunes complete edges, not individual keys; oversized delta fails closed',()=>{
 let h=emptyHistory('r0');
 for(let i=0;i<1100;i++)h=appendHistory(h,'r'+i,'r'+(i+1),change('p'));
 assert.equal(h.edges.length,1024);assert.equal(collectHistory(h,'r0','r1100'),null);
 assert.deepEqual(collectHistory(h,'r76','r1100'),change('p'));
 let large=emptyHistory('v0');
 for(let i=0;i<400;i++)large=appendHistory(large,'v'+i,'v'+(i+1),change('é'.repeat(1000)+i));
 assert.ok(new TextEncoder().encode(JSON.stringify(large)).length<=HISTORY_LIMITS.serializedBytes);
 assert.ok(large.edges.length<400);assert.equal(collectHistory(large,'v0','v400'),null);
 let distinct=emptyHistory('d0');
 for(let i=0;i<129;i++)distinct=appendHistory(distinct,'d'+i,'d'+(i+1),change('p'+i));
 assert.equal(collectHistory(distinct,'d0','d129'),null);
 assert.equal(collectHistory(distinct,'d1','d129').media.length,128);
});

test('CAT02B rejects broken, malformed, unknown and mismatched histories',()=>{
 const h=appendHistory(appendHistory(emptyHistory('a'),'a','b',change()),'b','c',change('next'));
 for(const bad of [null,{}, {...h,version:2},{...h,head:'wrong'},{...h,blocked:true},{...h,extra:'private'},{...h,edges:[h.edges[1],h.edges[0]]},{...h,edges:[{...h.edges[0],to:'wrong'},h.edges[1]]},{...h,edges:[{...h.edges[0],media:['x','x']},h.edges[1]]},{...h,edges:[{...h.edges[0],extra:'private'},h.edges[1]]}]){
  assert.equal(parseHistory(bad,'c'),null);assert.equal(collectHistory(bad,'a','c'),null);
 }
 assert.equal(appendHistory(h,'untracked','new',change()).edges.length,0);
 assert.equal(appendHistory(null,'old','new',change()).edges.length,0);
 assert.equal(appendHistory(h,'c','d',change('x'.repeat(1025))).edges.length,0);
 assert.equal(appendHistory(h,'c','a',change()).edges.length,0);
 assert.throws(()=>appendHistory(h,'c','c',change()),/invalid_catalog_history_transition/);
});

test('CAT02B durable block survives restart and tracked commits cannot remove it',()=>{
 const blocked=restart(blockHistory('r1'));
 const h=appendHistory(blocked,'r1','r2',change());
 assert.equal(h.blocked,true);assert.equal(collectHistory(h,'r1','r2'),null);
 const mismatched=appendHistory(blocked,'legacy-write','r2',change());
 assert.equal(mismatched.blocked,true);assert.equal(collectHistory(mismatched,'legacy-write','r2'),null);
 const malformed=appendHistory({...blocked,version:99},'r1','r2',change());assert.equal(malformed.blocked,true);
 assert.throws(()=>resetHistoryAfterRecovery('r2','r2'),/requires_new_revision/);
 const reset=resetHistoryAfterRecovery('r2','r3');
 const next=appendHistory(reset,'r3','r4',change());
 assert.equal(collectHistory(next,'r2','r4'),null);
 assert.deepEqual(collectHistory(next,'r3','r4'),change());
});

test('CAT02B simulated atomic commit rollback preserves metadata, head and history together',()=>{
 let disk={revision:'r0',rows:{},history:emptyHistory('r0')};
 function commit(to,id,fail){
  const tx=restart(disk);tx.rows[id]={key:id};tx.history=appendHistory(tx.history,tx.revision,to,change(id));tx.revision=to;
  if(fail)throw Error('rollback');
  disk=restart(tx);
 }
 commit('r1','one',false);const before=restart(disk);
 assert.throws(()=>commit('r2','two',true),/rollback/);assert.deepEqual(disk,before);
 commit('r2','two',false);assert.deepEqual(collectHistory(disk.history,'r0',disk.revision),{media:['one','two'],accounts:[]});
 // Old writer advances revision without history. Never bridge that gap.
 disk.revision='legacy-write';assert.equal(collectHistory(disk.history,'r0',disk.revision),null);
 commit('r3','three',false);assert.equal(disk.history.edges.length,0);
 assert.equal(collectHistory(disk.history,'legacy-write','r3'),null);
});


test('CAT02C1 real SQLite transaction adapter survives database reopen and rolls back all keys',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'hn-catalog-history-'));const path=join(dir,'fixture.sqlite');let db;
 const revisionKey='meta:catalog-revision';let reads=0,puts=0;
 const open=()=>{db=new DatabaseSync(path);db.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)');};
 const get=k=>{const row=db.prepare('SELECT v FROM kv WHERE k=?').get(k);return row?JSON.parse(row.v):undefined;};
 const put=(k,v)=>db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k,JSON.stringify(v));
 const tx={get:async k=>{reads++;return get(k);},put:async entries=>{puts++;for(const [k,v] of Object.entries(entries))put(k,v);}};
 const commit=async(to,key,fail=false)=>{db.exec('BEGIN IMMEDIATE');try{
  const from=get(revisionKey);put('media:'+key,{key});
  const h=await writeTrackedCatalogRevision(tx,revisionKey,from,to,change(key));
  if(fail)throw Error('simulated interrupted transaction');db.exec('COMMIT');return h;
 }catch(e){db.exec('ROLLBACK');throw e;}};
 try{
  open();put(revisionKey,'r0');put(CATALOG_HISTORY_KEY,emptyHistory('r0'));
  await commit('r1','one');assert.equal(reads,1);assert.equal(puts,1);
  await assert.rejects(commit('r2','two',true),/interrupted transaction/);
  assert.equal(get(revisionKey),'r1');assert.equal(get('media:two'),undefined);assert.equal(get(CATALOG_HISTORY_KEY).head,'r1');
  db.close();db=undefined;open();assert.deepEqual(collectHistory(get(CATALOG_HISTORY_KEY),'r0',get(revisionKey)),change('one'));
  await commit('r2','two');assert.deepEqual(collectHistory(get(CATALOG_HISTORY_KEY),'r0','r2'),{media:['one','two'],accounts:[]});
  put(revisionKey,'legacy-gap');await commit('r3','three');assert.equal(get(CATALOG_HISTORY_KEY).edges.length,0);
  assert.equal(collectHistory(get(CATALOG_HISTORY_KEY),'r2','r3'),null);
  put(CATALOG_HISTORY_KEY,blockHistory('r3'));await commit('r4','four');assert.equal(get(CATALOG_HISTORY_KEY).blocked,true);
  // Failure inside the combined put propagates, rather than exposing a new revision.
  db.exec('BEGIN IMMEDIATE');try{
   put('media:five',{key:'five'});const failing={get:tx.get,put:async entries=>{put(revisionKey,entries[revisionKey]);throw Error('write failure');}};
   await assert.rejects(writeTrackedCatalogRevision(failing,revisionKey,'r4','r5',change('five')),/write failure/);
  }finally{db.exec('ROLLBACK');}
  assert.equal(get(revisionKey),'r4');assert.equal(get('media:five'),undefined);assert.equal(get(CATALOG_HISTORY_KEY).head,'r4');
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});

test('CAT02C1 invalid transition cannot access storage and read failure never writes',async()=>{
 let reads=0,writes=0;const tx={get:async()=>{reads++;throw Error('storage quota');},put:async()=>{writes++;}};
 await assert.rejects(writeTrackedCatalogRevision(tx,CATALOG_HISTORY_KEY,'r0','r1',change()),/invalid_catalog_history_transition/);
 await assert.rejects(writeTrackedCatalogRevision(tx,'revision','r0','r0',change()),/invalid_catalog_history_transition/);
 assert.equal(reads+writes,0);
 await assert.rejects(writeTrackedCatalogRevision(tx,'revision','r0','r1',change()),/storage quota/);
 assert.equal(reads,1);assert.equal(writes,0);
});


test('CAT02C3A overlapping writers keep durable admission across restart; one closer never clears another',async()=>{
 let disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0'),[CATALOG_BARRIER_KEY]:{version:1,active:[]}};
 async function transaction(fn){const copy=restart(disk);const result=await fn({get:async k=>copy[k],put:async entries=>Object.assign(copy,restart(entries))});disk=copy;return result;}
 await transaction(tx=>beginDurableCatalogMutation(tx,'revision','a','r1'));
 await transaction(tx=>beginDurableCatalogMutation(tx,'revision','b','r2'));
 disk=restart(disk);assert.equal(canRecoverCatalogHistory(disk[CATALOG_BARRIER_KEY]),false);
 assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
 assert.equal(await transaction(tx=>finishDurableCatalogMutation(tx,'a')),true);
 assert.equal(await transaction(tx=>finishDurableCatalogMutation(tx,'a')),false);
 assert.deepEqual(disk[CATALOG_BARRIER_KEY].active,['b']);
 await transaction(tx=>writeTrackedCatalogRevision(tx,'revision','r2','r3',change('new')));
 disk=restart(disk);assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
 assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],'r2','r3'),null);
 assert.equal(canRecoverCatalogHistory(disk[CATALOG_BARRIER_KEY]),false);
 await transaction(tx=>finishDurableCatalogMutation(tx,'b'));
 assert.equal(canRecoverCatalogHistory(disk[CATALOG_BARRIER_KEY]),true);
 assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
 assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],'r2','r3'),null);
});

test('CAT02C3A missing, malformed, full and duplicate durable barrier reject before mutation',async()=>{
 for(const barrier of [undefined,null,{version:2,active:[]},{version:1,active:['a','a']},{version:1,active:['a'],extra:true},{version:1,active:Array.from({length:128},(_,i)=>'t'+i)},{version:1,active:['a']}]){
  let writes=0;const tx={get:async k=>k==='revision'?'r0':barrier,put:async()=>writes++};
  await assert.rejects(beginDurableCatalogMutation(tx,'revision','a','r1'),/catalog_barrier_unavailable/);
  assert.equal(writes,0);assert.equal(canRecoverCatalogHistory(barrier),false);
 }
 assert.equal(parseCatalogBarrier({version:1,active:[]}).active.length,0);
 assert.equal(canRecoverCatalogHistory(undefined),false);
});

test('CAT02C3A failed admission cannot begin mutation; interrupted writer remains blocked',async()=>{
 let disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0'),[CATALOG_BARRIER_KEY]:{version:1,active:[]}},mutations=0;
 const bad={get:async k=>disk[k],put:async()=>{throw Error('storage unavailable');}};
 await assert.rejects(async()=>{await beginDurableCatalogMutation(bad,'revision','a','r1');mutations++;},/storage unavailable/);
 assert.equal(mutations,0);assert.equal(disk.revision,'r0');
 const good={get:async k=>disk[k],put:async e=>Object.assign(disk,restart(e))};
 await beginDurableCatalogMutation(good,'revision','b','r2');mutations++;
 // Simulated interruption after partial metadata write; never call finish.
 disk=restart(disk);assert.equal(mutations,1);assert.equal(disk.revision,'r2');
 assert.equal(canRecoverCatalogHistory(disk[CATALOG_BARRIER_KEY]),false);assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
});


test('CAT02C3B1 atomic structure change rotates continuity without clearing durable blocks',async()=>{
 let disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0'),folder:{name:'old'}};
 async function transaction(fn){const copy=restart(disk);const result=await fn({get:async k=>copy[k],put:async entries=>Object.assign(copy,restart(entries))});disk=copy;return result;}
 await transaction(tx=>writeTrackedCatalogRevision(tx,'revision','r0','r1',change('one')));
 const before=restart(disk);
 await assert.rejects(transaction(async tx=>{await tx.put({folder:{name:'new'}});await writeAtomicStructureRevision(tx,'revision','r2');throw Error('rollback');}),/rollback/);assert.deepEqual(disk,before);
 await transaction(async tx=>{await tx.put({folder:{name:'new'}});await writeAtomicStructureRevision(tx,'revision','r2');});
 assert.equal(disk.folder.name,'new');assert.equal(disk.revision,'r2');assert.deepEqual(disk[CATALOG_HISTORY_KEY],emptyHistory('r2'));assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],'r0','r2'),null);
 await transaction(tx=>writeTrackedCatalogRevision(tx,'revision','r2','r3',change('two')));assert.deepEqual(collectHistory(disk[CATALOG_HISTORY_KEY],'r2','r3'),change('two'));
 disk[CATALOG_HISTORY_KEY]=blockHistory('r3');await transaction(tx=>writeAtomicStructureRevision(tx,'revision','r4'));assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
 delete disk[CATALOG_HISTORY_KEY];await transaction(tx=>writeAtomicStructureRevision(tx,'revision','r5'));assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
});

test('CAT02C3B1 actual folder adapter gate off has no extra reads and gate on rolls back both writes',async()=>{
 let disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0'),folder:{name:'old'}},reads=0,transactions=0,fail=false;
 const port=target=>({get:async k=>{reads++;return target[k];},put:async(k,v)=>{if(typeof k==='string')target[k]=v;else{if(fail&&CATALOG_HISTORY_KEY in k)throw Error('history failed');Object.assign(target,restart(k));}},delete:async keys=>{for(const k of keys)delete target[k];}});
 const storage={...port(disk),transaction:async fn=>{transactions++;const copy=restart(disk);await fn(port(copy));for(const k of Object.keys(disk))delete disk[k];Object.assign(disk,copy);}};
 await writeFolderStructure(storage,'revision',{folder:{name:'new'}},false);assert.equal(disk.folder.name,'new');assert.equal(reads,0);assert.equal(transactions,0);assert.equal(disk[CATALOG_HISTORY_KEY].head,'r0');
 const before=restart(disk);fail=true;await assert.rejects(writeFolderStructure(storage,'revision',['folder'],true),/history failed/);assert.deepEqual(disk,before);
 fail=false;await writeFolderStructure(storage,'revision',['folder'],true);assert.equal(disk.folder,undefined);assert.equal(disk[CATALOG_HISTORY_KEY].head,disk.revision);assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
});


test('CAT02C3B2 atomic media revision adapter preserves default cost and records only confirmed changed keys',async()=>{
 let disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0')},reads=0,puts=0;
 const tx={get:async k=>{reads++;return disk[k];},put:async(k,v)=>{puts++;if(typeof k==='string')disk[k]=v;else Object.assign(disk,restart(k));}};
 await writeAtomicMediaRevision(tx,'revision',false,['a']);assert.equal(reads,0);assert.equal(puts,1);assert.equal(disk[CATALOG_HISTORY_KEY].head,'r0');
 const base=disk.revision;disk[CATALOG_HISTORY_KEY]=emptyHistory(base);
 await writeAtomicMediaRevision(tx,'revision',true,['a','b']);assert.deepEqual(collectHistory(disk[CATALOG_HISTORY_KEY],base,disk.revision),{media:['a','b'],accounts:[]});
 const old=disk.revision;await writeAtomicMediaRevision(tx,'revision',true,null);assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],old,disk.revision),null);assert.equal(disk[CATALOG_HISTORY_KEY].head,disk.revision);
});


test('CAT02C3B2B tracked move/trash skips absent and protected rows, commits only changed keys and keeps prior commits on failure',async()=>{
 const disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0'),'media:a':{key:'a',folderKey:'old'},'media:b':{key:'b',folderKey:'old'},'media:c':{key:'c',folderKey:'old'},'media:d':{key:'d',folderKey:'old'}};
 let notices=0,reads=0,fail=false;
 const storage={transaction:async fn=>{const copy=restart(disk);const value=await fn({get:async k=>{reads++;return copy[k]},put:async(k,v)=>{if(typeof k==='string')copy[k]=v;else{if(fail&&CATALOG_HISTORY_KEY in k&&copy['media:d'].folderKey==='new')throw Error('history failed');Object.assign(copy,restart(k));}}});Object.assign(disk,copy);return value;}};
 const move=r=>({...r,folderKey:'new'}),allow=async(_tx,r)=>r.key!=='b',notify=()=>notices++;
 const out=await applyTrackedMediaProjection(storage,'revision','media:',['missing','a','b'],move,allow,notify);
 assert.deepEqual(out,[{key:'a',folderKey:'new'}]);assert.equal(notices,1);assert.equal(disk['media:b'].folderKey,'old');assert.deepEqual(collectHistory(disk[CATALOG_HISTORY_KEY],'r0',disk.revision),change('a'));
 const before=disk.revision;fail=true;await assert.rejects(applyTrackedMediaProjection(storage,'revision','media:',['c','d'],move,allow,notify),/history failed/);
 assert.equal(disk['media:c'].folderKey,'new');assert.equal(disk['media:d'].folderKey,'old');assert.equal(notices,2);assert.deepEqual(collectHistory(disk[CATALOG_HISTORY_KEY],before,disk.revision),change('c'));assert.ok(reads>0);
});


test('CAT02C3B3 point metadata and indexed removal commit atomically with their revision',async()=>{
 const disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0'),'media:a':{key:'a',remoteId:'x',label:'old'},'index:x':'a','media:b':{key:'b'}};
 let fail=false;
 const storage={transaction:async fn=>{const copy=restart(disk);await fn({get:async k=>copy[k],put:async(k,v)=>{if(typeof k==='string')copy[k]=v;else{if(fail)throw Error('revision write failed');Object.assign(copy,restart(k));}},delete:async keys=>{for(const k of keys)delete copy[k];}});for(const k of Object.keys(disk))delete disk[k];Object.assign(disk,copy);}};
 await commitTrackedMediaChange(storage,'revision',['a'],tx=>tx.put('media:a',{...disk['media:a'],label:'new'}));
 assert.equal(disk['media:a'].label,'new');assert.equal(disk['index:x'],'a');assert.deepEqual(collectHistory(disk[CATALOG_HISTORY_KEY],'r0',disk.revision),change('a'));
 const before=restart(disk);fail=true;await assert.rejects(commitTrackedMediaChange(storage,'revision',['a'],tx=>tx.put('media:a',{key:'a',label:'bad'})),/revision write failed/);assert.deepEqual(disk,before);
 const remove=async tx=>{const r=await tx.get('media:a');await tx.delete(r?['media:a','index:'+r.remoteId]:['media:a']);};
 await assert.rejects(commitTrackedMediaChange(storage,'revision',null,remove),/revision write failed/);assert.deepEqual(disk,before);
 fail=false;await commitTrackedMediaChange(storage,'revision',null,remove);
 assert.equal(disk['media:a'],undefined);assert.equal(disk['index:x'],undefined);assert.deepEqual(disk['media:b'],{key:'b'});assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],before.revision,disk.revision),null);assert.equal(disk[CATALOG_HISTORY_KEY].head,disk.revision);
});


test('CAT02C3B4 structural account and hidden folder writes retain credentials privately and roll back together with revision',async()=>{
 const disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0'),'account:a':{id:'a',refreshToken:'old'},'folder:keep':{key:'keep'}};
 let fail=false,reads=0,notices=0;
 const port=target=>({get:async k=>{reads++;return target[k]},put:async(k,v)=>{if(typeof k==='string')target[k]=v;else{if(fail&&CATALOG_HISTORY_KEY in k)throw Error('revision failed');Object.assign(target,restart(k));}},delete:async keys=>{for(const k of keys)delete target[k];}});
 const storage={...port(disk),transaction:async fn=>{const copy=restart(disk);await fn(port(copy));Object.assign(disk,copy);notices++;}};
 await writeFolderStructure(storage,'revision',{'account:a':{id:'a',refreshToken:'new'}},true);
 assert.equal(disk['account:a'].refreshToken,'new');assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],'r0',disk.revision),null);
 assert.ok(!JSON.stringify(disk[CATALOG_HISTORY_KEY]).includes('refreshToken'));assert.ok(!JSON.stringify(disk[CATALOG_HISTORY_KEY]).includes('new'));
 const before=restart(disk);fail=true;await assert.rejects(writeFolderStructure(storage,'revision',{'hidden:a:remote':true},true),/revision failed/);assert.deepEqual(disk,before);
 fail=false;await writeFolderStructure(storage,'revision',{'hidden:a:remote':true},true);assert.equal(disk['hidden:a:remote'],true);assert.deepEqual(disk['folder:keep'],{key:'keep'});assert.equal(notices,2);
 const count=reads;await writeFolderStructure(storage,'revision',{'account:b':{id:'b'}},false);assert.equal(reads,count);assert.equal(notices,2);
});


test('CAT02C4A sync page delta is bounded and rejects structural or malformed writes',()=>{
 assert.deepEqual(projectSyncHistoryKeys({'media:a':{key:'a'},'media:b':{key:'b'}},'media:'),['a','b']);
 for(const writes of [{},{'folder:a':{key:'a'}},{'media:a':{key:'a'},'parent:a':'root'},{'media:a':{key:'b'}},{'media:':{key:''}},{'media:a':null},Object.fromEntries(Array.from({length:129},(_,i)=>['media:'+i,{key:String(i)}]))])assert.equal(projectSyncHistoryKeys(writes,'media:'),null);
});
test('CAT02C4A media page and index commit with history or roll back; structure resets continuity',async()=>{
 const disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0')};let fail=false,transactions=0;
 const storage={transaction:async fn=>{transactions++;const copy=restart(disk);await fn({get:async k=>copy[k],put:async(k,v)=>{if(typeof k==='string')copy[k]=v;else{if(fail&&CATALOG_HISTORY_KEY in k)throw Error('history failed');Object.assign(copy,restart(k));}}});Object.assign(disk,copy);}};
 const writes={'media:a':{key:'a'},'media:b':{key:'b'}};
 const page=()=>commitTrackedMediaChange(storage,'revision',projectSyncHistoryKeys(writes,'media:'),async tx=>{await tx.put(writes);await tx.put({'index:a':'a','index:b':'b'});});
 fail=true;await assert.rejects(page(),/history failed/);assert.equal(disk['media:a'],undefined);assert.equal(disk['index:a'],undefined);assert.equal(disk.revision,'r0');
 fail=false;await page();assert.deepEqual(collectHistory(disk[CATALOG_HISTORY_KEY],'r0',disk.revision),{media:['a','b'],accounts:[]});assert.equal(disk['index:a'],'a');
 const prior=disk.revision,structural={'folder:x':{key:'x'},'media:c':{key:'c'}};
 await commitTrackedMediaChange(storage,'revision',projectSyncHistoryKeys(structural,'media:'),tx=>tx.put(structural));assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],prior,disk.revision),null);assert.equal(disk['folder:x'].key,'x');assert.equal(transactions,3);
});


test('CAT02C4C bounded repair batches survive partial failure with revision, no original or other row mutation',async()=>{
 const disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0'),'media:keep':{key:'keep',folderKey:'valid'}};
 const rows=Array.from({length:201},(_,i)=>['media:r'+i,{key:'r'+i,folderKey:'missing',remoteId:'remote'+i}]);
 Object.assign(disk,Object.fromEntries(rows));let attempts=0,fail=true;
 const storage={transaction:async fn=>{attempts++;const copy=restart(disk);await fn({get:async k=>copy[k],put:async(k,v)=>{if(fail&&attempts===2&&typeof k==='object'&&CATALOG_HISTORY_KEY in k)throw Error('repair revision failed');if(typeof k==='string')copy[k]=v;else Object.assign(copy,restart(k));},delete:async keys=>{for(const k of keys)delete copy[k];}});Object.assign(disk,copy);}};
 const repair=async entries=>{for(let i=0;i<entries.length;i+=100)await writeFolderStructure(storage,'revision',Object.fromEntries(entries.slice(i,i+100).map(([k,r])=>[k,{...r,folderKey:null}])),true);};
 await assert.rejects(repair(rows),/repair revision failed/);
 assert.equal(disk['media:r99'].folderKey,null);assert.equal(disk['media:r100'].folderKey,'missing');assert.equal(disk['media:r200'].folderKey,'missing');assert.notEqual(disk.revision,'r0');assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],'r0',disk.revision),null);
 const rev=disk.revision;fail=false;await repair(rows.slice(100));assert.notEqual(disk.revision,rev);assert.equal(disk['media:r200'].folderKey,null);assert.equal(disk['media:r200'].remoteId,'remote200');assert.deepEqual(disk['media:keep'],{key:'keep',folderKey:'valid'});assert.equal(attempts,4);
});


test('CAT02D1 recovery requires explicit initialization or empty valid barrier, exact revision and live admission',async()=>{
 let disk={revision:'r0'},exclusive=true,loseOnPut=false,writes=0;
 const transact=async fn=>{const copy=restart(disk);const out=await fn({get:async k=>copy[k],put:async entries=>{writes++;Object.assign(copy,restart(entries));if(loseOnPut)exclusive=false;}});disk=copy;return out;};
 const recover=(expected,next,mode)=>transact(tx=>recoverDurableCatalogHead(tx,'revision',expected,next,mode,()=>exclusive));
 assert.equal(await recover('r0','r1','recover'),false);
 assert.equal(await recover('wrong','r1','initialize'),false);assert.equal(writes,0);
 exclusive=false;assert.equal(await recover('r0','r1','initialize'),false);exclusive=true;
 assert.equal(await recover('r0','r1','initialize'),true);assert.equal(disk.revision,'r1');assert.deepEqual(disk[CATALOG_BARRIER_KEY],{version:1,active:[]});assert.deepEqual(disk[CATALOG_HISTORY_KEY],emptyHistory('r1'));
 assert.equal(await recover('r1','r2','initialize'),false);assert.equal(await recover('r1','r2','recover'),false);
 disk[CATALOG_HISTORY_KEY]=blockHistory('r1');disk[CATALOG_BARRIER_KEY]={version:1,active:['pending']};
 assert.equal(await recover('r1','r2','recover'),false);assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
 delete disk[CATALOG_BARRIER_KEY];assert.equal(await recover('r1','r2','recover'),false);assert.equal(await recover('r1','r2','initialize'),false);
 disk[CATALOG_BARRIER_KEY]={version:1,active:[]};const before=restart(disk);loseOnPut=true;
 await assert.rejects(recover('r1','r2','recover'),/catalog_recovery_admission_lost/);assert.deepEqual(disk,before);
 exclusive=true;loseOnPut=false;assert.equal(await recover('r1','r2','recover'),true);assert.equal(disk.revision,'r2');assert.deepEqual(disk[CATALOG_HISTORY_KEY],emptyHistory('r2'));assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],'r1','r2'),null);
});


test('CAT02D2A signed snapshot proof verifies after restart, rejects guessed revision, scope and secret changes',async()=>{
 const secret='synthetic-test-secret-32-bytes-long-12345',scope='test:catalog';
 const proof=await issueDurableSnapshotProof('r0',scope,secret);
 assert.match(proof,/^c1\.[a-f0-9]{64}$/);
 assert.equal(await verifyDurableSnapshotProof(restart(proof),'r0',scope,secret),true);
 for(const [p,r,s,k] of [[proof,'r1',scope,secret],[proof,'r0','other',secret],[proof,'r0',scope,secret+'x'],[proof.slice(0,-1)+(proof.endsWith('0')?'1':'0'),'r0',scope,secret],['r0','r0',scope,secret],[proof,'r0',scope,'short'],[proof+'\n','r0',scope,secret]])assert.equal(await verifyDurableSnapshotProof(p,r,s,k),false);
 assert.equal(await issueDurableSnapshotProof('r0',scope,'short'),null);
 assert.equal(await issueDurableSnapshotProof('bad.revision',scope,secret),null);
});
test('CAT02D2A durable delta requires proof, current revision, empty barrier and complete chain',async()=>{
 const disk={revision:'r1',[CATALOG_HISTORY_KEY]:appendHistory(emptyHistory('r0'),'r0','r1',change('a')),[CATALOG_BARRIER_KEY]:{version:1,active:[]}};
 let reads=0;const tx={get:async k=>{reads++;return restart(disk[k]??null);}};
 assert.equal(await collectDurableCertifiedChange(tx,'revision','r0','r1',false),null);assert.equal(reads,0);
 assert.deepEqual(await collectDurableCertifiedChange(tx,'revision','r0','r1',true),change('a'));assert.equal(reads,3);
 disk[CATALOG_BARRIER_KEY]={version:1,active:['pending']};assert.equal(await collectDurableCertifiedChange(tx,'revision','r0','r1',true),null);
 delete disk[CATALOG_BARRIER_KEY];assert.equal(await collectDurableCertifiedChange(tx,'revision','r0','r1',true),null);
 disk[CATALOG_BARRIER_KEY]={version:1,active:[]};disk[CATALOG_HISTORY_KEY]=blockHistory('r1');assert.equal(await collectDurableCertifiedChange(tx,'revision','r0','r1',true),null);
 disk[CATALOG_HISTORY_KEY]=appendHistory(emptyHistory('r0'),'r0','r1',change('a'));disk.revision='r2';assert.equal(await collectDurableCertifiedChange(tx,'revision','r0','r1',true),null);
});


test('CAT02D3A pre-arm remains blocked across legacy writes; only fresh stable snapshot rotates and unlocks',async()=>{
 let disk={revision:'r0'},stable=true,lose=false,puts=0;
 const run=async fn=>{const copy=restart(disk);const result=await fn({get:async k=>copy[k],put:async entries=>{puts++;Object.assign(copy,restart(entries));if(lose)stable=false;}});disk=copy;return result;};
 const arm=()=>run(tx=>armDurableCatalog(tx,'revision',disk.revision,()=>stable));
 const head=(r,fresh)=>run(tx=>prepareDurableSnapshotHead(tx,'revision',r,fresh,()=>stable));
 assert.equal(await head('r0',true),null);
 assert.equal(await arm(),true);assert.equal(disk.revision,'r0');assert.deepEqual(disk[CATALOG_HISTORY_KEY],blockHistory('r0'));
 assert.equal(await arm(),false);assert.equal(puts,1);
 disk.revision='r1'; // legacy writer between deployments, no durable history update
 assert.equal(await head('r0',true),null);assert.equal(await head('r1',false),null);
 await run(tx=>writeTrackedCatalogRevision(tx,'revision','r1','r2',change('a')));
 assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
 const before=restart(disk);lose=true;
 await assert.rejects(head('r2',true),/catalog_recovery_admission_lost/);assert.deepEqual(disk,before);
 stable=true;lose=false;const next=await head('r2',true);assert.ok(next);assert.notEqual(next,'r2');assert.equal(disk.revision,next);assert.deepEqual(disk[CATALOG_HISTORY_KEY],emptyHistory(next));
 assert.equal(await head(next,false),next);assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],'r2',next),null);
 disk[CATALOG_BARRIER_KEY]={version:1,active:['pending']};assert.equal(await head(next,true),null);
 delete disk[CATALOG_BARRIER_KEY];assert.equal(await arm(),false);assert.equal(await head(next,true),null);
});


test('CAT02D3B full snapshot arm, signed recovery, cache reuse and post-sign revision race',async()=>{
 let disk={revision:'r0'},stable=true,race=false,transactions=0;
 const storage={get:async k=>{if(race){disk.revision='racing';race=false;}return disk[k];},transaction:async fn=>{transactions++;const copy=restart(disk);const result=await fn({get:async k=>copy[k],put:async entries=>Object.assign(copy,restart(entries))});disk=copy;return result;}};
 const secret='synthetic-high-entropy-test-only-123456789',cert=(r,f,m)=>certifyDurableFullSnapshot(storage,'revision',r,f,m,secret,()=>stable);
 assert.deepEqual(await cert('r0',true,'arm'),{revision:'r0',snapshotProof:null});
 assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
 assert.deepEqual(await cert('r0',false,'enabled'),{revision:'r0',snapshotProof:null});
 const result=await cert('r0',true,'enabled');assert.ok(result.snapshotProof);assert.notEqual(result.revision,'r0');
 assert.equal(await verifyDurableSnapshotProof(result.snapshotProof,result.revision,'havana-cloud',secret),true);
 assert.deepEqual(await cert(result.revision,false,'enabled'),result);
 race=true;assert.equal(await cert(result.revision,false,'enabled'),null);
 stable=false;assert.equal(await cert('racing',true,'enabled'),null);
});


test('CAT02E1 pre-arm confirmation recognizes only valid blocked history and empty barrier',async()=>{
 const disk={[CATALOG_HISTORY_KEY]:blockHistory('old'),[CATALOG_BARRIER_KEY]:{version:1,active:[]}};
 const tx={get:async k=>disk[k]};
 assert.equal(await inspectDurableArm(tx),true);
 disk[CATALOG_BARRIER_KEY]={version:1,active:['pending']};assert.equal(await inspectDurableArm(tx),false);
 disk[CATALOG_BARRIER_KEY]={version:1,active:[]};disk[CATALOG_HISTORY_KEY]=emptyHistory('old');assert.equal(await inspectDurableArm(tx),false);
 disk[CATALOG_HISTORY_KEY]=blockHistory('old');delete disk[CATALOG_BARRIER_KEY];assert.equal(await inspectDurableArm(tx),false);
 disk[CATALOG_BARRIER_KEY]={version:1,active:[]};disk[CATALOG_HISTORY_KEY]={...blockHistory('old'),extra:'invalid'};assert.equal(await inspectDurableArm(tx),false);
});


test('SQL07B1 folder additions are optional, bounded, and fail closed for legacy consumers',async()=>{
 const folderChange={media:[],accounts:[],folders:['new-folder']};
 let h=appendHistory(emptyHistory('r0'),'r0','r1',folderChange);
 h=appendHistory(h,'r1','r2',change('photo-in-folder'));
 h=restart(h);
 assert.deepEqual(collectHistory(h,'r0','r2',true),{media:['photo-in-folder'],accounts:[],folders:['new-folder']});
 assert.equal(collectHistory(h,'r0','r2'),null);
 assert.deepEqual(collectHistory(h,'r1','r2'),change('photo-in-folder'));
 const tx={get:async k=>k==='revision'?'r2':k===CATALOG_BARRIER_KEY?{version:1,active:[]}:h};
 assert.equal(await collectDurableCertifiedChange(tx,'revision','r0','r2',true),null);
 assert.deepEqual(await collectDurableCertifiedChange(tx,'revision','r0','r2',true,true),{media:['photo-in-folder'],accounts:[],folders:['new-folder']});
 assert.equal(await collectDurableCertifiedChange(tx,'revision','r0','r2',false,true),null);
 for(const folders of [null,'bad',[],['a','a'],[''],['x'.repeat(1025)],Array.from({length:129},(_,i)=>'f'+i)]){
  const bad=restart(h);bad.edges[0].folders=folders;
  assert.equal(parseHistory(bad,'r2'),null);
 }
 let big=emptyHistory('b0');
 for(let i=0;i<129;i++)big=appendHistory(big,'b'+i,'b'+(i+1),{media:[],accounts:[],folders:['f'+i]});
 assert.equal(collectHistory(big,'b0','b129',true),null);
 assert.equal(collectHistory(big,'b1','b129',true).folders.length,128);
 assert.equal(appendHistory(blockHistory('z0'),'z0','z1',folderChange).blocked,true);
});


test('SQL07B3 fresh folder row, revision and negotiated history commit atomically; collision and missing parent fail closed',async()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const record={key:id,name:'New',parentKey:null,createdAt:'2026-12-13T12:00:00.000Z',sortOrder:1};
 let disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0')};let fail=false,reads=0;
 const storage={transaction:async fn=>{const copy=restart(disk);const tx={get:async k=>{reads++;return copy[k];},put:async(k,v)=>{if(typeof k==='string')copy[k]=v;else{if(fail)throw Error('history failure');Object.assign(copy,restart(k));}}};const result=await fn(tx);disk=copy;return result;}};
 await writeFolderCreation(storage,'revision','folder:',record,true);
 assert.equal(reads,3);assert.deepEqual(disk['folder:'+id],record);
 assert.deepEqual(collectHistory(disk[CATALOG_HISTORY_KEY],'r0',disk.revision,true),{media:[],accounts:[],folders:[id]});
 assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],'r0',disk.revision),null);
 const child={...record,key:'22222222-2222-4222-8222-222222222222',parentKey:id};
 const before=restart(disk);fail=true;await assert.rejects(writeFolderCreation(storage,'revision','folder:',child,true),/history failure/);assert.deepEqual(disk,before);
 fail=false;await writeFolderCreation(storage,'revision','folder:',child,true);
 assert.deepEqual(collectHistory(disk[CATALOG_HISTORY_KEY],before.revision,disk.revision,true),{media:[],accounts:[],folders:[child.key]});
 const prior=disk.revision;await writeFolderCreation(storage,'revision','folder:',{...record,name:'Changed'},true);
 assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],prior,disk.revision,true),null);
 const beforeMissing=disk.revision;await writeFolderCreation(storage,'revision','folder:',{...record,key:'33333333-3333-4333-8333-333333333333',parentKey:'missing'},true);
 assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],beforeMissing,disk.revision,true),null);
 disk[CATALOG_HISTORY_KEY]=blockHistory(disk.revision);await writeFolderCreation(storage,'revision','folder:',{...record,key:'44444444-4444-4444-8444-444444444444'},true);
 assert.equal(disk[CATALOG_HISTORY_KEY].blocked,true);
});


test('SQL07D1 batches only requested moves; 400 selected rows, 13 atomic revisions, no scans',async()=>{
 const keys=Array.from({length:400},(_,i)=>'p'+i);
 let disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0')};
 for(const key of keys)disk['media:'+key]={key,folderKey:'old',remoteId:'remote-'+key};
 disk['media:unselected']={key:'unselected',folderKey:'old'};
 let transactions=0,notices=0,reads=0,writes=0;
 const storage={transaction:async fn=>{transactions++;const copy=restart(disk);const value=await fn({
  get:async k=>{reads++;return copy[k];},
  put:async(k,v)=>{if(typeof k==='string'){writes++;copy[k]=v;}else{writes+=Object.keys(k).length;Object.assign(copy,restart(k));}},
  list:()=>{throw Error('unexpected scan');}
 });disk=copy;return value;}};
 const out=await applyTrackedMediaProjection(storage,'revision','media:',keys,r=>({...r,folderKey:'new'}),async()=>true,()=>notices++,32);
 assert.equal(out.length,400);assert.equal(transactions,13);assert.equal(notices,13);assert.equal(reads,426);assert.equal(writes,426);
 assert.equal(disk[CATALOG_HISTORY_KEY].edges.length,13);
 assert.equal(disk[CATALOG_HISTORY_KEY].edges.flatMap(e=>e.media).length,400);
 assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],'r0',disk.revision),null,'legacy delta cap remains safe');
 assert.equal(disk['media:unselected'].folderKey,'old');
 for(const key of keys){assert.equal(disk['media:'+key].folderKey,'new');assert.equal(disk['media:'+key].remoteId,'remote-'+key);}
});
test('SQL07D1 protected rows stay untouched; a failed chunk rolls back completely, previous chunk survives',async()=>{
 const keys=Array.from({length:70},(_,i)=>'p'+i);
 let disk={revision:'r0',[CATALOG_HISTORY_KEY]:emptyHistory('r0')};
 for(const key of keys)disk['media:'+key]={key,folderKey:'old'};
 delete disk['media:p1'];disk['delete:p2']=true;
 let calls=0,notices=0;
 const storage={transaction:async fn=>{calls++;const copy=restart(disk);const value=await fn({
  get:async k=>copy[k],
  put:async(k,v)=>{if(typeof k==='string')copy[k]=v;else{if(calls===2)throw Error('history failure');Object.assign(copy,restart(k));}}
 });disk=copy;return value;}};
 await assert.rejects(applyTrackedMediaProjection(storage,'revision','media:',keys,r=>({...r,folderKey:'new'}),async(tx,r,key)=>!await tx.get('delete:'+key),()=>notices++,32),/history failure/);
 assert.equal(calls,2);assert.equal(notices,1);assert.equal(disk['media:p0'].folderKey,'new');assert.equal(disk['media:p1'],undefined);assert.equal(disk['media:p2'].folderKey,'old');
 assert.equal(disk['media:p31'].folderKey,'new');assert.equal(disk['media:p32'].folderKey,'old');assert.equal(disk['media:p63'].folderKey,'old');assert.equal(disk['media:p64'].folderKey,'old');
 assert.equal(collectHistory(disk[CATALOG_HISTORY_KEY],'r0',disk.revision).media.length,30);
});

test('SQL07D2 negotiated large delta preserves legacy cap, and multi-get chunks are bounded',async()=>{
 let h=emptyHistory('r0');
 for(let i=0;i<513;i++)h=appendHistory(h,'r'+i,'r'+(i+1),change('p'+i));
 assert.equal(collectHistory(h,'r0','r513',true,true),null);
 assert.equal(collectHistory(h,'r1','r513',true),null);
 assert.equal(collectHistory(h,'r1','r513',true,true).media.length,512);
 const keys=Array.from({length:400},(_,i)=>'p'+i),calls=[];
 const rows=await readDeltaRows({get:async keys=>{calls.push(keys.length);assert.ok(keys.length<=128);return new Map(keys.map(k=>[k,{key:k.slice(6)}]));}},'media:',keys);
 assert.deepEqual(calls,[128,128,128,16]);assert.equal(rows.size,400);
 assert.equal((await readDeltaRows({get:async()=>{throw Error('empty read');}},'media:',[])).size,0);
});
