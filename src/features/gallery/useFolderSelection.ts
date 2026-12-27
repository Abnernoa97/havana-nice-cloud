import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { FolderRecord } from '../../services/folder-types';
import { selectChildFolders } from './catalog';
import { nextFolderDragOrder, folderInsertionSide } from './drag-order';
import { captureDragPointer, releaseDragPointer, dragPointerStart, dragStartFields, dragVisualOrigin, renderFolderDragFrame, pointerMovedBeyond, copyFolderCoverToGhost } from './drag-runtime';
import { canMoveSelectedFolder, parentFolderScope, isFolderCenter } from './folder-selection';

type Point = { x: number; y: number };
type Insertion = { key: string; side: 'before' | 'after'; order: string[] };
type DragVisual = ReturnType<typeof dragVisualOrigin> & { key: string; groupTargetKey: string | null; insertion: Insertion | null };
type FolderPointer = ReturnType<typeof dragPointerStart> & { key: string };
type ActiveFolderDrag = ReturnType<typeof dragStartFields> & {
  key: string; folder: FolderRecord; groupTargetKey: string | null; captureElement: HTMLElement; insertion: Insertion | null; groupCandidate: { key: string; since: number } | null;
};
type Selection = { key: string; scope: string | null; grouping: boolean };
type FolderPointerEvent = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'preventDefault'>;

interface FolderSelectionOptions {
  folders: FolderRecord[];
  currentFolderKey: string | null;
  gallerySearch: string;
  enabled: boolean;
  mediaSelected: boolean;
  onMove: (sourceKey: string, targetKey: string | null, scope: string | null) => void;
  onReorder: (orderedKeys: string[], parentKey: string | null) => void;
}

/** Sole folder gesture owner. The preview scope never changes history or
 * server data while a pointer is held. The stable grid owns capture while
 * sibling tiles change; the existing ghost clones only the source cover. */
