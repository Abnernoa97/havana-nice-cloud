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
  const backend=read('worker/index.ts');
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
