import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('worker/drive-sync-projections.ts');
const {
  driveAccountFolderKey, driveFolderKey, allowDriveAutoImport,
  projectDriveAccountRootFolder, driveParentFolderKey, resolveDriveParent,
  projectSyncedDriveFolder, isVisualDriveMimeType, isManuallyPlacedDriveMedia,
  safeDriveMediaSize, projectUpdatedDriveMedia, projectNewDriveMedia,
  remoteDriveFolderIdFromKey, expandHiddenDriveDescendants, projectHiddenDriveSyncFlags,
  isOwnedLiveDriveMedia, shouldRemoveHiddenDriveMedia, shouldRemoveStaleDriveMedia,
  isOwnedDriveFolder, shouldRemoveHiddenDriveFolder, shouldRemoveStaleDriveFolder,
  projectFinishedDriveSyncAccount,
} = await import('data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, {mode:'strip'})).toString('base64')
);
const account={id:'account:1',email:'owner@example.test',displayName:'Owner',connectedAt:'2026-01-01'};
const now='2026-11-09T12:00:00Z';

test('advance 01: exact account and nested Drive keys, including separator bytes',()=>{
  assert.equal(driveAccountFolderKey(account.id),'gdrive-account:account:1');
  assert.equal(driveFolderKey(account.id,'nested:a:b'),'gdrive-folder:account:1:nested:a:b');
  assert.equal(driveFolderKey('',''),'gdrive-folder::');
});

test('advance 02: auto import cutoff preserves strict lexical comparison and empty cutoff',()=>{
  assert.equal(allowDriveAutoImport(undefined,null),true);
  assert.equal(allowDriveAutoImport('',null),true);
  assert.equal(allowDriveAutoImport(undefined,'2026-11-01'),false);
  assert.equal(allowDriveAutoImport('2026-11-01','2026-11-01'),false);
  assert.equal(allowDriveAutoImport('2026-11-02','2026-11-01'),true);
  assert.equal(allowDriveAutoImport('2026-10-30','2026-11-01'),false);
  assert.equal(allowDriveAutoImport('', ''),true);
});

test('advance 03: imported account root preserves manual hierarchy and immutable metadata',()=>{
  const previous={parentKey:'manually-chosen',createdAt:'2025-01',sortOrder:3,manualParent:true};
  const before=JSON.stringify(previous);
  const root=projectDriveAccountRootFolder(account,'root-remote','run-1',now,previous);
  assert.deepEqual(root,{
    key:'gdrive-account:account:1',
    name:'Google Drive · Owner',parentKey:'manually-chosen',createdAt:'2025-01',
    sortOrder:3,manualParent:true,source:'google-drive',sourceAccountId:account.id,
    sourceRemoteId:'root-remote',driveSyncRunId:'run-1',
  });
  assert.equal(JSON.stringify(previous),before);
  const fresh=projectDriveAccountRootFolder({...account,displayName:''},'root','new',now,undefined);
  assert.equal(fresh.name,'Google Drive · owner@example.test');
  assert.equal(fresh.parentKey,null);
  assert.equal(fresh.createdAt,account.connectedAt);
  assert.equal(projectDriveAccountRootFolder(account,'root','new',now,{...previous,manualParent:false}).parentKey,null);
});

test('advance 04: physical Drive parent resolution retains root, missing and nested semantics',()=>{
  assert.deepEqual(resolveDriveParent(account.id,'root',undefined),{
    parentRemoteId:'root',parentKey:'gdrive-account:account:1',
  });
  assert.deepEqual(resolveDriveParent(account.id,'root',[]),{
    parentRemoteId:'root',parentKey:'gdrive-account:account:1',
  });
  assert.deepEqual(resolveDriveParent(account.id,'root',['folder:a','ignored']),{
    parentRemoteId:'folder:a',parentKey:'gdrive-folder:account:1:folder:a',
  });
  assert.deepEqual(resolveDriveParent(account.id,'root',['']),{
    parentRemoteId:'',parentKey:'gdrive-folder:account:1:',
  });
  assert.equal(driveParentFolderKey(account.id,'root','root'),driveAccountFolderKey(account.id));
});

