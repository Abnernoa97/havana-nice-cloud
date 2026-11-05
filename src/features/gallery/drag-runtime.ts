type DragPoint = { x: number; y: number };
type DragBase = { startX: number; startY: number };
type MediaDrag = DragBase & {
  keys: string[];
  targetFolderKey: string | null;
  targetMediaKey: string | null;
};
type FolderDrag = DragBase & { key: string };

/** The original requestAnimationFrame-driven media preview/hit test without network waits. */
export function renderMediaDragFrame({
  drag, point, ghost, onTargetsChanged,
}: {
  drag: MediaDrag;
  point: DragPoint;
  ghost: HTMLDivElement | null;
  onTargetsChanged: (folderKey: string | null, mediaKey: string | null) => void;
}) {
  if (ghost) {
    ghost.style.setProperty('--hn-media-drag-x', `${point.x - drag.startX}px`);
    ghost.style.setProperty('--hn-media-drag-y', `${point.y - drag.startY}px`);
  }
  if (point.y < 115) {
    window.scrollBy({ top: -10, behavior: 'auto' });
  } else if (point.y > window.innerHeight - 145) {
    window.scrollBy({ top: 10, behavior: 'auto' });
  }
  const hit = document.elementFromPoint(point.x, point.y);
  const folderTile = hit?.closest?.('[data-folder-key]') as HTMLElement | null;
  const folderKey = folderTile?.dataset.folderKey ?? null;
  if (folderKey) {
    if (drag.targetFolderKey !== folderKey || drag.targetMediaKey !== null) {
      drag.targetFolderKey = folderKey;
      drag.targetMediaKey = null;
      onTargetsChanged(folderKey, null);
    }
    return;
  }
  const mediaTile = hit?.closest?.('[data-media-key]') as HTMLElement | null;
  const mediaKey = mediaTile?.dataset.mediaKey ?? null;
  const validMediaTarget = mediaKey && !drag.keys.includes(mediaKey) ? mediaKey : null;
  if (drag.targetFolderKey !== null || drag.targetMediaKey !== validMediaTarget) {
    drag.targetFolderKey = null;
    drag.targetMediaKey = validMediaTarget;
    onTargetsChanged(null, validMediaTarget);
  }
}

/** Same exact grouping thresholds, hit-testing order and GPU transform as original runtime. */
export function renderFolderDragFrame({
  drag, point, ghost, onClearGroup, onScheduleGroup, onReorder,
}: {
  drag: FolderDrag;
  point: DragPoint;
  ghost: HTMLDivElement | null;
  onClearGroup: () => void;
  onScheduleGroup: (targetKey: string) => void;
  onReorder: (targetKey: string, x: number, y: number) => void;
}) {
  const hit = document.elementFromPoint(point.x, point.y);
  const tile = hit?.closest?.('[data-folder-key]') as HTMLElement | null;
  const targetKey = tile?.dataset.folderKey ?? null;
  if (!tile || !targetKey || targetKey === drag.key) {
    onClearGroup();
  } else {
    const coverRect = tile.querySelector<HTMLElement>('.albumCover')?.getBoundingClientRect();
    const inGroupZone = Boolean(
      coverRect &&
      point.x > coverRect.left + coverRect.width * 0.22 &&
      point.x < coverRect.right - coverRect.width * 0.22 &&
      point.y > coverRect.top + coverRect.height * 0.18 &&
      point.y < coverRect.bottom - coverRect.height * 0.18
    );
    if (inGroupZone) onScheduleGroup(targetKey);
    else {
      onClearGroup();
      onReorder(targetKey, point.x, point.y);
    }
  }
  if (ghost) {
    const dx = point.x - drag.startX;
    const dy = point.y - drag.startY;
    ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.03)`;
  }
  if (point.y < 115) window.scrollBy({ top: -10, behavior: 'auto' });
  else if (point.y > window.innerHeight - 145) window.scrollBy({ top: 10, behavior: 'auto' });
}

type CapturableDragPointer = {
  element: HTMLButtonElement;
  pointerId: number;
};

/** One best-effort pointer capture policy shared by media and folder dragging.
 * Android WebView may reject capture; visual drag must still proceed.
 */
export function captureDragPointer(pointer: CapturableDragPointer): void {
  try {
    pointer.element.setPointerCapture(pointer.pointerId);
  } catch {
    // Continue without capture exactly as before.
  }
}

/** Reset both drag types without throwing if capture ended or is unsupported. */
export function releaseDragPointer(pointer: CapturableDragPointer): void {
  try {
    if (pointer.element.hasPointerCapture?.(pointer.pointerId)) {
      pointer.element.releasePointerCapture(pointer.pointerId);
    }
  } catch {
    // Pointer capture is best-effort in Android WebView.
  }
}

/** Preserve React pointer snapshot on mouse, touch and Android WebView.
 * One point-in-time copy: never retain the synthetic React event itself.
 */
export function dragPointerStart(event: {
  clientX: number;
  clientY: number;
  pointerId: number;
  currentTarget: HTMLButtonElement;
}): { x: number; y: number; pointerId: number; element: HTMLButtonElement } {
  return {
    x: event.clientX,
    y: event.clientY,
    pointerId: event.pointerId,
    element: event.currentTarget,
  };
}

/** Shared initial gesture geometry; drag-specific targets stay with the caller. */
export function dragStartFields(start: {
  x: number; y: number; pointerId: number; element: HTMLButtonElement;
}) {
  return {
    startX: start.x,
    startY: start.y,
    pointerId: start.pointerId,
    element: start.element,
    moved: false,
  };
}

/** Exact unchanged ghost origin relative to the tile bounding rectangle. */
export function dragVisualOrigin(
  start: { x: number; y: number },
  rect: { left: number; top: number; width: number },
) {
  return {
    x: start.x,
    y: start.y,
    offsetX: start.x - rect.left,
    offsetY: start.y - rect.top,
    width: rect.width,
  };
}

/** Same strict > geometry for folder, media and trash gestures (6/12/20 px). */
export function pointerMovedBeyond(start: { x: number; y: number }, point: { clientX: number; clientY: number }, threshold: number) {
  return Math.hypot(point.clientX - start.x, point.clientY - start.y) > threshold;
}


/** Reuse the existing album cover DOM for drag ghost; no second image or
 * local-first thumbnail reader is mounted during the gesture.
 */
export function copyFolderCoverToGhost(node: HTMLSpanElement | null, sourceElement: HTMLButtonElement | undefined) {
  if (!node || node.childNodes.length) return;
  const sourceCover = sourceElement?.querySelector('.albumCover');
  if (!sourceCover) return;
  node.append(...Array.from(sourceCover.childNodes, (child) => child.cloneNode(true)));
}
