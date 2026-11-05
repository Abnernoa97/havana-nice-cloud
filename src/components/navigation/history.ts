import type { FolderRecord } from '../../services/folder-types';

/**
 * HAVANA CLOUD — one canonical decision for restoring fullscreen viewer state
 * when the browser / Android WebView / PWA traverses the history stack.
 * A still-active viewer entry must not dismiss the viewer when a nested
 * screen or menu closes. The gallery's sole popstate owner applies the result.
 * Pure: no history writes, listeners, network or storage side effects.
 */
export function shouldCloseViewerOnHistoryChange(
  viewerOpen: boolean,
  destination: Record<string, unknown> | null | undefined,
): boolean {
  return viewerOpen && destination?.hnViewer !== true;
}

/**
 * One owner for the original folder-opening navigation flags. No browser
 * mutations; the sole App popstate owner still pushes the returned state.
 */
export function buildFolderNavigationState(
  previous: Record<string, unknown> | null | undefined,
  folderKey: string | null,
): Record<string, unknown> {
  return {
    ...(previous ?? {}),
    hnFolder: folderKey,
    hnProfile: false,
    hnTrash: false,
    hnDuplicates: false,
    hnTrashViewerKey: null,
    hnTrashSelection: false,
    hnTrashViewMenu: false,
    hnTrashDelete: false,
    hnViewer: false,
    hnAi: false,
    hnSemantic: false,
    hnAiModule: null,
    hnAiReview: false,
    hnCreateFolder: false,
    hnInstallHelp: false,
    hnMediaDetailsKey: null,
    hnFolderActionKey: null,
    hnMoveMedia: false,
    hnDeleteConfirm: false,
    hnSelection: false,
    hnPlus: false,
    hnSearch: false,
    hnGalleryMenu: false,
  };
}

/** Root history flags reuse the canonical folder transition instead of drift. */
export function buildInitialCloudHistoryState(previous: Record<string, unknown> | null | undefined) {
  return { ...buildFolderNavigationState(previous, null), hnCloud: true };
}

/** Parent-first history replay; preserve the original loop on malformed cycles. */
export function buildFolderNavigationChain(initialFolderKey: string | null, folders: FolderRecord[]) {
  const chain: string[] = [];
  const visited = new Set<string>();
  let cursor = initialFolderKey;
  while (cursor && !visited.has(cursor)) {
    const folder = folders.find((entry) => entry.key === cursor);
    if (!folder) break;
    visited.add(cursor);
    chain.unshift(folder.key);
    cursor = folder.parentKey;
  }
  return chain;
}

/** Pure decision only; App keeps the ONE popstate listener for Android/PWA. */
export function shouldSkipStaleHistoryEntry({ historyReady, destination, targetFolderKey, currentFolderKey, hasVisibleHistoryLayer }: {
  historyReady: boolean;
  destination: Record<string, unknown>;
  targetFolderKey: string | null;
  currentFolderKey: string | null;
  hasVisibleHistoryLayer: boolean;
}) {
  return historyReady && destination.hnCloud === true && targetFolderKey === currentFolderKey &&
    destination.hnAi !== true && !hasVisibleHistoryLayer;
}

export function shouldNavigateBackForLayer(state: Record<string, unknown>, marker: string) {
  return Boolean(state[marker]);
}

/** Null means the original no-op; no writes performed here. */
export function clearHistoryFlagState(state: Record<string, unknown>, marker: string) {
  if (state[marker] !== true && state[marker] == null) return null;
  return { ...state, [marker]: marker.endsWith('Key') ? null : false };
}

export function activeHistoryLayerCount(state: Record<string, unknown>, markers: string[]) {
  return markers.filter((marker) => Boolean(state[marker])).length;
}

export function resetHistoryLayersState(state: Record<string, unknown>, markers: string[]) {
  const next = { ...state };
  markers.forEach((marker) => {
    next[marker] = marker.endsWith('Key') ? null : false;
  });
  return next;
}
