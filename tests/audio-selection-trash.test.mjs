import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const client=read('src/features/audio/audio-file-actions.ts');
const actions=await import('data:text/javascript;base64,'+
  Buffer.from(stripTypeScriptTypes(client,{mode:'strip'})).toString('base64'));
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,
  headers:{'content-type':'application/json'}});
const a='00000000-0000-4000-8000-000000000001';
const b='00000000-0000-4000-8000-000000000002';

test('selected AUDIO delete uses authenticated, AUDIO-only, recoverable trash',async()=>{
 const calls=[];
 const done=await actions.trashAudioFiles([a,b],async(path,options)=>{
   calls.push({path,options});return json({trashedKeys:[a]});
 });
 assert.deepEqual(done,[a]);
 assert.equal(calls.length,1);
 assert.equal(calls[0].path,'/api/audio/delete');
 assert.equal(calls[0].options.method,'POST');
 assert.equal(calls[0].options.credentials,'same-origin');
 assert.equal(calls[0].options.cache,'no-store');
 assert.deepEqual(JSON.parse(calls[0].options.body),{keys:[a,b]});
 await assert.rejects(actions.trashAudioFiles([],async()=>json({})),/entre 1 y 30/);
 await assert.rejects(actions.trashAudioFiles([a],async()=>json({},401)),/sesión caducó/);
 await assert.rejects(actions.trashAudioFiles([a],async()=>json({},503)),/No se pudo/);
 await assert.rejects(actions.trashAudioFiles([a],async()=>json({},200)),/confirmó/);
});

test('AUDIO trash list and one-request restore confirm exact original metadata',async()=>{
 const item={key:a,name:'Mambo Noa.mp3',mimeType:'audio/mpeg',size:3_200_000,
  uploadedAt:'2026-11-10T22:00:00Z',accountEmail:'audio@example.com',folderKey:null};
 const calls=[];
 const trashed=await actions.listTrashedAudio(async(path,options)=>{
  calls.push({path,options});return json({items:[{...item,trashedAt:'2026-11-11T00:00:00Z'}]});
 });
 assert.equal(trashed.length,1);
 assert.equal(calls[0].path,'/api/audio/trash');
 assert.equal(calls[0].options.cache,'no-store');
 const restored=await actions.restoreAudioFiles([a],async(path,options)=>{
   assert.equal(path,'/api/audio/trash/restore');
   assert.equal(options.method,'POST');
   assert.deepEqual(JSON.parse(options.body),{keys:[a]});
   return json({restoredKeys:[a],items:[item]});
 });
 assert.deepEqual(restored,[item]);
 assert.deepEqual(await actions.restoreAudioFiles([a],async()=>json({
   restoredKeys:[a],items:[{...item,key:b},{...item,trashedAt:'still-trashed'}],
 })),[]);
 await assert.rejects(actions.listTrashedAudio(async()=>json({items:null})),/inválidos/);
 await assert.rejects(actions.restoreAudioFiles([a],async()=>json({},200)),/no confirmó/);
});

