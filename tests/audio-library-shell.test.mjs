import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildFolderNavigationState, buildInitialCloudHistoryState,
  projectCloudHistoryLayers, shouldSkipStaleHistoryEntry,
} from '../src/navigation-history-test-build.mjs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('AUDIO screen keeps isolated presentation and delegates uploads to its own feature', () => {
  const screen=read('src/features/audio/AudioLibraryScreen.tsx');
  const css=read('src/styles/audio/library.css');
  assert.match(screen,/export default function AudioLibraryScreen/);
  assert.match(screen,/onBack: \(\) => void/);
  assert.match(screen,/aria-label="Biblioteca de audio"/);
  assert.match(screen,/Volver a la carpeta anterior/);
  const app=read('src/app/App.tsx');
  const dock=read('src/components/navigation/CloudBottomDock.tsx');
  // Nav loads only dock CSS; the lazy AUDIO screen owns the full AUDIO stylesheet.
  assert.ok(!dock.includes("styles/audio/library.css"));
  assert.ok(screen.includes("import '../../styles/audio/library.css';"));
  assert.ok(!app.includes("import '../styles/audio/library.css';"));
  assert.ok(!read('src/app/main.tsx').includes("styles/audio/library.css"));
  assert.match(app,/lazy\(\(\) => import\('\.\.\/features\/audio\/AudioLibraryScreen'\)\)/);
  assert.match(app,/<Suspense fallback=/);
  assert.match(app,/role="status" style=\{\{ position: 'fixed', inset: 0, zIndex: 150/);
  assert.doesNotMatch(screen,/\bfetch\(|\bXMLHttpRequest\b|\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b|\bcaches\.|\bOPFS\b|<video\b|\.put\(|\.delete\(/);
  assert.match(screen,/type="file"/);
  assert.match(screen,/accept="\.mp3,audio\/mpeg"/);
  assert.match(screen,/uploadMp3File\(file, setProgress, fetch, currentFolderKey\)/);
  assert.match(screen,/GalleryPlusMenu/);
  assert.match(screen,/CreateFolderSheet/);
  assert.match(screen,/hnAudioFab dockAdd/);
  assert.doesNotMatch(screen,/hnAudioLibraryUpload/);
  assert.match(screen,/<audio ref=\{audioRef\}/);
  assert.match(screen,/onPointerDown=\{event => \{ if \(!movingAudioRef\.current\) audioDrag\.onPointerDown\(item, event\); \}\}/);
  assert.match(screen,/audioDrag\.consumeSuppressedClick\(item\.key\)/);
  assert.match(css,/\.hnAudioLibrary/);
  assert.doesNotMatch(css,/\.bottomDock\.hnAudioDock/);
  assert.match(read('src/styles/gallery/unified-library.css'),/\.bottomDock\.hnAudioDock/);
  assert.doesNotMatch(css,/(^|\n)\s*\.(?:mediaCarousel|viewerImage|contentCollection|albumCover)\b/);
});

test('one dock button enters AUDIO without a new popstate listener', () => {
  const dock=read('src/components/navigation/CloudBottomDock.tsx');
  const app=read('src/app/App.tsx');
  assert.match(dock,/onAudio: \(\) => void/);
  assert.equal((dock.match(/onClick=\{onAudio\}/g)||[]).length,1);
  assert.match(dock,/aria-label="Biblioteca de audio"/);
  assert.equal((app.match(/<AudioLibraryScreen\b/g)||[]).length,1);
  assert.match(app,/onAudio=\{\(\) => \{/);
  assert.match(app,/setShowAudioLibrary\(true\)/);
  assert.match(app,/setShowAudioLibrary\(layers\.audioOpen\)/);
  assert.match(app,/closeHistoryLayer\('hnAudio', \(\) => setShowAudioLibrary\(false\)\)/);
  assert.match(app,/setAudioFolderKey\(layers\.audioFolderKey\)/);
  assert.match(app,/setAudioMenuOpen\(layers\.audioMenuOpen\)/);
  assert.match(app,/setAudioCreateOpen\(layers\.audioCreateOpen\)/);
  assert.equal((app.match(/addEventListener\(['"]popstate['"]/g)||[]).length,1);
  assert.equal((app.match(/removeEventListener\(['"]popstate['"]/g)||[]).length,1);
  assert.match(app,/if \(!auth \|\| !auth\.configured \|\| !auth\.authenticated\)/);
  assert.ok(app.indexOf('if (!auth || !auth.configured || !auth.authenticated)') <
    app.indexOf('<AudioLibraryScreen'), 'AUDIO must remain behind existing auth');
});

test('Android/PWA Back preserves AUDIO history and folders clear it', () => {
  const app=read('src/app/App.tsx');
  assert.match(app,/if \(!showAudioLibrary \|\| window\.history\.state\?\.hnAudio === true\) return/);
  assert.match(app,/hnAudio: true/);
  assert.equal(projectCloudHistoryLayers({hnAudio:true},0).audioOpen,true);
  const nested=projectCloudHistoryLayers({hnAudio:true,hnAudioFolderKey:'child',hnAudioPlus:true,hnAudioCreate:true},0);
  assert.equal(nested.audioFolderKey,'child');
  assert.equal(nested.audioMenuOpen,true);
  assert.equal(nested.audioCreateOpen,true);
  assert.equal(projectCloudHistoryLayers({hnAudio:false,hnAudioFolderKey:'child',hnAudioPlus:true},0).audioFolderKey,null);
  assert.equal(projectCloudHistoryLayers({hnAudio:false},0).audioOpen,false);
  assert.equal(projectCloudHistoryLayers({},0).audioOpen,false);
  assert.equal(buildFolderNavigationState({hnAudio:true,custom:1},'folder').hnAudio,false);
  assert.equal(buildInitialCloudHistoryState({hnAudio:true}).hnAudio,false);
  const same={historyReady:true,destination:{hnCloud:true,hnAudio:true},
    targetFolderKey:'folder',currentFolderKey:'folder',hasVisibleHistoryLayer:false};
  assert.equal(shouldSkipStaleHistoryEntry(same),false);
  assert.equal(shouldSkipStaleHistoryEntry({...same,destination:{hnCloud:true,hnAudio:false}}),true);
});

test('AUDIO layout leaves original photo/video gallery code and CSS bootstrap intact', () => {
  const dockCss=read('src/styles/gallery/unified-library.css');
  assert.match(dockCss,/grid-template-columns: 1fr 84px 1fr;/);
  assert.match(dockCss,/grid-template-columns: 1fr 78px 1fr;/);
  const newCss=read('src/styles/audio/library.css');
  assert.doesNotMatch(newCss,/\.bottomDock\.hnAudioDock/);
  assert.match(dockCss,/\.bottomDock\.hnAudioDock \{\n  grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\) 84px minmax\(0, 1fr\)/);
  assert.match(dockCss,/\.bottomDock\.hnAudioDock \{\n    grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\) 78px minmax\(0, 1fr\)/);
  const app=read('src/app/App.tsx');
  assert.match(app,/import\('\.\.\/features\/audio\/AudioLibraryScreen'\)/);
  assert.match(app,/showAudioLibrary && \(/);
  assert.match(app,/showAudioLibrary \|\|/);
  const gallery=read('src/features/gallery/GalleryMediaTile.tsx');
  assert.match(gallery,/item\.mimeType\.startsWith\('video\/'\)/);
  const main=read('src/app/main.tsx');
  assert.equal((main.match(/^import '\.\.\/styles\/[^']+\.css';$/gm)||[]).length,38);
});

test('AUDIO shares one initial loading cycle and does not refetch the catalog after a confirmed upload', () => {
  const screen = read('src/features/audio/AudioLibraryScreen.tsx');
  assert.match(screen, /Promise\.allSettled\(\[fetchAudioLibrary\(\), listAudioFolders\(\)\]\)/);
  assert.equal((screen.match(/fetchAudioLibrary\(\)/g) || []).length, 1);
  assert.equal((screen.match(/listAudioFolders\(\)/g) || []).length, 1);
  assert.equal((screen.match(/setLoading\(false\)/g) || []).length, 1);
  assert.doesNotMatch(screen, /foldersLoading|setFoldersLoading/);
  assert.match(screen, /const saved = await uploadMp3File\(file, setProgress, fetch, currentFolderKey\)/);
  assert.match(screen, /setItems\(current => \[saved, \.\.\.current\.filter\(item => item\.key !== saved\.key\)\]/);
  assert.doesNotMatch(screen, /setItems\(await fetchAudioLibrary\(\)\)/);
  assert.doesNotMatch(screen, /La lista se actualizará al volver a entrar/);
  // An initial GET returning late cannot erase a locally confirmed upload or folder.
  assert.match(screen, /current\.forEach\(item => merged\.set\(item\.key, item\)\)/);
  assert.match(screen, /current\.forEach\(folder => merged\.set\(folder\.key, folder\)\)/);
  assert.match(screen, /if \(!active\) return/);
});
