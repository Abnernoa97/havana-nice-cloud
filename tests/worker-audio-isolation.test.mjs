import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const policy=read('worker/audio-upload-policy.ts');
const code=await import('data:text/javascript;base64,'+
 Buffer.from(stripTypeScriptTypes(policy,{mode:'strip'})).toString('base64'));
const {
  AUDIO_STORE_PREFIX, AUDIO_REMOTE_PREFIX,
  AUDIO_UPLOAD_ABANDONED_MS, AUDIO_UPLOAD_CLEANUP_INTERVAL_MS,
  MAX_AUDIO_UPLOAD_BYTES, AUDIO_CHUNK_BYTES,
  isAllowedAudioUpload, matchesAudioUploadRoute, isExpiredIncompleteAudioUpload,
}=code;

test('audio policy accepts MP3 and M4A only, even for clients that lie about file type',()=>{
  assert.equal(AUDIO_STORE_PREFIX,'audio:');
  assert.equal(AUDIO_REMOTE_PREFIX,'remote-audio:');
  assert.equal(isAllowedAudioUpload('a.mp3',104,'audio/mpeg'),true);
  assert.equal(isAllowedAudioUpload('A.MP3',104,''),true);
  for(const [name,size,type] of [
    ['photo.jpg',20,'audio/mpeg'],['x.mp3',10,'image/jpeg'],
    ['x.mp3',10,'video/mp4'],['file.wav',10,'audio/wav'],
    ['x.mp3',0,'audio/mpeg'],['x.mp3',Infinity,'audio/mpeg'],
    ['x.mp3',-1,'audio/mpeg'],['../x.mp3',10,'audio/mpeg'],
  ]) assert.equal(isAllowedAudioUpload(name,size,type),false);
});

test('category gate bars cross-use of gallery and audio session keys',()=>{
  assert.equal(matchesAudioUploadRoute(undefined,false),true);
  assert.equal(matchesAudioUploadRoute('audio',true),true);
  assert.equal(matchesAudioUploadRoute('audio',false),false);
  assert.equal(matchesAudioUploadRoute(undefined,true),false);
});

