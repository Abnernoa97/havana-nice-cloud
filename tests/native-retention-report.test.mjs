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
  assert.deepEqual(report.inventory,{thumbnails:1,photos:1,bytes:102,otherVerified:2,verifiedFiles:4,otherBreakdown:{grid:0,videoCover:0,priorRevision:1,trashed:0,otherAccount:1,unmatched:0},quality:{display:0,small:0,originalMatch:0,unknown:1}});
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
  assert.match(profile,/\[enabled, nativeWriter, nativeQueue, syncing, offlineStats, offlinePrefs\?\.maxBytes, mediaItems\]/);
  assert.match(runtime,/hasConfirmedPhotoWriter\(\)[\s\S]*?loadNativePhotoInventory\(\)[\s\S]*?: readOfflineCopyInventory\(\)/);
  assert.match(runtime,/forcePhysicalRead \|\| hasConfirmedPhotoWriter\(\) \? Promise.resolve\(null\)/);
  assert.match(panel,/revision.current === id[\s\S]*?onUsageConfirmed\(result.usage\)/);
  assert.match(panel,/\[mediaItems, overview, busy, quotaScope, onUsageConfirmed\]/);
  assert.match(profile,/usageEpoch.current\+\+;\s*setNativeUsage\(usage\)/);
  assert.match(profile,/id === usageEpoch.current\) \{\s*if \(usage \|\| !nativeQueue\) setNativeUsage\(usage\)/);
  assert.match(profile,/setNativeUsageCurrent\(usage!==null\)/);
  assert.match(profile,/onUsageConfirmed=\{confirmDiagnosticUsage\}/);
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

test('other copies have mutually exclusive evidence categories; unknown copies are not treated as duplicates',()=>{
  const id=(account,media,rev,kind='thumbnail')=>JSON.stringify([account,media,rev,kind]);
  const grid=id('a','grid-preview:'+'a'.repeat(64),'grid-v1');
  const inventory=new Map([[key('thumbnail'),10],[grid,11],[id('a','movie','v1'),12],
    [key('thumbnail','old'),13],[id('a','trash','v1'),14],[key('thumbnail','v1','b'),15],
    [id('a','not-in-catalog','v1'),16],['malformed',17],[id('a','movie','v1','preview'),18]]);
  const report=lab(inventory,null).projectNativeInventory([item,
    {...item,key:'movie',mimeType:'video/mp4'},{...item,key:'trash',driveTrashed:true}],inventory);
  assert.equal(report.verifiedFiles,9);
  assert.equal(report.thumbnails,1);
  assert.equal(report.otherVerified,8);
  assert.deepEqual(report.otherBreakdown,{grid:1,videoCover:1,priorRevision:1,trashed:1,otherAccount:1,unmatched:3});
  assert.equal(Object.values(report.otherBreakdown).reduce((a,b)=>a+b,0),report.otherVerified);
});
test('a grid derivative is not an official photo copy or a confirmed current catalog match',()=>{
  const grid=JSON.stringify(['a','grid-preview:'+'f'.repeat(64),'grid-v1','thumbnail']);
  const inventory=new Map([[grid,8]]);
  const report=lab(inventory,null).projectNativeInventory([item],inventory);
  assert.equal(report.thumbnails,0);
  assert.equal(report.otherBreakdown.grid,1);
});

test('preview quality uses exact bytes and digest, never receipt kind alone',()=>{
  const sha=c=>c.repeat(64);
  const base={...item,storageProvider:'drime',accountId:'drime:primary',remoteId:'101',remoteHash:'original',size:5000000,
    sha256Checksum:sha('a'),drimeThumbnail:{remoteId:'102',remoteHash:'small',size:1000,sha256:sha('b')},
    drimeDisplayPreview:{remoteId:'103',remoteHash:'display',size:100000,sha256:sha('c'),width:1600,height:900}};
  const cases=[
    [100000,sha('c'),'display'],[1000,sha('b'),'small'],[5000000,sha('a'),'originalMatch'],
    [100000,sha('d'),'unknown'],[999,sha('b'),'unknown'],[100000,undefined,'unknown'],
    [100000,sha('c'),'unknown',{drimeDisplayPreview:{...base.drimeDisplayPreview,width:1601}}],
    [100000,sha('c'),'unknown',{storageProvider:'google-drive'}],
    [1000,sha('b'),'small',{drimeDisplayPreview:{...base.drimeDisplayPreview,size:1000,sha256:sha('b')}}],
  ];
  for(const [index,[bytes,digest,category,overrides]] of cases.entries()){
    const row={...base,key:'drime:'+index,...overrides};
    const id=JSON.stringify([row.accountId,row.key,'v1','preview']);
    const inventory=new Map([[id,bytes]]);
    const report=lab(inventory,null).projectNativeInventory([row],inventory,new Map([[id,digest]]));
    assert.equal(report.quality[category],1);
    assert.equal(Object.values(report.quality).reduce((a,b)=>a+b,0),1);
    assert.equal(report.photos,1);
  }
});
test('native diagnostic requests only already verified preview digests; no default inventory expansion',()=>{
  const messages=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt');
  const store=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoStore.kt');
  assert.match(messages,/request.optBoolean\("previewDigests", false\) && row.kind == "preview"/);
  assert.match(store,/if \(verifiedFile\(receipt\) != null\) rows.add\(VerifiedPhoto[\s\S]*?receipt.bytes, receipt.sha/);
});
