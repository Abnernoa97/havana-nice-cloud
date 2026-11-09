import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const load = text => import('data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(text, {mode:'strip'})).toString('base64'));
const policy = read('worker/audio-folder-policy.ts');
const {AUDIO_FOLDER_PREFIX,AUDIO_FOLDER_NAME_PREFIX,
  normalizeAudioFolderName,audioFolderNameIndexKey} = await load(policy);
const {listAudioFolders,createAudioFolder} = await load(read('src/features/audio/audio-folders.ts'));
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});

test('AUDIO folder names normalize safely without path traversal or duplicate case variants',()=>{
  assert.equal(AUDIO_FOLDER_PREFIX,'audio-folder:');
  assert.equal(AUDIO_FOLDER_NAME_PREFIX,'audio-folder-name:');
  assert.equal(normalizeAudioFolderName('  Repertorio   2027  '),'Repertorio 2027');
  assert.equal(normalizeAudioFolderName('Canción 🎶'),'Canción 🎶');
  assert.equal(normalizeAudioFolderName('x'.repeat(64)),'x'.repeat(64));
  for(const value of [undefined,null,5,[],'','  ','x'.repeat(65),
    '/folder','a/b','a\\b','bad\nname','bad\0name']) {
    assert.equal(normalizeAudioFolderName(value),null,String(value));
  }
  assert.equal(audioFolderNameIndexKey('Repertorio'),audioFolderNameIndexKey('REPERTORIO'));
  assert.notEqual(audioFolderNameIndexKey('Ensayos'),audioFolderNameIndexKey('Eventos'));
});

test('GET folders uses private same-origin no-store and validates server shape',async()=>{
  const requests=[];
  const records=[{key:'f1',name:'Ensayos',createdAt:'2026-11-09T00:00:00Z'}];
  const folders=await listAudioFolders(async(path,options)=>{
    requests.push({path,options});return json({folders:records});
  });
  assert.deepEqual(folders,records);
  assert.equal(requests.length,1);
  assert.equal(requests[0].path,'/api/audio/folders');
  assert.equal(requests[0].options.credentials,'same-origin');
  assert.equal(requests[0].options.cache,'no-store');
  await assert.rejects(listAudioFolders(async()=>json({folders:'bad'})),/inválida/);
  await assert.rejects(listAudioFolders(async()=>json({error:'bad'},503)),/cargar/);
});

test('POST creates only AUDIO folder metadata and deduplicates repeated names',async()=>{
  const requests=[];
  const folder={key:'one',name:'Grabaciones',createdAt:'2026-11-09T00:00:00Z'};
  const first=await createAudioFolder('Grabaciones',async(path,options)=>{
    requests.push({path,options});return json({folder,created:true},201);
  });
  assert.deepEqual(first,{folder,created:true});
  assert.equal(requests.length,1);
  assert.equal(requests[0].path,'/api/audio/folders');
  assert.equal(requests[0].options.method,'POST');
  assert.equal(requests[0].options.credentials,'same-origin');
  assert.equal(requests[0].options.headers['content-type'],'application/json');
  assert.deepEqual(JSON.parse(requests[0].options.body),{name:'Grabaciones'});
  const repeat=await createAudioFolder('GRABACIONES',async()=>json({folder,created:false}));
  assert.deepEqual(repeat,{folder,created:false});
});

test('create errors do not claim that a folder was saved',async()=>{
  await assert.rejects(createAudioFolder('x',async()=>json({error:'invalid'},400)),/nombre válido/);
  await assert.rejects(createAudioFolder('x',async()=>json({error:'unauthorized'},401)),/sesión caducó/);
  await assert.rejects(createAudioFolder('x',async()=>json({error:'storage'},503)),/No se pudo guardar/);
  await assert.rejects(createAudioFolder('x',async()=>json({created:true},201)),/no pudo confirmarse/);
});

test('Worker uses distinct AUDIO metadata namespace and atomic case-insensitive name index',()=>{
  const w=read('worker/index.ts');
  const start=w.indexOf('async listAudioFolders()');
  const end=w.indexOf('async getAudio(key:',start);
  assert.ok(start>0 && end>start,'AUDIO methods must be isolated from media catalog');
  const methods=w.slice(start,end);
  for(const text of ['prefix: AUDIO_FOLDER_PREFIX','this.ctx.storage.transaction(async (tx) =>',
    'audioFolderNameIndexKey(name)','tx.get<string>(indexKey)',
    'if (existing) return { folder: existing, created: false }',
    'crypto.randomUUID()','[indexKey]: folder.key']) assert.ok(methods.includes(text),text);
  for(const forbidden of ['catalogChanged(', 'registerMedia(', 'getMedia(', 'MEDIA_PREFIX','caches.default']) {
    assert.equal(methods.includes(forbidden),false,forbidden);
  }
  const auth=w.indexOf('if (!authenticated) {');
  const route=w.indexOf("url.pathname === '/api/audio/folders' && request.method === 'GET'");
  assert.ok(auth>0 && route>auth,'AUDIO must remain behind the login gate');
  const routes=w.slice(route,w.indexOf('// Dedicated authenticated AUDIO list',route));
  for(const text of ["request.method === 'POST'","normalizeAudioFolderName(body?.name)",
    "status: result.created ? 201 : 200","'cache-control': 'private, no-store'"]) {
    assert.ok(routes.includes(text),text);
  }
  for(const forbidden of ['listFolders(', 'registerFolder(', 'getMedia(', 'registerMedia(','updateMedia(']) {
    assert.equal(routes.includes(forbidden),false,forbidden);
  }
  for(const forbidden of ['fetch(', 'localStorage','indexedDB','.put(','.delete(']) {
    assert.equal(policy.includes(forbidden),false,forbidden);
  }
});

test('UI owns only folder controls; the original MP3 player and native picker survive',()=>{
  const screen=read('src/features/audio/AudioLibraryScreen.tsx');
  const folders=read('src/features/audio/AudioFoldersSection.tsx');
  const app=read('src/app/App.tsx');
  const css=read('src/styles/audio/library.css');
  const android=read('android/app/src/main/java/com/havananice/cloud/MainActivity.kt');
  assert.ok(screen.includes("import AudioFoldersSection from './AudioFoldersSection'"));
  assert.equal(screen.split('<AudioFoldersSection />').length-1,1);
  assert.ok(folders.includes('listAudioFolders()'));
  assert.ok(folders.includes('createAudioFolder(folderName.trim())'));
  assert.ok(folders.includes('savingRef.current'));
  assert.ok(folders.includes('maxLength={64}'));
  assert.ok(folders.includes('event.preventDefault(); void saveFolder();'));
  assert.ok(folders.includes('Crear carpetas no mueve tus MP3 existentes.'));
  assert.ok(!folders.includes('<audio') && !folders.includes('uploadMp3File('));
  assert.ok(screen.includes('uploadMp3File(file, setProgress)'));
  assert.equal(screen.split('<audio\n').length-1,1);
  assert.ok(screen.includes('audioRef.current?.pause(); onBack()'));
  assert.ok(app.includes("lazy(() => import('../features/audio/AudioLibraryScreen'))"));
  assert.ok(css.includes('.hnAudioFolders'));
  assert.ok(android.includes('picker.launch(arrayOf("image/*", "video/*"))'));
});