test('Worker supports isolated reversible AUDIO trash and never calls Drive delete on first BORRAR',()=>{
 const worker=read('worker/index.ts');
 const policy=read('worker/audio-upload-policy.ts');
 assert.match(policy,/trashedAt\?: string \| null/);
 const start=worker.indexOf('async listAudio():');
 const end=worker.indexOf('async listAudioFolders():',start);
 assert.ok(start>=0&&end>start);
 const owner=worker.slice(start,end);
 assert.match(owner,/filter\(item => !item\.trashedAt\)/);
 assert.match(owner,/async listTrashedAudio\(\)/);
 assert.match(owner,/async trashAudio\(keys: string\[\]\)/);
 assert.match(owner,/async restoreAudio\(keys: string\[\]\)/);
 assert.match(owner,/this\.ctx\.storage\.transaction\(async tx =>/);
 assert.match(owner,/AUDIO_STORE_PREFIX \+ key/);
 assert.match(owner,/restoredItems\.push\(restored\)/);
 assert.doesNotMatch(owner,/MEDIA_PREFIX|OPFS|googleapis|refreshGoogleAccessToken|fetch\(|catalogChanged|caches\.default|deleteMedia/);
 const route=worker.slice(worker.indexOf("// AUDIO's reversible recycle bin"),
   worker.indexOf("// Dedicated authenticated AUDIO list"));
 assert.match(route,/url\.pathname === '\/api\/audio\/delete'/);
 assert.match(route,/url\.pathname === '\/api\/audio\/trash'/);
 assert.match(route,/url\.pathname === '\/api\/audio\/trash\/restore'/);
 assert.match(route,/store|googleStore\(env\)\.trashAudio\(keys as string\[\]\)/);
 assert.match(route,/googleStore\(env\)\.restoreAudio\(keys as string\[\]\)/);
 assert.match(route,/keys\.length > 30/);
 assert.doesNotMatch(route,/\/api\/media\/delete|\/api\/trash\/delete|method: 'DELETE'|googleapis|R2|OPFS/);
 assert.ok(worker.indexOf('if (!authenticated) {')<worker.indexOf("url.pathname === '/api/audio/delete'"),
   'deletion routes are behind the app authentication gate');
 const stream=worker.slice(worker.indexOf("const audioContentMatch = url.pathname.match"),
   worker.indexOf("const mediaContentMatch = url.pathname.match"));
 assert.match(stream,/audio \|\| audio\.trashedAt/);
 assert.match(stream,/mediaAttachmentDisposition\(audio\.name\)/);
});

test('AUDIO keeps the same selection toolbar and Details architecture, one gesture/one player',()=>{
 const ui=read('src/features/audio/AudioLibraryScreen.tsx');
 const gesture=read('src/features/audio/useAudioFolderDrag.ts');
 const detail=read('src/features/audio/AudioDetailsSheet.tsx');
 const trash=read('src/features/audio/AudioTrashSheet.tsx');
 const css=read('src/styles/audio/library.css');
 assert.match(ui,/DESCARGAR/);
 assert.match(ui,/MOVER/);
 assert.match(ui,/BORRAR/);
 assert.match(ui,/DeleteMediaSheet/);
 assert.match(ui,/MoveMediaSheet/);
 assert.match(ui,/AudioDetailsSheet/);
 assert.match(ui,/AudioTrashSheet/);
 assert.match(ui,/onContextMenu=\{event =>/);
 assert.match(ui,/audioDrag\.consumeSuppressedClick\(item\.key\)/);
 assert.match(ui,/if \(selectedAudioKeys\.length\)/);
 assert.match(ui,/else playItem\(item\)/);
 assert.match(ui,/setSelectedAudioKeys\(current => current\.includes\(key\) \? current : \[\.\.\.current, key\]\)/);
 assert.match(gesture,/selectRef\.current\?\.\(item\.key\)/);
 assert.match(gesture,/drag\.moved = true/);
 assert.match(gesture,/if \(moved && target\) dropRef\.current\(key, target\)/);
 assert.match(detail,/className="modal mediaDetailsSheet"/);
 for(const field of ['UBICACIÓN','CUENTA','TAMAÑO','CARPETA','SUBIDO'])assert.ok(detail.includes(field));
 assert.match(detail,/item\.accountEmail/);
 assert.match(trash,/RESTAURAR/);
 assert.match(css,/\.hnAudioSelectionHeader/);
 assert.match(css,/\.hnAudioRecordSelected/);
 assert.match(css,/\.hnAudioDetailsBackdrop/);
 assert.equal((ui.match(/<audio ref=\{audioRef\}/g)||[]).length,1);
 assert.doesNotMatch(ui,/\/api\/media\/delete|\/api\/media\/move|\/api\/opfs\/video/);
});
