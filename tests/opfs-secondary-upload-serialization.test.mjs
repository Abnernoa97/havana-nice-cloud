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
  const worker = read('worker/index.ts');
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
