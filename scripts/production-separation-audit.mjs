// HAVANA CLOUD — immutable React release boundaries against approved 40/60.
// This checks actual Git blob identity, not timestamps or file naming guesses.
// Any intentional API/Android release must update this independent baseline.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root=resolve(import.meta.dirname,'..');
const baselineCommit='932675875404ee4297a5059acdc75ecfc8070d41';
const expected={
  "android/.gitignore": "09e7fa09cf9a217f2b881764557ea6839dce4704",
  "android/app/build.gradle": "34283e6e6dc30a7b1c97d7e727bf4ecafd7d3da1",
  "android/app/proguard-rules.pro": "b005845ea332ca7a30ac7beac3db4f280abefbe0",
  "android/app/src/main/AndroidManifest.xml": "7040d409c9ba2dcb89ae7f588794b352e988137c",
  "android/app/src/main/java/com/havananice/cloud/AppConfig.kt": "7628f18b37986943aa475227ce78b231f5885319",
  "android/app/src/main/java/com/havananice/cloud/MainActivity.kt": "c5cb9b6f241acfb5afd6ead93452cbb61d5eb258",
  "android/app/src/main/java/com/havananice/cloud/NativeDiagnosticsBridge.kt": "b5ee130df56fde1b394500fa483e48e6dc0f21c9",
  "android/app/src/main/java/com/havananice/cloud/NativeDownloadBridge.kt": "e4bc6d5b3dea50382d5b821309e35a2467ba44d3",
  "android/app/src/main/java/com/havananice/cloud/NativeMediaBridge.kt": "7e4d369f843aa8258b383afb41c341553b9057ec",
  "android/app/src/main/java/com/havananice/cloud/NativeUploadBridge.kt": "ce6f9126fd0e330e95a11e054ba98795e03879af",
  "android/app/src/main/java/com/havananice/cloud/NativeVideoActivity.kt": "1fadf18377243d31003c056806d44d2563f19f3c",
  "android/app/src/main/java/com/havananice/cloud/QueueItem.kt": "e1957e70d7f880363f3af8237d953483ec106d67",
  "android/app/src/main/java/com/havananice/cloud/UploadNotificationGuard.kt": "de6e92d0648806a15a3fdc8122954788c18c699d",
  "android/app/src/main/java/com/havananice/cloud/UploadScheduler.kt": "db07e58974b4ed044590d9d4f3ddfd19a29aead1",
  "android/app/src/main/java/com/havananice/cloud/UploadStore.kt": "4bd8e341619059b084eb5eb99e85b3e89e6d92d8",
  "android/app/src/main/java/com/havananice/cloud/UploadWorker.kt": "5a2b1d929881ee2cf5bd4900deb22935d724ef0c",
  "android/app/src/main/java/com/havananice/cloud/UriChunkRequestBody.kt": "7a823ae6b74bc51c4bd41991af75fa898df48ecc",
  "android/app/src/main/java/com/havananice/cloud/VideoDiagnostics.kt": "f3b9f3a7b5d868d7ec4b92bc82e09f564149e235",
  "android/build-media3-apk.sh": "af5797d8b9b044f7f98cd77bb4b043150785c309",
  "android/build.gradle": "5e85eee0cdc5577b9e2a0455ca9fd5a10d8cec71",
  "android/gradle.properties": "e6961679fc95d6da9ab1dc56ee2e9d98ecbe6e63",
  "android/settings.gradle": "0d0bd06ca094a3d798f60acf546a3790de284420",
  "package.json": "7573c5fc3fa028a9d70452d26b85bded79c12ff9",
  "public/_headers": "3d04407cebaebf5040fbdab41d1851f1bd29f117",
  "public/about.html": "158477291ec53da7d9ef2df122f30e62ea5d5c69",
  "public/cloud-info.css": "a0821da7dc6eab5b1c69fd9e1b138600fd7c323a",
  "public/icon.svg": "880cd4dcfcae9dce2e62cc720fefe34d9f41c0c0",
  "public/manifest.webmanifest": "fc0f7b4f469b0cb0534cf176258e8a9c267bce79",
  "public/privacy.html": "ad6f32891e79708832f609029839a378d28898c6",
  "public/sw.js": "1c9380268e3765f50e718fc67e44a9201648be54",
  "public/terms.html": "1ae00d6846f745a42d881bbd8bb635cd5ffb66e9",
  "vite.config.ts": "0de4081a8785baee5b32948716fb2babcd761bb8",
  "worker/account-quota.ts": "7acb5def442eb7db454ff6161a4241da151f3856",
  "worker/cloudflare-usage.ts": "012fdf9d33351db4c54b2066270e6547c0b576c7",
  "worker/drive-run-cache.ts": "5cdd95ed67125ce44e8c7cd7c5d68dc35908dfc5",
  "worker/havana-v2-app-space.ts": "a0cfdd017680a633b987eae377b4771ee2d776ad",
  "wrangler.jsonc": "5f91ef575300be6c9e2f5cef1ef1b93154441e56"
};
const baselineWorkerIndex='ef4a1bd97c1e9ae69b0c9ed93d31a5699572be0f';
const paths=Object.keys(expected);
const getTracked = () => execFileSync('git',
  ['ls-files','--','android','worker','public','wrangler.jsonc','package.json','vite.config.ts'],
  {cwd:root,encoding:'utf8'}).trim().split(/\r?\n/).filter(Boolean);
const tracked=getTracked();
assert.deepEqual(tracked.sort(),[...paths,'worker/index.ts'].sort(),
  'React release must not add/remove native/backend/public production files');
for(const path of paths) {
  const current=execFileSync('git',['hash-object','--',path],{cwd:root,encoding:'utf8'}).trim();
  assert.equal(current,expected[path],'Protected runtime file changed unexpectedly: ' + path);
}
const worker=readFileSync(resolve(root,'worker/index.ts'),'utf8');
const newPath="from '../src/services/catalog-conditional-version'";
const oldPath="from '../src/catalog-conditional-version'";
assert.equal(worker.split(newPath).length,2,'Worker must import exactly one canonical moved contract');
const normalized=worker.replace(newPath,oldPath);
const binary=Buffer.from(normalized,'utf8');
const calculatedBlob=createHash('sha1').update('blob ' + binary.length + '\0').update(binary).digest('hex');
assert.equal(calculatedBlob,baselineWorkerIndex,
  'Worker backend logic changed outside the documented pure import relocation');
console.log('PRODUCTION SEPARATION AUDIT: ' + JSON.stringify({
  baselineCommit,protectedBlobs:paths.length,
  androidProtected:paths.filter(p=>p.startsWith('android/')).length,
  backendProtected:paths.filter(p=>p.startsWith('worker/')).length+1,
  publicProtected:paths.filter(p=>p.startsWith('public/')).length,
  workerIndexOnlyCanonicalImportChange:true,
  productionDeploymentUnchangedByThisReadOnlyCheck:true,
}));
