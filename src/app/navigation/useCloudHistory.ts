import { useEffect, type DependencyList } from 'react';
import { pushHistoryEntry, replaceHistoryEntry } from './historyWrites';
import type useAiState from '../../features/ai/useAiState';
import type useDriveSetupState from '../../features/drive/useDriveSetupState';
import { shouldCloseViewerOnHistoryChange, buildFolderNavigationChain, buildInitialCloudHistoryState, shouldSkipStaleHistoryEntry, projectCloudHistoryLayers, buildLayerHistoryEntry } from '../../components/navigation/history';
import type useViewerState from '../../features/viewer/useViewerState';
import type useTrashState from '../../features/trash/useTrashState';
import type useInstallHelp from '../../features/profile/useInstallHelp';
import type useDuplicatesState from '../../features/duplicates/useDuplicatesState';
import type { MediaRecord } from '../../services/media-types';
import { type AiReviewDetailState } from '../../features/ai/review-projection';
import type { UseCloudLibraryStateValues } from '../coordination/useCatalogState';
import type { UseSessionStateValues } from '../coordination/useSessionState';
import type { UseGalleryActionStateValues } from './useNavigationState';
import type { UseGallerySearchStateValues } from './useNavigationState';
import type { UseLibraryNavigationStateValues } from './useNavigationState';
import type { UseMediaSelectionStateValues } from './useNavigationState';
import type { UseNavigationHistoryStateValues } from './useNavigationState';

function useHistoryLayer(
  active: unknown,
  marker: string,
  value: string | true | undefined,
  dependencies: DependencyList,
  parent?: string,
) {
  useEffect(() => {
    if (!active) return;
    const entry = buildLayerHistoryEntry(window.history.state, marker, value, parent);
    if (entry) pushHistoryEntry(entry);
  }, dependencies);
}

type UseCloudHistoryContext =
  Pick<UseMediaSelectionStateValues, 'actionMedia' | 'selectedMediaKeys' | 'setActionMedia' | 'setSelectedMediaKeys' | 'setShowMoveMedia' | 'showMoveMedia'> &
  Pick<ReturnType<typeof useAiState <AiReviewDetailState>>, 'aiExpandedModule' | 'aiReviewDetail' | 'setAiExpandedModule' | 'setAiReviewDetail' | 'setAiReviewSelectedKeys' | 'setShowAiPanel' | 'setShowSemanticSearch' | 'showAiPanel' | 'showSemanticSearch'> &
  Pick<UseLibraryNavigationStateValues, 'audioCreateOpen' | 'audioFolderActionKey' | 'audioFolderKey' | 'audioMenuOpen' | 'currentFolderKey' | 'deletedAudioFolderFallbacksRef' | 'setAudioCreateOpen' | 'setAudioFolderActionKey' | 'setAudioFolderKey' | 'setAudioMenuOpen' | 'setBookId' | 'setBookRoute' | 'setCurrentFolderKey' | 'setShowAudioLibrary' | 'setShowBooks' | 'setShowCreateFolder' | 'setShowPlusMenu' | 'showAudioLibrary' | 'showBooks' | 'showCreateFolder' | 'showPlusMenu'> &
  Pick<UseSessionStateValues, 'auth'> &
  Pick<UseGalleryActionStateValues, 'deleteMediaKeys' | 'folderAction' | 'setDeleteMediaKeys' | 'setFolderAction' | 'setFolderActionMode'> &
  Pick<UseCloudLibraryStateValues, 'folders' | 'mediaItems'> &
  Pick<UseNavigationHistoryStateValues, 'navigationHistoryReadyRef'> &
  Pick<ReturnType<typeof useViewerState>, 'selectedMedia' | 'setSelectedMedia' | 'setViewerControlsVisible' | 'setViewerDuration' | 'setViewerIndex' | 'setViewerPhotoZoom' | 'setViewerPlaying' | 'setViewerTime' | 'viewerIndex' | 'viewerScrollTimerRef' | 'viewerSettledIndexRef' | 'viewerVideoRefs'> &
  Pick<UseGallerySearchStateValues, 'setGallerySearch' | 'setShowGalleryMenu' | 'setShowGallerySearch' | 'showGalleryMenu' | 'showGallerySearch'> &
  Pick<ReturnType<typeof useDuplicatesState>, 'setShowDuplicates' | 'showDuplicates'> &
  Pick<ReturnType<typeof useInstallHelp>, 'setShowInstallHelp' | 'showInstallHelp'> &
  Pick<ReturnType<typeof useDriveSetupState>, 'setShowStorageInfo' | 'showStorageInfo'> &
  Pick<ReturnType<typeof useTrashState>, 'setShowTrash' | 'setShowTrashViewMenu' | 'setTrashDeleteKeys' | 'setTrashSelectedKeys' | 'setTrashViewerKey' | 'showTrash' | 'showTrashViewMenu' | 'trashDeleteKeys' | 'trashSelectedKeys' | 'trashViewerKey'>;