test('Worker isolates audio storage, idempotent recovery, and separate list',()=>{
  const w=readWorkerImplementation();
  assert.match(w,/async listAudio\(\)/);
  assert.match(w,/async registerAudioIdempotent\(record: AudioRecord\)/);
  assert.match(w,/this\.ctx\.storage\.transaction\(async \(tx\) =>/);
  assert.match(w,/prefix: AUDIO_STORE_PREFIX/);
  assert.match(w,/\[\`\$\{AUDIO_STORE_PREFIX\}\$\{record\.key\}\`\]: record/);
  assert.match(w,/\[indexKey\]: record\.key/);
  assert.match(read('worker/audio/routes.ts'),/url\.pathname === '\/api\/audio' && request\.method === 'GET'/);
  assert.ok(w.indexOf('await handleAudioRequest(')>w.indexOf('if (!authenticated) {'));
  assert.match(w,/url\.pathname === '\/api\/audio\/upload\/session'/);
  assert.match(w,/url\.pathname === '\/api\/audio\/upload\/chunk'/);
  assert.match(w,/if \(!matchesAudioUploadRoute\(upload\.category, audioChunk\)\)/);
  assert.match(w,/audioUpload && !isAllowedAudioUpload\(name, size, type\)/);
  assert.match(w,/audioUpload[\s\S]*?body\?\.folderKey == null/);
  assert.match(w,/store\.getAudioFolder\(folderKey\)/);
  assert.match(w,/await store\.registerAudioIdempotent\(record\)/);
  assert.match(w,/await store\.registerMediaIdempotent\(record\)/);
  assert.doesNotMatch(policy,/\bfetch\(|\blocalStorage\b|\bwindow\.|\bindexedDB\b|\.storage\.|\.put\(|\.delete\(/);
});

test('the existing gallery and secondary OPFS retain their exact routing',()=>{
  const w=readWorkerImplementation();
  assert.match(w,/if \(url\.pathname === '\/api\/media'\)/);
  assert.match(w,/async listMedia\(auditOperation:[^\n]+='catalog-media-list', knownFolders\?: readonly FolderRecord\[\]\): Promise<MediaRecord\[\]>/);
  assert.match(w,/getByName\('opfs-video-secondary'\)/);
  assert.match(w,/if \(url\.pathname === '\/api\/google\/upload\/native-session'/);
  assert.match(w,/projectDriveUploadMediaRecord\(/);
  const app=read('src/features/audio/AudioLibraryScreen.tsx');
  assert.match(app,/nativeAudioPickerReady \? 'SUBIR AUDIO' : 'SUBIR AUDIO \(ACTUALIZA APP\)'/);
  assert.match(app,/inputRef\.current\?\.click\(\)/);
  assert.match(app,/uploadAudioFile\(file, setProgress, fetch, currentFolderKey\)/);
  assert.match(app,/fetchAudioLibrary\(\)/);
  const android=read('android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt');
  const pickers=read('android/app/src/main/java/com/havananice/cloud/app/NativeDocumentPickers.kt');
  assert.match(android,/if \(!isTrustedNativePage\(\)\) return\s+documentPickers.openNativePicker\(folderKey, folderName\)/);
  assert.match(pickers,/picker\.launch\(arrayOf\("image\/\*", "video\/\*"\)\)/);
});

test('stale incomplete AUDIO metadata expires conservatively; all completed and gallery sessions survive', () => {
  const now = Date.parse('2026-11-10T00:00:00Z');
  const before = age => new Date(now - age).toISOString();
  const expired = { category: 'audio', createdAt: before(AUDIO_UPLOAD_ABANDONED_MS + 1) };
  assert.equal(AUDIO_UPLOAD_ABANDONED_MS, 30 * 24 * 60 * 60_000);
  assert.equal(AUDIO_UPLOAD_CLEANUP_INTERVAL_MS, 7 * 24 * 60 * 60_000);
  assert.equal(isExpiredIncompleteAudioUpload(expired, now), true);
  assert.equal(isExpiredIncompleteAudioUpload({
    category: 'audio', createdAt: before(AUDIO_UPLOAD_ABANDONED_MS),
  }, now), false, 'exact deadline stays recoverable');
  assert.equal(isExpiredIncompleteAudioUpload({
    category: 'audio', createdAt: before(2 * 24 * 60 * 60_000),
  }, now), false, 'active recent upload remains');
  assert.equal(isExpiredIncompleteAudioUpload({
    ...expired, remoteId: 'saved-drive-id',
  }, now), false, 'completed physical upload must remain recoverable');
  assert.equal(isExpiredIncompleteAudioUpload({
    createdAt: expired.createdAt,
  }, now), false, 'gallery session untouched');
  assert.equal(isExpiredIncompleteAudioUpload({
    createdAt: expired.createdAt, opfsSourceKey: 'secondary-video',
  }, now), false, 'secondary OPFS session untouched');
  assert.equal(isExpiredIncompleteAudioUpload({
    category: 'audio', createdAt: 'invalid',
  }, now), false, 'malformed timestamp fails closed');
  assert.equal(isExpiredIncompleteAudioUpload({ category: 'audio' }, now), false);
  assert.equal(isExpiredIncompleteAudioUpload(null, now), false);
  assert.equal(isExpiredIncompleteAudioUpload(expired, NaN), false);
});

test('cleanup scans AUDIO metadata at most weekly, rechecks within a transaction, never touches files', () => {
  const worker = readWorkerImplementation();
  const start = worker.indexOf('async pruneAbandonedAudioUploadSessions(');
  const end = worker.indexOf('async getUploadSession(', start);
  assert.ok(start >= 0 && end > start, 'one cleanup method in canonical session owner');
  const sweep = worker.slice(start, end);
  assert.match(sweep, /tx\.get<number>\(AUDIO_UPLOAD_CLEANUP_NEXT_AT_KEY\)/);
  assert.match(sweep, /now \+ AUDIO_UPLOAD_CLEANUP_INTERVAL_MS/);
  assert.match(sweep, /storage\.list<UploadSessionRecord>\(\{ prefix: UPLOAD_PREFIX \}\)/);
  assert.match(sweep, /isExpiredIncompleteAudioUpload\(candidate, now\)/);
  assert.match(sweep, /tx\.get<UploadSessionRecord>\(storageKey\)/);
  assert.match(sweep, /isExpiredIncompleteAudioUpload\(latest, now\)/);
  assert.match(sweep, /await tx\.delete\(storageKey\)/);
  assert.doesNotMatch(sweep, /deleteAll\(|AUDIO_STORE_PREFIX|MEDIA_PREFIX|AUDIO_FOLDER_PREFIX|registerAudioIdempotent\(/);
  const begin = worker.indexOf("if ((url.pathname === '/api/google/upload/session' || url.pathname === '/api/audio/upload/session')");
  const endRoute = worker.indexOf("if ((url.pathname === '/api/google/upload/chunk' || url.pathname === '/api/audio/upload/chunk')", begin);
  assert.ok(begin >= 0 && endRoute > begin);
  const route = worker.slice(begin, endRoute);
  assert.match(route, /if \(audioUpload\) \{\s*ctx\.waitUntil\(store\.pruneAbandonedAudioUploadSessions\(\)\.catch/);
  assert.ok(route.indexOf('await store.registerUploadSession({') < route.indexOf('ctx.waitUntil(store.pruneAbandonedAudioUploadSessions()'));
  assert.match(route, /category: 'audio' as const/);
});


test('a late MP3 upload cannot become invisible after its AUDIO folder is deleted',()=>{
  const w=readWorkerImplementation();
  const start=w.indexOf('async registerAudioIdempotent(');
  const end=w.indexOf('async listMedia(',start);
  assert.ok(start>=0&&end>start);
  const method=w.slice(start,end);
  assert.match(method,/if \(record\.folderKey && !await tx\.get<AudioFolderRecord>\(AUDIO_FOLDER_PREFIX \+ record\.folderKey\)\)/);
  assert.match(method,/record = \{ \.\.\.record, folderKey: null \}/);
  assert.match(method,/await tx\.put\(\{/);
  assert.match(method,/\[indexKey\]: record\.key/);
  assert.doesNotMatch(method,/deleteMedia|trashMedia|\/api\/media|googleapis|fetch\(/);
});


test('server AUDIO-only policy enforces the exact 3 GB ceiling and gallery isolation',()=>{
  assert.equal(MAX_AUDIO_UPLOAD_BYTES,3_000_000_000);
  assert.equal(AUDIO_CHUNK_BYTES,8*1024*1024);
  assert.equal(isAllowedAudioUpload('large.mp3',MAX_AUDIO_UPLOAD_BYTES,'audio/mpeg'),true);
  assert.equal(isAllowedAudioUpload('large.mp3',MAX_AUDIO_UPLOAD_BYTES+1,'audio/mpeg'),false);
  assert.equal(isAllowedAudioUpload('large.mp3',1.5,'audio/mpeg'),false);
  const worker=readWorkerImplementation();
  const start=worker.indexOf("if ((url.pathname === '/api/google/upload/session' || url.pathname === '/api/audio/upload/session')");
  const end=worker.indexOf("if ((url.pathname === '/api/google/upload/chunk' || url.pathname === '/api/audio/upload/chunk')",start);
  assert.ok(start>=0&&end>start);
  const route=worker.slice(start,end);
  assert.match(route,/audioUpload && size > MAX_AUDIO_UPLOAD_BYTES/);
  assert.match(route,/error: 'audio_file_too_large'/);
  assert.match(route,/status: 413/);
  assert.match(route,/eligibleDriveUploadAccounts\(accounts, size\)/);
  assert.match(route,/chunkSize: audioUpload \? AUDIO_CHUNK_BYTES : 4 \* 1024 \* 1024/);
  assert.ok(route.indexOf('size > MAX_AUDIO_UPLOAD_BYTES')<route.indexOf('eligibleDriveUploadAccounts'),
    'oversize rejected before Google Drive OAuth or capacity lookup');
});

test('M4A server validates MIME and length; canonical MIME follows original extension',()=>{
  for(const type of ['audio/mp4','audio/x-m4a','audio/m4a','audio/aac','','application/octet-stream'])
    assert.equal(isAllowedAudioUpload('recording.M4A',3_000_000_000,type),true);
  for(const type of ['video/mp4','audio/mpeg','image/jpeg'])
    assert.equal(isAllowedAudioUpload('recording.m4a',1,type),false);
  assert.equal(isAllowedAudioUpload('recording.m4a',3_000_000_001,'audio/mp4'),false);
  assert.equal(code.audioMimeType('recording.M4A'),'audio/mp4');
  assert.equal(code.audioMimeType('recording.mp3'),'audio/mpeg');
  const worker=readWorkerImplementation();
  assert.match(worker,/initiateDriveUpload\(accessToken, name, audioUpload \? audioMimeType\(name\) : type, size\)/);
  assert.match(worker,/mimeType: audioUpload \? audioMimeType\(name\) : type/);
});

test('native direct audio uses the existing AUDIO admission policy, bound session and catalog only',()=>{
  const worker=readWorkerImplementation();
  const start=worker.indexOf("if ((url.pathname === '/api/google/upload/session' || url.pathname === '/api/audio/upload/session')");
  const end=worker.indexOf("if (url.pathname === '/api/audio/upload/native-register'",start);
  const session=worker.slice(start,end);
  assert.ok(start>=0 && end>start);
  assert.match(session,/const nativeAudio = audioUpload && body\?\.nativeDirect === true/);
  assert.match(session,/audioUpload && size > MAX_AUDIO_UPLOAD_BYTES/);
  assert.match(session,/audioUpload && !isAllowedAudioUpload\(name, size, type\)/);
  assert.match(session,/store\.getAudioFolder\(folderKey\)/);
  assert.match(session,/nativeAudio \? \{ nativeAudio: true as const \}/);
  assert.match(session,/nativeAudio \? \{ sessionUrl \}/);
  const final=worker.slice(end,worker.indexOf("if ((url.pathname === '/api/google/upload/chunk'",end));
  assert.match(final,/upload\.category !== 'audio' \|\| upload\.nativeAudio !== true/);
  assert.match(final,/metadata\.name !== upload\.fileName/);
  assert.match(final,/actualSize !== upload\.size/);
  assert.match(final,/await store\.confirmNativeAudioSession\(uploadKey, remoteId\)/);
  assert.match(final,/await store\.registerAudioIdempotent\(record\)/);
  assert.doesNotMatch(final,/registerMedia|listMedia|deleteUploadSession/);
  assert.match(worker,/if \(upload\.nativeAudio === true\) \{\s*return json\(\{ error: 'native_audio_direct_session'/);
  const bind=worker.slice(worker.indexOf('async confirmNativeAudioSession('),worker.indexOf('async registerAudioIdempotent('));
  assert.match(bind,/this\.ctx\.storage\.transaction/);
  assert.match(bind,/saved\.remoteId && saved\.remoteId !== remoteId/);
  assert.match(bind,/await tx\.put\(storageKey, \{ \.\.\.saved, remoteId \}\)/);
});

test('native AUDIO confirmation replay does not rewrite identical session metadata',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const w=readWorkerImplementation();
 const code=w.slice(w.indexOf('  async confirmNativeAudioSession('),w.indexOf('  async registerAudioIdempotent('));
 const Store=new Function('UPLOAD_PREFIX','uploadSessionStorageKey',stripTypeScriptTypes('class Store {\n'+code+'\n}',{mode:'strip'})+';return Store;')('upload:',(key,prefix)=>prefix+key);
 const s=new Store();let saved={category:'audio',nativeAudio:true},writes=0;
 s.ctx={storage:{transaction:async fn=>fn({get:async()=>saved,put:async(k,v)=>{saved=v;writes++;}})}};
 assert.equal(await s.confirmNativeAudioSession('a','r'),true);
 assert.equal(await s.confirmNativeAudioSession('a','r'),true);
 assert.equal(await s.confirmNativeAudioSession('a','different'),false);
 assert.equal(writes,1);
});
