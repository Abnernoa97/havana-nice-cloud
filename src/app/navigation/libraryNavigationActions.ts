import type useViewerState from '../../features/viewer/useViewerState';
import type { UseGallerySearchStateValues } from './useNavigationState';
import type { UseLibraryNavigationStateValues } from './useNavigationState';

type CreateLibraryNavigationActionsContext =
  Pick<UseLibraryNavigationStateValues, 'audioFolderKey' | 'audioMenuOpen' | 'deletedAudioFolderFallbacksRef' | 'setAudioCreateOpen' | 'setAudioFolderActionKey' | 'setAudioFolderKey' | 'setAudioMenuOpen' | 'setBookId' | 'setBookRoute' | 'setShowAudioLibrary' | 'setShowBooks'> &
  { closeHistoryLayer: (marker: string, fallback: () => void) => void } &
  { hidePlusMenuWithoutNavigation: () => void } &
  Pick<UseGallerySearchStateValues, 'setShowGalleryMenu' | 'setShowGallerySearch'> &
  Pick<ReturnType<typeof useViewerState>, 'setViewerIndex' | 'viewerVideoRefs'>;

type CreateLibraryNavigationActionsContextArgs = [
  audioFolderKey: CreateLibraryNavigationActionsContext['audioFolderKey'],
  audioMenuOpen: CreateLibraryNavigationActionsContext['audioMenuOpen'],
  closeHistoryLayer: CreateLibraryNavigationActionsContext['closeHistoryLayer'],
  deletedAudioFolderFallbacksRef: CreateLibraryNavigationActionsContext['deletedAudioFolderFallbacksRef'],
  hidePlusMenuWithoutNavigation: CreateLibraryNavigationActionsContext['hidePlusMenuWithoutNavigation'],
  setAudioCreateOpen: CreateLibraryNavigationActionsContext['setAudioCreateOpen'],
  setAudioFolderActionKey: CreateLibraryNavigationActionsContext['setAudioFolderActionKey'],
  setAudioFolderKey: CreateLibraryNavigationActionsContext['setAudioFolderKey'],
  setAudioMenuOpen: CreateLibraryNavigationActionsContext['setAudioMenuOpen'],
  setBookId: CreateLibraryNavigationActionsContext['setBookId'],
  setBookRoute: CreateLibraryNavigationActionsContext['setBookRoute'],
  setShowAudioLibrary: CreateLibraryNavigationActionsContext['setShowAudioLibrary'],
  setShowBooks: CreateLibraryNavigationActionsContext['setShowBooks'],
  setShowGalleryMenu: CreateLibraryNavigationActionsContext['setShowGalleryMenu'],
  setShowGallerySearch: CreateLibraryNavigationActionsContext['setShowGallerySearch'],
  setViewerIndex: CreateLibraryNavigationActionsContext['setViewerIndex'],
  viewerVideoRefs: CreateLibraryNavigationActionsContext['viewerVideoRefs'],
];

