import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const main = readAppImplementation();
const folderActions = readFileSync(new URL('../src/features/gallery/folder-actions.ts', import.meta.url), 'utf8');
const drive = readFileSync(new URL('../src/features/drive/runDriveSync.ts', import.meta.url), 'utf8');
const photoSync = readFileSync(new URL('../src/features/offline/runPhotoSync.ts', import.meta.url), 'utf8');
const nativeStatus = readFileSync(new URL('../src/features/media/useNativeUploadStatus.ts', import.meta.url), 'utf8');
const offline = readFileSync(new URL('../src/features/offline/engine.ts', import.meta.url), 'utf8');
test('partial sync is never marked completed', () => assert.match(offline, /const completed = !outOfSpace && !signal\.aborted && errors === 0;/));
test('catalog read guards remain present', () => {
 assert.match(main, /readVersion === privateDataReadVersionRef\.current/);
 assert.equal(((main + drive + folderActions).match(/privateDataReadVersionRef\.current \+= 1/g) ?? []).length, 10, 'shared move guard and optimistic order guard protect catalog revisions');
 const drop = folderActions.slice(folderActions.indexOf('async function moveFolderByKey('),folderActions.indexOf('async function moveFolderAction('));
 assert.match(main, /privateDataReadVersionRef\.current \+= 1;\s*setFolders\(\(current\) => updateFolderSortOrder/);
 assert.match(main, /void moveFolderByKey\(sourceKey, targetKey,/);
 assert.match(folderActions, /await moveFolderByKey\(folderAction\.key, parentKey,/);
 assert.match(drop, /privateDataReadVersionRef\.current \+= 1;[\s\S]*?await updateFolderRecord\(/, 'folder drop invalidates earlier catalog reads before optimistic move');
 assert.match(drop, /await updateFolderRecord\(original, optimistic, \{ parentKey \}/);
 assert.match(folderActions, /postCloudMutation\('\/api\/folders\/update'/, 'shared update retains authenticated move endpoint');
 assert.match(folderActions, /async function updateFolderRecord\([\s\S]*?setFolders\(\(current\) => replaceFolderByKey\(current, optimistic\.key, optimistic\)\)/, 'shared transaction begins with optimistic write');
 const denial = main.slice(main.indexOf('useOnlineSessionVerification(auth?.authenticated'),main.indexOf('const {',main.indexOf('useOnlineSessionVerification(auth?.authenticated')));
 assert.match(denial,/privateDataReadVersionRef\.current \+= 1;\s*liveCatalogRef\.current = null; catalogProofRef\.current = null;/, 'session denial invalidates pending reads and volatile certificate before clearing catalog');
});
test('visibility coalescing is limited to duplicate resume events', () => {
 assert.match(main, /useNativeUploadStatus\(setNativeUploadStatus, nativeUploadProgressRef, requestUploadCatalogRefresh\)/);
 assert.match(nativeStatus, /now - lastVisibleCatalogRefreshAt < 2_000/);
 assert.match(nativeStatus, /document\.removeEventListener\('visibilitychange', handleVisibility\)/);
});
test('experimental network coalescer is not activated', () => assert.doesNotMatch(main, /from ['"]\.\/catalog-request-coalescer['"]/));

test('normal authenticated catalog refresh never destroys prepared offline photos', () => {
 const bootstrap = main.slice(
   main.indexOf('if (bootstrapResponse?.ok) {'),
   main.indexOf('// The only failure path is read-only recovery from the existing opted-in')
 );
 assert.ok(bootstrap.includes('saveOfflineCatalog('), 'preserve the current catalog for offline recovery');
 assert.doesNotMatch(bootstrap, /pruneOfflineFiles\(/, 'ordinary online refresh must not delete saved media copies');
 assert.doesNotMatch(bootstrap, /clearAllOfflineData\(|clearOfflinePhotoCopies\(/);
});

test('offline copy pruning runs only after a complete successful sync', () => {
 const sync = photoSync.slice(photoSync.indexOf('export async function runPhotoSync('));
 assert.match(main, /runPhotoSync\(automatic, \{/);
 assert.match(sync, /const finalized = result\.completed && result\.errors === 0 && isCurrentSyncCatalog\(\)/);
 assert.match(sync, /await pruneOfflineFiles\(liveItems, isCurrentSyncCatalog\)/);
 assert.match(sync, /privateDataReadVersionRef\.current === syncCatalogVersion/);
 assert.doesNotMatch(sync, /await pruneOfflineFiles\(liveItems\);/);
 assert.match(offline, /const completed = !outOfSpace && !signal\.aborted && errors === 0;/);
 assert.equal((photoSync.match(/pruneOfflineFiles\(/g) ?? []).length, 1, 'only one canonical prune call in the Offline coordinator');
});