type UseCloudHistoryContextArgs = [
  actionMedia: UseCloudHistoryContext['actionMedia'],
  aiExpandedModule: UseCloudHistoryContext['aiExpandedModule'],
  aiReviewDetail: UseCloudHistoryContext['aiReviewDetail'],
  audioCreateOpen: UseCloudHistoryContext['audioCreateOpen'],
  audioFolderActionKey: UseCloudHistoryContext['audioFolderActionKey'],
  audioFolderKey: UseCloudHistoryContext['audioFolderKey'],
  audioMenuOpen: UseCloudHistoryContext['audioMenuOpen'],
  auth: UseCloudHistoryContext['auth'],
  currentFolderKey: UseCloudHistoryContext['currentFolderKey'],
  deleteMediaKeys: UseCloudHistoryContext['deleteMediaKeys'],
  deletedAudioFolderFallbacksRef: UseCloudHistoryContext['deletedAudioFolderFallbacksRef'],
  folderAction: UseCloudHistoryContext['folderAction'],
  folders: UseCloudHistoryContext['folders'],
  mediaItems: UseCloudHistoryContext['mediaItems'],
  navigationHistoryReadyRef: UseCloudHistoryContext['navigationHistoryReadyRef'],
  selectedMedia: UseCloudHistoryContext['selectedMedia'],
  selectedMediaKeys: UseCloudHistoryContext['selectedMediaKeys'],
  setActionMedia: UseCloudHistoryContext['setActionMedia'],
  setAiExpandedModule: UseCloudHistoryContext['setAiExpandedModule'],
  setAiReviewDetail: UseCloudHistoryContext['setAiReviewDetail'],
  setAiReviewSelectedKeys: UseCloudHistoryContext['setAiReviewSelectedKeys'],
  setAudioCreateOpen: UseCloudHistoryContext['setAudioCreateOpen'],
  setAudioFolderActionKey: UseCloudHistoryContext['setAudioFolderActionKey'],
  setAudioFolderKey: UseCloudHistoryContext['setAudioFolderKey'],
  setAudioMenuOpen: UseCloudHistoryContext['setAudioMenuOpen'],
  setBookId: UseCloudHistoryContext['setBookId'],
  setBookRoute: UseCloudHistoryContext['setBookRoute'],
  setCurrentFolderKey: UseCloudHistoryContext['setCurrentFolderKey'],
  setDeleteMediaKeys: UseCloudHistoryContext['setDeleteMediaKeys'],
  setFolderAction: UseCloudHistoryContext['setFolderAction'],
  setFolderActionMode: UseCloudHistoryContext['setFolderActionMode'],
  setGallerySearch: UseCloudHistoryContext['setGallerySearch'],
  setSelectedMedia: UseCloudHistoryContext['setSelectedMedia'],
  setSelectedMediaKeys: UseCloudHistoryContext['setSelectedMediaKeys'],
  setShowAiPanel: UseCloudHistoryContext['setShowAiPanel'],
  setShowAudioLibrary: UseCloudHistoryContext['setShowAudioLibrary'],
  setShowBooks: UseCloudHistoryContext['setShowBooks'],
  setShowCreateFolder: UseCloudHistoryContext['setShowCreateFolder'],
  setShowDuplicates: UseCloudHistoryContext['setShowDuplicates'],
  setShowGalleryMenu: UseCloudHistoryContext['setShowGalleryMenu'],
  setShowGallerySearch: UseCloudHistoryContext['setShowGallerySearch'],
  setShowInstallHelp: UseCloudHistoryContext['setShowInstallHelp'],
  setShowMoveMedia: UseCloudHistoryContext['setShowMoveMedia'],
  setShowPlusMenu: UseCloudHistoryContext['setShowPlusMenu'],
  setShowSemanticSearch: UseCloudHistoryContext['setShowSemanticSearch'],
  setShowStorageInfo: UseCloudHistoryContext['setShowStorageInfo'],
  setShowTrash: UseCloudHistoryContext['setShowTrash'],
  setShowTrashViewMenu: UseCloudHistoryContext['setShowTrashViewMenu'],
  setTrashDeleteKeys: UseCloudHistoryContext['setTrashDeleteKeys'],
  setTrashSelectedKeys: UseCloudHistoryContext['setTrashSelectedKeys'],
  setTrashViewerKey: UseCloudHistoryContext['setTrashViewerKey'],
  setViewerControlsVisible: UseCloudHistoryContext['setViewerControlsVisible'],
  setViewerDuration: UseCloudHistoryContext['setViewerDuration'],
  setViewerIndex: UseCloudHistoryContext['setViewerIndex'],
  setViewerPhotoZoom: UseCloudHistoryContext['setViewerPhotoZoom'],
  setViewerPlaying: UseCloudHistoryContext['setViewerPlaying'],
  setViewerTime: UseCloudHistoryContext['setViewerTime'],
  showAiPanel: UseCloudHistoryContext['showAiPanel'],
  showAudioLibrary: UseCloudHistoryContext['showAudioLibrary'],
  showBooks: UseCloudHistoryContext['showBooks'],
  showCreateFolder: UseCloudHistoryContext['showCreateFolder'],
  showDuplicates: UseCloudHistoryContext['showDuplicates'],
  showGalleryMenu: UseCloudHistoryContext['showGalleryMenu'],
  showGallerySearch: UseCloudHistoryContext['showGallerySearch'],
  showInstallHelp: UseCloudHistoryContext['showInstallHelp'],
  showMoveMedia: UseCloudHistoryContext['showMoveMedia'],
  showPlusMenu: UseCloudHistoryContext['showPlusMenu'],
  showSemanticSearch: UseCloudHistoryContext['showSemanticSearch'],
  showStorageInfo: UseCloudHistoryContext['showStorageInfo'],
  showTrash: UseCloudHistoryContext['showTrash'],
  showTrashViewMenu: UseCloudHistoryContext['showTrashViewMenu'],
  trashDeleteKeys: UseCloudHistoryContext['trashDeleteKeys'],
  trashSelectedKeys: UseCloudHistoryContext['trashSelectedKeys'],
  trashViewerKey: UseCloudHistoryContext['trashViewerKey'],
  viewerIndex: UseCloudHistoryContext['viewerIndex'],
  viewerScrollTimerRef: UseCloudHistoryContext['viewerScrollTimerRef'],
  viewerSettledIndexRef: UseCloudHistoryContext['viewerSettledIndexRef'],
  viewerVideoRefs: UseCloudHistoryContext['viewerVideoRefs'],
];

