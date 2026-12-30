import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(resolve(root, path), 'utf8');
const main = readAppImplementation();
const bootstrap = read('src/app/main.tsx');
const index = read('index.html');

test('first React modularization uses real feature and navigation owners without shadow copies', () => {
  assert.equal(existsSync(resolve(root, 'src/features/gallery/paths.ts')), true);
  assert.equal(existsSync(resolve(root, 'src/components/navigation/history.ts')), true);
  assert.equal(existsSync(resolve(root, 'src/gallery-paths.ts')), false);
  assert.equal(existsSync(resolve(root, 'src/navigation-history.ts')), false);
  assert.match(main, /from '\.\.\/features\/gallery\/paths';/);
  assert.match(main, /from '\.\.\/components\/navigation\/history';/);
  for (const path of ['src/features/gallery/paths.ts', 'src/components/navigation/history.ts']) {
    const body = read(path);
    assert.match(body, /export function /);
    assert.doesNotMatch(body, /\bfetch\(|\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b|new Worker\(/);
    assert.doesNotMatch(body, /^export \* from /m, 'No proxy/barrel replacement for real module');
  }
});

test('Gallery and Media pure helpers have unique owners and no old copies', () => {
  const files = [
    ['src/gallery-catalog-pure.ts', 'src/features/gallery/catalog.ts', "from '../features/gallery/catalog'"],
    ['src/folder-drag-order.ts', 'src/features/gallery/drag-order.ts', "from '../features/gallery/drag-order'"],
    ['src/features/media/utilities.ts', 'src/services/media-utilities.ts', "from '../services/media-utilities'"],
  ];
  for (const [oldFile, currentFile, appImport] of files) {
    assert.equal(existsSync(resolve(root, oldFile)), false, 'Old file must be deleted: ' + oldFile);
    assert.equal(existsSync(resolve(root, currentFile)), true, 'Missing real owner: ' + currentFile);
    assert.ok(main.includes(appImport), 'App must use one owner: ' + currentFile);
    const source = read(currentFile);
    assert.match(source, /export (function|interface) /);
    assert.doesNotMatch(source, /\bfetch\(|\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b|new Worker\(/);
    assert.doesNotMatch(source, /^export \* from /m, 'No compatibility shim');
  }
});

test('one real separated App and bootstrap retain 42 CSS imports, one root and one SW', () => {
  assert.match(index, /src="\/src\/app\/main\.tsx"/);
  assert.equal(existsSync(resolve(root, 'src/main.tsx')), false, 'Original combined entry must be deleted');
  assert.equal(existsSync(resolve(root, 'src/app/main.tsx')), true);
  assert.equal(existsSync(resolve(root, 'src/app/App.tsx')), true);
  assert.match(main, /export default function App\(\)/);
  assert.match(bootstrap, /import App from '\.\/App'/);
  assert.equal((bootstrap.match(/\bcreateRoot\(/g) || []).length, 1, 'Exactly one React root');
  assert.equal((main.match(/\bcreateRoot\(/g) || []).length, 0, 'The feature composition must not bootstrap again');
  assert.equal((bootstrap.match(/navigator\.serviceWorker\.register\(/g) || []).length, 1);
  assert.equal((main.match(/navigator\.serviceWorker\.register\(/g) || []).length, 0);
  assert.equal((bootstrap.match(/^import '\.\.\/styles\/[^']+\.css';$/gm) || []).length, 42, 'Preserve source CSS cascade');
  assert.ok(bootstrap.includes("import '../styles/profile/galaxy-profile.css';\nimport '../styles/profile/provider-breakdown.css';"));
  assert.equal((main.match(/^import .*\.css';$/gm) || []).length, 0, 'No second CSS imports in App');
  assert.equal((main.match(/addEventListener\(['"]popstate['"]/g) || []).length, 1);
  assert.equal((main.match(/removeEventListener\(['"]popstate['"]/g) || []).length, 1);
  assert.equal(((read('src/features/ai/visual-analysis.ts')+read('src/features/ai/visual-fingerprint.ts')).match(/new URL\('\.\/ai-similarity\.worker\.ts', import\.meta\.url\)/g) || []).length, 2);
});

test('one home composition delegates isolated effect/state lifecycles to actual owners', () => {
  const video=read('src/features/viewer/usePauseHiddenViewerVideo.ts');
  const drag=read('src/features/gallery/useDragTouchGuard.ts');
  const install=read('src/features/profile/useInstallHelp.ts');
  assert.match(main,/usePauseHiddenViewerVideo\(viewerVideoRefs\)/);
  assert.match(video,/document\.addEventListener\('visibilitychange', pauseWhenHidden\)/);
  assert.match(video,/document\.removeEventListener\('visibilitychange', pauseWhenHidden\)/);
  assert.doesNotMatch(main,/const pauseWhenHidden =/);
  assert.match(main,/useDragTouchGuard\(folderDragRef, mediaDragRef, folderLongPressStartRef,/);
  assert.match(drag,/passive: false/);
  assert.match(drag,/capture: true/);
  assert.match(drag,/document\.removeEventListener\('touchmove', preventNativeScrollWhileDragging, true\)/);
  assert.doesNotMatch(main,/const preventNativeScrollWhileDragging =/);
  assert.match(main,/const \{ showInstallHelp, setShowInstallHelp \} = useInstallHelp\(\)/);
  assert.match(install,/window\.addEventListener\('beforeinstallprompt', handleBeforeInstall\)/);
  assert.match(install,/window\.removeEventListener\('beforeinstallprompt', handleBeforeInstall\)/);
  assert.match(install,/window\.addEventListener\('appinstalled', handleInstalled\)/);
  assert.match(install,/window\.removeEventListener\('appinstalled', handleInstalled\)/);
  assert.match(install,/setShowInstallHelp\(false\)/);
  assert.doesNotMatch(main,/const \[installPrompt, setInstallPrompt\]/);
  assert.doesNotMatch(main,/const \[isInstalled, setIsInstalled\]/);
  assert.doesNotMatch(main,/window\.addEventListener\('beforeinstallprompt'/);
});

test('backend and native Android remain outside the React-only change', () => {
  assert.ok(existsSync(resolve(root, 'worker/index.ts')));
  assert.ok(existsSync(resolve(root, 'android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt')));
});

test('service owners keep a single diagnostics, counters and resource observer implementation', () => {
  const moved = [
    ['src/cloud-activity.ts', 'src/services/cloud-activity.ts'],
    ['src/cloud-diagnostics.ts', 'src/services/cloud-diagnostics.ts'],
    ['src/gallery-resource-telemetry.ts', 'src/services/gallery-resource-telemetry.ts'],
  ];
  for (const [oldPath, newPath] of moved) {
    assert.equal(existsSync(resolve(root, oldPath)), false, 'Old service implementation left behind: ' + oldPath);
    assert.equal(existsSync(resolve(root, newPath)), true, 'Missing service owner: ' + newPath);
    assert.doesNotMatch(read(newPath), /^export \* from /m, 'No proxy/compatibility shim');
  }
  assert.ok(main.includes("from '../services/cloud-activity'"));
  assert.ok(main.includes("from '../services/cloud-diagnostics'"));
  assert.ok(main.includes("from '../services/gallery-resource-telemetry'"));
  assert.equal((main.match(/\bobserveGalleryMediaResources\(/g) || []).length, 1, 'Only one resource observer instance');
  assert.equal((main.match(/\binstallCloudDiagnostics\(/g) || []).length, 1, 'Only one diagnostics installation');
});

test('one real AI feature owns semantic search, inference workers and pure review helpers', () => {
  const relocations = [
    ['src/SemanticSearch.tsx', 'src/features/ai/SemanticSearch.tsx'],
    ['src/semantic-search.worker.ts', 'src/features/ai/semantic-search.worker.ts'],
    ['src/ai-similarity.worker.ts', 'src/features/ai/ai-similarity.worker.ts'],
    ['src/ai-review-pure.ts', 'src/features/ai/review-pure.ts'],
    ['src/ai-fingerprint-cache.ts', 'src/features/ai/fingerprint-cache.ts'],
    ['src/native-video-cache-recovery.ts', 'src/features/media/native-video-cache-recovery.ts'],
    ['src/video-web-probe.ts', 'src/features/media/video-web-probe.ts'],
    ['src/offline.ts', 'src/features/offline/engine.ts'],
  ];
  for (const [oldPath, newPath] of relocations) {
    assert.equal(existsSync(resolve(root, oldPath)), false, 'Old duplicate must be gone: ' + oldPath);
    assert.equal(existsSync(resolve(root, newPath)), true, 'Missing canonical owner: ' + newPath);
    assert.doesNotMatch(read(newPath), /^export \* from /m, 'No wrapper allowed');
  }
  const semantic = read('src/features/ai/SemanticSearch.tsx');
  assert.match(main, /lazy\(\(\)=>import\('\.\.\/features\/ai\/AiFeatureEntry'\)\)/);
  assert.ok(main.includes("from '../features/ai/semantic-search-session'"));
  assert.ok(read('src/features/ai/AiFeatureEntry.tsx').includes("from './SemanticSearch'"));
  assert.ok(semantic.includes("from './semantic-search-session'"));
  assert.doesNotMatch(main, /from ['"]\.\.\/features\/ai\/SemanticSearch['"]/);
  assert.ok(semantic.includes("new URL('./semantic-search.worker.ts', import.meta.url)"));
  assert.doesNotMatch(semantic,/from '\.\.\/offline\/engine'/);
  assert.match(semantic,/canAutoSyncOnWifi: \(\) => boolean/);
  assert.match(main,/canAutoSyncOnWifi=\{canAutoSyncOnWifi\}/);
  assert.ok(semantic.includes("import '../../styles/ai/semantic-search.css'"));
  assert.equal(((read('src/features/ai/visual-analysis.ts')+read('src/features/ai/visual-fingerprint.ts')).match(/new URL\('\.\/ai-similarity\.worker\.ts', import\.meta\.url\)/g) || []).length, 2);
  assert.ok(read('src/features/ai/semantic-search.worker.ts').includes("const DB_NAME = 'hn_semantic_visual_search_v1'"));
  assert.ok(read('src/features/media/native-video-cache-recovery.ts').includes("NATIVE_VIDEO_OFFLINE_OPEN_STORAGE = 'hn-native-video-offline-open-v1'"));
});

test('real gallery thumbnail and viewer components retain isolated local-cache lifecycles', () => {
  const thumbnail=read('src/features/gallery/GalleryThumbnail.tsx');
  const viewer=read('src/features/viewer/ViewerPhotoSurface.tsx');
  const types=read('src/services/media-types.ts');
  assert.match(thumbnail,/export default function GalleryThumbnail\(/);
  assert.match(viewer,/export default function ViewerPhotoSurface\(/);
  assert.equal((read('src/hooks/useLocalPhotoReadAccess.ts').match(/useMemo\(/g)||[]).length,1);
  assert.match(read('src/hooks/useLocalPhotoReadAccess.ts'),/sessionConfirmed: true/);
  assert.match(types,/export interface MediaRecord/);
  assert.match(types,/export type LocalThumbnailPermission/);
  assert.doesNotMatch(main,/function (?:GalleryThumbnail|ViewerPhotoSurface)\(/);
  assert.doesNotMatch(main,/interface MediaRecord\s*\{/);
  assert.equal((main.match(/^import GalleryThumbnail(?:, \{ GalleryFileSession \})? from /gm)||[]).length,1, 'Composition imports the canonical thumbnail once');
  assert.equal((read('src/features/gallery/GalleryDragGhosts.tsx').match(/<GalleryThumbnail\b/g)||[]).length,1);
  assert.equal((main.match(/^import ViewerMediaCarousel from /gm)||[]).length,1);
  assert.equal((main.match(/<GalleryThumbnail\b/g)||[]).length,0,'No duplicate thumbnail surface in App');
  assert.equal((read('src/features/trash/TrashMediaList.tsx').match(/<Thumbnail\b/g)||[]).length,1, 'Trash delegates the single gallery thumbnail implementation');
  assert.match(main,/Thumbnail=\{GalleryThumbnail\}/);
  assert.equal((read('src/features/gallery/GalleryAlbumTile.tsx').match(/<GalleryThumbnail\b/g)||[]).length,1,'Album tile owns its cover thumbnail');
  assert.equal((read('src/features/viewer/ViewerMediaCarousel.tsx').match(/<ViewerPhotoSurface\b/g)||[]).length,1);
  for(const key of ["readLocalPhoto('thumbnail')","URL.revokeObjectURL(objectUrl)",
    "if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current)"])assert.ok(thumbnail.includes(key),key);
  for(const key of ["readLocalPhoto('preview')","readLocalPhoto('thumbnail')",
    "URL.revokeObjectURL(previewObjectUrl)","URL.revokeObjectURL(thumbnailObjectUrl)"])assert.ok(viewer.includes(key),key);
  const gestures=read('src/features/viewer/usePhotoGestures.ts');
  assert.equal((viewer.match(/usePhotoGestures\(\{/g)||[]).length,1);
  for(const key of ["scale >= 2.25 && !originalRequestedRef.current","surface.removeEventListener('touchmove', onMove)",
    "window.cancelAnimationFrame(frameRef.current)"]) {
    assert.ok(gestures.includes(key),key);
    assert.ok(!viewer.includes(key),'Gesture ownership must not be duplicated: '+key);
  }
});

test('gallery search and Samsung One UI view controls have a single presentational owner', () => {
  const toolbar = read('src/features/gallery/GalleryToolbar.tsx');
  const search = read('src/features/gallery/GallerySearchBar.tsx');
  const menu = read('src/features/gallery/GalleryViewMenu.tsx');
  assert.equal((main.match(/^import GalleryToolbar from /gm) || []).length, 1);
  assert.equal((main.match(/<GalleryToolbar\b/g) || []).length, 1);
  assert.equal((toolbar.match(/<GallerySearchBar\b/g) || []).length, 1);
  assert.equal((toolbar.match(/<GalleryViewMenu\b/g) || []).length, 1);
  assert.doesNotMatch(main, /className="gallerySearchBar"/);
  assert.doesNotMatch(main, /className="galleryViewMenu"/);
  assert.match(search, /autoFocus/);
  assert.match(search, /aria-label="Buscar álbum o archivo"/);
  assert.match(menu, /contextMenuDismissLayer/);
  for (const label of ['Lista', 'Grande', 'Mediana', 'Pequeña']) assert.ok(menu.includes(label));
  assert.doesNotMatch(search + menu, /history\.|popstate|fetch\(|localStorage|sessionStorage/);
});

test('album tile component has the sole gallery album card markup and event wiring', () => {
  const tile=read('src/features/gallery/GalleryAlbumTile.tsx');
  const types=read('src/services/folder-types.ts');
  assert.equal(existsSync(resolve(root,'src/features/gallery/types.ts')),false);
  assert.match(read('src/features/viewer/ViewerDetailsSheet.tsx'),/from '\.\.\/\.\.\/services\/folder-types'/);
  assert.match(read('src/features/duplicates/DuplicatesScreen.tsx'),/from '\.\.\/\.\.\/services\/folder-types'/);
  assert.match(types,/export interface FolderRecord/);
  assert.doesNotMatch(main,/interface FolderRecord\s*\{/);
  assert.equal((read('src/features/gallery/GalleryAlbumList.tsx').match(/<GalleryAlbumTile\b/g)||[]).length,1);
  assert.equal((main.match(/samsungAlbumTile/g)||[]).length,0, 'No old album cards left in main');
  assert.match(tile,/data-folder-key=\{folder\.key\}/);
  assert.match(tile,/onPointerDown=\{onPointerDown\}/);
  assert.match(tile,/onPointerUp=\{onPointerUp\}/);
  assert.match(tile,/onContextMenu=/);
  assert.match(tile,/onClick=\{onOpen\}/);
  assert.match(tile,/authenticatedCatalog\?\.get\(preview\.key\)/);
  assert.match(tile,/folderDraggingSource/);
  assert.match(tile,/folderGroupTarget/);
  assert.match(tile,/mediaDropFolderTarget/);
  assert.doesNotMatch(tile,/\bfetch\(|\blocalStorage\b|\bhistory\.|addEventListener\(/);
});

test('real gallery media card owns image/video layout while App keeps native player logic', () => {
  const tile=read('src/features/gallery/GalleryMediaTile.tsx');
  const collection=read('src/features/gallery/GalleryCollection.tsx');
  assert.equal((main.match(/<GalleryCollection\b/g)||[]).length,1);
  assert.equal((collection.match(/<GalleryMediaTile\b/g)||[]).length,1);
  assert.doesNotMatch(main,/className=\{\`contentTile mediaTile \$\{selectedMediaKeys/);
  assert.equal((tile.match(/<GalleryThumbnail\b/g)||[]).length,1);
  assert.match(tile,/data-media-key=\{item\.key\}/);
  assert.match(tile,/mediaDraggingSource/);
  assert.match(tile,/mediaDropMediaTarget/);
  assert.match(tile,/gallerySelectionMark/);
  assert.match(tile,/onContextSelect\(\)/);
  assert.match(tile,/onClick=\{onOpen\}/);
  assert.match(main,/viewerNeedsPositionRef\.current = true/);
  assert.match(main,/window\.HavanaNativeMedia\.openVideos\(/);
  assert.doesNotMatch(tile,/\bfetch\(|\blocalStorage\b|\bhistory\.|window\.HavanaNativeMedia/);
});

test('gallery album list and grid have one actual DOM owner with no duplicate scroll root', () => {
  const albums=read('src/features/gallery/GalleryAlbumList.tsx');
  const grid=read('src/features/gallery/GalleryGrid.tsx');
  const collection=read('src/features/gallery/GalleryCollection.tsx');
  assert.equal((collection.match(/<GalleryAlbumList\b/g)||[]).length,1);
  assert.equal((collection.match(/<GalleryGrid\b/g)||[]).length,1);
  assert.equal((albums.match(/<GalleryAlbumTile\b/g)||[]).length,1);
  assert.equal((grid.match(/<section\b/g)||[]).length,1);
  assert.doesNotMatch(main,/ref=\{galleryGridRef\}/);
  assert.match(grid,/ref=\{gridRef\}/);
  assert.match(grid,/insideAlbumCollection/);
  assert.match(grid,/albumsCollection/);
  assert.match(grid,/onTouchMove=\{onTouchMove\}/);
  assert.match(grid,/hasSearch \? 'Sin resultados'/);
  assert.match(albums,/covers\.directCovers\.get\(folder\.key\)/);
  assert.match(albums,/covers\.descendantCovers\.get\(folder\.key\)/);
  assert.doesNotMatch(albums+grid,/\bfetch\(|addEventListener\(|serviceWorker\.register\(/);
});

test('the media move and folder action sheets have unique JSX owners without duplicate selection or history', () => {
  const move=read('src/features/gallery/MoveMediaSheet.tsx');
  const folder=read('src/features/gallery/FolderActionSheet.tsx');
  assert.equal((main.match(/<MoveMediaSheet\b/g) || []).length,1);
  assert.equal((main.match(/<FolderActionSheet\b/g) || []).length,1);
  assert.doesNotMatch(main,/className="moveSheetBackdrop"/);
  assert.doesNotMatch(main,/className="folderActionBackdrop"/);
  assert.match(move,/className="moveSheetBackdrop"/);
  assert.match(move,/className="moveSheet"/);
  const picker=read('src/components/common/MoveDestinationPicker.tsx');
  for(const name of ['MoveMediaSheet','FolderActionSheet']) {
    assert.ok(main.includes("const "+name+" = lazy(() => import('../features/gallery/"+name+"'));"));
    assert.ok(main.includes('<Suspense fallback={null}><'+name));
  }
  assert.match(picker,/className="moveTargets moveDestinationList"/);
  assert.match(move,/selectedCount/);
  assert.match(move,/onConfirm=\{onMove\}/);
  assert.match(folder,/className="folderActionBackdrop"/);
  for(const mode of ['details','rename','move','delete']) assert.ok(folder.includes("folderActionMode === '"+mode+"'"));
  assert.match(folder,/blocked=\{blockedTargets\}/);
  assert.match(folder,/renameFolderAction\(\)/);
  assert.match(folder,/onConfirm=\{moveFolderAction\}/);
  assert.match(folder,/deleteFolderAction\(\)/);
  assert.match(folder,/autoFocus/);
  assert.doesNotMatch(move+folder,/\bfetch\(|history\.|addEventListener\(|serviceWorker\.register\(/);
  assert.match(main,/getFolderDescendantKeys\(folderAction\.key, folders\)/);
  assert.match(read('src/features/gallery/catalog.ts'),/export function getFolderDescendantKeys/);
  assert.match(main,/selectedMediaKeys\.length > 0/);
});

test('canonical gallery plus, creation and selection delete dialogs own all former JSX', () => {
  const plus=read('src/components/common/CloudPlusMenu.tsx');
  const create=read('src/components/common/CloudCreateFolderSheet.tsx');
  assert.match(read('src/features/gallery/GalleryPlusMenu.tsx'),/export \{ default \} from '\.\.\/\.\.\/components\/common\/CloudPlusMenu'/);
  assert.match(read('src/features/gallery/CreateFolderSheet.tsx'),/export \{ default \} from '\.\.\/\.\.\/components\/common\/CloudCreateFolderSheet'/);
  const deletion=read('src/features/gallery/DeleteMediaSheet.tsx');
  for(const name of ['GalleryPlusMenu','CreateFolderSheet','DeleteMediaSheet']) {
    assert.equal((main.match(new RegExp('<'+name+'\\b','g')) || []).length,1,name);
  }
  for(const old of ['fabMenuDismissLayer','createFolderBackdrop','deleteMediaBackdrop']) {
    assert.doesNotMatch(main,new RegExp('className="'+old+'"'));
  }
  assert.match(plus,/CREAR CARPETA/);
  assert.match(plus,/SUBIR FOTO \/ VIDEO/);
  assert.match(create,/onSubmit=\{onSubmit\}/);
  assert.match(create,/event\.target !== event\.currentTarget/);
  assert.match(create,/autoFocus/);
  assert.match(deletion,/selectedCount === 1/);
  assert.match(deletion,/className="danger"/);
  assert.match(deletion,/disabled=\{deletingMedia\}/);
  assert.match(main,/window\.HavanaNativeUploads\.pickFiles\(/);
  assert.match(main,/onConfirm=\{confirmDeleteMedia\}/);
  assert.match(main,/onSubmit=\{createFolder\}/);
  assert.doesNotMatch(plus+create+deletion,/\bfetch\(|history\.|localStorage|addEventListener\(/);
});

test('canonical bottom dock and actually reused status component retain original DOM', () => {
  const dock=read('src/components/navigation/CloudBottomDock.tsx');
  const status=read('src/components/common/CloudStatus.tsx');
  assert.equal((main.match(/<CloudBottomDock\b/g)||[]).length,1);
  const nativeBanner = read('src/features/media/NativeUploadBanner.tsx');
  const offlineBanner = read('src/features/offline/OfflineConnectionBanner.tsx');
  assert.equal((main.match(/<CloudStatus\b/g)||[]).length,3);
  assert.equal(((main + nativeBanner + offlineBanner).match(/<CloudStatus\b/g)||[]).length,8, 'Eight status branches including separate connected catalog recovery');
  assert.equal((main.match(/<nav className="bottomDock"/g)||[]).length,0);
  assert.equal((dock.match(/<nav className="bottomDock hnAudioDock"/g)||[]).length,1);
  assert.ok(dock.includes('onClick={onAudio}'), 'The sole navigation owner now includes AUDIO');
  for(const x of ['dockItem','dockAdd','dockAi','onClick={onProfile}','onClick={onPlus}','onClick={onAi}']) assert.ok(dock.includes(x),x);
  assert.match(status,/className=\{\`status \$\{variant\}\`\}/);
  assert.match(main,/closeHistoryLayer\('hnProfile'/);
  assert.match(main,/closeHistoryLayer\('hnPlus'/);
  assert.match(main,/closeHistoryLayer\('hnAi'/);
  assert.doesNotMatch(dock+status,/window\.history|fetch\(|addEventListener\(|setTimeout\(/);
});

test('viewer chrome, fullscreen shell and details overlay keep one owner and history', () => {
  const chrome=read('src/features/viewer/ViewerControls.tsx');
  const frame=read('src/features/viewer/ViewerScreenFrame.tsx');
  const details=read('src/features/viewer/ViewerDetailsSheet.tsx');
  for(const name of ['ViewerTopBar','ViewerScreenFrame','ViewerDetailsSheet','ViewerPlaybackActions'])assert.equal((main.match(new RegExp('<'+name+'\\b','g'))||[]).length,1);
  const playback=read('src/features/viewer/ViewerPlaybackActions.tsx');
  assert.equal((playback.match(/<ViewerTimeline\b/g)||[]).length,1);
  assert.equal((playback.match(/<ViewerBottomActions\b/g)||[]).length,1);
  for(const className of ['viewerTopBar viewerChrome','viewerTimeline viewerChrome','viewerBottomBar viewerChrome'])assert.ok(chrome.includes(className));
  assert.match(chrome,/onSeek\(Number\(event\.target\.value\)\)/);
  assert.match(frame,/className="mediaViewerScreen" role="dialog" aria-modal="true"/);
  assert.match(details,/className="backdrop mediaDetailsBackdrop"/);
  assert.match(details,/mediaDetailsList/);
  assert.match(main,/window\.history\.back\(\)/);
  assert.match(main,/viewerVideoRefs\.current\[viewerMedia\.key\]/);
  assert.doesNotMatch(chrome+details+frame,/history\.|addEventListener\(|\bfetch\(/);
});

test('duplicates screen and DTO contracts have one real owner without changing which copies are kept', () => {
  const screen=read('src/features/duplicates/DuplicatesScreen.tsx');
  const types=read('src/services/duplicate-types.ts');
  assert.equal(existsSync(resolve(root,'src/features/duplicates/types.ts')),false);
  assert.match(screen,/from '\.\.\/\.\.\/services\/duplicate-types'/);
  assert.match(read('src/features/profile/ProfileAdminPanel.tsx'),/from '\.\.\/\.\.\/services\/duplicate-types'/);
  assert.equal((main.match(/<DuplicatesScreen\b/g)||[]).length,1);
  assert.equal((screen.match(/className="duplicateCenter"/g)||[]).length,1);
  assert.match(screen,/duplicateKeepKeys\[group\.id\]/);
  assert.match(screen,/onChooseKeep\(group\.id, item\.key\)/);
  assert.match(screen,/onMoveCopiesToTrash\(group\)/);
  assert.match(screen,/duplicateCleaningGroupId === group\.id/);
  assert.match(screen,/Nada se elimina definitivamente/);
  assert.match(types,/export interface DuplicateGroupItem/);
  assert.match(types,/export interface DuplicateScanResponse/);
  assert.doesNotMatch(main,/interface DuplicateGroup/);
  assert.match(main,/onMoveCopiesToTrash=\{trashExactDuplicateCopies\}/);
  assert.doesNotMatch(screen,/\bfetch\(|window\.history|localStorage|addEventListener\(/);
});

test('trash gallery list, media viewer and irreversible confirmation have canonical owners', () => {
  const list=read('src/features/trash/TrashMediaList.tsx');
  const screen=read('src/features/trash/TrashGalleryScreen.tsx');
  const viewer=read('src/features/trash/TrashViewer.tsx');
  const confirm=read('src/features/trash/TrashPermanentSheet.tsx');
  assert.equal((main.match(/<TrashGalleryScreen\b/g)||[]).length,1);
  assert.equal((screen.match(/<TrashMediaList\b/g)||[]).length,1);
  for(const name of ['TrashViewer','TrashPermanentSheet']) assert.equal((main.match(new RegExp('<'+name+'\\b','g'))||[]).length,1);
  assert.match(list,/trashCollection/);
  assert.match(list,/onPointerDown\(item\.key, event\)/);
  assert.match(list,/onOpenOrSelect\(item\.key\)/);
  assert.match(list,/authenticatedCatalog\?\.get\(item\.key\)/);
  assert.doesNotMatch(list,/from '\.\.\/gallery\/GalleryThumbnail'/);
  assert.match(screen,/Thumbnail=\{Thumbnail\}/);
  assert.match(viewer,/className="trashViewerMedia"/);
  assert.match(viewer,/const source = \x60\/api\/media\/\$\{encodeURIComponent\(item\.key\)\}\/content\$\{isDrime\?'\?trash=1':''\}\x60/);
  assert.equal((viewer.match(/src=\{source\}/g)||[]).length,2);
  assert.match(viewer,/item\.storageProvider==='drime'\|\|item\.accountId\.startsWith\('drime:'\)/);
  assert.match(confirm,/Se borrarán de su almacenamiento original y ya no podrán restaurarse/);
  assert.match(confirm,/reclaimableBytes/);
  assert.match(main,/restoreTrashItems\(\[trashViewerItem\.key\]\)/);
  assert.match(main,/permanentlyDeleteTrashItems\(trashDeleteKeys\)/);
  assert.doesNotMatch(list+screen+viewer+confirm,/\bfetch\(|window\.history|localStorage|addEventListener\(/);
});

test('both drag RAF paths and visual ghosts have one owner in features/gallery', () => {
  const runtime=read('src/features/gallery/drag-runtime.ts');
  const ghosts=read('src/features/gallery/GalleryDragGhosts.tsx');
  const overlays=read('src/features/gallery/GalleryDragOverlays.tsx');
  for(const name of ['renderFolderDragFrame','renderMediaDragFrame']) {
    assert.match(runtime,new RegExp('export function '+name+'\\('));
    assert.match(main,new RegExp(name+'\\(\\{'));
  }
  assert.match(runtime,/document\.elementFromPoint\(point\.x, point\.y\)/);
  assert.match(main,/isFolderCenter\(cover, point\.x, point\.y\)/);
  assert.match(main,/performance\.now\(\) - drag\.groupCandidate\.since >= 450/);
  assert.match(runtime,/ghost\.style\.transform/);
  assert.match(runtime,/ghost\.style\.setProperty\('--hn-media-drag-x'/);
  assert.match(main,/nextFolderDragOrder\(order, drag\.key, targetKey, point\.x, point\.y, rect\)/);
  assert.match(ghosts,/ref=\{cloneCover\}/);
  assert.equal((main.match(/<GalleryDragOverlays\b/g)||[]).length,1);
  assert.equal((overlays.match(/<FolderDragGhost\b/g)||[]).length,1);
  assert.equal((overlays.match(/<MediaDragGhost\b/g)||[]).length,1);
  assert.doesNotMatch(runtime+ghosts+overlays,/\bfetch\(|localStorage|addEventListener\(|setInterval\(/);
});

test('viewer hook owns all viewer state/ref lifecycles without a second history listener', () => {
  const state=read('src/features/viewer/useViewerState.ts');
  assert.match(main,/} = useViewerState\(\);/);
  assert.equal((main.match(/useViewerState\(\)/g)||[]).length,1);
  for(const key of ['selectedMedia','viewerIndex','viewerWindowAnchor','viewerPlaying','viewerTime','viewerDuration','viewerControlsVisible','viewerPhotoZoom']) {
    assert.match(state, new RegExp('const \\['+key+', set'));
    assert.doesNotMatch(main,new RegExp('const \\['+key+', set'));
  }
  for(const ref of ['viewerCarouselRef','viewerVideoRefs','viewerNeedsPositionRef','viewerScrollTimerRef','viewerSettledIndexRef']) {
    assert.ok(state.includes('const '+ref+' = useRef'),ref);
    assert.ok(main.includes(ref),ref);
  }
  assert.doesNotMatch(state,/\bfetch\(|window\.history|addEventListener\(|setTimeout\(|setInterval\(/);
  assert.equal((main.match(/addEventListener\(['"]popstate['"]/g)||[]).length,1);
});

test('profile frame and storage/logout cards have one JSX owner and preserve session cleanup', () => {
  const overview=read('src/app/ProfileOverview.tsx');
  const frame=read('src/features/profile/ProfileScreenFrame.tsx');
  const header=read('src/features/profile/ProfileHeader.tsx');
  const storage=read('src/features/profile/ProfileStorageCard.tsx');
  const logout=read('src/features/profile/ProfileLogoutCard.tsx');
  assert.equal((main.match(/<ProfileOverview\b/g)||[]).length,1);
  assert.equal((main.match(/<ProfileScreenFrame\b/g)||[]).length,1);
  for(const name of ['ProfileHeader','ProfileStorageCard','ProfileLogoutCard']) {
    assert.equal((overview.match(new RegExp('<'+name+'\\b','g'))||[]).length,1);
  }
  assert.match(frame,/className="profileScreen galaxyProfileScreen"/);
  assert.match(header,/className="galaxyProfileHeader"/);
  assert.match(storage,/galaxyStorageSummary/);
  assert.match(storage,/formatStorage\(connectedBytes\)/);
  assert.match(logout,/className="galaxySettingsRow logout"/);
  assert.match(main,/closeHistoryLayer\('hnProfile'/);
  assert.match(main,/onLogout=\{\(\) => void logout\(\)\}/);
  assert.doesNotMatch(frame+header+storage+logout,/\bfetch\(|window\.history|localStorage|addEventListener\(/);
});

test('offline profile settings have one visual owner with unchanged sync/abort/catalog callbacks', () => {
  const source=read('src/features/offline/OfflineProfileSection.tsx');
  assert.equal((read('src/app/ProfileOverview.tsx').match(/<OfflineProfileSection\b/g)||[]).length,1);
  assert.equal((source.match(/className="galaxyProfileSection hnOfflineSection"/g)||[]).length,1);
  assert.match(source,/offlinePrefs\.maxBytes/);
  assert.match(source,/offlinePrefs\.autoWifi/);
  assert.match(source,/onChangeMaxBytes\(Number\(event\.currentTarget\.value\)\)/);
  assert.match(source,/onChangeAutoWifi\(event\.currentTarget\.checked\)/);
  // The compact UI has separate, explicit activation and destructive actions.
  assert.match(source,/disabled=\{!offlinePrefs\} onClick=\{\(\) => onToggleEnabled\(true\)\}>ACTIVAR BIBLIOTECA OFFLINE/);
  const maintenance=source.slice(source.indexOf('<details className="hnOfflineTools">'),source.indexOf('</details>'));
  assert.match(maintenance,/disabled=\{Boolean\(offlineSyncDetail\)\} onClick=\{\(\) => onToggleEnabled\(false\)\}>DESACTIVAR Y BORRAR COPIAS/);
  assert.equal((source.match(/onToggleEnabled\((?:true|false)\)/g)||[]).length,2);
  assert.match(main,/window\.confirm\('¿Desactivar la biblioteca offline y borrar sus copias locales\?/);
  assert.match(source,/onClearCopies/);
  assert.doesNotMatch(source, /hnOfflineDisclaimer|Solo se guardan copias optimizadas/);
  assert.match(source,/onPause/);
  assert.match(main,/clearPhotoCopiesIncludingNative\(clearOfflinePhotoCopies, true\)/);
  assert.match(main,/await clearPhotoCopiesIncludingNative\(clearAllOfflineData\)/);
  const cleanup=read('src/features/offline/thumbnails.ts');
  assert.match(cleanup,/Promise\.allSettled\(\[clearWeb\(\), import\('\.\/native-photo-port'\)\.then\(port => port\.clearNativePhotoCopies\(release\)\)\]\)/);
  assert.match(main,/changeOfflineSettings\(\{maxBytes\}\)/);
  assert.match(main,/offlineAbortRef\.current\?\.abort\(\)/);
  assert.doesNotMatch(source,/\bfetch\(|window\.history|localStorage|indexedDB\.|addEventListener\(/);
});

test('Google Drive accounts and OAuth setup own one UI without duplicating session or redirect logic', () => {
  const section=read('src/features/drive/DriveAccountsSection.tsx');
  const types=read('src/services/drive-types.ts');
  assert.equal(existsSync(resolve(root,'src/features/drive/types.ts')),false);
  assert.match(read('src/features/profile/ProfileAdminPanel.tsx'),/from '\.\.\/\.\.\/services\/drive-types'/);
  assert.match(read('src/features/drive/DriveSyncRow.tsx'),/from '\.\.\/\.\.\/services\/drive-types'/);
  assert.equal((read('src/app/ProfileOverview.tsx').match(/<DriveAccountsSection\b/g)||[]).length,1);
  assert.match(types,/export interface GoogleAccount/);
  assert.doesNotMatch(main,/interface GoogleAccount\s*\{/);
  for(const item of ['galaxyAccountsCard','galaxyAccountRenewAccess','hn-drive-setup','hnDriveSetupSuccess','hnDriveSetupError']) assert.ok(section.includes(item),item);
  assert.match(section, /<details className="galaxyAccountsAccordion" open=\{showAddDriveSetup\}>/);
  assert.match(section, /<summary className="galaxyRenewSummary">/);
  assert.match(section, /<div className="galaxyAccountsCard">/);
  assert.match(section,/onAuthorize\(account\)/);
  assert.match(section,/onStartOAuth/);
  assert.doesNotMatch(section,/onConsoleLinkChange|onOpenConsole|hn-drive-console-url|hnDriveSetupUrl/);
  assert.match(section,/Vincular Google Drive/);
  const setupOwner=read('src/features/drive/useDriveSetupState.ts');
  assert.match(setupOwner,/window\.location\.href = '\/api\/oauth\/google\/start'/);
  assert.match(setupOwner,/window\.sessionStorage\.setItem\('hn_drive_link_in_progress', '1'\)/);
  assert.doesNotMatch(setupOwner,/driveConsoleLink|hn_drive_console_link|openDriveConsole|changeDriveConsoleLink|console\.cloud\.google\.com/);
  assert.match(main,/onStartOAuth: startDriveOAuth/);
  assert.doesNotMatch(main,/onConsoleLinkChange|changeDriveConsoleLink|openDriveConsole|driveConsoleLink/);
  assert.doesNotMatch(main,/window\.location\.href = '\/api\/oauth\/google\/start'/);
  assert.doesNotMatch(section,/\bfetch\(|window\.location|window\.history|localStorage|sessionStorage|addEventListener\(/);
});

test('profile administration cards and Drive sync entry each have one real owner', () => {
  const admin=read('src/features/profile/ProfileAdminPanel.tsx');
  const sync=read('src/features/drive/DriveSyncRow.tsx');
  const overview=read('src/app/ProfileOverview.tsx');
  assert.equal((overview.match(/<ProfileAdminPanel\b/g)||[]).length,1);
  assert.equal((admin.match(/<DriveSyncRow\b/g)||[]).length,0);
  assert.equal((overview.match(/<DriveSyncRow\b/g)||[]).length,1);
  assert.match(admin,/\{driveSyncEntry\}/);
  assert.match(admin,/className="galaxySettingsCard"/);
  assert.match(admin,/onClick=\{onDuplicates\}/);
  assert.match(admin,/onClick=\{onTrash\}/);
  assert.match(main,/onSync: \(\) => void syncGoogleDrives\(\)/);
  assert.match(sync,/className="galaxySettingsRow galaxySyncRow"/);
  assert.match(sync,/googleAccounts\.some\(\(account\) => !account\.fullDriveAccess\)/);
  assert.match(overview,/driveSyncEntry=\{<DriveSyncRow/);
  assert.match(main,/setShowTrash\(false\)/);
  assert.match(main,/setShowDuplicates\(true\)/);
  assert.doesNotMatch(admin+sync,/\bfetch\(|window\.history|window\.location|localStorage|addEventListener\(/);
});

test('canonical HTTP mutation transport owns each distinct album, media and trash JSON POST', () => {
  const service=read('src/services/mutation-client.ts');
  const trashTransport=read('src/features/trash/runTrashMutations.ts');
  const folderActions=read('src/features/gallery/folder-actions.ts');
  const mediaMove=read('src/features/media/requestMediaMove.ts');
  const albumAndMedia=main+folderActions+mediaMove;
  assert.equal((main.match(/\bpostCloudMutation\(/g) || []).length,2);
  assert.equal((folderActions.match(/\bpostCloudMutation\(/g) || []).length,1);
  assert.equal((albumAndMedia.match(/\bpostCloudMutation\(/g) || []).length,4);
  assert.equal((trashTransport.match(/\bpostCloudMutation\(/g) || []).length,1);
  assert.equal(((albumAndMedia+trashTransport).match(/\bpostCloudMutation\(/g) || []).length,5);
  for(const [route,count] of Object.entries({
    '/api/media/move':1,
    '/api/media/group':1,
    '/api/folders/update':1,
    '/api/folders/group':0,
    '/api/folders/reorder':1,
    '/api/trash/restore':1,
    '/api/trash/delete':1,
  })) {
    const callSite = route.startsWith('/api/trash/') ? "runTrashBatches(uniqueKeys, '"+route+"'" : "postCloudMutation('"+route+"'";
    assert.equal(((albumAndMedia+trashTransport).split(callSite).length-1),count,route);
    assert.ok(service.includes("'"+route+"'"),route);
    assert.equal(((albumAndMedia+trashTransport).split("fetch('"+route+"'").length-1),0,route+' has no old parallel transport');
  }
  assert.match(service,/return fetch\(endpoint, \{/);
  assert.match(service,/method: 'POST'/);
  assert.match(service,/credentials: 'same-origin'/);
  assert.match(service,/headers: \{ 'content-type': 'application\/json' \}/);
  assert.match(service,/body: JSON\.stringify\(payload\)/);
  assert.match(main,/const data = await response\.json\(\)\.catch\(\(\) => \(\{\}\)\)/);
  assert.match(mediaMove,/if \(!response\.ok \|\| !data\.items\)/);
  assert.match(albumAndMedia,/if \(!response\.ok \|\| !data\.folder\)/);
  assert.match(folderActions,/if \(!response\.ok \|\| !data\.folder\)/);
  assert.doesNotMatch(service,/\bwindow\b|localStorage|sessionStorage|addEventListener\(|setInterval\(/);
});

test('single offline IndexedDB and Cache Storage engine owns old database without reset', () => {
  const engine=read('src/features/offline/engine.ts');
  assert.equal(existsSync(resolve(root,'src/offline.ts')),false);
  assert.match(engine,/export const DATABASE = 'hn-cloud-private-offline-v1'/);
  assert.match(engine,/export const CACHE = 'hn-cloud-private-photos-v1'/);
  assert.match(engine,/const DB_VERSION = 1;/);
  assert.match(engine,/export async function loadOfflineCatalog/);
  assert.match(engine,/export async function runOfflinePhotoSync/);
  assert.match(engine,/export async function clearOfflinePhotoCopies/);
  assert.match(engine,/export async function removeConfirmedDeletedOfflineCopies/);
  assert.match(engine,/export async function storeOfflineCacheCopyWithRollback/);
  assert.match(main,/from '\.\.\/features\/offline\/engine'/);
  assert.match(read('src/features/offline/OfflineProfileSection.tsx'),/from '\.\/engine'/);
  assert.match(read('src/features/offline/cache.ts'),/from '\.\/engine'/);
  assert.match(read('src/features/offline/guard.ts'),/from '\.\/engine'/);
  assert.doesNotMatch(engine,/^export \* from /m);
});

test('offline guard and scheduling logic have exactly one actual feature owner', () => {
  for (const [oldPath,newPath] of [
    ['src/offline-sync-guard.ts','src/features/offline/guard.ts'],
    ['src/offline-sync-coordination.ts','src/features/offline/coordination.ts'],
  ]) {
    assert.equal(existsSync(resolve(root,oldPath)),false,'obsolete root removed: '+oldPath);
    assert.ok(existsSync(resolve(root,newPath)),'real owner: '+newPath);
    assert.doesNotMatch(read(newPath),/^export \* from /m);
  }
  assert.match(read('src/features/offline/runPhotoSync.ts'),/from '\.\/guard'/);
  assert.doesNotMatch(main,/from '\.\.\/features\/offline\/guard'/);
  assert.match(main,/from '\.\.\/features\/offline\/coordination'/);
  assert.match(read('src/features/offline/guard.ts'),/canSkipPreparedAutoPhotoSync/);
  assert.match(read('src/features/offline/coordination.ts'),/canStartAutomaticOfflineSync/);
});

test('remaining root UI modules live in their true feature owners without proxies', () => {
  const relocations=[
    ['src/PublicInfoPage.tsx','src/features/public/PublicInfoPage.tsx'],
    ['src/CloudflareUsage.tsx','src/features/profile/CloudflareUsage.tsx'],
    ['src/UnifiedCloudDiagnostics.tsx','src/features/profile/UnifiedCloudDiagnostics.tsx'],
  ];
  for(const [oldPath,newPath] of relocations) {
    assert.equal(existsSync(resolve(root,oldPath)),false,'obsolete root must be removed '+oldPath);
    assert.equal(existsSync(resolve(root,newPath)),true,'canonical module must exist '+newPath);
    assert.doesNotMatch(read(newPath),/^export \* from /m,'no shim '+newPath);
  }
  const profileOverview=read('src/app/ProfileOverview.tsx');
  assert.match(profileOverview,/lazy\(\(\) => import\('\.\.\/features\/profile\/CloudflareUsage'\)\)/,
    'Cloudflare analytics retains its canonical feature owner through a deferred profile-only chunk');
  assert.match(profileOverview,/<CloudflareUsage mediaItems=\{offline\.mediaItems\}\s*\/>/);
  assert.match(main,/from '\.\.\/features\/public\/PublicInfoPage'/);
  assert.match(read('src/features/profile/CloudflareUsage.tsx'),/from '\.\/UnifiedCloudDiagnostics'/);
  assert.match(read('src/features/profile/UnifiedCloudDiagnostics.tsx'),/from '\.\.\/\.\.\/services\/cloud-diagnostics'/);
});

test('visual fingerprint workers and group scheduling have one AI feature owner without changing safety limits', () => {
  const grouping=read('src/features/ai/visual-analysis.ts');
  const fingerprint=read('src/features/ai/visual-fingerprint.ts');
  const engine=grouping+fingerprint;
  assert.match(grouping,/import\('\.\/visual-fingerprint'\)/);
  assert.doesNotMatch(grouping,/const aiSharedImageJobs/);
  assert.doesNotMatch(fingerprint,/from ['"]\.\/visual-analysis['"]/);
  assert.match(grouping,/\.createSharedVisualFingerprint\(item, yieldAiWorkToInterface\)/);
  assert.match(fingerprint,/createVisualFingerprint\(item, yieldAiWorkToInterface\)/);
  assert.match(fingerprint,/const aiSharedImageJobs/);
  assert.match(main,/from '\.\.\/features\/ai\/visual-analysis'/);
  assert.doesNotMatch(main,/new Worker\(|function createVisualFingerprint\(|const aiSharedImageJobs/);
  assert.match(engine,/export async function createSharedVisualFingerprint\(/);
  assert.match(engine,/export async function buildAiSimilarGroupsInBackground\(/);
  assert.match(engine,/export function yieldAiWorkToInterface\(/);
  assert.equal((engine.match(/new URL\('\.\/ai-similarity\.worker\.ts', import\.meta\.url\)/g)||[]).length,2);
  for(const invariant of [
    'aiImagesRunning >= 2', 'aiSharedImageJobs.set(key, job)', 'aiSharedImageJobs.delete(key)',
    '30_000', '15_000', "credentials: 'same-origin'", 'controller.abort()',
    "worker.postMessage({ items, fingerprints })", "worker.terminate()",
  ])assert.ok(engine.includes(invariant),'Visual worker safety '+invariant);
  assert.equal((main.match(/\bbuildAiSimilarGroupsInBackground\(/g)||[]).length,3,'three real scan call sites retained');
});

test('Drive owns the single gesture activity clock with identical listeners and cleanup', () => {
  const hook=read('src/features/drive/useDriveInteractionActivity.ts');
  assert.match(main, /useDriveInteractionActivity\(lastUserInteractionRef\)/);
  assert.equal((main.match(/useDriveInteractionActivity\(lastUserInteractionRef\)/g)||[]).length,1);
  assert.doesNotMatch(main,/document\.addEventListener\('pointerdown', noteInteraction/);
  assert.equal((hook.match(/addEventListener\('pointerdown', noteInteraction/g)||[]).length,1);
  assert.equal((hook.match(/removeEventListener\('pointerdown', noteInteraction/g)||[]).length,1);
  assert.equal((hook.match(/addEventListener\('keydown', noteInteraction/g)||[]).length,1);
  assert.equal((hook.match(/removeEventListener\('keydown', noteInteraction/g)||[]).length,1);
  assert.match(hook,/\{ passive: true \}/);
  assert.doesNotMatch(hook,/setInterval\(|fetch\(|localStorage|sessionStorage/);
});

test('media formatters and mutation acknowledgements have one shared service owner', () => {
  const source=read('src/services/media-utilities.ts');
  assert.equal(existsSync(resolve(root, 'src/features/media/utilities.ts')),false);
  for(const item of ['formatStorage','formatFileSize','formatReclaimableSpace','formatDuration','validateMediaMutationBatch']) {
    assert.match(source, new RegExp('export function '+item+'\\('));
  }
  assert.ok(main.includes("from '../services/media-utilities'"));
  assert.doesNotMatch(source, /\bfetch\(|\blocalStorage\b|\bindexedDB\b|new Worker\(/);
});

test('automatic Drive reconciliation policy has one real Drive owner', () => {
  assert.equal(existsSync(resolve(root, 'src/auto-drive-sync-schedule.ts')),false);
  const source=read('src/features/drive/schedule.ts');
  assert.match(main,/from '\.\.\/features\/drive\/schedule'/);
  assert.match(source,/export function dueAutoDriveAccounts\(/);
  assert.match(source,/export const AUTO_DRIVE_FULL_SYNC_COOLDOWN_MS = 4 \* 60 \* 60_000/);
  assert.match(source,/export const AUTO_DRIVE_INTERACTION_IDLE_MS = 2 \* 60_000/);
  assert.doesNotMatch(source,/fetch\(|setInterval\(|localStorage\.setItem/);
});

test('local-first read cache and thumbnail object-URL ownership relocated into offline without changing storage identity', () => {
  assert.equal(existsSync(resolve(root,'src/local-first-cache.ts')),false);
  assert.equal(existsSync(resolve(root,'src/local-first-thumbnails.ts')),false);
  const cache=read('src/features/offline/cache.ts');
  const thumbnails=read('src/features/offline/thumbnails.ts');
  assert.match(cache,/from '\.\/engine'/);
  assert.match(thumbnails,/from '\.\/cache'/);
  assert.match(main,/from '\.\.\/features\/offline\/thumbnails'/);
  const sharedHook=read('src/hooks/useLocalPhotoReadAccess.ts');
  assert.match(sharedHook,/sameLocalPhotoVersion\(item, authenticatedItem\)/);
  assert.match(sharedHook,/readLocalPhotoObjectUrl\(item, kind, access, options \? \{nativeRead:options\} : undefined\)/);
  assert.match(read('src/features/gallery/GalleryThumbnail.tsx'),/from '\.\.\/\.\.\/hooks\/useLocalPhotoReadAccess'/);
  assert.match(read('src/features/viewer/ViewerPhotoSurface.tsx'),/from '\.\.\/\.\.\/hooks\/useLocalPhotoReadAccess'/);
  assert.doesNotMatch(sharedHook,/setInterval\(|localStorage|new Worker\(/);
  assert.doesNotMatch(read('src/features/gallery/GalleryThumbnail.tsx')+read('src/features/viewer/ViewerPhotoSurface.tsx'),/from '\.\.\/offline\/(?:cache|thumbnails)'/);
  for(const invariant of ["hn-cloud-private-offline-v1","hn-cloud-private-photos-v1"]) {
    assert.ok(read('src/features/offline/engine.ts').includes(invariant));
  }
  assert.match(cache,/export const LOCAL_FIRST_DB = DATABASE/);
  assert.match(cache,/export const LOCAL_FIRST_CACHE = CACHE/);
  assert.match(thumbnails,/URL\.revokeObjectURL/);
});

test('canonical cross-feature media contract is unique, immutable and shared through services', () => {
  assert.equal(existsSync(resolve(root,'src/features/media/types.ts')),false);
  const types=read('src/services/media-types.ts');
  assert.match(types,/export interface MediaRecord/);
  assert.match(types,/export type LocalThumbnailPermission/);
  assert.match(main,/from '\.\.\/services\/media-types'/);
  assert.match(read('src/features/gallery/GalleryThumbnail.tsx'),/from '\.\.\/\.\.\/services\/media-types'/);
  assert.match(read('src/features/viewer/ViewerPhotoSurface.tsx'),/from '\.\.\/\.\.\/services\/media-types'/);
  assert.doesNotMatch(types,/fetch\(|localStorage|sessionStorage|indexedDB|new Worker\(/);
});

test('gallery virtualization and viewer control timer have one feature owner each', () => {
  const gallery = read('src/features/gallery/useGalleryVirtualWindow.ts');
  const viewer = read('src/features/viewer/useViewerAutoHideControls.ts');
  assert.match(main, /useGalleryVirtualWindow\(\{/);
  assert.match(main, /useViewerAutoHideControls\(/);
  assert.equal((main.match(/useGalleryVirtualWindow\(\{/g) || []).length, 1);
  assert.equal((main.match(/useViewerAutoHideControls\(/g) || []).length, 1);
  assert(!main.includes('setGalleryGridWindow('), 'gallery scroll state must not remain in App');
  assert(!main.includes('galleryGridMetricsRef'), 'gallery measurements now belong to gallery');
  assert.match(gallery, /window\.addEventListener\('scroll', onScroll, \{ passive: true \}\)/);
  assert.match(gallery, /window\.removeEventListener\('scroll', onScroll\)/);
  assert.match(gallery, /window\.cancelAnimationFrame\(pendingFrame\)/);
  assert.match(gallery, /Math\.floor\(Math\.max\(0, firstVisibleRow - 8\) \/ 4\) \* 4/);
  assert.match(gallery, /shownMedia\.slice\(gridStartRow \* gridColumns/);
  assert.match(gallery, /!mediaDragging && !folderDragging/);
  assert.doesNotMatch(gallery, /fetch\(|localStorage|indexedDB|caches\./);
  assert.match(viewer, /window\.setTimeout\(\(\) => \{/);
  assert.match(viewer, /\}, 1700\)/);
  assert.match(viewer, /window\.clearTimeout\(timer\)/);
  assert.doesNotMatch(main, /const timer = window\.setTimeout\(\(\) => \{\s*setViewerControlsVisible\(false\)/);
  assert.doesNotMatch(viewer, /fetch\(|history\.|localStorage|indexedDB|HavanaNativeMedia/);
});

test('Trash and Duplicates have separate state owners without parallel mutation engines', () => {
  const trash = read('src/features/trash/useTrashState.ts');
  const duplicates = read('src/features/duplicates/useDuplicatesState.ts');
  assert.equal((main.match(/\buseTrashState\(\)/g) || []).length, 1);
  assert.equal((main.match(/\buseDuplicatesState\(\)/g) || []).length, 1);
  for(const name of ['showTrash', 'trashItems', 'trashBusy', 'trashViewerKey',
    'trashSelectedKeys', 'showTrashViewMenu', 'trashDeleteKeys']) {
    assert(trash.includes('[' + name + ', set' + name[0].toUpperCase() + name.slice(1) + ']'),
      'Trash owner missing: ' + name);
    assert(!new RegExp('const \\[\\s*' + name + ',').test(main),
      'Duplicate Trash state left in App: ' + name);
  }
  assert.match(trash, /const trashReadVersionRef = useRef\(0\)/);
  assert.doesNotMatch(main, /const trashReadVersionRef = useRef/);
  for(const name of ['showDuplicates', 'duplicateGroups', 'duplicateBusy',
    'duplicateScan', 'duplicateKeepKeys']) {
    assert(duplicates.includes('[' + name + ', set' + name[0].toUpperCase() + name.slice(1) + ']'));
    assert(!new RegExp('const \\[\\s*' + name + ',').test(main));
  }
  for(const feature of [trash, duplicates]) {
    assert.doesNotMatch(feature, /fetch\(|localStorage|caches\.|indexedDB|history\.|addEventListener/);
  }
});

test('one AI feature hook owns semantic panel and fingerprint state without starting extra workers', () => {
  const ai = read('src/features/ai/useAiState.ts');
  assert.equal((main.match(/\buseAiState<AiReviewDetailState>\(\)/g) || []).length, 1);
  assert.match(ai, /const \[showAiPanel, setShowAiPanel\] = useState\(false\)/);
  assert.match(ai, /const semanticIndexingRef = useRef\(false\)/);
  assert.match(ai, /aiPanelOpenRef\.current = showAiPanel/);
  assert.match(ai, /const \[aiFingerprints, setAiFingerprints\] = useState/);
  assert.match(ai, /loadAiVisualCache\(\)/);
  assert.match(ai, /const aiActiveModesRef = useRef/);
  assert.doesNotMatch(main, /const \[aiFingerprints, setAiFingerprints\] = useState/);
  assert.doesNotMatch(main, /const \[showAiPanel, setShowAiPanel\] = useState/);
  assert.doesNotMatch(ai, /fetch\(|new Worker\(|indexedDB|caches\.|history\.|addEventListener\(/);
});

test('Drive setup state has one owner and keeps OAuth/session behavior unchanged', () => {
  const drive = read('src/features/drive/useDriveSetupState.ts');
  assert.equal((main.match(/useDriveSetupState\(\)/g) || []).length, 1);
  assert.match(drive, /hn_drive_setup_open/);
  assert.match(drive, /hn_drive_link_in_progress/);
  assert.doesNotMatch(drive, /hn_drive_console_link|driveConsoleLink|console\.cloud\.google\.com/);
  for (const field of ['showStorageInfo', 'showAddDriveSetup',
    'driveLinkConfirmed']) {
    assert(!new RegExp('const \\[\\s*' + field + ',').test(main),
      'Drive state should not be duplicated in App: ' + field);
  }
  assert.doesNotMatch(drive, /\bfetch\(|caches\.|indexedDB|addEventListener|googleapis\.com\/token/);
});

test('single Offline state owner keeps opt-in, abort, catalog receipt and persistence coordination', () => {
  const offline = read('src/features/offline/useOfflineRuntimeState.ts');
  assert.equal((main.match(/useOfflineRuntimeState<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>\(/g) || []).length, 1);
  assert.match(offline, /const \[offlinePrefs, setOfflinePrefs\] = useState/);
  assert.match(offline, /const offlineAbortRef = useRef/);
  assert.match(offline, /const offlineSyncTaskRef = useRef/);
  assert.match(offline, /const offlineCatalogSaveRef = useRef/);
  assert.match(offline, /const liveCatalogRef = useRef/);
  assert.match(offline, /useOfflineStoragePersistence\(/);
  assert.match(offline, /const refreshOfflineOverview = useCallback/);
  assert.match(offline, /const \[settings, previous\] = await Promise\.all\(/);
  assert.match(offline, /let inventory = await inventoryPromise/);
  const reconciliation = read('src/features/offline/offline-overview-reconciliation.ts');
  assert.match(offline, /import\('\.\/offline-overview-reconciliation'\)\)\.reconcileOfflineOverview/);
  assert.match(offline, /current:\(\)=>readId===offlineOverviewReadRef.current/);
  assert.match(offline, /reread:\(\)=>\{offlineCopyInventoryRef.current=null;return prewarmOfflineCopyInventory\(\);\}/);
  assert.match(reconciliation, /recoverMissingOfflinePhotoReceipts\(context.current\)/);
  assert.match(reconciliation, /inventory=await context.reread\(\)/);
  assert.match(reconciliation, /if\(!context.current\(\)\)/);
  assert.doesNotMatch(reconciliation, /\bfetch\(|caches\.|indexedDB|localStorage|deleteDatabase|clearAllOfflineData|runOfflinePhotoSync\(/);
  assert.match(offline, /loadLastVerifiedOfflineOverview\(items\)/);
  assert.doesNotMatch(offline, /offlineOverviewSource|offlineOverviewVerifiedAt/);
  assert.match(offline, /loadLastVerifiedOfflineOverview\(items\)/);
  assert.match(offline, /setOfflineStats\(state\)/);
  assert.match(offline, /const state = offlineProgressFromInventory\(items, settings, inventory\)/);
  assert.match(offline, /const offlineCopyInventoryRef = useRef/);
  assert.match(main, /refreshOfflineOverview,/);
  assert.doesNotMatch(main, /const refreshOfflineOverview = useCallback/);
  assert.doesNotMatch(main, /const \[offlinePrefs, setOfflinePrefs\] = useState/);
  assert.doesNotMatch(main, /const offlineAbortRef = useRef/);
  assert.doesNotMatch(offline, /\bfetch\(|caches\.|indexedDB|localStorage|deleteDatabase|clearAllOfflineData|runOfflinePhotoSync\(/);
  const coordinator = read('src/features/offline/runPhotoSync.ts');
  assert.match(main, /runPhotoSync\(automatic, \{/);
  assert.match(coordinator, /export async function runPhotoSync\(/);
  assert.match(coordinator, /const liveItems = await loadPrivateData\(\)/);
  assert.match(coordinator, /const isCurrentSyncCatalog = \(\) =>/);
  assert.match(coordinator, /await pruneOfflineFiles\(liveItems, isCurrentSyncCatalog\)/);
  assert.match(coordinator, /runOfflinePhotoSync\(liveItems, setOfflineSyncDetail, controller.signal, verifiedPreflight,/);
  assert.doesNotMatch(main, /const result = await runOfflinePhotoSync\(/);
});

test('one Drive HTTP page client preserves request and retry contract without a second engine', () => {
  const request = read('src/features/drive/fetchSyncPage.ts');
  const coordinator = read('src/features/drive/runDriveSync.ts');
  assert.match(main, /from '\.\.\/features\/drive\/runDriveSync'/);
  assert.match(coordinator, /from '\.\/fetchSyncPage'/);
  assert.equal((main.match(/fetchDriveSyncPage\(/g) || []).length, 0);
  assert.equal((coordinator.match(/fetchDriveSyncPage\(/g) || []).length, 1,
    'Only the single Drive coordinator calls the page client');
  assert.equal((main.match(/runDriveSync\(accountIds, automatic, \{/g) || []).length, 1);
  assert.doesNotMatch(main, /async function fetchDriveSyncPage\(/);
  assert.match(request, /export async function fetchDriveSyncPage\(/);
  for (const contract of [
    "fetch('/api/google/sync'",
    "credentials: 'same-origin'",
    "method: 'POST'",
    "recordCloudActivity('driveSyncPageRequests')",
    "window.setTimeout(() => controller.abort(), 30000)",
    "attempt < 1",
    "window.setTimeout(resolve, 700)",
    "window.clearTimeout(timeout)",
  ]) assert(request.includes(contract), 'Drive page contract changed: ' + contract);
  assert.doesNotMatch(request, /\/api\/google\/accounts\/refresh|\/api\/oauth|deleteMedia|indexedDB|caches\./);
});

test('full Drive synchronization owns page loop and automatic/manual guards in one feature', () => {
  const drive = read('src/features/drive/runDriveSync.ts');
  assert.match(drive, /export async function runDriveSync\(/);
  assert.match(drive, /privateDataReadVersionRef\.current \+= 1/);
  assert.match(drive, /driveSyncInFlightRef\.current = true/);
  assert.match(drive, /driveSyncInFlightRef\.current = false/);
  assert.match(drive, /driveSyncAutomaticRef\.current = false/);
  assert.match(drive, /await loadPrivateData\(\)/);
  assert.match(drive, /hn-cloud-drive-last-full-sync-v1/);
  assert.match(drive, /AUTO_PAUSED/);
  assert.match(drive, /if \(!eligible\.length && automatic\) return/);
  assert.match(drive, /pageToken = data\.done \? null/);
  assert.match(drive, /if \(\(!automatic && pageNumber === 1\) \|\| data\.done\)/);
  assert.doesNotMatch(main, /\bconst runId = crypto\.randomUUID\(\)/);
  assert.doesNotMatch(drive, /indexedDB|caches\.|deleteMedia\(|clearAllOfflineData\(/);
});

test('global browser listeners are paired in the SAME source owner', () => {
  const sourceFiles = [];
  const walk = path => {
    for (const name of readdirSync(path)) {
      const absolute = resolve(path, name);
      if (statSync(absolute).isDirectory()) walk(absolute);
      else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) sourceFiles.push(absolute);
    }
  };
  walk(resolve(root, 'src'));
  const unbalanced = [];
  for (const path of sourceFiles) {
    const source = readFileSync(path, 'utf8');
    const subscriptions = new Map();
    for (const match of source.matchAll(/\b(window|document)\.(addEventListener|removeEventListener)\(\s*['"]([^'"]+)['"]/g)) {
      const key = match[1] + ':' + match[3];
      const current = subscriptions.get(key) || { add: 0, remove: 0 };
      current[match[2] === 'addEventListener' ? 'add' : 'remove']++;
      subscriptions.set(key, current);
    }
    for (const [event, counts] of subscriptions) {
      if (counts.add === counts.remove) continue;
      const owner = path.slice(root.length + 1);
      // Two deliberate app-lifetime subscriptions are not React effect leaks:
      // the single bootstrap load event and a guarded one-time AI flush.
      if (owner === 'src/app/main.tsx' && event === 'window:load' &&
          counts.add === 1 && counts.remove === 0) {
        assert.match(source, /navigator\.serviceWorker\.register\('\/sw\.js',\s*\{\s*updateViaCache:\s*'none'/);
        continue;
      }
      if (owner === 'src/features/ai/fingerprint-cache.ts' && event === 'window:pagehide' &&
          counts.add === 1 && counts.remove === 0) {
        assert.match(source, /if \(!aiCachePagehideRegistered\) \{/);
        assert.match(source, /aiCachePagehideRegistered = true;/);
        continue;
      }
      unbalanced.push(owner + ' ' + event + ' ' + JSON.stringify(counts));
    }
  }
  assert.deepEqual(unbalanced, [], 'No new orphaned global listener or parallel event engine');
  assert.ok(sourceFiles.length >= 80, 'Must inspect the actual whole React source tree');
  assert.equal((main.match(/window\.addEventListener\('popstate'/g) || []).length, 1,
    'One canonical browser Back listener');
});
