import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const workerApiSource = read('worker/opfs-video-api.ts');
// Strip types from the pure request handler without invoking build tools.
// The test never connects to Google Drive, Cloudflare or private OPFS data.
const transpiled = stripTypeScriptTypes(workerApiSource, { mode: 'strip' });
const { handleOpfsVideoRequest } = await import(
  'data:text/javascript;base64,' + Buffer.from(transpiled).toString('base64')
);

test('two phones racing for one source create exactly one secondary Google upload session', async () => {
  const videos = new Map();
  const sessions = new Map();
  const leases = new Set();
  let initiated = 0;
  const store = {
    async listStoredGoogleAccounts() {
      return [{ id: 'secondary', email: 'offline@example.invalid', displayName: 'Secondary', refreshToken: 'fake' }];
    },
    async getOpfsVideo(key) { return videos.get(key) ?? null; },
    async listOpfsVideos() { return [...videos.values()]; },
    async putOpfsVideo(record) { videos.set(record.sourceKey, record); },
    async getUploadSession(key) { return sessions.get(key) ?? null; },
    async getOpfsActiveUpload(sourceKey) {
      return [...sessions.values()].find(value => value.opfsSourceKey === sourceKey) ?? null;
    },
    async claimOpfsUploadInitialization(sourceKey) {
      if (leases.has(sourceKey)) return null;
      leases.add(sourceKey);
      return sourceKey + '-claim';
    },
    async releaseOpfsUploadInitialization(sourceKey, token) {
      if (token === sourceKey + '-claim') leases.delete(sourceKey);
    },
    async registerUploadSession(session) { sessions.set(session.key, session); },
    async deleteUploadSession(key) { sessions.delete(key); },
  };
  const services = {
    async accessToken() { return 'fake'; },
    async initiateUpload() {
      initiated++;
      // Ensure the other device reaches the session route while this
      // first request is waiting for Google's resumable session.
      await new Promise(resolve => setTimeout(resolve, 35));
      return 'https://example.invalid/resumable/' + initiated;
    },
    async quota() { return { storageQuota: { limit: '16000000000', usage: '9000000' } }; },
    async metadata() { throw new Error('Unused test path'); },
    async sourceAllowed(key) { return key === 'videoA'; },
  };
  const endpoint = 'https://havana.example.test/api/opfs/video/upload/session';
  const body = JSON.stringify({
    sourceKey: 'videoA', name: 'compressed-videoA-OPFS.webm',
    size: 2_000_000, type: 'video/webm', originalSize: 20_000_000,
  });
  const call = () => handleOpfsVideoRequest(
    new Request(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body }),
    new URL(endpoint), store, services,
  );
  const [first, simultaneous] = await Promise.all([call(), call()]);
  assert.deepEqual([first.status, simultaneous.status].sort(), [201, 409]);
  assert.equal((await simultaneous.json()).error, 'secondary_upload_initializing');
  assert.equal(initiated, 1);
  assert.equal(sessions.size, 1);
  assert.equal(leases.size, 0);
  const retried = await call();
  assert.equal(retried.status, 200);
  const resumed = await retried.json();
  assert.equal(resumed.reused, true);
  assert.ok(sessions.has(resumed.uploadKey));
  assert.equal(initiated, 1);
  assert.equal(videos.size, 0, 'nothing marked remotely synced until Google verifies it');
});