export function useCloudHistory([
    actionMedia, aiExpandedModule, aiReviewDetail, audioCreateOpen, audioFolderActionKey,
    audioFolderKey, audioMenuOpen, auth, currentFolderKey, deleteMediaKeys,
    deletedAudioFolderFallbacksRef, folderAction, folders, mediaItems, navigationHistoryReadyRef,
    selectedMedia, selectedMediaKeys, setActionMedia, setAiExpandedModule, setAiReviewDetail,
    setAiReviewSelectedKeys, setAudioCreateOpen, setAudioFolderActionKey, setAudioFolderKey, setAudioMenuOpen,
    setBookId, setBookRoute, setCurrentFolderKey, setDeleteMediaKeys, setFolderAction,
    setFolderActionMode, setGallerySearch, setSelectedMedia, setSelectedMediaKeys, setShowAiPanel,
    setShowAudioLibrary, setShowBooks, setShowCreateFolder, setShowDuplicates, setShowGalleryMenu,
    setShowGallerySearch, setShowInstallHelp, setShowMoveMedia, setShowPlusMenu, setShowSemanticSearch,
    setShowStorageInfo, setShowTrash, setShowTrashViewMenu, setTrashDeleteKeys, setTrashSelectedKeys,
    setTrashViewerKey, setViewerControlsVisible, setViewerDuration, setViewerIndex, setViewerPhotoZoom,
    setViewerPlaying, setViewerTime, showAiPanel, showAudioLibrary, showBooks,
    showCreateFolder, showDuplicates, showGalleryMenu, showGallerySearch, showInstallHelp,
    showMoveMedia, showPlusMenu, showSemanticSearch, showStorageInfo, showTrash,
    showTrashViewMenu, trashDeleteKeys, trashSelectedKeys, trashViewerKey, viewerIndex,
    viewerScrollTimerRef, viewerSettledIndexRef, viewerVideoRefs,
  ]: UseCloudHistoryContextArgs) {
// region useCloudHistory
  useEffect(() => {
    if (!auth?.authenticated || navigationHistoryReadyRef.current) return;

    const initialFolderKey = currentFolderKey;
    if (initialFolderKey && !folders.some((folder) => folder.key === initialFolderKey)) {
      return;
    }

    const chain = buildFolderNavigationChain(initialFolderKey, folders);

    replaceHistoryEntry(buildInitialCloudHistoryState(window.history.state));

    chain.forEach((folderKey) => {
      pushHistoryEntry({
          ...(window.history.state ?? {}),
          hnFolder: folderKey,
        });
    });

    navigationHistoryReadyRef.current = true;
  }, [auth?.authenticated, folders, currentFolderKey]);

  useEffect(() => {
    const handleCloudBack = (event: PopStateEvent) => {
      let state = (event.state ?? {}) as Record<string, unknown>;
      // Repair old history entries after AUDIO folder deletion without a new
      // listener or redirects. Only AUDIO state is changed; gallery is untouched.
      if (state.hnAudio === true && typeof state.hnAudioFolderKey === 'string'
        && deletedAudioFolderFallbacksRef.current.has(state.hnAudioFolderKey)) {
        state = {
          ...state,
          hnAudioFolderKey: deletedAudioFolderFallbacksRef.current.get(state.hnAudioFolderKey) ?? null,
          hnAudioFolderActionKey: null,
          hnAudioPlus: false,
          hnAudioCreate: false,
        };
        replaceHistoryEntry(state);
      }
      const targetFolderKey = typeof state.hnFolder === 'string' ? state.hnFolder : null;

      // Temporary screens sometimes close directly after moving, organizing or
      // selecting files, leaving a stale pushState entry behind. Android Back
      // must NOT replay invisible actions in the same folder. If no overlay is
      // actually open, skip those entries until a different folder (or the
      // previous real browser page) is reached.
      const hasVisibleHistoryLayer = Boolean(
        viewerIndex !== null ||
        selectedMediaKeys.length ||
        selectedMedia ||
        actionMedia ||
        folderAction ||
        showStorageInfo ||
        showAudioLibrary ||
        showBooks ||
        showTrash ||
        showDuplicates ||
        trashViewerKey ||
        trashSelectedKeys.length ||
        showTrashViewMenu ||
        trashDeleteKeys?.length ||
        showAiPanel ||
        showSemanticSearch ||
        aiExpandedModule ||
        aiReviewDetail ||
        showCreateFolder ||
        showInstallHelp ||
        showMoveMedia ||
        deleteMediaKeys?.length ||
        showPlusMenu ||
        showGallerySearch ||
        showGalleryMenu
      );
      if (shouldSkipStaleHistoryEntry({
        historyReady: navigationHistoryReadyRef.current,
        destination: state,
        targetFolderKey, currentFolderKey, hasVisibleHistoryLayer,
      })) {
        window.history.back();
        return;
      }

      // The gallery and its fullscreen viewer share the SAME popstate owner.
      // Android WebView Back, browser Back and iPhone PWA Back all pass through
      // this handler; a nested layer retaining hnViewer does not close media.
      if (shouldCloseViewerOnHistoryChange(viewerIndex !== null, state)) {
        Object.values(viewerVideoRefs.current).forEach((video) => video?.pause());
        setViewerIndex(null);
        setViewerPlaying(false);
        setViewerTime(0);
        setViewerDuration(0);
        setViewerControlsVisible(true);
        setViewerPhotoZoom(1);
        viewerSettledIndexRef.current = null;
        if (viewerScrollTimerRef.current !== null) {
          window.clearTimeout(viewerScrollTimerRef.current);
          viewerScrollTimerRef.current = null;
        }
      }

      const layers = projectCloudHistoryLayers(state, selectedMediaKeys.length);
      setCurrentFolderKey(targetFolderKey);
      setGallerySearch('');
      setShowGallerySearch(layers.gallerySearchOpen);
      setShowGalleryMenu(layers.galleryMenuOpen);
      setShowPlusMenu(layers.plusMenuOpen);

      if (layers.clearPlusOnSelectionExit) {
        replaceHistoryEntry({
            ...state,
            hnPlus: false,
          });
      }

      setShowStorageInfo(layers.profileOpen);
      setShowAudioLibrary(layers.audioOpen);
      setShowBooks(state.hnBooks === true);
      setBookRoute(state.hnBooksMode === 'editor' || state.hnBooksMode === 'reader' ? state.hnBooksMode : 'library');
      setBookId(typeof state.hnBooksId === 'string' ? state.hnBooksId : null);
      setAudioFolderKey(layers.audioFolderKey);
      setAudioMenuOpen(layers.audioMenuOpen);
      setAudioCreateOpen(layers.audioCreateOpen);
      setAudioFolderActionKey(layers.audioFolderActionKey);
      setShowTrash(layers.trashOpen);
      setShowDuplicates(layers.duplicatesOpen);
      setTrashViewerKey(layers.trashViewerKey);
      if (layers.clearTrashSelection) setTrashSelectedKeys([]);
      setShowTrashViewMenu(layers.trashMenuOpen);
      if (layers.clearTrashDelete) setTrashDeleteKeys(null);
      setShowAiPanel(layers.aiOpen);
      setShowSemanticSearch(layers.semanticOpen);
      setAiExpandedModule(layers.aiModule);
      if (layers.clearAiReview) {
        setAiReviewDetail(null);
        setAiReviewSelectedKeys([]);
      }
      setShowCreateFolder(layers.createFolderOpen);
      setShowInstallHelp(layers.installHelpOpen);
      setShowMoveMedia(layers.moveMediaOpen);

      if (layers.clearDeleteConfirm) {
        setDeleteMediaKeys(null);
      }

      if (layers.clearMediaSelection) {
        setSelectedMediaKeys([]);
      }

      setSelectedMedia(
        layers.mediaDetailsKey
          ? mediaItems.find((item) => item.key === layers.mediaDetailsKey) ?? null
          : null,
      );

      setFolderAction(
        layers.folderActionKey
          ? folders.find((folder) => folder.key === layers.folderActionKey) ?? null
          : null,
      );

      if (!layers.folderActionKey) {
        setFolderActionMode('details');
      }

      setActionMedia(null);
    };

    window.addEventListener('popstate', handleCloudBack);
    return () => window.removeEventListener('popstate', handleCloudBack);
  }, [
    folders, mediaItems, currentFolderKey, viewerIndex,
    selectedMediaKeys.length, selectedMedia?.key, actionMedia?.key,
    folderAction?.key, showStorageInfo, showAudioLibrary, showBooks, audioFolderKey, audioMenuOpen, audioCreateOpen, audioFolderActionKey, showTrash, showDuplicates,
    trashViewerKey, trashSelectedKeys.length, showTrashViewMenu,
    trashDeleteKeys?.length, showAiPanel, showSemanticSearch, aiExpandedModule,
    aiReviewDetail?.id, showCreateFolder, showInstallHelp,
    showMoveMedia, deleteMediaKeys?.length, showPlusMenu,
    showGallerySearch, showGalleryMenu,
  ]);
// endregion useCloudHistory
}

