import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('src/features/trash/describeTrashFailure.ts');
const app=readAppImplementation();
const screen=read('src/features/trash/TrashGalleryScreen.tsx');
const state=read('src/features/trash/useTrashState.ts');
const worker=readWorkerImplementation();
test('failed operations preserve a visible verified reason instead of only a toast',()=>{
  assert.match(state,/trashFailure, setTrashFailure/);
  assert.match(screen,/className="trashFailureDetail" role="alert"/);
  assert.match(app,/failure=\{trashFailure\}/);
  assert.match(app,/setTrashFailure\(describeTrashFailure\(failures\[0\]\.error, 'restore'/);
  assert.match(app,/setTrashFailure\(describeTrashFailure\(failures\[0\]\.error, 'delete'/);
  assert.match(app,/setTrashFailure\(null\)/);
});
test('Google failure codes identify actual API status and keep 404 success for permanent deletion',()=>{
  assert.match(worker,/driveResponse.status !== 404/);
  assert.match(worker,/error: 'google_delete_http_' \+ driveResponse\.status/);
  assert.match(worker,/error: 'google_restore_http_' \+ driveResponse\.status/);
  assert.match(worker,/media_not_found_delete_unverified/);
  assert.match(worker,/storage_account_not_found/);
});
test('read-only reason mapping does not claim unconfirmed permanent deletion',async()=>{
  const converted=stripTypeScriptTypes(source,{mode:'strip'});
  const {describeTrashFailure}=await import('data:text/javascript;base64,'+Buffer.from(converted).toString('base64'));
  assert.match(describeTrashFailure('storage_account_not_found','delete','menu_pirris.pdf'),/cuenta original/);
  assert.match(describeTrashFailure('google_delete_http_403','delete'),/permisos 403/);
  assert.match(describeTrashFailure('google_restore_http_404','restore'),/no encuentra/);
  assert.match(describeTrashFailure('google_delete_failed','delete'),/no confirmó/);
  assert.match(describeTrashFailure('unconfirmed_server_response','delete'),/No se confirmó/);
  assert.doesNotMatch(source,/\bfetch\(|localStorage|indexedDB|deleteMedia\(/);
});

test('Drime errors preserve unconfirmed trash entries and use provider-specific quota refresh',async()=>{
 const {describeTrashFailure}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
 assert.match(describeTrashFailure('drime_restore_identity_unverified','restore'),/Drime.*No se restauró/);
 assert.match(describeTrashFailure('drime_thumbnail_delete_unconfirmed','delete'),/sin repetir un borrado incierto/);
 assert.match(describeTrashFailure('drime_delete_catalog_pending','delete'),/No se ha confirmado/);
 const flow=app.slice(app.indexOf('async function permanentlyDeleteTrashItems('),app.indexOf('function confirmDeleteMedia()'));
 assert.match(flow,/originals.filter\(item=>deletedKeys.includes\(item.key\)\)/);
 assert.match(flow,/if\(confirmedProviders.some\(isDrimeDeleted\)\)/);
 assert.match(flow,/fetch\('\/api\/storage\/drime'/);
 assert.match(flow,/if\(confirmedProviders.some\(item=>!isDrimeDeleted\(item\)\)\)/);
});
