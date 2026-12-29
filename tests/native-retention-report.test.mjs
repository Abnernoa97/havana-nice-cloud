import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
const source=read('src/features/offline/native-retention-report.ts');
const code=stripTypeScriptTypes(source.replace(/^import .*$/gm,'').replaceAll('export ',''));
const identity=stripTypeScriptTypes(read('src/features/offline/native-photo-identity.ts').replace('export ',''));
const item = {accountId:'a', key:'photo', mimeType:'image/jpeg', uploadedAt:'v1'};
const key = (kind,revision='v1',account='a')=>JSON.stringify([account,'photo',revision,kind]);
function lab(inventory,usage) {
  return new Function('loadNativePhotoInventory','readNativePhotoQuota',identity+code+';return {inspectNativeRetention,projectNativeInventory}')(
    async()=>{if(inventory instanceof Error)throw inventory;return inventory},
    async()=>{if(usage instanceof Error)throw usage;return usage});
}
test('Android verified rows count exact account, revision and type, not duplicates or old copies',async()=>{
  const inventory=new Map([[key('thumbnail'),12],[key('preview'),90],[key('preview','old'),20],[key('thumbnail','v1','b'),4]]);
  const report=await lab(inventory,{quota:1000,used:130,reserved:4,available:10000}).inspectNativeRetention([item,item,{...item,mimeType:'video/mp4'}]);
  assert.deepEqual(report.inventory,{thumbnails:1,photos:1,bytes:102,otherVerified:2,verifiedFiles:4});
  assert.equal(report.usage.available,10000);
});
test('real empty inventory and actual zero bytes differ from failed or missing replies',async()=>{
  const empty=await lab(new Map(),{quota:1000,used:0,reserved:0,available:0}).inspectNativeRetention([item]);
  assert.equal(empty.inventory.verifiedFiles,0); assert.equal(empty.usage.used,0);
  assert.equal((await lab(null,{}).inspectNativeRetention([item])).inventory,null);
  const partial=await lab(new Error('bad page'),{quota:1000,used:12,reserved:0}).inspectNativeRetention([item]);
  assert.equal(partial.inventory,null);assert.equal(partial.usage.used,12);
  const quotaLost=await lab(new Map([[key('thumbnail'),12]]),new Error('quota')).inspectNativeRetention([item]);
  assert.equal(quotaLost.inventory.thumbnails,1);assert.equal(quotaLost.usage,null);
});
test('confirmed native Profile uses only native evidence, and keeps PWA diagnostics separate',()=>{
  const profile=read('src/features/offline/OfflineProfileSection.tsx');
  const runtime=read('src/features/offline/useOfflineRuntimeState.ts');
  const panel=read('src/features/offline/NativeRetentionAuditPanel.tsx');
  assert.match(profile,/nativeWriter \? <NativeRetentionAuditPanel[\s\S]*?:\s*<OfflineRetentionAuditPanel/);
  assert.match(profile,/\[enabled, nativeWriter, syncing, offlineStats, offlinePrefs\?\.maxBytes\]/);
  assert.match(runtime,/hasConfirmedPhotoWriter\(\)[\s\S]*?loadNativePhotoInventory\(\)[\s\S]*?: readOfflineCopyInventory\(\)/);
  assert.match(runtime,/forcePhysicalRead \|\| hasConfirmedPhotoWriter\(\) \? Promise.resolve\(null\)/);
  assert.match(panel,/revision.current === id/);
  assert.doesNotMatch(source+panel,/caches\.|indexedDB|navigator\.storage|fetch\(/);
});
test('free space is nullable on old or failed native bridge, never derived from browser quota',()=>{
  const port=read('src/features/offline/native-photo-port.ts');
  const store=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoStore.kt');
  const messages=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt');
  assert.match(port,/available: nonnegative\(reply.available\)/);
  assert.match(store,/StatFs\(appContext.filesDir.absolutePath\).availableBytes \}.getOrNull\(\)/);
  assert.match(messages,/put\("available", usage.available\)/);
});