type UsePrimaryPanelHistoryContext =
  Pick<UseLibraryNavigationStateValues, 'audioCreateOpen' | 'audioMenuOpen' | 'showAudioLibrary'> &
  Pick<ReturnType<typeof useDuplicatesState>, 'showDuplicates'> &
  Pick<ReturnType<typeof useDriveSetupState>, 'showStorageInfo'> &
  Pick<ReturnType<typeof useTrashState>, 'showTrash'>;

type UsePrimaryPanelHistoryContextArgs = [
  audioCreateOpen: UsePrimaryPanelHistoryContext['audioCreateOpen'],
  audioMenuOpen: UsePrimaryPanelHistoryContext['audioMenuOpen'],
  showAudioLibrary: UsePrimaryPanelHistoryContext['showAudioLibrary'],
  showDuplicates: UsePrimaryPanelHistoryContext['showDuplicates'],
  showStorageInfo: UsePrimaryPanelHistoryContext['showStorageInfo'],
  showTrash: UsePrimaryPanelHistoryContext['showTrash'],
];

export function usePrimaryPanelHistory([
    audioCreateOpen, audioMenuOpen, showAudioLibrary, showDuplicates, showStorageInfo,
    showTrash,
  ]: UsePrimaryPanelHistoryContextArgs) {
// region usePrimaryPanelHistory
  useHistoryLayer(showStorageInfo, 'hnProfile', true, [showStorageInfo]);

  // Reuse the sole App history owner for Android and PWA Back.
  useEffect(() => {
    if (!showAudioLibrary || window.history.state?.hnAudio === true) return;
    pushHistoryEntry({
        ...(window.history.state ?? {}),
        hnAudio: true,
        hnAudioFolderKey: null,
        hnAudioPlus: false,
        hnAudioCreate: false,
      });
  }, [showAudioLibrary]);

  // Nested AUDIO layers use the same sole App popstate owner as Álbumes.
  useHistoryLayer(showAudioLibrary && audioMenuOpen, 'hnAudioPlus', true, [showAudioLibrary, audioMenuOpen], 'hnAudio');

  useHistoryLayer(showAudioLibrary && audioCreateOpen, 'hnAudioCreate', true, [showAudioLibrary, audioCreateOpen], 'hnAudio');

  useHistoryLayer(showTrash, 'hnTrash', true, [showTrash]);

  useHistoryLayer(showDuplicates, 'hnDuplicates', true, [showDuplicates]);
// endregion usePrimaryPanelHistory
}

