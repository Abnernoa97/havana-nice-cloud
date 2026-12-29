import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const root='android/app/src/main/java/com/havananice/cloud/photos/';
test('native photo source uses existing provider routes and exact derivative descriptor',()=>{
 const src=read(root+'NativePhotoSourcePolicy.kt');
 assert.match(src,/metadata.provider!="drime"\|\|row.accountId!="drime:primary"/);
 assert.match(src,/row.revision==identity.revision/);
 assert.match(src,/addQueryParameter\("drimeId",metadata.remoteId\)/);
 assert.match(src,/Expected\(size,sha\)/);
 assert.match(src,/Source\(direct\("display"\),hd.first,hd.second,fallback\)/);
 assert.doesNotMatch(src,/direct\("content"\)|canonical\("content"\)/);
});
test('candidate transfer stays private, bounded, revalidates access and uses no catalog item request',()=>{
 const src=read(root+'NativePhotoTransfer.kt');
 assert.match(src,/store.openVerified\(identity\)/);
 assert.match(src,/NativeOfflineAccess.read\(app\)\?\.allows\(catalog,binding\)/);
 assert.match(src,/store.canFit\(budget,stagingBytes=budget\)/);
 assert.match(src,/32\*1024/);
 assert.match(src,/output.fd.sync\(\)/);
 assert.match(src,/expected==null\|\|sha==expected.sha/);
 assert.match(src,/stillAuthorized=::authorized/);
 assert.match(src,/429,503->return Outcome.LIMITED/);
 assert.doesNotMatch(src,/api\/catalog|readBytes\(|Base64|WorkManager/);
});
test('no transfer activation, guard is additive to existing verified importer',()=>{
 const store=read(root+'NativePhotoStore.kt');
 const body=store.slice(store.indexOf('fun importVerified'),store.indexOf('fun readPilot'));
 assert.match(body,/stillAuthorized: \(\(\) -> Boolean\)\? = null/);
 assert.match(body,/check\(stillAuthorized\?\.invoke\(\) != false\)\s+db.setTransactionSuccessful\(\)/);
 for(const p of ['NativePhotoMessages.kt','NativePhotoRepairWorker.kt'])assert.doesNotMatch(read(root+p),/NativePhotoTransfer\(/);
 assert.doesNotMatch(read('src/features/offline/runPhotoSync.ts'),/NativePhotoTransfer/);
});
