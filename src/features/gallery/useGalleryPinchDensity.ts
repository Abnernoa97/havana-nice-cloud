import { useRef, type Dispatch, type SetStateAction, type TouchEvent } from 'react';

/** Keep the four One UI density levels, two-finger rules and the original
 * 1.18/0.84 thresholds. No new listeners or separate gesture owner. */
export default function useGalleryPinchDensity(setViewDensity: Dispatch<SetStateAction<0 | 1 | 2 | 3>>) {
  const pinchDistanceRef = useRef<number | null>(null);
    function touchDistance(touches: TouchEvent<HTMLElement>['touches']) {
      const first = touches.item(0);
      const second = touches.item(1);
      if (!first || !second) return null;
      return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
    }

    function handleGalleryTouchStart(event: TouchEvent<HTMLElement>) {
      if (event.touches.length !== 2) return;
      pinchDistanceRef.current = touchDistance(event.touches);
    }

    function handleGalleryTouchMove(event: TouchEvent<HTMLElement>) {
      if (event.touches.length !== 2 || pinchDistanceRef.current === null) return;

      const distance = touchDistance(event.touches);
      if (distance === null || distance <= 0) return;

      event.preventDefault();
      const ratio = distance / pinchDistanceRef.current;

      if (ratio > 1.18) {
        setViewDensity((current) => Math.max(0, current - 1) as 0 | 1 | 2 | 3);
        pinchDistanceRef.current = distance;
      } else if (ratio < 0.84) {
        setViewDensity((current) => Math.min(3, current + 1) as 0 | 1 | 2 | 3);
        pinchDistanceRef.current = distance;
      }
    }

    function handleGalleryTouchEnd(event: TouchEvent<HTMLElement>) {
      if (event.touches.length < 2) {
        pinchDistanceRef.current = null;
      }
    }

  return { handleGalleryTouchStart, handleGalleryTouchMove, handleGalleryTouchEnd };
}