test('advance 05: synchronized folders keep manual parents, timestamps, sibling order',()=>{
  const file={id:'folder:1',name:'  Event  ',createdTime:'2026-10',modifiedTime:'2026-11'};
  const old={parentKey:'local-event',createdAt:'2024-03',sortOrder:10,manualParent:true};
  const before=JSON.stringify(file);
  const record=projectSyncedDriveFolder(file,account.id,'gdrive-account:account:1','run-1',now,old);
  assert.deepEqual(record,{
    key:'gdrive-folder:account:1:folder:1',name:'Event',parentKey:'local-event',
    createdAt:'2024-03',sortOrder:10,manualParent:true,
    source:'google-drive',sourceAccountId:account.id,
    sourceRemoteId:file.id,driveSyncRunId:'run-1',
  });
  const fresh=projectSyncedDriveFolder({...file,name:'  '},account.id,'root-folder','run',now,undefined);
  assert.equal(fresh.name,'Carpeta');
  assert.equal(fresh.parentKey,'root-folder');
  assert.equal(fresh.createdAt,'2026-10');
  assert.equal(JSON.stringify(file),before);
});

test('advance 06: visual media eligibility excludes folder, audio, and unsupported Google files',()=>{
  assert.equal(isVisualDriveMimeType('image/jpeg'),true);
  assert.equal(isVisualDriveMimeType('image/'),true);
  assert.equal(isVisualDriveMimeType('video/mp4'),true);
  assert.equal(isVisualDriveMimeType('audio/mpeg'),false);
  assert.equal(isVisualDriveMimeType('application/vnd.google-apps.folder'),false);
  assert.equal(isVisualDriveMimeType('IMAGE/jpeg'),false);
});

test('advance 07: manual placement only applies to imported media moved from Drive parent',()=>{
  assert.equal(isManuallyPlacedDriveMedia(undefined,'old'),false);
  assert.equal(isManuallyPlacedDriveMedia({source:'google-drive',folderKey:'old'},'old'),false);
  assert.equal(isManuallyPlacedDriveMedia({source:'google-drive',folderKey:'manual'},'old'),true);
  assert.equal(isManuallyPlacedDriveMedia({source:'app',folderKey:'manual'},'old'),false);
  assert.equal(isManuallyPlacedDriveMedia({source:'google-drive',folderKey:null},'old'),true);
});

test('advance 08: Drive file size normalization preserves zero, invalid and legacy numeric forms',()=>{
  assert.equal(safeDriveMediaSize(undefined),0);
  assert.equal(safeDriveMediaSize(''),0);
  assert.equal(safeDriveMediaSize('100'),100);
  assert.equal(safeDriveMediaSize('-1'),0);
  assert.equal(safeDriveMediaSize('Infinity'),0);
  assert.equal(safeDriveMediaSize('not-a-number'),0);
  assert.equal(safeDriveMediaSize(' 2.5 '),2.5);
});

test('advance 09: existing media projection preserves manual album and checksum precedence',()=>{
  const old={
    key:'keep-key',name:'photo.jpg',size:800,mimeType:'image/jpeg',folderKey:'manual',
    source:'google-drive',remoteId:'file:id',driveModifiedAt:'2026-09',
    md5Checksum:'old-md5',sha256Checksum:'old-sha',hiddenMetadata:{keep:true},
  };
  const original=JSON.stringify(old);
  const update=projectUpdatedDriveMedia(old,{
    name:'  Renamed.jpg  ',modifiedTime:'2026-11',md5Checksum:'new-md5',
  },'image/png',0,'physical-album','physical-parent','run-3',true);
  assert.deepEqual(update,{
    ...old,name:'Renamed.jpg',size:800,mimeType:'image/png',folderKey:'manual',
    driveParentId:'physical-parent',driveModifiedAt:'2026-11',driveSyncRunId:'run-3',
    md5Checksum:'new-md5',sha256Checksum:'old-sha',
  });
  assert.notStrictEqual(update,old);
  assert.strictEqual(update.hiddenMetadata,old.hiddenMetadata);
  assert.equal(JSON.stringify(old),original);
  const imported=projectUpdatedDriveMedia(old,{name:'  '},'video/mp4',300,
    'new-physical','new-parent','run-4',false);
  assert.equal(imported.folderKey,'new-physical');
  assert.equal(imported.size,300);
  assert.equal(imported.name,'photo.jpg');
  assert.equal(imported.driveModifiedAt,'2026-09');
  const appRecord=projectUpdatedDriveMedia({...old,source:undefined}, {},'video/mp4',100,
    'physical','parent','run',false);
  assert.equal(appRecord.folderKey,'manual');
  assert.equal(appRecord.source,'app');
});

