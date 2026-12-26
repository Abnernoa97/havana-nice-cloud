import type useAiState from '../../features/ai/useAiState';
import { buildFolderNavigationState, shouldNavigateBackForLayer, clearHistoryFlagState, activeHistoryLayerCount, resetHistoryLayersState } from '../../components/navigation/history';
import { type AiReviewDetailState } from '../../features/ai/review-projection';
import { recordDiagnosticAction } from '../../services/cloud-diagnostics';
import type { useGalleryActionState } from './useNavigationState';
import type { useGallerySearchState } from './useNavigationState';
import type { useLibraryNavigationState } from './useNavigationState';
import type { useNavigationHistoryState } from './useNavigationState';

type CreateCloudNavigationActionsContext =
  Pick<ReturnType<typeof useLibraryNavigationState>, 'currentFolderKey' | 'setCurrentFolderKey' | 'setShowPlusMenu'> &
  Pick<ReturnType<typeof useNavigationHistoryState>, 'navigationHistoryReadyRef'> &
  Pick<ReturnType<typeof useAiState <AiReviewDetailState>>, 'setAiExpandedModule'> &
  Pick<ReturnType<typeof useGalleryActionState>, 'setFolderAction' | 'setFolderActionMode'> &
  Pick<ReturnType<typeof useGallerySearchState>, 'setGallerySearch' | 'setShowGalleryMenu' | 'setShowGallerySearch'>;

export function createCloudNavigationActions({
    currentFolderKey, navigationHistoryReadyRef, setAiExpandedModule, setCurrentFolderKey, setFolderAction,
    setFolderActionMode, setGallerySearch, setShowGalleryMenu, setShowGallerySearch, setShowPlusMenu,
  }: CreateCloudNavigationActionsContext) {
// region createCloudNavigationActions
  function openFolderWithHistory(folderKey: string | null) {
    if (folderKey) recordDiagnosticAction('openFolder');
    setGallerySearch('');
    setShowGallerySearch(false);
    setShowGalleryMenu(false);

    if (navigationHistoryReadyRef.current) {
      window.history.pushState(
        buildFolderNavigationState(window.history.state, folderKey),
        '',
        window.location.href,
      );
    }

    setCurrentFolderKey(folderKey);
  }

  function backFromFolder(fallbackParentKey: string | null) {
    if (
      navigationHistoryReadyRef.current &&
      window.history.state?.hnFolder === currentFolderKey &&
      window.history.length > 1
    ) {
      window.history.back();
      return;
    }

    setCurrentFolderKey(fallbackParentKey);
  }

  function closeHistoryLayer(
    marker: string,
    fallback: () => void,
  ) {
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    if (shouldNavigateBackForLayer(state, marker)) {
      window.history.back();
      return;
    }
    fallback();
  }

  function closeAiExpandedModule() {
    closeHistoryLayer('hnAiModule', () => setAiExpandedModule(null));
  }

  function hidePlusMenuWithoutNavigation() {
    setShowPlusMenu(false);

    const state = (window.history.state ?? {}) as Record<string, unknown>;
    if (state.hnPlus === true) {
      window.history.replaceState(
        {
          ...state,
          hnPlus: false,
        },
        '',
        window.location.href,
      );
    }
  }

  function clearCurrentHistoryFlag(marker: string) {
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    const next = clearHistoryFlagState(state, marker);
    if (!next) return;
    window.history.replaceState(next, '', window.location.href);
  }

  function leaveHistoryLayersImmediately(markers: string[]) {
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    const backDepth = activeHistoryLayerCount(state, markers);
    if (backDepth > 0) {
      window.history.go(-backDepth);
      return;
    }
    window.history.replaceState(resetHistoryLayersState(state, markers), '', window.location.href);
  }

  function closeFolderActionAfterSuccess() {
    const state = (window.history.state ?? {}) as Record<string, unknown>;

    setFolderAction(null);
    setFolderActionMode('details');

    if (state.hnFolderActionKey) {
      window.history.back();
      return;
    }

    clearCurrentHistoryFlag('hnFolderActionKey');
  }
// endregion createCloudNavigationActions
  return { openFolderWithHistory, backFromFolder, closeHistoryLayer, closeAiExpandedModule, hidePlusMenuWithoutNavigation, clearCurrentHistoryFlag, leaveHistoryLayersImmediately, closeFolderActionAfterSuccess };
}