type UseReviewHistoryContext =
  Pick<ReturnType<typeof useAiState <AiReviewDetailState>>, 'aiExpandedModule' | 'aiReviewDetail' | 'showAiPanel' | 'showSemanticSearch'> &
  Pick<ReturnType<typeof useTrashState>, 'showTrashViewMenu' | 'trashDeleteKeys' | 'trashSelectedKeys' | 'trashViewerKey'>;

type UseReviewHistoryContextArgs = [
  aiExpandedModule: UseReviewHistoryContext['aiExpandedModule'],
  aiReviewDetail: UseReviewHistoryContext['aiReviewDetail'],
  showAiPanel: UseReviewHistoryContext['showAiPanel'],
  showSemanticSearch: UseReviewHistoryContext['showSemanticSearch'],
  showTrashViewMenu: UseReviewHistoryContext['showTrashViewMenu'],
  trashDeleteKeys: UseReviewHistoryContext['trashDeleteKeys'],
  trashSelectedKeys: UseReviewHistoryContext['trashSelectedKeys'],
  trashViewerKey: UseReviewHistoryContext['trashViewerKey'],
];

export function useReviewHistory([
    aiExpandedModule, aiReviewDetail, showAiPanel, showSemanticSearch, showTrashViewMenu,
    trashDeleteKeys, trashSelectedKeys, trashViewerKey,
  ]: UseReviewHistoryContextArgs) {
// region useReviewHistory
  useHistoryLayer(trashViewerKey, 'hnTrashViewerKey', trashViewerKey ?? undefined, [trashViewerKey]);

  useHistoryLayer(trashSelectedKeys.length, 'hnTrashSelection', true, [trashSelectedKeys.length]);

  useHistoryLayer(showTrashViewMenu, 'hnTrashViewMenu', true, [showTrashViewMenu]);

  useHistoryLayer(trashDeleteKeys?.length, 'hnTrashDelete', true, [trashDeleteKeys?.length]);

  useHistoryLayer(showAiPanel, 'hnAi', true, [showAiPanel]);

  // Android's native Back gesture returns from semantic search to the AI hub.
  // The semantic layer must have its own history entry, just like other panels.
  useHistoryLayer(showAiPanel && showSemanticSearch, 'hnSemantic', true, [showAiPanel, showSemanticSearch], 'hnAi');

  useHistoryLayer(showAiPanel && aiExpandedModule, 'hnAiModule', aiExpandedModule ?? undefined, [showAiPanel, aiExpandedModule], 'hnAi');

  useHistoryLayer(aiReviewDetail, 'hnAiReview', true, [aiReviewDetail?.id, aiReviewDetail?.kind]);
// endregion useReviewHistory
}

