import { useEffect, type RefObject } from 'react';

/** One gallery-owned touchmove interceptor while a real folder/media drag exists.
 * It never blocks ordinary scrolling, and always removes its capture listener.
 */
export default function useDragTouchGuard(
  folderDragRef: RefObject<unknown>,
  mediaDragRef: RefObject<unknown>,
): void {
  useEffect(() => {
    const preventNativeScrollWhileDragging = (event: TouchEvent) => {
      if (!folderDragRef.current && !mediaDragRef.current) return;
      event.preventDefault();
    };
    document.addEventListener('touchmove', preventNativeScrollWhileDragging, {
      passive: false,
      capture: true,
    });
    return () => {
      document.removeEventListener('touchmove', preventNativeScrollWhileDragging, true);
    };
  }, [folderDragRef, mediaDragRef]);
}
