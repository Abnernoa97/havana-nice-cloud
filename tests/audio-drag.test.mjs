import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('src/features/audio/audio-move.ts');
const { moveAudioToFolder } = await import('data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, {mode:'strip'})).toString('base64'));
const json = (body, status=200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type':'application/json' },
});

test('moving one MP3 only changes its AUDIO folder through a same-origin authenticated API', async () => {
  const calls = [];
  const item = {
    key:'00000000-0000-4000-8000-000000000001', folderKey:'00000000-0000-4000-8000-000000000002',
    name:'Mambo Noa.mp3', size:3200000, mimeType:'audio/mpeg',
    accountId:'drive-account', remoteId:'original-in-drive',
  };
  const result = await moveAudioToFolder(item.key,item.folderKey,async(path,options)=>{
    calls.push({path,options});return json({item});
  });
  assert.deepEqual(result,item);
  assert.equal(calls.length,1);
  assert.equal(calls[0].path,'/api/audio/move');
  assert.equal(calls[0].options.method,'POST');
  assert.equal(calls[0].options.credentials,'same-origin');
  assert.equal(calls[0].options.cache,'no-store');
  assert.equal(calls[0].options.headers['content-type'],'application/json');
  assert.deepEqual(JSON.parse(calls[0].options.body),{key:item.key,folderKey:item.folderKey});
  assert.doesNotMatch(source,/\/api\/media|\/api\/google|\.upload\b|\.delete\b|localStorage|indexedDB|caches\./);
});

test('move fails closed if denied, missing, or response does not confirm exact AUDIO key and folder',async()=>{
  const key='00000000-0000-4000-8000-000000000001';
  const dest='00000000-0000-4000-8000-000000000002';
  await assert.rejects(moveAudioToFolder(key,dest,async()=>json({error:'unauthorized'},401)),/sesión caducó/);
  await assert.rejects(moveAudioToFolder(key,dest,async()=>json({error:'missing'},404)),/ya no existe/);
  await assert.rejects(moveAudioToFolder(key,dest,async()=>json({error:'quota'},503)),/No se pudo mover/);
  await assert.rejects(moveAudioToFolder(key,dest,async()=>json({},200)),/confirmar/);
  await assert.rejects(moveAudioToFolder(key,dest,async()=>json({item:{key,folderKey:'wrong'}},200)),/confirmar/);
  await assert.rejects(moveAudioToFolder(key,dest,async()=>json({item:{key:'other',folderKey:dest}},200)),/confirmar/);
});

