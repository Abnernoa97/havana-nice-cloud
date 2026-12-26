import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const load=source=>import('data:text/javascript;base64,'+
  Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
const policy=read('worker/audio-folder-policy.ts');
const {AUDIO_FOLDER_PREFIX,AUDIO_FOLDER_NAME_PREFIX,
  normalizeAudioFolderName,audioFolderNameIndexKey,audioFolderSubtreeKeys}=await load(policy);
const {listAudioFolders,createAudioFolder,updateAudioFolder,deleteAudioFolder}=await load(read('src/features/audio/audio-folders.ts'));
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});

test('folder names reject invalid paths and preserve prior root duplicate index',()=>{
  assert.equal(AUDIO_FOLDER_PREFIX,'audio-folder:');
  assert.equal(AUDIO_FOLDER_NAME_PREFIX,'audio-folder-name:');
  assert.equal(normalizeAudioFolderName('  Repertorio   2027  '),'Repertorio 2027');
  assert.equal(normalizeAudioFolderName('Canción 🎶'),'Canción 🎶');
  assert.equal(normalizeAudioFolderName('x'.repeat(64)),'x'.repeat(64));
  for(const value of [undefined,null,5,[],'','  ','x'.repeat(65),
    '/folder','a/b','a\\b','bad\nname','bad\0name']) {
    assert.equal(normalizeAudioFolderName(value),null,String(value));
  }
  assert.equal(audioFolderNameIndexKey('Repertorio'),'audio-folder-name:repertorio');
  assert.equal(audioFolderNameIndexKey('Repertorio'),audioFolderNameIndexKey('REPERTORIO'));
  assert.equal(audioFolderNameIndexKey('Repertorio','parent-one'),audioFolderNameIndexKey('REPERTORIO','parent-one'));
  assert.notEqual(audioFolderNameIndexKey('Repertorio','parent-one'),audioFolderNameIndexKey('Repertorio','parent-two'));
});

test('folder GET reads only private AUDIO namespace',async()=>{
  const calls=[];
  const rows=[{key:'parent',name:'Ensayos',parentKey:null,createdAt:'2026-11-09T00:00:00Z'}];
  const folders=await listAudioFolders(async(path,options)=>{
    calls.push({path,options});return json({folders:rows});
  });
  assert.deepEqual(folders,rows);
  assert.equal(calls[0].path,'/api/audio/folders');
  assert.equal(calls[0].options.credentials,'same-origin');
  assert.equal(calls[0].options.cache,'no-store');
  await assert.rejects(listAudioFolders(async()=>json({folders:'bad'})),/inválida/);
  await assert.rejects(listAudioFolders(async()=>json({error:'unavailable'},503)),/cargar/);
});

test('create folders and nested subfolders with the same endpoint, no gallery writes',async()=>{
  const requests=[];
  const saved={key:'child',name:'Grabaciones',parentKey:'parent',createdAt:'2026-11-09T00:00:00Z'};
  const response=await createAudioFolder('Grabaciones',async(path,options)=>{
    requests.push({path,options});return json({folder:saved,created:true},201);
  },'parent');
  assert.deepEqual(response,{folder:saved,created:true});
  assert.equal(requests.length,1);
  assert.equal(requests[0].path,'/api/audio/folders');
  assert.equal(requests[0].options.method,'POST');
  assert.equal(requests[0].options.credentials,'same-origin');
  assert.deepEqual(JSON.parse(requests[0].options.body),{name:'Grabaciones',parentKey:'parent'});
  await createAudioFolder('RAÍZ',async(path,options)=>{
    assert.deepEqual(JSON.parse(options.body),{name:'RAÍZ'});
    return json({folder:{key:'root',name:'RAÍZ',parentKey:null},created:true},201);
  });
  const duplicate=await createAudioFolder('GRABACIONES',async()=>json({folder:saved,created:false}), 'parent');
  assert.equal(duplicate.created,false);
});

