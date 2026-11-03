/**
 * Pure, non-persistent album drag ordering for HAVANA CLOUD.
 * No media reads, uploads, album mutations or network access.
 */
export interface FolderDragTargetRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function nextFolderDragOrder(
  order: readonly string[],
  sourceKey: string,
  targetKey: string,
  clientX: number,
  clientY: number,
  rect: FolderDragTargetRect,
): string[] | null {
  if (sourceKey === targetKey || !order.includes(sourceKey) || !order.includes(targetKey)) return null;
  if (!(rect.width > 0) || !(rect.height > 0)) return null;

  const withoutSource = order.filter((key) => key !== sourceKey);
  const targetIndex = withoutSource.indexOf(targetKey);
  if (targetIndex < 0) return null;

  const verticalDistance = clientY - (rect.top + rect.height / 2);
  const placeAfter = Math.abs(verticalDistance) > rect.height * 0.22
    ? verticalDistance > 0
    : clientX > rect.left + rect.width / 2;
  const insertIndex = Math.max(0, Math.min(
    withoutSource.length,
    targetIndex + (placeAfter ? 1 : 0),
  ));
  withoutSource.splice(insertIndex, 0, sourceKey);
  return withoutSource.every((key, i) => key === order[i]) ? null : withoutSource;
}

/** First visual preview must NEVER wait 120ms; drop is always final. */
export function shouldPreviewFolderDrag(
  lastPreviewAt: number | null,
  now: number,
  finalize: boolean,
): boolean {
  return finalize || lastPreviewAt === null || now - lastPreviewAt >= 120;
}