test('server atomically updates only audio: metadata; no Drive, photo or video writes',()=>{
  const worker=readWorkerImplementation();
  const start=worker.indexOf('async moveAudio(key: string, folderKey: string | null)');
  const end=worker.indexOf('async registerAudioIdempotent(',start);
  assert.ok(start>0 && end>start);
  const method=worker.slice(start,end);
  for(const term of [
    'this.ctx.storage.transaction(async (tx) =>',
    'tx.get<AudioFolderRecord>(AUDIO_FOLDER_PREFIX + folderKey)',
    'tx.get<AudioRecord>(storageKey)',
    'if (!existing || existing.trashedAt) return null',
    'if ((existing.folderKey ?? null) === folderKey) return existing',
    'const updated: AudioRecord = { ...existing, folderKey }',
    'await tx.put(storageKey, updated)',
  ]) assert.ok(method.includes(term),term);
  assert.doesNotMatch(method,/registerMedia\(|moveMedia\(|catalogChanged\(|refreshGoogleAccessToken|googleapis|fetch\(|caches\.|OPFS|ctx\.waitUntil/);
  const audioRoutes=read('worker/audio/routes.ts');
  const route=audioRoutes.slice(audioRoutes.indexOf("url.pathname === '/api/audio/move'"),
    audioRoutes.indexOf('// Dedicated authenticated AUDIO list'));
  assert.match(route,/request\.method === 'POST'/);
  assert.match(route,/await googleStore\(env\).moveAudio\(key, folderKey\)/);
  assert.match(route,/status: 400/);
  assert.match(route,/status: 404/);
  assert.match(route,/'cache-control': 'private, no-store'/);
  assert.doesNotMatch(route,/moveMedia\(|\/api\/media\/move|drive\/v3|fetch\(/);
  const auth=worker.indexOf('if (!authenticated) {');
  assert.ok(auth>0 && worker.indexOf('await handleAudioRequest(')>auth);
});

test('hold-to-drag matches gallery thresholds while taps still play and scrolling stays natural',()=>{
  const hook=read('src/features/audio/useAudioFolderDrag.ts');
  const screen=read('src/features/audio/AudioLibraryScreen.tsx');
  const folder=read('src/features/audio/AudioFoldersSection.tsx');
  const css=read('src/styles/audio/library.css');
  for(const str of [
    'const HOLD_MS = 340','const CANCEL_BEFORE_HOLD_PX = 20',
    'const DRAG_DISTANCE_PX = 6','window.requestAnimationFrame(renderFrame)',
    "document.elementFromPoint(x, y)?.closest('[data-audio-folder-key]')",
    'start.element.setPointerCapture(start.pointerId)',
    'drag.element.releasePointerCapture(drag.pointerId)',
    'document.addEventListener(\'touchmove\', preventDuringDrag',
    'document.removeEventListener(\'touchmove\', preventDuringDrag, true)',
    'if (dragRef.current) event.preventDefault()',
    'if (moved && target) dropRef.current(key, target)',
  ]) assert.ok(hook.includes(str),str);
  assert.match(screen,/audioDrag\.onPointerDown\(item, event\)/);
  assert.match(screen,/if \(!movingAudioRef\.current\) audioDrag\.onPointerDown\(item, event\)/);
  assert.match(screen,/onPointerMove=\{audioDrag\.onPointerMove\}/);
  assert.match(screen,/onPointerUp=\{audioDrag\.onPointerUp\}/);
  assert.match(screen,/onPointerCancel=\{audioDrag\.onPointerCancel\}/);
  assert.match(screen,/if \(audioDrag\.consumeSuppressedClick\(item\.key\)\) return/);
  assert.match(screen,/else playItem\(item\)/);
  assert.match(screen,/setSelectedAudioKeys\(current => current\.includes\(key\) \? current : \[\.\.\.current, key\]\)/);
  assert.match(screen,/className="hnAudioDragGhost"/);
  assert.match(folder,/data-audio-folder-key=\{folder\.key\}/);
  assert.match(folder,/hnAudioFolderDropTarget/);
  assert.match(css,/\.hnAudioDragGhost/);
  assert.match(css,/\.hnAudioFolderTile\.hnAudioFolderDropTarget/);
  assert.match(css,/touch-action: pan-y/);
  assert.doesNotMatch(hook,/from ['"]\.\.\/gallery\/|postCloudMutation|\/api\/media/);
});

test('optimistic move only changes the target AUDIO row, confirms authoritative result and rolls back on error',()=>{
  const screen=read('src/features/audio/AudioLibraryScreen.tsx');
  assert.match(screen,/const moveDraggedAudio = async \(audioKey: string, destinationKey: string\)/);
  assert.match(screen,/if \(movingAudioRef\.current\) return/);
  assert.match(screen,/moveAudioToFolder\(audioKey, destinationKey\)/);
  assert.match(screen,/item\.key === audioKey \? \{ \.\.\.item, folderKey: destinationKey \} : item/);
  assert.match(screen,/item\.key === audioKey \? confirmed : item/);
  assert.match(screen,/item\.key === audioKey && \(item\.folderKey \?\? null\) === destinationKey \? source : item/);
  assert.match(screen,/void moveDraggedAudio\(audioKey, destinationKey\)/);
  assert.match(screen,/setResultMessage\(`Audio movido a \$\{destination\.name\}\.\`\)/);
  assert.match(screen,/audioRef\.current\?\.pause\(\)/);
  assert.match(screen,/<audio ref=\{audioRef\} controls preload="none"/);
  assert.doesNotMatch(screen,/\/api\/media\/move|\.download\(|\.upload\(.*destination/);
  const native=read('android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt');
  const pickers=read('android/app/src/main/java/com/havananice/cloud/app/NativeDocumentPickers.kt');
  assert.match(native,/if \(!isTrustedNativePage\(\)\) return\s+documentPickers.openNativePicker\(folderKey, folderName\)/);
  assert.match(pickers,/picker\.launch\(arrayOf\("image\/\*", "video\/\*"\)\)/);
});

test('AUDIO long-press belongs to one primary pointer and cannot be cancelled by a second finger', () => {
  const hook = read('src/features/audio/useAudioFolderDrag.ts');
  assert.match(hook, /if \(!event\.isPrimary \|\| waitingRef\.current \|\| dragRef\.current\) return/);
  assert.match(hook, /if \(waitingRef\.current\?\.pointerId === event\.pointerId\) clearWaiting\(\)/);
  assert.match(hook, /if \(!drag \|\| drag\.pointerId !== event\.pointerId\) return/);
  assert.match(hook, /function onPointerCancel\(event: ReactPointerEvent<HTMLButtonElement>\)/);
  assert.match(hook, /function onPointerLeave\(event: ReactPointerEvent<HTMLButtonElement>\)/);
  assert.match(hook, /if \(waitingRef\.current\?\.pointerId === event\.pointerId && !dragRef\.current\) clearWaiting\(\)/);
  // The canonical gesture still releases capture and cleans the document state.
  assert.match(hook, /releaseDrag\(false\)/);
  assert.match(hook, /document\.body\.classList\.remove\('hnAudioDragging'\)/);
});