test('error and unconfirmed responses cannot claim folder creation',async()=>{
  await assert.rejects(createAudioFolder('x',async()=>json({error:'invalid'},400)),/nombre válido/);
  await assert.rejects(createAudioFolder('x',async()=>json({error:'missing-parent'},404)),/destino/);
  await assert.rejects(createAudioFolder('x',async()=>json({error:'expired'},401)),/sesión caducó/);
  await assert.rejects(createAudioFolder('x',async()=>json({error:'unavailable'},503)),/No se pudo guardar/);
  await assert.rejects(createAudioFolder('x',async()=>json({created:true},201)),/no pudo confirmarse/);
});

test('Durable Object stores virtual AUDIO hierarchy atomically and validates destination',()=>{
  const w=readWorkerImplementation();
  const start=w.indexOf('async listAudioFolders()');
  const end=w.indexOf('async getAudio(key:',start);
  assert.ok(start>0 && end>start);
  const methods=w.slice(start,end);
  for(const expected of ['prefix: AUDIO_FOLDER_PREFIX','async getAudioFolder(key: string)',
    'this.ctx.storage.transaction(async (tx) =>','tx.get<AudioFolderRecord>',
    'audioFolderNameIndexKey(name, parentKey)','[indexKey]: folder.key',
    'parentKey,','if (existing) return { folder: existing, created: false }']) {
    assert.ok(methods.includes(expected),expected);
  }
  assert.doesNotMatch(methods,/registerMedia\(|getMedia\(|catalogChanged\(|caches\.default/);
  const auth=w.indexOf('if (!authenticated) {');
  const audioRoutes=read('worker/audio/routes.ts');
  const route=audioRoutes.indexOf("url.pathname === '/api/audio/folders' && request.method === 'GET'");
  assert.ok(auth>0 && w.indexOf('await handleAudioRequest(')>auth && route>0);
  const body=audioRoutes.slice(route,audioRoutes.indexOf('// Dedicated authenticated AUDIO list',route));
  for(const marker of ['normalizeAudioFolderName(body?.name)',"request.method === 'POST'",
    'createAudioFolder(name, parentKey)',"status: result.created ? 201 : 200",
    "'cache-control': 'private, no-store'"]) assert.ok(body.includes(marker),marker);
  assert.doesNotMatch(body,/listFolders\(|registerFolder\(|getMedia\(|registerMedia\(/);
});

test('One + button reuses the same Gallery menu and CreateFolderSheet without redundant UI',()=>{
  const screen=read('src/features/audio/AudioLibraryScreen.tsx');
  const section=read('src/features/audio/AudioFoldersSection.tsx');
  const menu=read('src/components/common/CloudPlusMenu.tsx');
  const create=read('src/components/common/CloudCreateFolderSheet.tsx');
  const css=read('src/styles/audio/library.css');
  assert.match(screen,/GalleryPlusMenu/);
  assert.match(screen,/CreateFolderSheet/);
  assert.match(screen,/className=\{\`hnAudioFab dockAdd /);
  assert.equal((screen.match(/<AudioFoldersSection\b/g)||[]).length,1);
  assert.doesNotMatch(screen,/hnAudioLibraryUpload|Nueva carpeta|Carpetas de AUDIO/);
  assert.match(section,/folder\.parentKey \?\? null/);
  assert.match(section,/onOpen\(folder\.key\)/);
  assert.doesNotMatch(section,/\bfetch\(|<form\b|localStorage|indexedDB|<audio\b/);
  assert.match(menu,/uploadLabel = 'SUBIR FOTO \/ VIDEO'/);
  assert.match(create,/className="modal folderModal samsungFolderModal"/);
  assert.match(css,/\.hnAudioFab\.dockAdd/);
  assert.match(css,/\.hnAudioFolderGrid/);
  assert.match(css,/\.hnAudioLibrary \.createFolderBackdrop/);
  assert.doesNotMatch(css,/\.hnAudioFoldersHeading|\.hnAudioLibraryUpload/);
});

test('Audiophile root and nested upload use isolated Drive sessions; old MP3 stays root',()=>{
  const ui=read('src/features/audio/AudioLibraryScreen.tsx');
  const upload=read('src/features/audio/mp3-upload.ts');
  const worker=readWorkerImplementation();
  assert.match(ui,/\(item\.folderKey \?\? null\) === currentFolderKey/);
  assert.match(ui,/uploadAudioFile\(file, setProgress, fetch, currentFolderKey\)/);
  assert.match(upload,/folderKey: string \| null = null/);
  assert.match(upload,/folderKey \? \{ folderKey \} : \{\}/);
  assert.match(worker,/store\.getAudioFolder\(folderKey\)/);
  assert.match(worker,/audioUpload[\s\S]*?normalizeDriveUploadFolderKey\(body\?\.folderKey\)/);
  assert.match(ui,/audioRef\.current\?\.pause\(\)/);
  assert.match(ui,/if \(audioDrag\.consumeSuppressedClick\(item\.key\)\) return/);
  assert.match(ui,/else playItem\(item\)/);
  assert.match(ui,/<audio ref=\{audioRef\} controls preload="none"/);
  const native=read('android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt');
  const pickers=read('android/app/src/main/java/com/havananice/cloud/app/NativeDocumentPickers.kt');
  assert.match(native,/if \(!isTrustedNativePage\(\)\) return\s+documentPickers.openNativePicker\(folderKey, folderName\)/);
  assert.match(pickers,/picker\.launch\(arrayOf\("image\/\*", "video\/\*"\)\)/);
});

test('pure AUDIO folder ancestry handles descendants and cycles without gallery data', () => {
  const parents=[{key:'a',parentKey:null},{key:'b',parentKey:'a'},
    {key:'c',parentKey:'b'},{key:'d',parentKey:null}];
  assert.deepEqual([...audioFolderSubtreeKeys('a',parents)].sort(),['a','b','c']);
  assert.deepEqual([...audioFolderSubtreeKeys('d',parents)],['d']);
  assert.deepEqual([...audioFolderSubtreeKeys('missing',parents)],['missing']);
  assert.deepEqual([...audioFolderSubtreeKeys('a',[
    {key:'a',parentKey:'b'},{key:'b',parentKey:'a'},
  ])].sort(),['a','b']);
});

test('AUDIO folder update and delete are atomic, image-only and never delete MP3 originals', () => {
  const w=readWorkerImplementation();
  const start=w.indexOf('async updateAudioFolder(');
  const end=w.indexOf('async getAudio(key:',start);
  assert.ok(start>0 && end>start,'one AUDIO folder owner inside GoogleAccountStore');
  const owner=w.slice(start,end);
  for(const marker of [
    'this.ctx.storage.transaction(async tx =>',
    'audioFolderSubtreeKeys(key, all).has(parentKey)',
    'audioFolderNameIndexKey(name, parentKey)',
    "error: 'duplicate_name'",
    "error: 'invalid_cover'",
    'tx.get<MediaRecord>(MEDIA_PREFIX + coverMediaKey)',
    "image.mimeType.startsWith('image/')",
    'image.trashedAt || image.driveTrashed',
    'const folder: AudioFolderRecord = { ...existing, name, parentKey, coverMediaKey }',
    'await tx.put({ [AUDIO_FOLDER_PREFIX + key]: folder, [nextIndex]: key })',
    'audio.folderKey != null && subtree.has(audio.folderKey)',
    '[storageKey, { ...audio, folderKey: parentKey }]',
    'await tx.delete(batch.flatMap(folder => [',
  ]) assert.ok(owner.includes(marker),marker);
  assert.doesNotMatch(owner,/fetch\(|googleapis|refreshGoogleAccessToken|registerMedia|trashMedia|deleteMedia|\.deleteAll\(/);
  const audioRoutes=read('worker/audio/routes.ts');
  const route=audioRoutes.slice(audioRoutes.indexOf("url.pathname === '/api/audio/folders/update'"),
    audioRoutes.indexOf("// Dedicated authenticated AUDIO list"));
  assert.match(route,/await googleStore\(env\)\.updateAudioFolder\(key, changes\)/);
  assert.match(route,/await googleStore\(env\)\.deleteAudioFolder\(body\.key\)/);
  assert.match(route,/status: result\.done \? 200 : 202/);
  assert.match(route,/'cache-control': 'private, no-store'/);
  assert.doesNotMatch(route,/\/api\/folders\/delete|\/api\/media\/delete|deleteMedia\(/);
});


test('AUDIO folder rename, move and cover use one confirmed authenticated request',async()=>{
  const key='00000000-0000-4000-8000-000000000001';
  const cover='00000000-0000-4000-8000-000000000003';
  const parent='00000000-0000-4000-8000-000000000002';
  const initial={key,name:'Ensayos',parentKey:null,createdAt:'2026-11-10T00:00:00Z'};
  const requests=[];
  const saved=await updateAudioFolder(key,{parentKey:parent,coverMediaKey:cover},async(path,options)=>{
    requests.push({path,options});
    return json({folder:{...initial,parentKey:parent,coverMediaKey:cover}});
  });
  assert.equal(saved.coverMediaKey,cover);
  assert.equal(requests.length,1);
  assert.equal(requests[0].path,'/api/audio/folders/update');
  assert.equal(requests[0].options.method,'POST');
  assert.equal(requests[0].options.credentials,'same-origin');
  assert.equal(requests[0].options.cache,'no-store');
  assert.deepEqual(JSON.parse(requests[0].options.body),{key,parentKey:parent,coverMediaKey:cover});
  await updateAudioFolder(key,{name:'Grabaciones'},async()=>json({folder:{...initial,name:'Grabaciones'}}));
  await assert.rejects(updateAudioFolder(key,{name:'x'},async()=>json({error:'duplicate_name'},409)),/Ya existe/);
  await assert.rejects(updateAudioFolder(key,{parentKey:key},async()=>json({error:'cycle'},409)),/dentro de sí misma/);
  await assert.rejects(updateAudioFolder(key,{coverMediaKey:cover},async()=>json({error:'invalid_cover'},400)),/foto ya no/);
  await assert.rejects(updateAudioFolder(key,{parentKey:parent},async()=>json({folder:initial})),/confirmar/);
});

test('AUDIO folder delete repeats bounded metadata batches and never calls Drive',async()=>{
  const key='00000000-0000-4000-8000-000000000001';
  const calls=[];
  const response=async(path,options)=>{
    calls.push({path,options});
    return json(calls.length===1
      ? {done:false,movedAudio:2,removedFolders:0,remaining:1}
      : {done:true,movedAudio:0,removedFolders:1,remaining:0},calls.length===1?202:200);
  };
  await deleteAudioFolder(key,response);
  assert.equal(calls.length,2);
  assert.ok(calls.every(call=>call.path==='/api/audio/folders/delete' &&
    call.options.method==='POST' && call.options.credentials==='same-origin' &&
    call.options.cache==='no-store' && JSON.parse(call.options.body).key===key));
  await assert.rejects(deleteAudioFolder(key,async()=>json({done:false,remaining:2},202)),/no avanzó/i);
  await assert.rejects(deleteAudioFolder(key,async()=>json({error:'missing'},404)),/no existe/);
});


test('legacy gallery image keys are accepted as cover references only after server catalog validation',()=>{
  const w=readWorkerImplementation();
  const audioRoutes=read('worker/audio/routes.ts');
  const start=audioRoutes.indexOf("url.pathname === '/api/audio/folders/update'");
  const end=audioRoutes.indexOf("url.pathname === '/api/audio/folders/delete'",start);
  const route=audioRoutes.slice(start,end);
  assert.match(route,/const isPhotoReference = \(value: unknown\)/);
  assert.match(route,/!isPhotoReference\(body\.coverMediaKey\)/);
  assert.match(route,/!isKey\(key\)/);
  const store=w.slice(w.indexOf('async updateAudioFolder('),w.indexOf('async deleteAudioFolder('));
  assert.match(store,/const image = await tx\.get<MediaRecord>\(MEDIA_PREFIX \+ coverMediaKey\)/);
  assert.match(store,/image\.mimeType\.startsWith\('image\/'\)/);
});
