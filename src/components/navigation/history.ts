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
