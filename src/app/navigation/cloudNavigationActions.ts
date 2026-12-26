import type useAiState from '../../features/ai/useAiState';
import { buildFolderNavigationState, shouldNavigateBackForLayer, clearHistoryFlagState, activeHistoryLayerCount, resetHistoryLayersState } from '../../components/navigation/history';
import { type AiReviewDetailState } from '../../features/ai/review-projection';
import { recordDiagnosticAction } from '../../services/cloud-diagnostics';
import type { UseGalleryActionStateValues } from './useNavigationState';
import type { UseGallerySearchStateValues } from './useNavigationState';
import type { UseLibraryNavigationStateValues } from './useNavigationState';
import type { UseNavigationHistoryStateValues } from './useNavigationState';

type CreateCloudNavigationActionsContext =
  Pick<UseLibraryNavigationStateValues, 'currentFolderKey' | 'setCurrentFolderKey' | 'setShowPlusMenu'> &
  Pick<UseNavigationHistoryStateValues, 'navigationHistoryReadyRef'> &
  Pick<ReturnType<typeof useAiState <AiReviewDetailState>>, 'setAiExpandedModule'> &
  Pick<UseGalleryActionStateValues, 'setFolderAction' | 'setFolderActionMode'> &
  Pick<UseGallerySearchStateValues, 'setGallerySearch' | 'setShowGalleryMenu' | 'setShowGallerySearch'>;

type CreateCloudNavigationActionsContextArgs = [
  currentFolderKey: CreateCloudNavigationActionsContext['currentFolderKey'],
  navigationHistoryReadyRef: CreateCloudNavigationActionsContext['navigationHistoryReadyRef'],
  setAiExpandedModule: CreateCloudNavigationActionsContext['setAiExpandedModule'],
  setCurrentFolderKey: CreateCloudNavigationActionsContext['setCurrentFolderKey'],
  setFolderAction: CreateCloudNavigationActionsContext['setFolderAction'],
  setFolderActionMode: CreateCloudNavigationActionsContext['setFolderActionMode'],
  setGallerySearch: CreateCloudNavigationActionsContext['setGallerySearch'],
  setShowGalleryMenu: CreateCloudNavigationActionsContext['setShowGalleryMenu'],
  setShowGallerySearch: CreateCloudNavigationActionsContext['setShowGallerySearch'],
  setShowPlusMenu: CreateCloudNavigationActionsContext['setShowPlusMenu'],
];

export function createCloudNavigationActions([
    currentFolderKey, navigationHistoryReadyRef, setAiExpandedModule, setCurrentFolderKey, setFolderAction,
    setFolderActionMode, setGallerySearch, setShowGalleryMenu, setShowGallerySearch, setShowPlusMenu,
  ]: CreateCloudNavigationActionsContextArgs) {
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
  return [ openFolderWithHistory, backFromFolder, closeHistoryLayer, closeAiExpandedModule, hidePlusMenuWithoutNavigation, clearCurrentHistoryFlag, leaveHistoryLayersImmediately, closeFolderActionAfterSuccess ] as const;
}
