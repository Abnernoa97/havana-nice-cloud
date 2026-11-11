import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { AudioItem } from './mp3-upload';

type PointerStart = {
  key: string;
  name: string;
  pointerId: number;
  element: HTMLButtonElement;
  startX: number;
  startY: number;
};
type ActiveAudioDrag = PointerStart & {
  left: number;
  top: number;
  width: number;
  moved: boolean;
  x: number;
  y: number;
  targetKey: string | null;
};
type DragVisual = Pick<ActiveAudioDrag, 'key' | 'name' | 'left' | 'top' | 'width'>;
const HOLD_MS = 340;
const CANCEL_BEFORE_HOLD_PX = 20;
const DRAG_DISTANCE_PX = 6;

/**
 * Gallery-matched Android pointer gesture, owned exclusively by AUDIO.
 * A normal scroll or short tap remains a scroll / Play; holding selects AUDIO.
 * A subsequent move still starts the already-existing folder drag gesture.
 * No photo thumbnail, OPFS, gallery drag or network owner here.
 */
export default function useAudioFolderDrag(
  folderKey: string | null,
  onDrop: (audioKey: string, destinationKey: string) => void,
  onHoldSelect?: (audioKey: string) => void,
) {
  const waitingRef = useRef<PointerStart | null>(null);
  const timerRef = useRef<number | null>(null);
  const dragRef = useRef<ActiveAudioDrag | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<number | null>(null);
  const dropRef = useRef(onDrop);
  dropRef.current = onDrop;
  const selectRef = useRef(onHoldSelect);
  selectRef.current = onHoldSelect;
  const suppressedRef = useRef<{ key: string; at: number } | null>(null);
  const [visual, setVisual] = useState<DragVisual | null>(null);
  const [targetFolderKey, setTargetFolderKey] = useState<string | null>(null);

  function clearWaiting() {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    waitingRef.current = null;
  }

  function releaseDrag(update = true) {
    clearWaiting();
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag) {
      try {
        if (drag.element.hasPointerCapture?.(drag.pointerId)) {
          drag.element.releasePointerCapture(drag.pointerId);
        }
      } catch { /* Native WebView may reject best-effort pointer capture. */ }
    }
    document.body.classList.remove('hnAudioDragging');
    if (update) {
      setVisual(null);
      setTargetFolderKey(null);
    }
  }

  function targetAt(x: number, y: number): string | null {
    const tile = document.elementFromPoint(x, y)?.closest('[data-audio-folder-key]') as HTMLElement | null;
    return tile?.dataset.audioFolderKey ?? null;
  }

  function renderFrame() {
    frameRef.current = null;
    const drag = dragRef.current;
    if (!drag) return;
    if (ghostRef.current) {
      ghostRef.current.style.transform =
        `translate3d(${drag.x - drag.startX}px, ${drag.y - drag.startY}px, 0) scale(1.035)`;
    }

    const target = targetAt(drag.x, drag.y);
    if (target !== drag.targetKey) {
      drag.targetKey = target;
      setTargetFolderKey(target);
    }

    // Same gallery edge-scrolling principle, but target AUDIO's own scroll pane.
    const pane = drag.element.closest('.hnAudioLibrary') as HTMLElement | null;
    let scroll = 0;
    if (pane) {
      const bounds = pane.getBoundingClientRect();
      if (drag.y < bounds.top + 110) scroll = -10;
      else if (drag.y > bounds.bottom - 145) scroll = 10;
      if (scroll && (scroll > 0
        ? pane.scrollTop + pane.clientHeight < pane.scrollHeight
        : pane.scrollTop > 0)) {
        pane.scrollBy({ top: scroll, behavior: 'auto' });
        frameRef.current = window.requestAnimationFrame(renderFrame);
      }
    }
  }

  function onPointerDown(item: AudioItem, event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // Do not let a second finger replace the first long-press gesture.
    if (!event.isPrimary || waitingRef.current || dragRef.current) return;
    const start: PointerStart = {
      key: item.key, name: item.name, pointerId: event.pointerId,
      element: event.currentTarget, startX: event.clientX, startY: event.clientY,
    };
    waitingRef.current = start;
    timerRef.current = window.setTimeout(() => {
      if (waitingRef.current !== start) return;
      const rect = start.element.getBoundingClientRect();
      waitingRef.current = null;
      timerRef.current = null;
      suppressedRef.current = { key: item.key, at: Date.now() };
      dragRef.current = {
        ...start, left: rect.left, top: rect.top, width: rect.width,
        moved: false, x: start.startX, y: start.startY, targetKey: null,
      };
      // The same hold now selects (like Photos). Do not show the drag ghost
      // until the pointer truly moves; existing folder drag remains available.
      selectRef.current?.(item.key);
      setTargetFolderKey(null);
      try { start.element.setPointerCapture(start.pointerId); }
      catch { /* Continue without capture; gallery has the same fallback. */ }
      if ('vibrate' in navigator) navigator.vibrate?.(18);
    }, HOLD_MS);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag) {
      const pending = waitingRef.current;
      if (pending && pending.pointerId === event.pointerId &&
        Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) > CANCEL_BEFORE_HOLD_PX) {
        clearWaiting(); // Ordinary swipe/scroll remains native.
      }
      return;
    }
    if (drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.moved &&
      Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > DRAG_DISTANCE_PX) {
      drag.moved = true;
      setVisual({ key: drag.key, name: drag.name, left: drag.left, top: drag.top, width: drag.width });
      document.body.classList.add('hnAudioDragging');
    }
    if (frameRef.current === null) frameRef.current = window.requestAnimationFrame(renderFrame);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    // An unrelated pointer lifting must not cancel the primary hold.
    if (waitingRef.current?.pointerId === event.pointerId) clearWaiting();
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    // Release hit-test must use the final position, even when the RAF is pending.
    const target = targetAt(event.clientX, event.clientY);
    const moved = drag.moved || Math.hypot(
      event.clientX - drag.startX, event.clientY - drag.startY,
    ) > DRAG_DISTANCE_PX;
    suppressedRef.current = { key: drag.key, at: Date.now() };
    const key = drag.key;
    releaseDrag();
    if (moved && target) dropRef.current(key, target);
  }

  function onPointerCancel(event: ReactPointerEvent<HTMLButtonElement>) {
    if (waitingRef.current?.pointerId === event.pointerId) clearWaiting();
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    suppressedRef.current = { key: drag.key, at: Date.now() };
    releaseDrag();
  }

  function onPointerLeave(event: ReactPointerEvent<HTMLButtonElement>) {
    if (waitingRef.current?.pointerId === event.pointerId && !dragRef.current) clearWaiting();
  }

  function consumeSuppressedClick(key: string): boolean {
    const suppressed = suppressedRef.current;
    if (!suppressed) return false;
    suppressedRef.current = null;
    return suppressed.key === key && Date.now() - suppressed.at < 1100;
  }

  // Touch scrolling is blocked only after a real long-press drag starts.
  useEffect(() => {
    const preventDuringDrag = (event: TouchEvent) => {
      if (dragRef.current) event.preventDefault();
    };
    const cancelHiddenDrag = () => {
      if (document.visibilityState === 'hidden') releaseDrag();
    };
    document.addEventListener('touchmove', preventDuringDrag, { passive: false, capture: true });
    document.addEventListener('visibilitychange', cancelHiddenDrag);
    return () => {
      document.removeEventListener('touchmove', preventDuringDrag, true);
      document.removeEventListener('visibilitychange', cancelHiddenDrag);
      releaseDrag(false);
    };
  }, []);

  // Leaving a folder must never strand a ghost or a captured pointer.
  useEffect(() => { releaseDrag(); }, [folderKey]);

  return {
    visual, targetFolderKey, ghostRef,
    onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onPointerLeave,
    consumeSuppressedClick,
  };
}