test('advance 10: new imported media preserves Drive identity, dates and nullish checksums',()=>{
  const file={id:'file:id',name:'  ',createdTime:'',modifiedTime:'2026-10',md5Checksum:'md5'};
  const original=JSON.stringify(file);
  const record=projectNewDriveMedia('generated-uuid',file,'image/jpeg',account,
    'folder-key','parent-remote','run-1',now,512);
  assert.deepEqual(record,{
    key:'generated-uuid',remoteId:'file:id',accountId:account.id,accountEmail:account.email,
    name:'Archivo',size:512,mimeType:'image/jpeg',eventName:'Google Drive',
    folderKey:'folder-key',uploadedAt:'2026-10',source:'google-drive',
    driveParentId:'parent-remote',driveModifiedAt:'2026-10',driveSyncRunId:'run-1',
    md5Checksum:'md5',sha256Checksum:null,
  });
  assert.equal(JSON.stringify(file),original);
  const empty=projectNewDriveMedia('uuid',{id:'id'},'video/mp4',account,null,
    'root','run',now,0);
  assert.equal(empty.uploadedAt,now);
  assert.equal(empty.driveModifiedAt,null);
  assert.equal(empty.md5Checksum,null);
});

test('all ten extraction points still retain original Durable Object ownership',()=>{
  const backend=readWorkerImplementation();
  const start=backend.indexOf('  async syncDriveBatch(');
  const end=backend.indexOf('  async finishDriveSync(',start);
  const sync=backend.slice(start,end);
  assert.ok(start>0&&end>start);
  for(const fragment of [
    'allowDriveAutoImport(file.createdTime, autoCutoff)',
    'projectDriveAccountRootFolder(',
    'resolveDriveParent(',
    'projectSyncedDriveFolder(',
    'isVisualDriveMimeType(file.mimeType)',
    'driveParentFolderKey(',
    'isManuallyPlacedDriveMedia(existing, oldDriveFolderKey)',
    'safeDriveMediaSize(file.size)',
    'projectUpdatedDriveMedia(',
    'projectNewDriveMedia(',
    'this.ctx.storage.put(pendingWrites)',
    'this.driveRunCache.getOrLoad(account.id, runId',
    'if (wroteRoot || wroteEntries) await this.catalogChanged()',
  ]) assert.ok(sync.includes(fragment),'lost sync boundary: '+fragment);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
});

