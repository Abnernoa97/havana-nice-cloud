import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shouldCloseViewerOnHistoryChange, buildFolderNavigationState, buildFolderNavigationChain, buildInitialCloudHistoryState, shouldSkipStaleHistoryEntry, shouldNavigateBackForLayer, clearHistoryFlagState, activeHistoryLayerCount, resetHistoryLayersState, buildLayerHistoryEntry } from '../src/navigation-history-test-build.mjs';

const app = readAppImplementation();
const android = readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt', import.meta.url), 'utf8');

test('One browser popstate owner handles fullscreen viewer without parallel listeners', () => {
  assert.match(app, /from '\.\.\/components\/navigation\/history';/);
  assert.equal((app.match(/addEventListener\(['"]popstate['"]/g) ?? []).length, 1);
  assert.equal((app.match(/removeEventListener\(['"]popstate['"]/g) ?? []).length, 1);
  assert.match(app, /const handleCloudBack = \(event: PopStateEvent\)/);
  assert.match(app, /shouldCloseViewerOnHistoryChange\(viewerIndex !== null, state\)/);
  assert.doesNotMatch(app, /handleViewerBack/);
  assert.match(app, /useHistoryLayer\(viewerMedia, 'hnViewer', true, \[viewerMedia\?\.key\]\)/);
  assert.match(android, /webView\.canGoBack\(\)/);
  assert.match(android, /webView\.goBack\(\)/);
});

test('Back closes a fullscreen viewer only on entry to a non-viewer destination', () => {
  assert.equal(shouldCloseViewerOnHistoryChange(true, { hnCloud: true, hnViewer: false }), true);
  assert.equal(shouldCloseViewerOnHistoryChange(true, { hnFolder: null }), true);
  assert.equal(shouldCloseViewerOnHistoryChange(true, null), true);
  assert.equal(shouldCloseViewerOnHistoryChange(true, { hnViewer: undefined }), true);
  assert.equal(shouldCloseViewerOnHistoryChange(true, { hnViewer: 'true' }), true);
});

test('Back to another overlay while viewer remains active does not close it', () => {
  assert.equal(shouldCloseViewerOnHistoryChange(true, { hnViewer: true, hnSearch: false }), false);
  assert.equal(shouldCloseViewerOnHistoryChange(true, { hnViewer: true, hnProfile: true }), false);
  assert.equal(shouldCloseViewerOnHistoryChange(false, { hnViewer: false }), false);
  assert.equal(shouldCloseViewerOnHistoryChange(false, null), false);
});

test('folder navigation preserves unrelated browser state but closes all transient surfaces', () => {
  const previous = { hnFolder: 'old', hnViewer: true, hnAi: true, extra: 'keep-me' };
  const next = buildFolderNavigationState(previous, 'new');
  assert.equal(next.hnFolder, 'new');
  assert.equal(next.extra, 'keep-me');
  assert.equal(previous.hnViewer, true, 'pure helper must never mutate existing history state');
  for (const flag of ['hnProfile','hnTrash','hnDuplicates','hnTrashSelection',
    'hnTrashViewMenu','hnTrashDelete','hnViewer','hnAi','hnSemantic','hnAiReview',
    'hnCreateFolder','hnInstallHelp','hnMoveMedia','hnDeleteConfirm',
    'hnSelection','hnPlus','hnSearch','hnGalleryMenu']) {
    assert.equal(next[flag], false, 'transient flag must close: ' + flag);
  }
  for (const key of ['hnTrashViewerKey','hnAiModule',
    'hnMediaDetailsKey','hnFolderActionKey']) {
    assert.equal(next[key], null, 'detail must clear: ' + key);
  }
  assert.equal(buildFolderNavigationState(null, null).hnFolder, null);
  assert.match(app, /buildFolderNavigationState\(window\.history\.state, folderKey\)/);
});


test('initial cloud history uses canonical folder flags and restores parent-first album chain',()=>{
  const old={hnProfile:true,hnAi:true,custom:17};
  const base=buildInitialCloudHistoryState(old);
  assert.equal(base.hnCloud,true);
  assert.equal(base.hnFolder,null);
  assert.equal(base.hnViewer,false);
  assert.equal(base.hnAi,false);
  assert.equal(base.hnProfile,false);
  assert.equal(base.custom,17);
  assert.equal(old.hnAi,true);
  const folders=[{key:'root',parentKey:null},{key:'child',parentKey:'root'},{key:'leaf',parentKey:'child'}];
  assert.deepEqual(buildFolderNavigationChain('leaf',folders),['root','child','leaf']);
  assert.deepEqual(buildFolderNavigationChain('missing',folders),[]);
  assert.deepEqual(buildFolderNavigationChain(null,folders),[]);
  const cycle=[{key:'a',parentKey:'b'},{key:'b',parentKey:'a'}];
  assert.deepEqual(buildFolderNavigationChain('a',cycle),['b','a']);
});

test('stale back skips only invisible transient history entries; AI and viewer remain protected',()=>{
  const same={historyReady:true,destination:{hnCloud:true,hnAi:false},targetFolderKey:'a',currentFolderKey:'a',hasVisibleHistoryLayer:false};
  assert.equal(shouldSkipStaleHistoryEntry(same),true);
  assert.equal(shouldSkipStaleHistoryEntry({...same,historyReady:false}),false);
  assert.equal(shouldSkipStaleHistoryEntry({...same,destination:{hnCloud:true,hnAi:true}}),false);
  assert.equal(shouldSkipStaleHistoryEntry({...same,hasVisibleHistoryLayer:true}),false);
  assert.equal(shouldSkipStaleHistoryEntry({...same,targetFolderKey:'b'}),false);
  assert.equal(shouldSkipStaleHistoryEntry({...same,destination:{hnCloud:false}}),false);
  assert.equal(shouldNavigateBackForLayer({hnPlus:true},'hnPlus'),true);
  assert.equal(shouldNavigateBackForLayer({hnPlus:false},'hnPlus'),false);
});

test('close layer preserves null-key and true-flag semantics and original go depth',()=>{
  const state={hnPlus:true,hnFolderActionKey:'f1',hnSelection:false,extra:'keep'};
  assert.deepEqual(clearHistoryFlagState(state,'hnPlus'),{...state,hnPlus:false});
  assert.deepEqual(clearHistoryFlagState(state,'hnFolderActionKey'),{...state,hnFolderActionKey:null});
  assert.equal(clearHistoryFlagState(state,'absent'),null);
  assert.deepEqual(clearHistoryFlagState(state,'hnSelection'),{...state,hnSelection:false},'the original false flag still generated a replaceState');
  assert.equal(activeHistoryLayerCount(state,['hnPlus','hnFolderActionKey','hnSelection']),2);
  const cleared=resetHistoryLayersState(state,['hnPlus','hnFolderActionKey']);
  assert.deepEqual(cleared,{...state,hnPlus:false,hnFolderActionKey:null});
  assert.equal(state.hnPlus,true);
  assert.equal((app.match(/addEventListener\(['"]popstate['"]/g)||[]).length,1);
  assert.equal((app.match(/removeEventListener\(['"]popstate['"]/g)||[]).length,1);
});

test('M03 has one actual history owner; App delegates instead of rebuilding history', () => {
  const source = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
  const history = readFileSync(new URL('../src/app/navigation/useCloudHistory.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /window\.history\.(?:pushState|replaceState|back|go)\(/);
  assert.doesNotMatch(source, /addEventListener\(['"]popstate['"]/);
  assert.equal((history.match(/addEventListener\(['"]popstate['"]/g) || []).length, 1);
  assert.equal((history.match(/removeEventListener\(['"]popstate['"]/g) || []).length, 1);
  assert.equal((source.match(/\buseCloudHistory\(/g) || []).length, 1);
  assert.equal((source.match(/\bcreateCloudNavigationActions\(/g) || []).length, 1);
  assert.equal((source.match(/\bcreateLibraryNavigationActions\(/g) || []).length, 1);
  for (const name of ['useCatalogReadCoordinator','useInitialCatalogSession','useDriveForegroundCoordinator',
    'useOfflineBackgroundCoordinator','useCatalogNotifications','useOfflineReconnect','useViewerCoordinator']) {
    assert.equal((source.match(new RegExp('\\b'+name+'\\(', 'g')) || []).length, 1, name);
  }
});


test('identical layer markers are not pushed; nested and keyed history preserve unrelated state', () => {
  const state = { hnFolder: 'album', hnAudio: true, hnAudioPlus: false, custom: 17 };
  assert.equal(buildLayerHistoryEntry(state, 'hnAudio', true), null);
  const nested = buildLayerHistoryEntry(state, 'hnAudioPlus', true, 'hnAudio');
  assert.deepEqual(nested, { ...state, hnAudioPlus: true });
  assert.equal(state.hnAudioPlus, false);
  assert.deepEqual(buildLayerHistoryEntry({ hnAi: false }, 'hnSemantic', true, 'hnAi'), { hnAi: true, hnSemantic: true });
  assert.deepEqual(buildLayerHistoryEntry(null, 'hnMediaDetailsKey', 'file-a'), { hnMediaDetailsKey: 'file-a' });
  assert.equal(buildLayerHistoryEntry({ hnMediaDetailsKey: 'file-a' }, 'hnMediaDetailsKey', 'file-a'), null);
  assert.deepEqual(buildLayerHistoryEntry({ hnMediaDetailsKey: 'file-a' }, 'hnMediaDetailsKey', 'file-b'), { hnMediaDetailsKey: 'file-b' });
});

test('history I/O is owned by one primitive; every original layer effect keeps its dependencies', () => {
  const writer = readFileSync(new URL('../src/app/navigation/historyWrites.ts', import.meta.url), 'utf8');
  const owner = readFileSync(new URL('../src/app/navigation/useCloudHistory.ts', import.meta.url), 'utf8');
  assert.match(writer, /window\.history\.pushState\(state, '', window\.location\.href\)/);
  assert.match(writer, /window\.history\.replaceState\(state, '', window\.location\.href\)/);
  assert.match(owner, /if \(!active\) return;\s*const entry = buildLayerHistoryEntry\(window\.history\.state, marker, value, parent\);\s*if \(entry\) pushHistoryEntry\(entry\);\s*\}, dependencies\)/);
  const layers = [
    ['showStorageInfo', 'hnProfile', 'true', 'showStorageInfo'],
    ['showAudioLibrary && audioMenuOpen', 'hnAudioPlus', 'true', 'showAudioLibrary, audioMenuOpen', 'hnAudio'],
    ['showAudioLibrary && audioCreateOpen', 'hnAudioCreate', 'true', 'showAudioLibrary, audioCreateOpen', 'hnAudio'],
    ['showTrash', 'hnTrash', 'true', 'showTrash'],
    ['showDuplicates', 'hnDuplicates', 'true', 'showDuplicates'],
    ['trashViewerKey', 'hnTrashViewerKey', 'trashViewerKey ?? undefined', 'trashViewerKey'],
    ['trashSelectedKeys.length', 'hnTrashSelection', 'true', 'trashSelectedKeys.length'],
    ['showTrashViewMenu', 'hnTrashViewMenu', 'true', 'showTrashViewMenu'],
    ['trashDeleteKeys?.length', 'hnTrashDelete', 'true', 'trashDeleteKeys?.length'],
    ['showAiPanel', 'hnAi', 'true', 'showAiPanel'],
    ['showAiPanel && showSemanticSearch', 'hnSemantic', 'true', 'showAiPanel, showSemanticSearch', 'hnAi'],
    ['showAiPanel && aiExpandedModule', 'hnAiModule', 'aiExpandedModule ?? undefined', 'showAiPanel, aiExpandedModule', 'hnAi'],
    ['aiReviewDetail', 'hnAiReview', 'true', 'aiReviewDetail?.id, aiReviewDetail?.kind'],
    ['showCreateFolder', 'hnCreateFolder', 'true', 'showCreateFolder'],
    ['showInstallHelp', 'hnInstallHelp', 'true', 'showInstallHelp'],
    ['selectedMedia', 'hnMediaDetailsKey', 'selectedMedia?.key', 'selectedMedia?.key'],
    ['folderAction', 'hnFolderActionKey', 'folderAction?.key', 'folderAction?.key'],
    ['showMoveMedia', 'hnMoveMedia', 'true', 'showMoveMedia'],
    ['deleteMediaKeys?.length', 'hnDeleteConfirm', 'true', 'deleteMediaKeys?.length'],
    ['showPlusMenu', 'hnPlus', 'true', 'showPlusMenu'],
    ['showGallerySearch', 'hnSearch', 'true', 'showGallerySearch'],
    ['showGalleryMenu', 'hnGalleryMenu', 'true', 'showGalleryMenu'],
    ['viewerMedia', 'hnViewer', 'true', 'viewerMedia?.key'],
  ];
  let previous = -1;
  for (const [active, marker, value, deps, parent] of layers) {
    const call = `useHistoryLayer(${active}, '${marker}', ${value}, [${deps}]${parent ? ", '" + parent + "'" : ""});`;
    const index = owner.indexOf(call);
    assert.ok(index > previous, 'retain layer hook order: '+marker);
    assert.equal(owner.split(call).length, 2, marker);
    previous = index;
  }
  for (const file of ['useCloudHistory.ts','cloudNavigationActions.ts','libraryNavigationActions.ts']) {
    const source = readFileSync(new URL('../src/app/navigation/' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /window\.history\.(?:pushState|replaceState)\(/);
  }
});
