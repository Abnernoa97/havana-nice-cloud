import { useEffect } from 'react';
import type useAiState from '../../features/ai/useAiState';
import type useDriveSetupState from '../../features/drive/useDriveSetupState';
import type useViewerState from '../../features/viewer/useViewerState';
import type useDuplicatesState from '../../features/duplicates/useDuplicatesState';
import { type AiReviewDetailState } from '../../features/ai/review-projection';
import type { UseCloudLibraryStateValues } from '../coordination/useCatalogState';
import type { UseSessionStateValues } from '../coordination/useSessionState';
import type { UseGalleryActionStateValues } from './useNavigationState';
import type { UseLibraryNavigationStateValues } from './useNavigationState';
import type { UseMediaSelectionStateValues } from './useNavigationState';

type UseNavigationCleanupContext =
  Pick<UseSessionStateValues, 'auth'> &
  { cancelFolderPointer: () => void } &
  { clearFolderLongPress: () => void } &
  { clearMediaLongPress: () => void } &
  { resetFolderDrag: () => void } &
  Pick<UseLibraryNavigationStateValues, 'currentFolderKey' | 'setCurrentFolderKey' | 'showAudioLibrary' | 'showBooks'> &
  { folderDragRef: { current: unknown } } &
  { folderLongPressStartRef: { current: unknown } } &
  Pick<UseCloudLibraryStateValues, 'folders'> &
  Pick<UseMediaSelectionStateValues, 'setActionMedia' | 'setSelectedMediaKeys' | 'setShowMoveMedia'> &
  Pick<UseGalleryActionStateValues, 'setFolderAction' | 'setFolderActionMode'> &
  Pick<ReturnType<typeof useAiState <AiReviewDetailState>>, 'showAiPanel'> &
  Pick<ReturnType<typeof useDuplicatesState>, 'showDuplicates'> &
  Pick<ReturnType<typeof useDriveSetupState>, 'showStorageInfo'> &
  { suppressFolderClickRef: { current: string | null } } &
  { suppressMediaClickRef: { current: string | null } } &
  Pick<ReturnType<typeof useViewerState>, 'viewerIndex'>;

type UseNavigationCleanupContextArgs = [
  auth: UseNavigationCleanupContext['auth'],
  cancelFolderPointer: UseNavigationCleanupContext['cancelFolderPointer'],
  clearFolderLongPress: UseNavigationCleanupContext['clearFolderLongPress'],
  clearMediaLongPress: UseNavigationCleanupContext['clearMediaLongPress'],
  currentFolderKey: UseNavigationCleanupContext['currentFolderKey'],
  folderDragRef: UseNavigationCleanupContext['folderDragRef'],
  folderLongPressStartRef: UseNavigationCleanupContext['folderLongPressStartRef'],
  folders: UseNavigationCleanupContext['folders'],
  resetFolderDrag: UseNavigationCleanupContext['resetFolderDrag'],
  setActionMedia: UseNavigationCleanupContext['setActionMedia'],
  setCurrentFolderKey: UseNavigationCleanupContext['setCurrentFolderKey'],
  setFolderAction: UseNavigationCleanupContext['setFolderAction'],
  setFolderActionMode: UseNavigationCleanupContext['setFolderActionMode'],
  setSelectedMediaKeys: UseNavigationCleanupContext['setSelectedMediaKeys'],
  setShowMoveMedia: UseNavigationCleanupContext['setShowMoveMedia'],
  showAiPanel: UseNavigationCleanupContext['showAiPanel'],
  showAudioLibrary: UseNavigationCleanupContext['showAudioLibrary'],
  showBooks: UseNavigationCleanupContext['showBooks'],
  showDuplicates: UseNavigationCleanupContext['showDuplicates'],
  showStorageInfo: UseNavigationCleanupContext['showStorageInfo'],
  suppressFolderClickRef: UseNavigationCleanupContext['suppressFolderClickRef'],
  suppressMediaClickRef: UseNavigationCleanupContext['suppressMediaClickRef'],
  viewerIndex: UseNavigationCleanupContext['viewerIndex'],
];

export function useNavigationCleanup([
    auth, cancelFolderPointer, clearFolderLongPress, clearMediaLongPress, currentFolderKey,
    folderDragRef, folderLongPressStartRef, folders, resetFolderDrag, setActionMedia,
    setCurrentFolderKey, setFolderAction, setFolderActionMode, setSelectedMediaKeys, setShowMoveMedia,
    showAiPanel, showAudioLibrary, showBooks, showDuplicates, showStorageInfo,
    suppressFolderClickRef, suppressMediaClickRef, viewerIndex,
  ]: UseNavigationCleanupContextArgs) {
// region useNavigationCleanup
  useEffect(() => {
    try {
      window.localStorage.removeItem('hn_current_folder');
    } catch {
      // Old persisted folder state is optional and can be ignored.
    }
  }, []);

  useEffect(() => {
    if (
      currentFolderKey &&
      folders.length > 0 &&
      !folders.some((folder) => folder.key === currentFolderKey)
    ) {
      setCurrentFolderKey(null);
    }
  }, [folders, currentFolderKey]);

  useEffect(() => {
    setSelectedMediaKeys([]);
    setShowMoveMedia(false);
    setActionMedia(null);

    clearMediaLongPress();
    suppressMediaClickRef.current = null;

    clearFolderLongPress();
    if (folderDragRef.current) resetFolderDrag();
    suppressFolderClickRef.current = null;
    setFolderAction(null);
    setFolderActionMode('details');
  }, [currentFolderKey]);

  // No gesture can outlive a change of screen.
  useEffect(() => {
    if (folderDragRef.current || folderLongPressStartRef.current) cancelFolderPointer();
  }, [viewerIndex, showStorageInfo, showAudioLibrary, showBooks, showAiPanel, showDuplicates, auth?.authenticated]);
// endregion useNavigationCleanup
}