test('cleanup 01: extract original parent key suffix, even with odd delimiters',()=>{
  assert.equal(remoteDriveFolderIdFromKey('parent:account:a:b','parent:account:'),'a:b');
  assert.equal(remoteDriveFolderIdFromKey('prefix','prefix'),'');
  assert.equal(remoteDriveFolderIdFromKey('xy','long-prefix'),'');
});
test('cleanup 02: out-of-order and cyclic hidden ancestors reach exact fixed point without mutation',()=>{
  const original=new Set(['hidden-root']);
  const parents=new Map([
    ['p:grandchild','child'],
    ['p:child','hidden-root'],
    ['p:cycle-a','cycle-b'],
    ['p:cycle-b','cycle-a'],
    ['p:orphan',null],
    ['p:other',123],
  ]);
  const expanded=expandHiddenDriveDescendants(original,parents,'p:');
  assert.deepEqual([...expanded],['hidden-root','child','grandchild']);
  assert.deepEqual([...original],['hidden-root']);
  assert.deepEqual([...expandHiddenDriveDescendants(new Set(['cycle-a']),parents,'p:')],
    ['cycle-a','cycle-b']);
  assert.deepEqual([...expandHiddenDriveDescendants(new Set(),parents,'p:')],[]);
});
test('cleanup 03: hidden reconciliation flags preserve original exact keys and truth values',()=>{
  const hidden=new Set(['root','sub:one','']);
  assert.deepEqual(projectHiddenDriveSyncFlags(hidden,'account:7','hidden-drive-folder:'),{
    'hidden-drive-folder:account:7:root':true,
    'hidden-drive-folder:account:7:sub:one':true,
    'hidden-drive-folder:account:7:':true,
  });
  assert.deepEqual([...hidden],['root','sub:one','']);
  assert.deepEqual(projectHiddenDriveSyncFlags(new Set(),'acc','prefix:'),{});
});
const cleanupMedia=(overrides={})=>({
  key:'k',accountId:'acc',source:'google-drive',trashedAt:null,
  driveParentId:'folder-id',driveSyncRunId:'old-run',
  folderKey:driveFolderKey('acc','folder-id'),...overrides,
});
test('cleanup 04: imported live media predicate excludes foreign/app/trash records',()=>{
  assert.equal(isOwnedLiveDriveMedia(cleanupMedia(),'acc'),true);
  assert.equal(isOwnedLiveDriveMedia(cleanupMedia({accountId:'other'}),'acc'),false);
  assert.equal(isOwnedLiveDriveMedia(cleanupMedia({source:'app'}),'acc'),false);
  assert.equal(isOwnedLiveDriveMedia(cleanupMedia({trashedAt:'deleted'}),'acc'),false);
  assert.equal(isOwnedLiveDriveMedia(cleanupMedia({trashedAt:''}),'acc'),true);
});
test('cleanup 05: hidden physical media excludes manually relocated files and protects root',()=>{
  const hidden=new Set(['folder-id','root']);
  assert.equal(shouldRemoveHiddenDriveMedia(cleanupMedia(),'acc','root',hidden),true);
  assert.equal(shouldRemoveHiddenDriveMedia(cleanupMedia({folderKey:'manual'}),'acc','root',hidden),false);
  assert.equal(shouldRemoveHiddenDriveMedia(cleanupMedia({driveParentId:null}),'acc','root',hidden),false);
  assert.equal(shouldRemoveHiddenDriveMedia(cleanupMedia({driveParentId:'root',folderKey:driveAccountFolderKey('acc')}),'acc','root',hidden),true);
  assert.equal(shouldRemoveHiddenDriveMedia(cleanupMedia({trashedAt:'deleted'}),'acc','root',hidden),false);
  assert.equal(shouldRemoveHiddenDriveMedia(cleanupMedia({source:'app'}),'acc','root',hidden),false);
});
test('cleanup 06: stale media still excludes other accounts, app uploads and trashed records',()=>{
  assert.equal(shouldRemoveStaleDriveMedia(cleanupMedia(),'acc','new-run'),true);
  assert.equal(shouldRemoveStaleDriveMedia(cleanupMedia(),'acc','old-run'),false);
  assert.equal(shouldRemoveStaleDriveMedia(cleanupMedia({driveSyncRunId:undefined}),'acc','new-run'),true);
  assert.equal(shouldRemoveStaleDriveMedia(cleanupMedia({accountId:'foreign'}),'acc','new-run'),false);
  assert.equal(shouldRemoveStaleDriveMedia(cleanupMedia({source:'app'}),'acc','new-run'),false);
  assert.equal(shouldRemoveStaleDriveMedia(cleanupMedia({trashedAt:'deleted'}),'acc','new-run'),false);
});
const cleanupFolder=(overrides={})=>({
  key:'f',source:'google-drive',sourceAccountId:'acc',
  sourceRemoteId:'nested',driveSyncRunId:'old-run',...overrides,
});
test('cleanup 07: imported folder ownership stays account and source scoped',()=>{
  assert.equal(isOwnedDriveFolder(cleanupFolder(),'acc'),true);
  assert.equal(isOwnedDriveFolder(cleanupFolder({sourceAccountId:'other'}),'acc'),false);
  assert.equal(isOwnedDriveFolder(cleanupFolder({source:'app'}),'acc'),false);
  assert.equal(isOwnedDriveFolder(cleanupFolder({source:undefined}),'acc'),false);
});
test('cleanup 08: hidden imported folders ignore empty remote ids and unrelated accounts',()=>{
  const hidden=new Set(['nested','']);
  assert.equal(shouldRemoveHiddenDriveFolder(cleanupFolder(),'acc',hidden),true);
  assert.equal(shouldRemoveHiddenDriveFolder(cleanupFolder({sourceRemoteId:''}),'acc',hidden),false);
  assert.equal(shouldRemoveHiddenDriveFolder(cleanupFolder({sourceAccountId:'other'}),'acc',hidden),false);
  assert.equal(shouldRemoveHiddenDriveFolder(cleanupFolder({source:'app'}),'acc',hidden),false);
});
test('cleanup 09: the original Drive root stays exempt from stale-folder removal',()=>{
  assert.equal(shouldRemoveStaleDriveFolder(cleanupFolder(),'acc','root','new-run'),true);
  assert.equal(shouldRemoveStaleDriveFolder(cleanupFolder({driveSyncRunId:'new-run'}),'acc','root','new-run'),false);
  assert.equal(shouldRemoveStaleDriveFolder(cleanupFolder({sourceRemoteId:'root'}),'acc','root','new-run'),false);
  assert.equal(shouldRemoveStaleDriveFolder(cleanupFolder({sourceAccountId:'other'}),'acc','root','new-run'),false);
  assert.equal(shouldRemoveStaleDriveFolder(cleanupFolder({source:'app'}),'acc','root','new-run'),false);
  assert.equal(shouldRemoveStaleDriveFolder(cleanupFolder({sourceRemoteId:undefined}),'acc','root','new-run'),true);
});
test('cleanup 10: successful sync completion updates only root and time without mutating account',()=>{
  const original={id:'acc',refreshToken:'secret',rootRemoteId:'old',lastSyncAt:'older',
    extra:{original:true}};
  const before=JSON.stringify(original);
  const next=projectFinishedDriveSyncAccount(original,'new-root','2026-11-09T07:20:00Z');
  assert.deepEqual(next,{...original,rootRemoteId:'new-root',lastSyncAt:'2026-11-09T07:20:00Z'});
  assert.equal(JSON.stringify(original),before);
  assert.notStrictEqual(original,next);
  assert.strictEqual(next.extra,original.extra);
});
test('reconciliation cleanup keeps Durable Object authoritative storage and ordered deletion paths',()=>{
  const backend=readWorkerImplementation();
  const start=backend.indexOf('  async finishDriveSync(');
  const end=backend.indexOf('  async registerUploadSession(',start);
  assert.ok(start>0&&end>start);
  const section=backend.slice(start,end);
  for(const required of [
    'this.driveRunCache.clear()',
    'this.getHiddenDriveFolderIds(accountId)',
    'this.ctx.storage.list({ prefix: parentPrefix })',
    'expandHiddenDriveDescendants(',
    'projectHiddenDriveSyncFlags(',
    'this.ctx.storage.put(newHidden)',
    'shouldRemoveHiddenDriveMedia(',
    'await this.deleteMedia(record.key)',
    'shouldRemoveStaleDriveMedia(',
    'await this.ctx.storage.delete(storageKey)',
    'shouldRemoveHiddenDriveFolder(',
    'shouldRemoveStaleDriveFolder(',
    'projectFinishedDriveSyncAccount(',
    'await this.catalogChanged()',
  ]) assert.ok(section.includes(required),'missing original store boundary: '+required);
  assert.match(section,/if\(this.historyEnabled\(\)\)await this.writeFolderCatalog\(newHidden\);else await this.ctx.storage.put\(newHidden\)/);
  assert.equal((section.match(/if\(this.historyEnabled\(\)\)await this.writeFolderCatalog\(\[storageKey\]\);else await this.ctx.storage.delete\(storageKey\)/g)||[]).length,2);
  assert.match(section,/if\(!this.historyEnabled\(\)\)\{if \(removedMedia \|\| removedFolders\) await this.catalogChanged\(\);\}/);
  assert.ok(section.indexOf('shouldRemoveHiddenDriveMedia(')<section.indexOf('shouldRemoveStaleDriveMedia('),
    'hidden media must be reconciled before stale media');
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
});