type UseGalleryLayerHistoryContext =
  Pick<UseGalleryActionStateValues, 'deleteMediaKeys' | 'folderAction'> &
  Pick<ReturnType<typeof useViewerState>, 'selectedMedia'> &
  Pick<UseMediaSelectionStateValues, 'selectedMediaKeys' | 'showMoveMedia'> &
  Pick<UseLibraryNavigationStateValues, 'showCreateFolder' | 'showPlusMenu'> &
  Pick<UseGallerySearchStateValues, 'showGalleryMenu' | 'showGallerySearch'> &
  Pick<ReturnType<typeof useInstallHelp>, 'showInstallHelp'>;

type UseGalleryLayerHistoryContextArgs = [
  deleteMediaKeys: UseGalleryLayerHistoryContext['deleteMediaKeys'],
  folderAction: UseGalleryLayerHistoryContext['folderAction'],
  selectedMedia: UseGalleryLayerHistoryContext['selectedMedia'],
  selectedMediaKeys: UseGalleryLayerHistoryContext['selectedMediaKeys'],
  showCreateFolder: UseGalleryLayerHistoryContext['showCreateFolder'],
  showGalleryMenu: UseGalleryLayerHistoryContext['showGalleryMenu'],
  showGallerySearch: UseGalleryLayerHistoryContext['showGallerySearch'],
  showInstallHelp: UseGalleryLayerHistoryContext['showInstallHelp'],
  showMoveMedia: UseGalleryLayerHistoryContext['showMoveMedia'],
  showPlusMenu: UseGalleryLayerHistoryContext['showPlusMenu'],
];

