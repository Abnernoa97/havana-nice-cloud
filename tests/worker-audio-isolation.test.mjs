import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const policy=read('worker/audio-upload-policy.ts');
const code=await import('data:text/javascript;base64,'+
 Buffer.from(stripTypeScriptTypes(policy,{mode:'strip'})).toString('base64'));
const {AUDIO_STORE_PREFIX,AUDIO_REMOTE_PREFIX,isAllowedMp3Upload,matchesAudioUploadRoute}=code;

test('audio policy accepts MP3 only, even for clients that lie about file type',()=>{
  assert.equal(AUDIO_STORE_PREFIX,'audio:');
  assert.equal(AUDIO_REMOTE_PREFIX,'remote-audio:');
  assert.equal(isAllowedMp3Upload('a.mp3',104,'audio/mpeg'),true);
  assert.equal(isAllowedMp3Upload('A.MP3',104,''),true);
  for(const [name,size,type] of [
    ['photo.jpg',20,'audio/mpeg'],['x.mp3',10,'image/jpeg'],
    ['x.mp3',10,'video/mp4'],['file.wav',10,'audio/wav'],
    ['x.mp3',0,'audio/mpeg'],['x.mp3',Infinity,'audio/mpeg'],
    ['x.mp3',-1,'audio/mpeg'],['../x.mp3',10,'audio/mpeg'],
  ]) assert.equal(isAllowedMp3Upload(name,size,type),false);
});

test('category gate bars cross-use of gallery and audio session keys',()=>{
  assert.equal(matchesAudioUploadRoute(undefined,false),true);
  assert.equal(matchesAudioUploadRoute('audio',true),true);
  assert.equal(matchesAudioUploadRoute('audio',false),false);
  assert.equal(matchesAudioUploadRoute(undefined,true),false);
});

test('Worker isolates audio storage, idempotent recovery, and separate list',()=>{
  const w=read('worker/index.ts');
  assert.match(w,/async listAudio\(\)/);
  assert.match(w,/async registerAudioIdempotent\(record: AudioRecord\)/);
  assert.match(w,/this\.ctx\.storage\.transaction\(async \(tx\) =>/);
  assert.match(w,/prefix: AUDIO_STORE_PREFIX/);
  assert.match(w,/\[\`\$\{AUDIO_STORE_PREFIX\}\$\{record\.key\}\`\]: record/);
  assert.match(w,/\[indexKey\]: record\.key/);
  assert.match(w,/url\.pathname === '\/api\/audio' && request\.method === 'GET'/);
  assert.match(w,/url\.pathname === '\/api\/audio\/upload\/session'/);
  assert.match(w,/url\.pathname === '\/api\/audio\/upload\/chunk'/);
  assert.match(w,/if \(!matchesAudioUploadRoute\(upload\.category, audioChunk\)\)/);
  assert.match(w,/audioUpload && !isAllowedMp3Upload\(name, size, type\)/);
  assert.match(w,/audioUpload[\s\S]*?body\?\.folderKey == null/);
  assert.match(w,/store\.getAudioFolder\(folderKey\)/);
  assert.match(w,/await store\.registerAudioIdempotent\(record\)/);
  assert.match(w,/await store\.registerMediaIdempotent\(record\)/);
  assert.doesNotMatch(policy,/\bfetch\(|\blocalStorage\b|\bwindow\.|\bindexedDB\b|\.storage\.|\.put\(|\.delete\(/);
});

test('the existing gallery and secondary OPFS retain their exact routing',()=>{
  const w=read('worker/index.ts');
  assert.match(w,/if \(url\.pathname === '\/api\/media'\)/);
  assert.match(w,/async listMedia\(\)/);
  assert.match(w,/getByName\('opfs-video-secondary'\)/);
  assert.match(w,/if \(url\.pathname === '\/api\/google\/upload\/native-session'/);
  assert.match(w,/projectDriveUploadMediaRecord\(/);
  const app=read('src/features/audio/AudioLibraryScreen.tsx');
  assert.match(app,/nativeShell \? 'SUBIR AUDIO \(CHROME\)' : 'SUBIR AUDIO'/);
  assert.match(app,/inputRef\.current\?\.click\(\)/);
  assert.match(app,/uploadMp3File\(file, setProgress, fetch, currentFolderKey\)/);
  assert.match(app,/fetchAudioLibrary\(\)/);
  const android=read('android/app/src/main/java/com/havananice/cloud/MainActivity.kt');
  assert.match(android,/picker\.launch\(arrayOf\("image\/\*", "video\/\*"\)\)/);
});
