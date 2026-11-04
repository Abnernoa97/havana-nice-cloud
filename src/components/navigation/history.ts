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
