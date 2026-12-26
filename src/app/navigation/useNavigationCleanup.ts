import { useEffect } from 'react';
import type useAiState from '../../features/ai/useAiState';
import type useDriveSetupState from '../../features/drive/useDriveSetupState';
import type useViewerState from '../../features/viewer/useViewerState';
import type useDuplicatesState from '../../features/duplicates/useDuplicatesState';
import { type AiReviewDetailState } from '../../features/ai/review-projection';
import type { useCloudLibraryState } from '../coordination/useCatalogState';
import type { useSessionState } from '../coordination/useSessionState';
import type { useGalleryActionState } from './useNavigationState';
import type { useLibraryNavigationState } from './useNavigationState';
import type { useMediaSelectionState } from './useNavigationState';

type UseNavigationCleanupContext =
  Pick<ReturnType<typeof useSessionState>, 'auth'> &
  { cancelFolderPointer: () => void } &
  { clearFolderLongPress: () => void } &
  { clearMediaLongPress: () => void } &
  { resetFolderDrag: () => void } &
  Pick<ReturnType<typeof useLibraryNavigationState>, 'currentFolderKey' | 'setCurrentFolderKey' | 'showAudioLibrary' | 'showBooks'> &
  { folderDragRef: { current: unknown } } &
  { folderLongPressStartRef: { current: unknown } } &
  Pick<ReturnType<typeof useCloudLibraryState>, 'folders'> &
  Pick<ReturnType<typeof useMediaSelectionState>, 'setActionMedia' | 'setSelectedMediaKeys' | 'setShowMoveMedia'> &
  Pick<ReturnType<typeof useGalleryActionState>, 'setFolderAction' | 'setFolderActionMode'> &
  Pick<ReturnType<typeof useAiState <AiReviewDetailState>>, 'showAiPanel'> &
  Pick<ReturnType<typeof useDuplicatesState>, 'showDuplicates'> &
  Pick<ReturnType<typeof useDriveSetupState>, 'showStorageInfo'> &
  { suppressFolderClickRef: { current: string | null } } &
  { suppressMediaClickRef: { current: string | null } } &
  Pick<ReturnType<typeof useViewerState>, 'viewerIndex'>;

export function useNavigationCleanup({
    auth, cancelFolderPointer, clearFolderLongPress, clearMediaLongPress, currentFolderKey,
    folderDragRef, folderLongPressStartRef, folders, resetFolderDrag, setActionMedia,
    setCurrentFolderKey, setFolderAction, setFolderActionMode, setSelectedMediaKeys, setShowMoveMedia,
    showAiPanel, showAudioLibrary, showBooks, showDuplicates, showStorageInfo,
    suppressFolderClickRef, suppressMediaClickRef, viewerIndex,
  }: UseNavigationCleanupContext) {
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