export function createLibraryNavigationActions([
    audioFolderKey, audioMenuOpen, closeHistoryLayer, deletedAudioFolderFallbacksRef, hidePlusMenuWithoutNavigation,
    setAudioCreateOpen, setAudioFolderActionKey, setAudioFolderKey, setAudioMenuOpen, setBookId,
    setBookRoute, setShowAudioLibrary, setShowBooks, setShowGalleryMenu, setShowGallerySearch,
    setViewerIndex, viewerVideoRefs,
  ]: CreateLibraryNavigationActionsContextArgs) {
// region createLibraryNavigationActions
  const openBooks: () => void =
// region openBooks
() => {
          hidePlusMenuWithoutNavigation();
          setShowGalleryMenu(false);
          setShowGallerySearch(false);
          setBookRoute('library');
          setBookId(null);
          setShowBooks(true);
          window.history.pushState({
            ...(window.history.state ?? {}),
            hnBooks: true, hnBooksMode: 'library', hnBooksId: null, hnBooksDepth: 1,
          }, '', window.location.href);
        }
// endregion openBooks
  ;
  const backBooks: () => void =
// region backBooks
() => {
              if (window.history.state?.hnBooks === true) window.history.back();
              else setShowBooks(false);
            }
// endregion backBooks
  ;
  const closeBooksToAlbums: () => void =
// region closeBooksToAlbums
() => {
              // One shared popstate owner restores the gallery in a single Back jump.
              const depth = Number(window.history.state?.hnBooksDepth);
              if (Number.isSafeInteger(depth) && depth > 0 && depth <= 20) {
                window.history.go(-depth);
              } else {
                setShowBooks(false);
                window.history.replaceState({ ...(window.history.state ?? {}), hnBooks: false }, '', window.location.href);
              }
            }
// endregion closeBooksToAlbums
  ;
  const navigateBooks: (mode: 'library' | 'editor' | 'reader', id?: string | null, replace?: boolean) => void =
// region navigateBooks
(mode, id = null, replace = false) => {
              setBookRoute(mode);
              setBookId(id);
              const state = {
                ...(window.history.state ?? {}),
                hnBooks: true, hnBooksMode: mode, hnBooksId: id,
                hnBooksDepth: Number(window.history.state?.hnBooksDepth || 1) + (replace ? 0 : 1),
              };
              if (replace) window.history.replaceState(state, '', window.location.href);
              else window.history.pushState(state, '', window.location.href);
            }
// endregion navigateBooks
  ;
  const openAudioFolderActions: (key: string) => void =
// region openAudioFolderActions
(key) => {
              setAudioFolderActionKey(key);
              window.history.pushState({
                ...(window.history.state ?? {}),
                hnAudio: true,
                hnAudioFolderActionKey: key,
                hnAudioPlus: false,
                hnAudioCreate: false,
              }, '', window.location.href);
            }
// endregion openAudioFolderActions
  ;
  const audioFolderDeleted: (deletedKeys: string[], parentKey: string | null) => void =
// region audioFolderDeleted
(deletedKeys, parentKey) => {
              deletedKeys.forEach(key => deletedAudioFolderFallbacksRef.current.set(key, parentKey));
              setAudioFolderActionKey(null);
              setAudioFolderKey(parentKey);
              window.history.replaceState({
                ...(window.history.state ?? {}),
                hnAudio: true,
                hnAudioFolderKey: parentKey,
                hnAudioFolderActionKey: null,
                hnAudioPlus: false,
                hnAudioCreate: false,
              }, '', window.location.href);
            }
// endregion audioFolderDeleted
  ;
  const openAudioFolder: (key: string | null) => void =
// region openAudioFolder
(key) => {
              setAudioFolderKey(key);
              window.history.pushState({
                ...(window.history.state ?? {}),
                hnAudio: true,
                hnAudioFolderKey: key,
                hnAudioPlus: false,
                hnAudioCreate: false,
                hnAudioFolderActionKey: null,
              }, '', window.location.href);
            }
// endregion openAudioFolder
  ;
  const backAudio: () => void =
// region backAudio
() => {
              if (audioFolderKey) {
                window.history.back();
              } else {
                closeHistoryLayer('hnAudio', () => setShowAudioLibrary(false));
              }
            }
// endregion backAudio
  ;
  const toggleAudioMenu: () => void =
// region toggleAudioMenu
() => {
              if (audioMenuOpen) {
                closeHistoryLayer('hnAudioPlus', () => setAudioMenuOpen(false));
              } else {
                setAudioMenuOpen(true);
              }
            }
// endregion toggleAudioMenu
  ;
  const requestAudioCreate: () => void =
// region requestAudioCreate
() => {
              setAudioMenuOpen(false);
              if (window.history.state?.hnAudioPlus === true) {
                window.history.replaceState(
                  { ...window.history.state, hnAudioPlus: false },
                  '', window.location.href,
                );
              }
              setAudioCreateOpen(true);
            }
// endregion requestAudioCreate
  ;
  const backViewer: () => void =
// region backViewer
() => {
              Object.values(viewerVideoRefs.current).forEach((video) => video?.pause());
              if (window.history.state?.hnViewer === true) {
                window.history.back();
              } else {
                setViewerIndex(null);
              }
            }
// endregion backViewer
  ;
// endregion createLibraryNavigationActions
  return [ openBooks, backBooks, closeBooksToAlbums, navigateBooks, openAudioFolderActions, audioFolderDeleted, openAudioFolder, backAudio, toggleAudioMenu, requestAudioCreate, backViewer ] as const;
}