export function useGalleryLayerHistory([
    deleteMediaKeys, folderAction, selectedMedia, selectedMediaKeys, showCreateFolder,
    showGalleryMenu, showGallerySearch, showInstallHelp, showMoveMedia, showPlusMenu,
  ]: UseGalleryLayerHistoryContextArgs) {
// region useGalleryLayerHistory
  useHistoryLayer(showCreateFolder, 'hnCreateFolder', true, [showCreateFolder]);

  useHistoryLayer(showInstallHelp, 'hnInstallHelp', true, [showInstallHelp]);

  useHistoryLayer(selectedMedia, 'hnMediaDetailsKey', selectedMedia?.key, [selectedMedia?.key]);

  useHistoryLayer(folderAction, 'hnFolderActionKey', folderAction?.key, [folderAction?.key]);

  useHistoryLayer(showMoveMedia, 'hnMoveMedia', true, [showMoveMedia]);

  useHistoryLayer(deleteMediaKeys?.length, 'hnDeleteConfirm', true, [deleteMediaKeys?.length]);

  useEffect(() => {
    if (!selectedMediaKeys.length || window.history.state?.hnSelection === true) return;

    const currentState = (window.history.state ?? {}) as Record<string, unknown>;
    if (currentState.hnPlus === true && !showPlusMenu) {
      replaceHistoryEntry({
          ...currentState,
          hnPlus: false,
        });
    }

    pushHistoryEntry({
        ...(window.history.state ?? {}),
        hnSelection: true,
        hnPlus: false,
      });
  }, [selectedMediaKeys.length, showPlusMenu]);

  useHistoryLayer(showPlusMenu, 'hnPlus', true, [showPlusMenu]);

  useHistoryLayer(showGallerySearch, 'hnSearch', true, [showGallerySearch]);

  useHistoryLayer(showGalleryMenu, 'hnGalleryMenu', true, [showGalleryMenu]);
// endregion useGalleryLayerHistory
}

type UseViewerHistoryContext =
  { viewerMedia: MediaRecord | null };

type UseViewerHistoryContextArgs = [
  viewerMedia: UseViewerHistoryContext['viewerMedia'],
];

export function useViewerHistory([
    viewerMedia,
  ]: UseViewerHistoryContextArgs) {
// region useViewerHistory
  useHistoryLayer(viewerMedia, 'hnViewer', true, [viewerMedia?.key]);
// endregion useViewerHistory
}
