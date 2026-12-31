import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeGalleryMediaKey,retainNativeGalleryNetworkSource} from '../src/features/gallery/native-gallery-continuity.ts';
const record={key:'drime:1',accountId:'drime:primary',mimeType:'image/jpeg',uploadedAt:'v1',remoteId:'1',remoteHash:'hash',size:123,drimeThumbnail:{remoteId:'2',remoteHash:'thumb',size:40,sha256:'abc'}};
test('unchanged catalog rows have the same exact source identity',()=>{
  assert.equal(nativeGalleryMediaKey(record),nativeGalleryMediaKey({...record,name:'rename',folderKey:'other',driveSyncRunId:'new'}));
});
test('account, revision, deletion, original and derivative changes invalidate the frame',()=>{
  for(const patch of [{accountId:'other'},{driveModifiedAt:'v2'},{driveTrashed:true},{trashedAt:'now'},{remoteHash:'new'},{sha256Checksum:'new'},{drimeThumbnail:{...record.drimeThumbnail,sha256:'new'}}])
    assert.notEqual(nativeGalleryMediaKey(record),nativeGalleryMediaKey({...record,...patch}));
});
test('a pending source cannot blank an authorized decoded direct frame',()=>{
  const url='/api/media/drime%3A1/thumbnail?v=v1';
  assert.equal(retainNativeGalleryNetworkSource(undefined,'same','same',url,true),url);
  assert.equal(retainNativeGalleryNetworkSource(url+'&hnRetain=1&drimeImage=hint','same','same',url,true),url);
  assert.equal(retainNativeGalleryNetworkSource(url+'&retry=1','same','same',url,true),url+'&retry=1');
  assert.equal(retainNativeGalleryNetworkSource('blob:local','same','same',url,true),'blob:local');
  assert.equal(retainNativeGalleryNetworkSource(undefined,'same','different',url,true),undefined);
  assert.equal(retainNativeGalleryNetworkSource(undefined,'same','same',url,false),undefined);
  assert.equal(retainNativeGalleryNetworkSource(undefined,'same','same','blob:borrowed',true),undefined);
});
