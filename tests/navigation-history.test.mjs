import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shouldCloseViewerOnHistoryChange, buildFolderNavigationState } from '../src/navigation-history-test-build.mjs';

const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
const android = readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/MainActivity.kt', import.meta.url), 'utf8');

test('One browser popstate owner handles fullscreen viewer without parallel listeners', () => {
  assert.match(app, /from '\.\.\/components\/navigation\/history';/);
  assert.equal((app.match(/addEventListener\(['"]popstate['"]/g) ?? []).length, 1);
  assert.equal((app.match(/removeEventListener\(['"]popstate['"]/g) ?? []).length, 1);
  assert.match(app, /const handleCloudBack = \(event: PopStateEvent\)/);
  assert.match(app, /shouldCloseViewerOnHistoryChange\(viewerIndex !== null, state\)/);
  assert.doesNotMatch(app, /handleViewerBack/);
  assert.match(app, /hnViewer: true/);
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