export default function useFolderSelection({ folders, currentFolderKey, gallerySearch, enabled, mediaSelected, onMove, onReorder }: FolderSelectionOptions) {
// region folder-selection-gesture
  const [selection, setSelection] = useState<Selection | null>(null);
  const selectionRef = useRef<Selection | null>(null);
  const [folderDragVisual, setFolderDragVisual] = useState<DragVisual | null>(null);
  const [folderDragOrder, setFolderDragOrder] = useState<string[] | null>(null);
  const folderLongPressTimerRef = useRef<number | null>(null);
  const folderLongPressStartRef = useRef<FolderPointer | null>(null);
  const folderDragRef = useRef<ActiveFolderDrag | null>(null);
  const folderDragOrderRef = useRef<string[] | null>(null);
  const folderDragGhostRef = useRef<HTMLDivElement | null>(null);
  const folderDragFrameRef = useRef<number | null>(null);
  const folderDragPendingPointRef = useRef<Point | null>(null);
  const suppressFolderClickRef = useRef<string | null>(null);
  const backHoverRef = useRef<number | null>(null);
  const latest = useRef({ folders, currentFolderKey, gallerySearch, onMove, onReorder });
  latest.current = { folders, currentFolderKey, gallerySearch, onMove, onReorder };

  function updateSelection(next: Selection | null) {
    selectionRef.current = next;
    setSelection(next);
  }

  function selectFolder(folder: FolderRecord) {
    updateSelection({ key: folder.key, scope: latest.current.currentFolderKey, grouping: false });
  }

  function clearFolderLongPress() {
    if (folderLongPressTimerRef.current !== null) {
      window.clearTimeout(folderLongPressTimerRef.current);
      folderLongPressTimerRef.current = null;
    }
    folderLongPressStartRef.current = null;
  }

  function clearFolderGroupHover() {
    const drag = folderDragRef.current;
    if (!drag) return;
    drag.groupCandidate = null;
    if (drag.groupTargetKey || drag.insertion) {
      drag.groupTargetKey = null;
      drag.insertion = null;
      setFolderDragVisual(current => current ? { ...current, groupTargetKey: null, insertion: null } : current);
    }
  }

  function cloneFolderDragCover(node: HTMLSpanElement | null) {
    copyFolderCoverToGhost(node, folderDragRef.current?.element);
  }

  function resetFolderDrag() {
    clearFolderLongPress();
    clearFolderGroupHover();
    const drag = folderDragRef.current;
    folderDragRef.current = null;
    if (drag) releaseDragPointer({ ...drag, element: drag.captureElement });
    if (folderDragFrameRef.current !== null) {
      window.cancelAnimationFrame(folderDragFrameRef.current);
      folderDragFrameRef.current = null;
    }
    folderDragPendingPointRef.current = null;
    folderDragOrderRef.current = null;
    backHoverRef.current = null;
    setFolderDragVisual(null);
    setFolderDragOrder(null);
    document.body.classList.remove('hnFolderDragging');
  }

  function cancelSelection() {
    resetFolderDrag();
    updateSelection(null);
  }

  function changeScope(scope: string | null) {
    const current = selectionRef.current;
    if (!current || current.scope === scope) return;
    updateSelection({ ...current, scope });
    clearFolderGroupHover();
    folderDragOrderRef.current = null;
    setFolderDragOrder(null);
    window.scrollTo(0, 0);
  }

  function goUp() {
    const current = selectionRef.current;
    if (!current) return;
    const parent = parentFolderScope(latest.current.folders, current.scope);
    if (parent !== undefined) changeScope(parent);
  }

  function beginFolderLongPress(folder: FolderRecord, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!enabled || mediaSelected || !event.isPrimary || event.button !== 0) return;
    const selected = selectionRef.current;
    if (selected && selected.key !== folder.key) return;
    suppressFolderClickRef.current = null;
    clearFolderLongPress();
    const start = { key: folder.key, ...dragPointerStart(event) };
    folderLongPressStartRef.current = start;
    const arm = () => {
      if (folderLongPressStartRef.current !== start) return;
      suppressFolderClickRef.current = folder.key;
      clearFolderLongPress();
      if (!selectionRef.current) selectFolder(folder);
      const rect = start.element.getBoundingClientRect();
      const captureElement = start.element.closest<HTMLElement>('.contentCollection') ?? start.element;
      const sameScope = selectionRef.current?.scope === folder.parentKey;
      const order = sameScope && !latest.current.gallerySearch.trim()
        ? selectChildFolders(latest.current.folders, folder.parentKey).map(entry => entry.key) : null;
      folderDragRef.current = { key: folder.key, folder, ...dragStartFields(start), captureElement, groupTargetKey: null, insertion: null, groupCandidate: null };
      folderDragOrderRef.current = order;
      setFolderDragOrder(order);
      setFolderDragVisual({ key: folder.key, ...dragVisualOrigin(start, rect), groupTargetKey: null, insertion: null });
      document.body.classList.add('hnFolderDragging');
      captureDragPointer({ ...start, element: captureElement });
      if ('vibrate' in navigator) navigator.vibrate?.(18);
    };
    if (selected?.key === folder.key) arm();
    else folderLongPressTimerRef.current = window.setTimeout(arm, 340);
  }

  function matchesInsertion(insertion: Insertion, targetKey: string | undefined, point: Point) {
    if (targetKey && targetKey !== insertion.key) return false;
    const tile = document.querySelector<HTMLElement>(`[data-folder-key="${CSS.escape(insertion.key)}"]`);
    if (!tile) return false;
    const rect = tile.getBoundingClientRect();
    return point.x >= rect.left - 8 && point.x <= rect.right + 8 &&
      point.y >= rect.top - 8 && point.y <= rect.bottom + 8 &&
      folderInsertionSide(rect, point.x, point.y) === insertion.side;
  }

  function updateFolderDrop(point: Point) {
    const drag = folderDragRef.current;
    if (!drag) return;
    const hit = document.elementFromPoint(point.x, point.y);
    const tile = hit?.closest<HTMLElement>('[data-folder-key]');
    const targetKey = tile?.dataset.folderKey;
    if (!tile || !targetKey || targetKey === drag.key) {
      if (!tile && drag.insertion && matchesInsertion(drag.insertion, undefined, point)) return;
      clearFolderGroupHover(); return;
    }
    const cover = tile.querySelector<HTMLElement>('.albumCover')?.getBoundingClientRect();
    if (isFolderCenter(cover, point.x, point.y)) {
      if (!canMoveSelectedFolder(latest.current.folders, drag.key, targetKey)) { clearFolderGroupHover(); return; }
      if (drag.groupCandidate?.key !== targetKey) {
        clearFolderGroupHover();
        drag.groupCandidate = { key: targetKey, since: performance.now() };
      } else if (!drag.groupTargetKey && performance.now() - drag.groupCandidate.since >= 450) {
        drag.groupTargetKey = targetKey;
        setFolderDragVisual(current => current ? { ...current, groupTargetKey: targetKey, insertion: null } : current);
      }
      return;
    }
    const order = folderDragOrderRef.current;
    if (!order) { clearFolderGroupHover(); return; }
    const rect = tile.getBoundingClientRect();
    const side = folderInsertionSide(rect, point.x, point.y);
    if (drag.insertion?.key === targetKey && drag.insertion.side === side) return;
    clearFolderGroupHover();
    const next = nextFolderDragOrder(order, drag.key, targetKey, point.x, point.y, rect);
    if (!next) return;
    const insertion = { key: targetKey, side, order: next };
    drag.insertion = insertion;
    setFolderDragVisual(current => current ? { ...current, insertion, groupTargetKey: null } : current);
  }

  function processFolderDragFrame() {
    folderDragFrameRef.current = null;
    const drag = folderDragRef.current;
    const point = folderDragPendingPointRef.current;
    if (!drag || !point || !drag.moved) return;
    const hit = document.elementFromPoint(point.x, point.y);
    if (hit?.closest('[data-folder-parent-drop]')) {
      const now = performance.now();
      if (backHoverRef.current === null) backHoverRef.current = now;
      else if (now - backHoverRef.current >= 700) {
        goUp();
        backHoverRef.current = now;
      }
    } else backHoverRef.current = null;
    renderFolderDragFrame({
      drag, point, ghost: folderDragGhostRef.current,
    });
    updateFolderDrop(point);
    folderDragFrameRef.current = window.requestAnimationFrame(processFolderDragFrame);
  }

  function trackFolderLongPress(event: FolderPointerEvent) {
    const drag = folderDragRef.current;
    if (!drag) {
      const start = folderLongPressStartRef.current;
      if (!start || start.pointerId !== event.pointerId) return;
      if (pointerMovedBeyond(start, event, 20)) clearFolderLongPress();
      return;
    }
    if (event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    if (pointerMovedBeyond({ x: drag.startX, y: drag.startY }, event, 6)) drag.moved = true;
    folderDragPendingPointRef.current = { x: event.clientX, y: event.clientY };
    if (drag.moved && folderDragFrameRef.current === null) {
      folderDragFrameRef.current = window.requestAnimationFrame(processFolderDragFrame);
    }
  }

  function commitSelection(targetKey: string | null) {
    const current = selectionRef.current;
    if (!current || !canMoveSelectedFolder(latest.current.folders, current.key, targetKey)) return;
    cancelSelection();
    latest.current.onMove(current.key, targetKey, current.scope);
  }

  function finishFolderPointer(folder: FolderRecord, event: FolderPointerEvent) {
    const drag = folderDragRef.current;
    if (!drag || drag.key !== folder.key || drag.pointerId !== event.pointerId) {
      if (folderLongPressStartRef.current?.pointerId === event.pointerId) clearFolderLongPress();
      return;
    }
    event.preventDefault();
    const moved = drag.moved || pointerMovedBeyond({ x: drag.startX, y: drag.startY }, event, 6);
    const hit = moved ? document.elementFromPoint(event.clientX, event.clientY) : null;
    const tile = hit?.closest<HTMLElement>('[data-folder-key]');
    const targetKey = tile?.dataset.folderKey;
    const cover = tile?.querySelector<HTMLElement>('.albumCover')?.getBoundingClientRect();
    const centerDrop = isFolderCenter(cover, event.clientX, event.clientY);
    // Commit only the exact visible, confirmed target; never re-evaluate
    // a new target from a rearranged tile or a transient center crossing.
    const groupTargetKey = centerDrop && targetKey === drag.groupTargetKey ? drag.groupTargetKey : null;
    const insertion = drag.insertion;
    const orderedKeys = moved && !centerDrop && insertion && matchesInsertion(insertion, targetKey, { x: event.clientX, y: event.clientY })
      ? insertion.order : null;
    const scope = selectionRef.current?.scope;
    const back = Boolean(hit?.closest('[data-folder-parent-drop]'));
    const here = Boolean(hit?.closest('[data-folder-current-drop]'));
    const alreadyWentBack = backHoverRef.current !== null && scope !== folder.parentKey;
    resetFolderDrag();
    if (!moved) return; // Selection persists; never open actions on release.
    if (back) {
      if (!alreadyWentBack) goUp();
      return;
    }
    if (here && scope !== undefined) { commitSelection(scope); return; }
    if (groupTargetKey) { commitSelection(groupTargetKey); return; }
    if (orderedKeys && scope !== undefined) {
      cancelSelection();
      latest.current.onReorder(orderedKeys, scope);
      return;
    }
    // Crossing an ancestor level permits a drop on the edge of a sibling;
    // a center drop still means moving inside that sibling.
    if (targetKey && !centerDrop && scope !== undefined && scope !== folder.parentKey) {
      commitSelection(scope);
      return;
    }
    if (scope === folder.parentKey) cancelSelection();
  }

  function cancelFolderPointer(event?: { pointerId: number }) {
    const active = folderDragRef.current ?? folderLongPressStartRef.current;
    if (event && active?.pointerId !== event.pointerId) return;
    if (folderDragRef.current) {
      suppressFolderClickRef.current = folderDragRef.current.key;
      cancelSelection();
    } else clearFolderLongPress();
  }

  function leaveFolderPointer() {
    if (!folderDragRef.current) clearFolderLongPress();
  }

  function openSelectedDestination(folder: FolderRecord) {
    const current = selectionRef.current;
    if (!current || folderDragRef.current || current.key === folder.key) return;
    if (!canMoveSelectedFolder(latest.current.folders, current.key, folder.key)) return;
    if (current.grouping) commitSelection(folder.key);
    else changeScope(folder.key);
  }

  function startGrouping() {
    const current = selectionRef.current;
    if (current) updateSelection({ ...current, grouping: true });
  }

  useEffect(() => {
    cancelSelection();
  }, [currentFolderKey, enabled, mediaSelected]);
  useEffect(() => {
    if (selectionRef.current && !folders.some(folder => folder.key === selectionRef.current?.key)) cancelSelection();
  }, [folders]);
  useEffect(() => () => { resetFolderDrag(); }, []);
// endregion folder-selection-gesture
  return {
    selection, selectedFolder: selection ? folders.find(folder => folder.key === selection.key) ?? null : null,
    viewFolderKey: selection ? selection.scope : currentFolderKey,
    folderDragVisual, folderDragOrder, folderDragRef, folderDragGhostRef, folderLongPressStartRef, suppressFolderClickRef,
    clearFolderLongPress, resetFolderDrag, cloneFolderDragCover, selectFolder, cancelSelection, goUp, commitSelection,
    beginFolderLongPress, trackFolderLongPress, finishFolderPointer, cancelFolderPointer, leaveFolderPointer,
    openSelectedDestination, startGrouping,
    canMoveHere: selection !== null && canMoveSelectedFolder(folders, selection.key, selection.scope),
  };
}
