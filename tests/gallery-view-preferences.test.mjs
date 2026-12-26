import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = readFileSync(new URL('../src/features/gallery/view-preferences.ts', import.meta.url), 'utf8');
const preferences = await import('data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, {mode:'strip'})).toString('base64'));
const {
  GALLERY_VIEW_STORAGE_KEY, DEFAULT_GALLERY_DENSITY, TRASH_VIEW_SCOPE,
  galleryViewScope, galleryDensityFor, updateGalleryDensity,
  readGalleryViewPreferences, writeGalleryViewPreferences,
} = preferences;

function storage() {
  const data = new Map();
  return {
    data,
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, value); },
  };
}

test('root, folders, nested folders and future folders have independent modes', () => {
  assert.equal(DEFAULT_GALLERY_DENSITY, 2, 'new folders start Mediana');
  const root = galleryViewScope(null);
  const familia = galleryViewScope('familia');
  const subfolder = galleryViewScope('subfolder:2026');
  const proyectos = galleryViewScope('proyectos');
  let prefs = {};
  assert.equal(galleryDensityFor(prefs, root), 2);
  prefs = updateGalleryDensity(prefs, familia, 1);
  prefs = updateGalleryDensity(prefs, subfolder, 0);
  prefs = updateGalleryDensity(prefs, proyectos, 3);
  assert.equal(galleryDensityFor(prefs, root), 2);
  assert.equal(galleryDensityFor(prefs, familia), 1);
  assert.equal(galleryDensityFor(prefs, subfolder), 0);
  assert.equal(galleryDensityFor(prefs, proyectos), 3);
  assert.equal(galleryDensityFor(prefs, galleryViewScope('created-tomorrow')), 2);
  prefs = updateGalleryDensity(prefs, root, 0);
  assert.equal(galleryDensityFor(prefs, familia), 1, 'changing Inicio cannot change Familia');
  assert.equal(galleryDensityFor(prefs, subfolder), 0);
  assert.equal(galleryDensityFor(prefs, proyectos), 3);
});

test('per-folder preferences survive cold app restarts using one local device record', () => {
  const device = storage();
  let prefs = updateGalleryDensity({}, galleryViewScope('familia'), 1);
  prefs = updateGalleryDensity(prefs, galleryViewScope('sucursal'), 3);
  prefs = updateGalleryDensity(prefs, TRASH_VIEW_SCOPE, 0);
  writeGalleryViewPreferences(device, prefs);
  const afterRestart = readGalleryViewPreferences(device);
  assert.equal(galleryDensityFor(afterRestart, 'folder:familia'), 1);
  assert.equal(galleryDensityFor(afterRestart, 'folder:sucursal'), 3);
  assert.equal(galleryDensityFor(afterRestart, TRASH_VIEW_SCOPE), 0);
  assert.equal(galleryDensityFor(afterRestart, galleryViewScope(null)), 2);
  assert.equal(device.data.size, 1);
  assert.ok(device.data.has(GALLERY_VIEW_STORAGE_KEY));
});

test('view selection and two-finger updater clamp remain 0..3 and isolate trash', () => {
  let prefs = updateGalleryDensity({}, galleryViewScope('familia'), 1);
  const current = galleryDensityFor(prefs, 'folder:familia');
  prefs = updateGalleryDensity(prefs, 'folder:familia', Math.max(0,current-1));
  assert.equal(galleryDensityFor(prefs, 'folder:familia'), 0);
  prefs = updateGalleryDensity(prefs, TRASH_VIEW_SCOPE, 3);
  assert.equal(galleryDensityFor(prefs, TRASH_VIEW_SCOPE), 3);
  assert.equal(galleryDensityFor(prefs, 'folder:familia'), 0);
  assert.equal(updateGalleryDensity(prefs, 'folder:familia', 0), prefs, 'no extra writes for same value');
  assert.equal(updateGalleryDensity(prefs, 'folder:familia', 5), prefs, 'invalid density is rejected');
});

test('malformed, unknown or unavailable storage does not break the gallery', () => {
  const device = storage();
  device.setItem(GALLERY_VIEW_STORAGE_KEY, '{broken');
  assert.deepEqual(readGalleryViewPreferences(device), {});
  device.setItem(GALLERY_VIEW_STORAGE_KEY, JSON.stringify({
    root: 99, 'folder:valid': 0, 'folder:invalid': 'large', 'elsewhere': 1,
  }));
  assert.deepEqual(readGalleryViewPreferences(device), {'folder:valid':0});
  assert.deepEqual(readGalleryViewPreferences({getItem(){throw Error('disabled')}}), {});
  assert.doesNotThrow(() => writeGalleryViewPreferences({setItem(){throw Error('full')}}, {}));
});

test('App routes picker, pinch and trash through one scoped view owner, never Cloudflare or Drive', () => {
  const app = readAppImplementation();
  const hook = readFileSync(new URL('../src/features/gallery/useGalleryViewPreferences.ts', import.meta.url),'utf8');
  assert.match(app, /useGalleryViewPreferences\(currentFolderKey\)/);
  assert.match(app, /useGalleryPinchDensity\(setActiveViewDensity\)/);
  assert.match(app, /showStorageInfo && showTrash \? setTrashViewDensity : setViewDensity/);
  assert.match(app, /viewDensity: trashViewDensity/);
  assert.match(app, /viewModeClass: trashViewModeClass/);
  assert.match(hook, /const folderScope = galleryViewScope\(folderKey\)/);
  assert.match(hook, /setViewDensity = useCallback/);
  assert.match(hook, /writeGalleryViewPreferences\(deviceStorage\(\), preferences\)/);
  assert.doesNotMatch(hook+source, /\bfetch\(|indexedDB|caches\.|\/api\/|Drive\(\)/);
});
