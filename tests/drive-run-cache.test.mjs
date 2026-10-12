import assert from 'node:assert/strict';
import { DriveRunSnapshotCache } from '../worker/drive-run-cache-test-build.mjs';

// A controlled, in-memory simulation: never touches Google Drive, SQLite or photos.
const cache = new DriveRunSnapshotCache(120_000);
let catalogReads = 0;
const source = {
  folder: {key:'folder-1', name:'Visible album'},
  image: {key:'image-1', remoteId:'remote-image', folderKey:'folder-1', driveSyncRunId:'older-run'},
};
const loader = async () => {
  catalogReads += 1;
  return {
    foldersByKey: new Map([[source.folder.key, {...source.folder}]]),
    mediaByRemoteId: new Map([[source.image.remoteId, {...source.image}]]),
  };
};
const page1=await cache.getOrLoad('account-a','sync-one',loader);
assert.equal(catalogReads,1);
for(let i=0;i<14;i++){
  const snapshot=await cache.getOrLoad('account-a','sync-one',loader);
  assert.equal(snapshot,page1,'subsequent pages reuse exactly the same catalog');
  const item=snapshot.mediaByRemoteId.get('remote-image');
  item.driveSyncRunId='sync-one';
  snapshot.mediaByRemoteId.set('remote-image',item);
}
assert.equal(catalogReads,1,'one catalog scan, not 15 scans');
assert.equal(page1.mediaByRemoteId.get('remote-image').driveSyncRunId,'sync-one');
// A manual gallery edit invalidates cached maps and preserves the new placement.
source.image.folderKey='manually-moved-folder';
cache.clear();
const afterMove=await cache.getOrLoad('account-a','sync-one',loader);
assert.equal(catalogReads,2);
assert.equal(afterMove.mediaByRemoteId.get('remote-image').folderKey,'manually-moved-folder');
// A new run (or different account) must never reuse another run's snapshot.
await cache.getOrLoad('account-a','sync-two',loader);
assert.equal(catalogReads,3);
await cache.getOrLoad('account-b','sync-two',loader);
assert.equal(catalogReads,4);
// Inactivity/eviction equivalent: a new instance always loads from SQLite.
const fresh=new DriveRunSnapshotCache();
await fresh.getOrLoad('account-a','sync-two',loader);
assert.equal(catalogReads,5);
// Loader failure cannot poison subsequent calls.
cache.clear();
let failed=false;
try{await cache.getOrLoad('account-a','run-error',async()=>{throw Error('read unavailable');});}
catch{failed=true;}
assert(failed);
await cache.getOrLoad('account-a','run-error',loader);
assert.equal(catalogReads,6);
// Clear while loading: a stale promise may resolve for the caller but may not
// install stale state for later pages.
let resume;
const slow = cache.getOrLoad('account-a','pending',()=>new Promise(resolve=>{resume=resolve;}));
cache.clear();
resume({foldersByKey:new Map(),mediaByRemoteId:new Map()});
await slow;
await cache.getOrLoad('account-a','pending',loader);
assert.equal(catalogReads,7);
console.log('PASS: page reuse, updated run marker, external edits, accounts, crash recovery, errors, concurrent invalidation.');