const indexSource=read('worker/catalog-views.ts');
const {classifyNewGoogleImportIndex}=await import('data:text/javascript;base64,'+
 Buffer.from(stripTypeScriptTypes(indexSource,{mode:'strip'})).toString('base64'));

test('fresh import claims only absent Google index; existing live identity rejects stale page',()=>{
 const record={key:'new',accountId:'google-1',remoteId:'same'};
 const old={...record,key:'old',trashedAt:'yesterday'};
 assert.equal(classifyNewGoogleImportIndex(record,undefined,undefined),'create');
 assert.equal(classifyNewGoogleImportIndex(record,'old',old),'conflict');
 assert.equal(classifyNewGoogleImportIndex(record,'old',undefined),'preserve');
 assert.equal(classifyNewGoogleImportIndex(record,'old',{...old,accountId:'other'}),'preserve');
 assert.equal(classifyNewGoogleImportIndex(record,'old',{...old,remoteId:'other'}),'preserve');
 assert.equal(classifyNewGoogleImportIndex(record,null,undefined),'preserve');
 assert.equal(classifyNewGoogleImportIndex(record,'old',{...old,storageProvider:'drime'}),'preserve');
});

test('new Drive imports and absent pointers are committed together without overwriting historical pointers',()=>{
 const w=readWorkerImplementation();
 const sync=w.slice(w.indexOf('  async syncDriveBatch('),w.indexOf('  async finishDriveSync('));
 assert.equal((sync.match(/newMedia.push\(record\)/g)||[]).length,1);
 assert.ok(sync.indexOf('projectNewDriveMedia(')<sync.indexOf('newMedia.push(record)'));
 const noNew=sync.slice(sync.indexOf('if (!newMedia.length) {'),sync.indexOf('await this.ctx.storage.transaction(async tx => {'));
 assert.match(noNew,/if \(!newMedia.length\) \{\s+if\(this.historyEnabled\(\)\)\{/);
 assert.match(noNew,/await commitTrackedMediaChange\(this.ctx.storage,CATALOG_REVISION_KEY,projectSyncHistoryKeys\(pendingWrites,MEDIA_PREFIX\),tx=>tx.put\(pendingWrites\)\);\s+this.notifyCatalogChanged\(\);\s+\}else await this.ctx.storage.put\(pendingWrites\)/);
 assert.match(noNew,/return;/);
 assert.match(sync,/if\(this.historyEnabled\(\)\)await this.atomicMediaRevision\(tx,projectSyncHistoryKeys\(pendingWrites,MEDIA_PREFIX\)\)/);
 assert.match(sync,/await this.ctx.storage.transaction\(async tx => \{/);
 assert.match(sync,/const indexes = await tx.get<string>\(indexKeys\)/);
 assert.match(sync,/classifyNewGoogleImportIndex\(record, pointer, target\)/);
 assert.match(sync,/if \(decision === 'conflict'\) throw new Error\('google_import_index_conflict_retry'\)/);
 assert.match(sync,/if \(decision === 'create'\)/);
 assert.match(sync,/await tx.put\(pendingWrites\);\s+if \(Object.keys\(indexWrites\).length\) await tx.put\(indexWrites\)/);
 assert.match(sync,/this.driveRunCache.clear\(\);\s+throw error/);
});

test('D: page snapshots read only canonical folders of the current account; historical media remains authoritative',()=>{
  const w=readWorkerImplementation();
  const sync=w.slice(w.indexOf('  async syncDriveBatch('),w.indexOf('  async finishDriveSync('));
  assert.ok(sync.includes("FOLDER_PREFIX + driveFolderKey(account.id, '')"));
  assert.ok(sync.includes('get<FolderRecord>(FOLDER_PREFIX + accountFolderKey)'));
  assert.ok(sync.includes('this.ctx.storage.list({ prefix: MEDIA_PREFIX })'));
  assert.ok(sync.includes('JSON.stringify(existingFolder) !== JSON.stringify(record)'));
  assert.ok(sync.includes('JSON.stringify(existing) !== JSON.stringify(updated)'));
  const old=cleanupMedia({driveSyncRunId:'old-run'});
  assert.equal(shouldRemoveStaleDriveMedia(old,'acc','new-run'),true,'new marker remains mandatory');
});

test('D: empty hidden seeds skip parent SQL scan, existing hidden flags are not rewritten',()=>{
  const w=readWorkerImplementation();
  const finish=w.slice(w.indexOf('  async finishDriveSync('),w.indexOf('  async registerUploadSession('));
  assert.match(finish,/originalHidden\.size\s*\? await this\.ctx\.storage\.list\(\{ prefix: parentPrefix \}\)/);
  assert.ok(finish.includes('filter(id => !originalHidden.has(id))'));
  const parents=new Map([['p:child','root'],['p:grandchild','child']]);
  const existing=new Set(['root']);
  const expanded=expandHiddenDriveDescendants(existing,parents,'p:');
  assert.deepEqual([...expanded].filter(id=>!existing.has(id)),['child','grandchild']);
  assert.equal(expandHiddenDriveDescendants(new Set(),parents,'p:').size,0);
});
