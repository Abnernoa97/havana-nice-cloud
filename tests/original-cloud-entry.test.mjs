import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const main = readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt', import.meta.url), 'utf8');
const manifest = readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');

test('production entry always opens the original Cloud interface, not a separate library', () => {
  assert.match(main, /override fun onCreate\([\s\S]*?\n        createCloudWebView\(\)/);
  assert.doesNotMatch(main, /NativeOfflineLibraryActivity|NativeEnrollmentView|chooseStartupSurface|routeOfflineIfNeeded|showNativeLanding/);
  assert.doesNotMatch(manifest, /NativeOfflineLibraryActivity/);
  assert.match(manifest, /android:name="\.MainActivity"[\s\S]*?android.intent.category.LAUNCHER/);
  assert.match(main, /else if \(!moveTaskToBack\(true\)\) finish\(\)/);
});
