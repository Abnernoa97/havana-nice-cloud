import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = readAppImplementation();

test('switching gallery folders reuses the two existing timer-cleanup owners', () => {
  const start = app.indexOf('useEffect(() => {\n    setSelectedMediaKeys([]);\n    setShowMoveMedia(false);\n    setActionMedia(null);');
  assert.ok(start >= 0);
  const end = app.indexOf('}, [currentFolderKey]);', start);
  assert.ok(end > start);
  const fragment = app.slice(start, end);
  assert.match(fragment, /clearMediaLongPress\(\);/);
  assert.match(fragment, /clearFolderLongPress\(\);/);
  assert.match(fragment, /if \(folderDragRef\.current\) resetFolderDrag\(\);/);
  assert.match(fragment, /suppressMediaClickRef\.current = null;/);
  assert.match(fragment, /suppressFolderClickRef\.current = null;/);
  assert.match(fragment, /setFolderAction\(null\)/);
  assert.match(fragment, /setFolderActionMode\('details'\)/);
  assert.doesNotMatch(fragment, /window\.clearTimeout\(/);
});

test('one timer cleanup function per gesture still clears both timer and start ref', () => {
  for (const [name, ref] of [
    ['clearMediaLongPress', 'mediaLongPress'],
    ['clearFolderLongPress', 'folderLongPress'],
  ]) {
    assert.equal((app.match(new RegExp('function ' + name + '\\(', 'g')) || []).length, 1);
    const start = app.indexOf('function ' + name + '()');
    const fn = app.slice(start, start+340);
    assert.ok(fn.includes(ref + 'TimerRef.current'), ref + ' timer');
    assert.ok(fn.includes('window.clearTimeout(' + ref + 'TimerRef.current)'), ref + ' timer cancellation');
    assert.ok(fn.includes(ref + 'StartRef.current = null'), ref + ' gesture start cancellation');
  }
});
