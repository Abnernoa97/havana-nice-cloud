import { useEffect, useRef, type RefObject } from 'react';

type FolderPointer = { pointerId: number; element: HTMLButtonElement; captureElement?: HTMLElement };
type FolderLifecycle = {
  finish: (event: PointerEvent) => void;
  move: (event: PointerEvent) => void;
  cancel: () => void;
};

/** One gallery-owned gesture lifecycle, including lost capture and release
 * outside the source tile. No network, storage or catalog mutation. */
export default function useDragTouchGuard(
  folderDragRef: RefObject<FolderPointer | null>,
  mediaDragRef: RefObject<unknown>,
  folderStartRef: RefObject<FolderPointer | null>,
  lifecycle: FolderLifecycle,
): void {
  const latest = useRef(lifecycle);
  latest.current = lifecycle;
  useEffect(() => {
    let suppressClick = false;
    let touchFallback: number | null = null;
    const active = () => folderDragRef.current ?? folderStartRef.current;
    const cancel = () => {
      if (folderDragRef.current) suppressClick = true;
      if (active()) latest.current.cancel();
    };
    const preventNativeScrollWhileDragging = (event: TouchEvent) => {
      if (!folderDragRef.current && !mediaDragRef.current) return;
      event.preventDefault();
    };
    const down = (event: PointerEvent) => {
      if (!event.isPrimary) return;
      cancel();
      suppressClick = false;
    };
    const move = (event: PointerEvent) => {
      const gesture = active();
      if (gesture?.pointerId === event.pointerId &&
          (!(event.target instanceof Node) || !gesture.element.contains(event.target))) latest.current.move(event);
    };
    const up = (event: PointerEvent) => {
      if (active()?.pointerId !== event.pointerId) return;
      if (!folderDragRef.current) { latest.current.cancel(); return; }
      suppressClick = true;
      event.preventDefault();
      event.stopPropagation();
      latest.current.finish(event);
    };
    const interrupted = (event: PointerEvent) => {
      const gesture = active();
      if (gesture?.pointerId !== event.pointerId) return;
      // Implicit touch capture may leave the source when the stable grid takes it.
      if (event.type === 'lostpointercapture' && gesture.captureElement &&
          event.target !== gesture.captureElement && gesture.captureElement.hasPointerCapture?.(event.pointerId)) return;
      cancel();
    };
    const touchEnd = (event: TouchEvent) => {
      const gesture = active();
      if (!gesture || event.touches.length) return;
      if (touchFallback !== null) window.clearTimeout(touchFallback);
      touchFallback = window.setTimeout(() => {
        touchFallback = null;
        if (active() === gesture) cancel();
      }, 0);
    };
    const click = (event: MouseEvent) => {
      if (!suppressClick || event.detail === 0) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    };
    const hidden = () => { if (document.hidden) cancel(); };
    document.addEventListener('touchmove', preventNativeScrollWhileDragging, {
      passive: false,
      capture: true,
    });
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', interrupted, true);
    window.addEventListener('lostpointercapture', interrupted, true);
    window.addEventListener('touchend', touchEnd, true);
    window.addEventListener('touchcancel', touchEnd, true);
    window.addEventListener('click', click, true);
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      if (touchFallback !== null) window.clearTimeout(touchFallback);
      cancel();
      document.removeEventListener('touchmove', preventNativeScrollWhileDragging, true);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', interrupted, true);
      window.removeEventListener('lostpointercapture', interrupted, true);
      window.removeEventListener('touchend', touchEnd, true);
      window.removeEventListener('touchcancel', touchEnd, true);
      window.removeEventListener('click', click, true);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [folderDragRef, mediaDragRef, folderStartRef]);
}
