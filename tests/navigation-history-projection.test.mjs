import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectCloudHistoryLayers } from '../src/navigation-history-test-build.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('single history projection keeps existing state flags and does not mutate inputs', () => {
  const state = {
    hnProfile: true, hnAudio: true, hnTrash: true, hnDuplicates: true,
    hnTrashViewerKey: 'trash-1', hnTrashSelection: true, hnTrashViewMenu: true,
    hnTrashDelete: true, hnAi: true, hnSemantic: true, hnAiModule: 'similar',
    hnAiReview: true, hnCreateFolder: true, hnInstallHelp: true,
    hnMoveMedia: true, hnDeleteConfirm: true, hnSelection: true,
    hnPlus: true, hnSearch: true, hnGalleryMenu: true,
    hnMediaDetailsKey: 'photo1', hnFolderActionKey: 'album1',
    arbitrary: { keep: true },
  };
  const before = JSON.stringify(state);
  assert.deepEqual(projectCloudHistoryLayers(state, 2), {
    gallerySearchOpen: true, galleryMenuOpen: true,
    plusMenuOpen: true, clearPlusOnSelectionExit: false,
    profileOpen: true, audioOpen: true, audioFolderKey: null, audioMenuOpen: false, audioCreateOpen: false, audioFolderActionKey: null, trashOpen: true, duplicatesOpen: true,
    trashViewerKey: 'trash-1', clearTrashSelection: false,
    trashMenuOpen: true, clearTrashDelete: false,
    aiOpen: true, semanticOpen: true, aiModule: 'similar',
    clearAiReview: false, createFolderOpen: true, installHelpOpen: true,
    moveMediaOpen: true, clearDeleteConfirm: false,
    clearMediaSelection: false, mediaDetailsKey: 'photo1',
    folderActionKey: 'album1',
  });
  assert.equal(JSON.stringify(state), before);
});

test('Android and iPhone Back clear stale layers without re-opening Plus during selection exit', () => {
  const state = {
    hnCloud: true, hnFolder: 'root', hnPlus: true,
    hnSelection: false, hnAi: false, hnSemantic: true,
    hnAiModule: 'duplicates', hnAiReview: false,
    hnTrashSelection: false, hnTrashDelete: false,
    hnDeleteConfirm: false, hnMediaDetailsKey: 17, hnFolderActionKey: {},
  };
  const projected = projectCloudHistoryLayers(state, 3);
  assert.equal(projected.plusMenuOpen, false);
  assert.equal(projected.clearPlusOnSelectionExit, true);
  assert.equal(projected.clearMediaSelection, true);
  assert.equal(projected.semanticOpen, false);
  assert.equal(projected.aiModule, null);
  assert.equal(projected.clearAiReview, true);
  assert.equal(projected.clearTrashDelete, true);
  assert.equal(projected.clearDeleteConfirm, true);
  assert.equal(projected.mediaDetailsKey, null);
  assert.equal(projected.folderActionKey, null);
  assert.equal(projectCloudHistoryLayers(state, 0).plusMenuOpen, true);
  assert.equal(projectCloudHistoryLayers(state, 0).clearPlusOnSelectionExit, false);
});

test('unknown AI modules and nested semantic flags never show a screen with AI closed', () => {
  for (const value of ['other', true, 13, undefined, null]) {
    assert.equal(projectCloudHistoryLayers({hnAi:true,hnAiModule:value}, 0).aiModule, null);
  }
  for (const value of ['similar','quality','duplicates']) {
    assert.equal(projectCloudHistoryLayers({hnAi:true,hnAiModule:value}, 0).aiModule,value);
  }
  assert.equal(projectCloudHistoryLayers({hnAi:false,hnAiModule:'similar',hnSemantic:true},0).aiModule,null);
  assert.equal(projectCloudHistoryLayers({hnAi:false,hnAiModule:'similar',hnSemantic:true},0).semanticOpen,false);
  const empty = projectCloudHistoryLayers({}, 0);
  assert.equal(empty.profileOpen,false);
  assert.equal(empty.audioOpen,false);
  assert.equal(empty.audioFolderKey,null);
  assert.equal(empty.audioMenuOpen,false);
  assert.equal(empty.audioCreateOpen,false);
  assert.equal(empty.audioFolderActionKey,null);
  assert.equal(projectCloudHistoryLayers({hnAudio:true,hnAudioFolderActionKey:'folder-1'},0).audioFolderActionKey,'folder-1');
  assert.equal(projectCloudHistoryLayers({hnAudio:false,hnAudioFolderActionKey:'folder-1'},0).audioFolderActionKey,null);
  assert.equal(empty.trashViewerKey,null);
  assert.equal(empty.clearAiReview,true);
});

test('App still owns the only popstate listener and delegates pure decision only', () => {
  const app = readAppImplementation();
  const history = read('src/components/navigation/history.ts');
  assert.equal((app.match(/addEventListener\(['"]popstate['"]/g) ?? []).length,1);
  assert.equal((app.match(/removeEventListener\(['"]popstate['"]/g) ?? []).length,1);
  assert.match(app,/const layers = projectCloudHistoryLayers\(state, selectedMediaKeys\.length\)/);
  assert.match(app,/if \(layers\.clearPlusOnSelectionExit\) \{/);
  assert.match(app,/setShowSemanticSearch\(layers\.semanticOpen\)/);
  assert.match(app,/setAiExpandedModule\(layers\.aiModule\)/);
  assert.match(app,/if \(layers\.clearMediaSelection\) \{/);
  assert.match(app,/window\.history\.replaceState\(/);
  assert.doesNotMatch(history,/\bwindow\.history\.(?:go|back|pushState|replaceState)\(|\bwindow\.addEventListener\(|indexedDB\.open\(|caches\.open\(|\bfetch\(/);
});
