import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const profile = read('src/features/offline/OfflineVideoProfilePilot.tsx');
const compress = read('src/features/offline/opfs-compress-upload-batch.ts');
const upload = read('src/features/offline/opfs-auto-upload-batch.ts');
const download = read('src/features/offline/opfs-device-sync-batch.ts');

test('three independent batch owners, two visible buttons, no duplicated motors', () => {
  assert.match(profile, /await runCompressUploadBatch\(/);
  assert.match(profile, /await runPendingAutoUploadBatch\(/);
  assert.match(profile, /await runDeviceOfflineBatch\(/);
  assert.doesNotMatch(profile, /compressVideoFromUrl\(|syncQueuedOpfsVideo\(|downloadRemoteOpfsVideo\(/);
  assert.match(compress, /await compressVideoFromUrl\(/);
  assert.match(compress, /await syncQueuedOpfsVideo\(/);
  assert.match(upload, /await syncQueuedOpfsVideo\(/);
  assert.match(download, /await downloadRemoteOpfsVideo\(/);
  assert.match(profile, /COMPRIMIR VIDEOS/);
  assert.match(profile, /SINCRONIZAR OFFLINE EN ESTE TELÉFONO/);
  assert.doesNotMatch(profile, /SUBIR COMPRIMIDOS A DRIVE \(/);
});

test('compression saves original once, uploads automatically, and retains pending copies on failure', () => {
  assert.match(compress, /item\.mimeType\.startsWith\('video\/'\)/);
  assert.match(compress, /item\.key/);
  assert.match(compress, /await writer\.commit\(/);
  assert.match(compress, /await syncQueuedOpfsVideo\(/);
  assert.match(compress, /if \(signal\.aborted\) break/);
  assert.match(compress, /rememberIneffectiveOpfsCompression\(/);
  assert.match(compress, /no ahorra espacio/);
  assert.match(compress, /events\.onQueueUpdated\(\)/);
  assert.doesNotMatch(compress, /caches\.open|localStorage|\.removeEntry\(|deleteVideo/);
});

test('offline device sync does not re-encode, reupload or scan entire OPFS on each file', () => {
  assert.match(download, /events\.onLocalReady\(item\.sourceKey\)/);
  assert.match(download, /signal\.aborted/);
  assert.doesNotMatch(download, /compressVideoFromUrl|syncQueuedOpfsVideo|listPlayableOpfsVideoKeys|\/api\/media\/.*\/content/);
  assert.doesNotMatch(upload, /downloadRemoteOpfsVideo|compressVideoFromUrl|caches\.open/);
  assert.match(profile, /const \{ videos, pending, missingOffline, eligibleNext, skippedNow, unsupportedNext \} = useMemo/);
});


test('Todos processes the eligible snapshot through the existing serial, interruptible motor',()=>{
 assert.match(profile,/<option value=\{0\}>Todos<\/option>/);
 assert.match(profile,/batchSize === 0 \? eligibleNext.length/);
 assert.match(compress,/for \(const item of work\)/);
 assert.match(compress,/if \(signal.aborted \|\| completed >= target\) break/);
 assert.match(profile,/!unifiedVideo && <button type="button" className="hnOpfsDeviceSync"/);
});