test('gallery OPFS sync only rescans local files on refresh, not after each completed download', () => {
  const src = read('src/features/offline/OfflineVideoProfilePilot.tsx');
  const deviceBatch = read('src/features/offline/opfs-device-sync-batch.ts');
  const op = src.slice(src.indexOf('async function syncOfflineDevice()'), src.indexOf('return <section'));
  assert.match(op, /await runDeviceOfflineBatch\(/);
  assert.match(deviceBatch, /await downloadRemoteOpfsVideo\(/);
  assert.match(op, /setPlayableKeys\(previous => \{/);
  assert.match(op, /next\.add\(sourceKey\)/);
  assert.match(deviceBatch, /events\.onLocalReady\(item\.sourceKey\)/);
  assert.doesNotMatch(op + deviceBatch, /await listPlayableOpfsVideoKeys\(\)/);
  assert.match(src, /listPlayableOpfsVideoKeys\(\)/, 'a full physical scan remains available for initial state');
  const writer = read('src/features/offline/opfs-video-download.ts');
  assert.match(writer, /await writer\.commit\(localRecord\)/);
  assert.match(writer, /count !== remote\.compressedSize/);
  assert.match(writer, /signature\[0\] !== 0x1a/);
  assert.doesNotMatch(writer, /SmartOffline|cacheStorage|caches\.open|\/api\/media\/.*\/content/);
});

test('only secondary Durable Object protects the atomic lease', () => {
  const worker = readWorkerImplementation();
  const api = read('worker/opfs-video-api.ts');
  assert.match(worker, /this\.ctx\.storage\.transaction\(async tx =>/);
  assert.match(read('worker/opfs-session-views.ts'), /opfs-upload-init:/);
  assert.match(worker, /opfsUploadInitializationLeaseKey\(sourceKey\)/);
  assert.match(api, /claimOpfsUploadInitialization\(sourceKey\)/);
  assert.match(api, /releaseOpfsUploadInitialization\(sourceKey, claim\)/);
  assert.match(api, /secondary_upload_initializing/);
  assert.match(worker, /getByName\('opfs-video-secondary'\)/);
  assert.doesNotMatch(api, /putMediaRecord|upsertMedia|updatePrimaryDrive/);
});

test('native compressed reuse rejects legacy, stale, and digest-less records before any Drive request',async()=>{
 const endpoint='https://havana.example.test/api/opfs/video/videoA/content';
 const row={sourceKey:'videoA',remoteId:'remoteA',name:'test.webm',mimeType:'video/webm',
  originalSize:200,compressedSize:100,accountEmail:'offline@example.invalid',storedAt:'2026-11-30'};
 let record=row, driveCalls=0;
 const store={getOpfsVideo:async()=>record,listStoredGoogleAccounts:async()=>[]};
 const services={sourceProof:async()=> 'current-proof',accessToken:async()=>{driveCalls++;throw Error('unexpected')}};
 const call=()=>handleOpfsVideoRequest(new Request(endpoint,{headers:{'x-hn-native-copy':'1','x-hn-compressed-sha256':'a'.repeat(64)}}),new URL(endpoint),store,services);
 for(const variant of [row,{...row,sourceProof:'current-proof'},{...row,sourceProof:'old-proof',compressedSha256:'a'.repeat(64)}]){
  record=variant;
  const result=await call();
  assert.equal(result.status,409);
  assert.equal((await result.json()).error,'compressed_revision_unverified');
 }
 record={...row,sourceProof:'current-proof',compressedSha256:'a'.repeat(64)};
 assert.equal((await call()).status,409,'valid proof proceeds to existing secondary account gate');
 assert.equal(driveCalls,0);
});
test('source provenance includes account, remote ID, revision, size and optional digest; never promotes an old revision',async()=>{
 const js=stripTypeScriptTypes(read('src/services/video-source-identity.ts'),{mode:'strip'});
 const {videoSourceProof}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 const base={key:'videoA',accountId:'primary',remoteId:'remoteA',mimeType:'video/mp4',size:100,uploadedAt:'v1'};
 const proof=videoSourceProof(base);
 assert.ok(proof);
 for(const update of [{accountId:'other'},{remoteId:'new'},{driveModifiedAt:'v2'},{size:101},{sha256Checksum:'a'.repeat(64)}])
   assert.notEqual(videoSourceProof({...base,...update}),proof);
 assert.equal(videoSourceProof({...base,driveTrashed:true}),null);
 assert.equal(videoSourceProof({...base,sha256Checksum:'bad'}),null);
 const endpoint='https://havana.example.test/api/opfs/video/upload/session';
 const store={getOpfsVideo:async()=>({sourceKey:'videoA'}),listStoredGoogleAccounts:async()=>{throw Error('unexpected')}};
 const services={sourceAllowed:async()=>true,sourceProof:async()=>proof};
 const call=sourceProof=>handleOpfsVideoRequest(new Request(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
  sourceKey:'videoA',name:'a.webm',type:'video/webm',size:50,originalSize:100,sourceProof})}),new URL(endpoint),store,services);
 assert.equal((await (await call('old')).json()).error,'source_revision_changed');
 assert.equal((await (await call(proof)).json()).error,'existing_compressed_revision_unverified');
});

test('strict manifest is metadata-only and a changed derivative is rejected before streaming',async()=>{
 const row={sourceKey:'videoA',remoteId:'compressedA',name:'a.webm',mimeType:'video/webm;codecs=vp8,opus',
  originalSize:1000,compressedSize:100,accountEmail:'offline@example.invalid',storedAt:'2026-11-30',
  sourceProof:'current-proof',compressedSha256:'a'.repeat(64)};
 let record=row, driveCalls=0;
 const store={getOpfsVideo:async()=>record,listStoredGoogleAccounts:async()=>[{email:row.accountEmail}]};
 const services={sourceProof:async()=> 'current-proof',accessToken:async()=>{driveCalls++;throw Error('unexpected')}};
 const call=(suffix,headers={})=>{
  const url=new URL('https://havana.example.test/api/opfs/video/videoA/'+suffix);
  return handleOpfsVideoRequest(new Request(url,{headers}),url,store,services);
 };
 const valid=await call('manifest');
 assert.equal(valid.status,200);
 assert.equal(valid.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(await valid.json(),{sourceKey:'videoA',sourceProof:'current-proof',remoteId:'compressedA',
  mimeType:'video/webm',originalSize:1000,compressedSize:100,compressedSha256:'a'.repeat(64),storedAt:'2026-11-30'});
 const mismatch=await call('content',{'x-hn-native-copy':'1','x-hn-compressed-sha256':'b'.repeat(64)});
 assert.equal((await mismatch.json()).error,'compressed_manifest_changed');
 for(const update of [{sourceProof:undefined},{compressedSha256:undefined},{compressedSize:1000},{mimeType:'image/jpeg'},{sourceKey:'other'}]){
  record={...row,...update};
  assert.equal((await call('manifest')).status,409);
 }
 assert.equal(driveCalls,0);
});

test('legacy registered copy may be reused without rewriting it only with current source size and verified Drive chronology',async()=>{
 const proof=JSON.stringify(['videoA','primary','originalA','2026-11-01T00:00:00Z','video/mp4',1000,null]);
 const row={sourceKey:'videoA',remoteId:'compressedA',name:'a.webm',mimeType:'video/webm',
  originalSize:1000,compressedSize:100,accountEmail:'offline@example.invalid',storedAt:'2026-11-03T00:00:00Z'};
 let metadata={id:'compressedA',size:'100',mimeType:'video/webm',trashed:false,sha256Checksum:'a'.repeat(64),
  createdTime:'2026-11-02T00:00:00Z',modifiedTime:'2026-11-02T01:00:00Z'};
 let source=proof,writes=0;
 const store={getOpfsVideo:async()=>row,listStoredGoogleAccounts:async()=>[{email:row.accountEmail,refreshToken:'fake'}],
  putOpfsVideo:async()=>{writes++;throw Error('unexpected')}};
 const services={sourceProof:async()=>source,accessToken:async()=> 'fake',metadata:async()=>metadata};
 const url=new URL('https://havana.example.test/api/opfs/video/videoA/manifest');
 const call=()=>handleOpfsVideoRequest(new Request(url),url,store,services);
 const ok=await call();assert.equal(ok.status,200);
 const manifest=await ok.json();assert.equal(manifest.provenance,'legacy-registered');
 assert.equal(manifest.compressedSha256,'a'.repeat(64));assert.equal(manifest.sourceProof,proof);
 assert.equal(row.sourceProof,undefined);
 const initial=metadata;
 for(const update of [{id:'different'},{size:'101'},{trashed:true},{sha256Checksum:undefined},
  {createdTime:'2026-10-01T00:00:00Z'},{modifiedTime:'2026-11-04T00:00:00Z'}]){
  metadata={...initial,...update};assert.equal((await call()).status,409);
 }
 metadata=initial;source=JSON.stringify(['videoA','primary','originalA','2026-11-04T00:00:00Z','video/mp4',1000,null]);
 assert.equal((await call()).status,409);assert.equal(writes,0);
});
