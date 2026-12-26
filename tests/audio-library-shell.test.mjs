import { readAppImplementation } from './helpers/app-source.mjs';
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
  const app=readAppImplementation();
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
  assert.match(screen,/accept="\.mp3,\.m4a,audio\/mpeg,audio\/mp4,audio\/x-m4a,audio\/m4a,audio\/aac"/);
  assert.match(screen,/uploadAudioFile\(file, setProgress, fetch, currentFolderKey\)/);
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
  const app=readAppImplementation();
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
  const app=readAppImplementation();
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
  const app=readAppImplementation();
  assert.match(app,/import\('\.\.\/features\/audio\/AudioLibraryScreen'\)/);
  assert.match(app,/showAudioLibrary && \(/);
  assert.match(app,/showAudioLibrary \|\|/);
  const gallery=read('src/features/gallery/GalleryMediaTile.tsx');
  assert.match(gallery,/item\.mimeType\.startsWith\('video\/'\)/);
  const main=read('src/app/main.tsx');
  assert.equal((main.match(/^import '\.\.\/styles\/[^']+\.css';$/gm)||[]).length,40);
  assert.ok(main.includes("import '../styles/profile/galaxy-profile.css';\nimport '../styles/profile/provider-breakdown.css';"));
});

test('AUDIO shares one initial loading cycle and does not refetch the catalog after a confirmed upload', () => {
  const screen = read('src/features/audio/AudioLibraryScreen.tsx');
  assert.match(screen, /Promise\.allSettled\(\[fetchAudioLibrary\(\), listAudioFolders\(\)\]\)/);
  assert.equal((screen.match(/fetchAudioLibrary\(\)/g) || []).length, 2);
  assert.equal((screen.match(/listAudioFolders\(\)/g) || []).length, 1);
  assert.equal((screen.match(/setLoading\(false\)/g) || []).length, 1);
  assert.doesNotMatch(screen, /foldersLoading|setFoldersLoading/);
  assert.match(screen, /const saved = await uploadAudioFile\(file, setProgress, fetch, currentFolderKey\)/);
  assert.match(screen, /setItems\(current => \[saved, \.\.\.current\.filter\(item => item\.key !== saved\.key\)\]/);
  assert.doesNotMatch(screen, /setItems\(await fetchAudioLibrary\(\)\)/);
  assert.doesNotMatch(screen, /La lista se actualizará al volver a entrar/);
  // An initial GET returning late cannot erase a locally confirmed upload or folder.
  assert.match(screen, /current\.forEach\(item => merged\.set\(item\.key, item\)\)/);
  assert.match(screen, /current\.forEach\(folder => merged\.set\(folder\.key, folder\)\)/);
  assert.match(screen, /if \(!active\) return/);
});

test('final AUDIO CSS ownership audit rejects orphaned selectors or duplicated navigation styles', () => {
  const style = read('src/styles/audio/library.css');
  const screen = read('src/features/audio/AudioLibraryScreen.tsx');
  const folders = read('src/features/audio/AudioFoldersSection.tsx');
  const drag = read('src/features/audio/useAudioFolderDrag.ts');
  const actions = read('src/features/audio/AudioFolderActions.tsx');
  const coverPicker = read('src/features/audio/AudioCoverPicker.tsx');
  const details = read('src/features/audio/AudioDetailsSheet.tsx');
  const trash = read('src/features/audio/AudioTrashSheet.tsx');
  const owners = [screen, folders, drag, actions, coverPicker, details, trash].join('\n');
  const classes = [...new Set(
    [...style.matchAll(/\.([a-zA-Z][\w-]*)/g)]
      .map(match => match[1]).filter(name => name.startsWith('hnAudio')),
  )];
  assert.ok(classes.length >= 30, 'the shipped AUDIO feature has its scoped CSS inventory');
  for (const name of classes) {
    assert.ok(owners.includes(name), 'orphaned AUDIO CSS class: ' + name);
  }
  assert.ok(read('src/components/navigation/CloudBottomDock.tsx').includes('hnAudioDock'));
  const sharedDock = read('src/styles/gallery/unified-library.css');
  assert.match(sharedDock, /\.bottomDock\.hnAudioDock/);
  assert.doesNotMatch(style, /\.bottomDock\.hnAudioDock/);
  assert.equal((screen.match(/<audio\s/g) || []).length, 1, 'one playback element');
  assert.equal((screen.match(/useAudioFolderDrag\(/g) || []).length, 1, 'one drag owner');
  assert.equal((screen.match(/fetchAudioLibrary\(\)/g) || []).length, 2,
    'one initial read and one native-completion-only read');
  assert.doesNotMatch(owners, /\/api\/media\/move|\/api\/google\/upload\/chunk/);
});


test('three-dot AUDIO folder actions share the App history and existing gallery catalog, not a new photo copy', () => {
  const screen=read('src/features/audio/AudioLibraryScreen.tsx');
  const app=readAppImplementation();
  const tile=read('src/features/audio/AudioFoldersSection.tsx');
  const actions=read('src/features/audio/AudioFolderActions.tsx');
  const picker=read('src/features/audio/AudioCoverPicker.tsx');
  const history=read('src/components/navigation/history.ts');
  assert.doesNotMatch(tile,/hnAudioFolderOptions|onActions|onFolderActions/);
  assert.match(tile,/onClick=\{\(\) => onOpen\(folder\.key\)\}/);
  assert.match(screen,/className="hnAudioLibraryFolderOptions"/);
  assert.match(screen,/currentFolder \? \(/);
  assert.match(screen,/onClick=\{\(\) => onFolderActions\(currentFolder\.key\)\}/);
  assert.match(app,/onFolderDeleted=\{\(deletedKeys, parentKey\) =>/);
  assert.match(tile,/coverKey=\{folder\.coverMediaKey\}/);
  assert.match(actions,/CAMBIAR NOMBRE/);
  assert.match(actions,/MOVER A OTRA CARPETA/);
  assert.match(actions,/ELEGIR PORTADA/);
  assert.match(actions,/BORRAR CARPETA/);
  assert.match(actions,/Ningún audio se borra de Google Drive/);
  assert.match(picker,/media\.filter\(item =>/);
  assert.match(picker,/item\.mimeType\.startsWith\('image\/'\)/);
  assert.match(picker,/\/thumbnail\?v=/);
  assert.doesNotMatch(picker,/\/api\/audio\/upload|\/api\/media\/register|\bfetch\(|<input.*type="file"/);
  assert.match(app,/galleryMedia=\{mediaItems\}/);
  assert.match(app,/galleryFolders=\{folders\}/);
  assert.match(app,/onCloseFolderActions=\{\(\) => closeHistoryLayer\('hnAudioFolderActionKey'/);
  assert.match(history,/audioFolderActionKey: state\.hnAudio === true/);
  assert.match(screen,/const saved = await updateAudioFolder\(target\.key, changes\)/);
  assert.match(screen,/await deleteAudioFolder\(target\.key\)/);
  assert.equal((app.match(/addEventListener\(['"]popstate['"]/g)||[]).length,1);
});


test('three dots appear only inside the opened AUDIO folder in a discreet upper-right header', () => {
  const screen=read('src/features/audio/AudioLibraryScreen.tsx');
  const tiles=read('src/features/audio/AudioFoldersSection.tsx');
  const styles=read('src/styles/audio/library.css');
  assert.equal((screen.match(/className="hnAudioLibraryFolderOptions"/g) || []).length,1);
  assert.match(screen,/currentFolder \? \([\s\S]*?hnAudioLibraryFolderOptions/);
  assert.match(screen,/aria-label=\{'Opciones de carpeta ' \+ currentFolder\.name\}/);
  assert.match(screen,/onClick=\{\(\) => onFolderActions\(currentFolder\.key\)\}/);
  assert.match(screen,/onOpen=\{onOpenFolder\} \/>/);
  assert.doesNotMatch(tiles,/hnAudioFolderOptions|onActions|onFolderActions/);
  assert.match(tiles,/data-audio-folder-key=\{folder\.key\}/);
  assert.match(tiles,/onClick=\{\(\) => onOpen\(folder\.key\)\}/);
  assert.match(styles,/\.hnAudioLibraryFolderOptions \{\s*display: grid;/);
  assert.match(styles,/\.hnAudioLibraryFolderOptions \{[\s\S]*?background: transparent;/);
  assert.match(styles,/\.hnAudioLibraryFolderOptions \{[\s\S]*?color: #8999a6;/);
  assert.doesNotMatch(styles,/\.hnAudioFolderOptions\b/);
  assert.doesNotMatch(styles,/\.hnAudioFolderOpen\b/);
});

test('deleting an opened AUDIO folder returns to its actual parent and repairs stale Back entries', () => {
  const screen=read('src/features/audio/AudioLibraryScreen.tsx');
  const app=readAppImplementation();
  assert.match(screen,/onFolderDeleted\(\[\.\.\.descendants\], parentKey\)/);
  assert.match(app,/deletedAudioFolderFallbacksRef = useRef<Map<string, string \| null>>/);
  assert.match(app,/deletedKeys\.forEach\(key => deletedAudioFolderFallbacksRef\.current\.set\(key, parentKey\)\)/);
  assert.match(app,/state\.hnAudio === true && typeof state\.hnAudioFolderKey === 'string'/);
  assert.match(app,/window\.history\.replaceState\(state, '', window\.location\.href\)/);
  assert.equal((app.match(/addEventListener\(['"]popstate['"]/g) || []).length,1);
});


test('APK 1.1.25 enables the React AUDIO MP3/M4A input only after native capability handshake', () => {
  const ui=read('src/features/audio/AudioLibraryScreen.tsx');
  const app=readAppImplementation();
  const activity=read('android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt');
  const bridge=read('android/app/src/main/java/com/havananice/cloud/bridges/NativeUploadBridge.kt');
  assert.match(app,/supportsAudioPicker\?\(\): boolean/);
  assert.match(bridge,/@JavascriptInterface\s+fun supportsAudioPicker\(\): Boolean = true/);
  assert.match(ui,/const nativeAudioPickerReady = !nativeShell \|\|/);
  assert.match(ui,/window\.HavanaNativeUploads\?\.supportsAudioPicker\?\.\(\) === true/);
  assert.match(ui,/if \(!nativeAudioPickerReady\) \{/);
  assert.match(ui,/inputRef\.current\?\.click\(\)/);
  assert.match(ui,/uploadLabel=\{nativeAudioPickerReady \? 'SUBIR AUDIO' : 'SUBIR AUDIO \(ACTUALIZA APP\)'\}/);
  assert.doesNotMatch(ui,/La APK actual no necesita cambiar|SUBIR AUDIO \(CHROME\)/);
  assert.equal((ui.match(/uploadAudioFile\(file, setProgress, fetch, currentFolderKey\)/g)||[]).length,1);
  assert.match(activity,/override fun onShowFileChooser\(/);
  const chooser=read('android/app/src/main/java/com/havananice/cloud/app/NativeAudioChooserPolicy.kt');
  const pickers=read('android/app/src/main/java/com/havananice/cloud/app/NativeDocumentPickers.kt');
  assert.match(activity,/NativeAudioChooserPolicy.accepts\(webView.url, fileChooserParams\)/);
  assert.match(chooser,/fileChooserParams\.mode != WebChromeClient\.FileChooserParams\.MODE_OPEN/);
  assert.match(chooser,/fileChooserParams\.isCaptureEnabled/);
  assert.match(chooser,/!NativeUrlPolicy\.isCloudOrigin\(pageUrl\.orEmpty\(\)\)/);
  assert.match(pickers,/audioPicker\.launch\(arrayOf\("audio\/\*"\)\)/);
  assert.match(pickers,/pendingAudioFileCallback = filePathCallback/);
  assert.match(pickers,/pendingAudioFileCallback\?\.onReceiveValue\(null\)/);
  assert.match(pickers,/callback\.onReceiveValue\(safeUri\?\.let \{ arrayOf\(it\) \}\)/);
  assert.match(pickers,/name\.endsWith\("\.mp3", ignoreCase = true\) \|\| name\.endsWith\("\.m4a", ignoreCase = true\)/);
  assert.match(pickers,/uri\?\.takeIf \{ it\.scheme == "content" \}/);
  // Photo/video native queue and its background Worker have not been touched.
  assert.match(pickers,/picker\.launch\(arrayOf\("image\/\*", "video\/\*"\)\)/);
  assert.match(pickers,/UploadStore\.enqueueBatch\(/);
  assert.match(pickers,/UploadScheduler\.enqueue\(activity\)/);
  assert.doesNotMatch(activity,/\/api\/audio\/upload|\/api\/google\/upload\/chunk/);
});

test('updated APK remains install-compatible and release is still manually gated', () => {
  const gradle=read('android/app/build.gradle');
  const script=read('android/build-media3-apk.sh');
  const workflow=read('.github/workflows/android-apk.yml');
  assert.match(gradle,/applicationId 'com\.havananice\.cloud'/);
  const published = JSON.parse(read('releases/android-batch.json'));
  const variant = published.variant ?? 'debug';
  assert.ok(['debug', 'non-debug'].includes(variant));
  const candidate = JSON.parse(read('releases/android-hardening-candidate.json'));
  const code = variant === 'non-debug'
    ? candidate.versionCode : Number(gradle.match(/^\s*versionCode (\d+)$/m)?.[1]);
  const version = variant === 'non-debug'
    ? candidate.version : gradle.match(/^\s*versionName '(\d+\.\d+\.\d+)'$/m)?.[1];
  if (variant === 'non-debug') {
    assert.equal(candidate.package, 'com.havananice.cloud');
    assert.equal(published.artifact, `HAVANA-CLOUD-v${published.version}-non-debug-candidate`);
    assert.match(gradle, /debuggable false/);
    const releaseWorkflow = read('.github/workflows/android-hardening-candidate.yml');
    assert.match(releaseWorkflow, /HNC_APK_VARIANT=release/);
    assert.match(releaseWorkflow, /application-debuggable/);
    assert.match(releaseWorkflow, /apksigner.*verify/);
    assert.doesNotMatch(releaseWorkflow, /gh release upload/);
  }
  assert.ok(Number.isSafeInteger(code) && code >= published.versionCode);
  assert.ok(version);
  if (code === published.versionCode) assert.equal(version, published.version);
  else assert.notEqual(version, published.version);
  assert.ok(script.includes('VERSION_NAME="$(sed -nE'));
  assert.ok(script.includes('VERSION_CODE="$(sed -nE'));
  assert.ok(script.includes('HAVANA-NICE-CLOUD-Media3-v'+'$'+'{VERSION_NAME}-debug.apk'));
  assert.ok(workflow.includes('cp app/build/outputs/apk/debug/app-debug.apk HAVANA-NICE-CLOUD-latest.apk'));
  assert.ok(workflow.includes('EXPECTED_VERSION: '+'$'+'{{ steps.apk.outputs.version }}'));
  assert.ok(workflow.includes('EXPECTED_CODE: '+'$'+'{{ steps.apk.outputs.code }}'));
  assert.ok(workflow.includes("versionCode='$EXPECTED_CODE' versionName='$EXPECTED_VERSION'"));
  assert.ok(workflow.includes('HAVANA-NICE-CLOUD-v'+'$'+'{{ steps.apk.outputs.version }}-debug'));
  assert.doesNotMatch(workflow,/gh release upload/);
  assert.match(read('.github/workflows/android-direct-release.yml'),/releases\/android-batch\.json/);
});
