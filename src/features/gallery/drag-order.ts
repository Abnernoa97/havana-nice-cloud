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

/** Shared marker geometry for preview and release. */
export function folderInsertionSide(rect: FolderDragTargetRect, x: number, y: number): 'before' | 'after' {
  const dy = y - (rect.top + rect.height / 2);
  return (Math.abs(dy) > rect.height * .22 ? dy > 0 : x > rect.left + rect.width / 2) ? 'after' : 'before';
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

  const placeAfter = folderInsertionSide(rect, clientX, clientY) === 'after';
  const insertIndex = Math.max(0, Math.min(
    withoutSource.length,
    targetIndex + (placeAfter ? 1 : 0),
  ));
  withoutSource.splice(insertIndex, 0, sourceKey);
  return withoutSource.every((key, i) => key === order[i]) ? null : withoutSource;
}
