import type { Dispatch, MutableRefObject, SetStateAction, UIEvent } from 'react';
import type { MediaRecord } from '../../services/media-types';

/**
 * Existing nine-slide viewer window: four neighbors before and after the center.
 * Pure math; OPFS, thumbnails, player sources, and cache are not involved.
 */
export function projectViewerWindow(
  viewerIndex: number | null,
  viewerWindowAnchor: number | null,
  mediaCount: number,
) {
  const center = viewerIndex === null ? 0 : (viewerWindowAnchor ?? viewerIndex);
  return {
    center,
    start: Math.max(0, center - 4),
    end: Math.min(mediaCount, center + 5),
  };
}

/** Same bounded rounding for immediate preview and 90ms settled swipes. */
export function viewerIndexAtScroll(scrollLeft: number, clientWidth: number, mediaCount: number) {
  return Math.max(0, Math.min(
    mediaCount - 1,
    Math.round(scrollLeft / clientWidth),
  ));
}

interface ViewerCarouselCoordination {
  visibleMedia: MediaRecord[];
  videoDurations: Record<string, number>;
  viewerWindowCenter: number;
  viewerNeedsPositionRef: MutableRefObject<boolean>;
  viewerScrollTimerRef: MutableRefObject<number | null>;
  viewerSettledIndexRef: MutableRefObject<number | null>;
  viewerVideoRefs: MutableRefObject<Record<string, HTMLVideoElement | null>>;
  setViewerWindowAnchor: Dispatch<SetStateAction<number | null>>;
  setViewerIndex: Dispatch<SetStateAction<number | null>>;
  setViewerPlaying: Dispatch<SetStateAction<boolean>>;
  setViewerTime: Dispatch<SetStateAction<number>>;
  setViewerDuration: Dispatch<SetStateAction<number>>;
  setViewerControlsVisible: Dispatch<SetStateAction<boolean>>;
  setViewerPhotoZoom: Dispatch<SetStateAction<number>>;
  onSwipe: () => void;
}

/**
 * One viewer carousel scroll coordinator. App owns state and calls this factory
 * on render; no extra listener, hook, timer or player is installed.
 * Keep its existing 90ms debounce, video pause/reset, and immediate overscan.
 */
export function createViewerCarouselScrollHandler({
  visibleMedia, videoDurations, viewerWindowCenter,
  viewerNeedsPositionRef, viewerScrollTimerRef, viewerSettledIndexRef,
  viewerVideoRefs, setViewerWindowAnchor, setViewerIndex,
  setViewerPlaying, setViewerTime, setViewerDuration,
  setViewerControlsVisible, setViewerPhotoZoom, onSwipe,
}: ViewerCarouselCoordination) {
  return (event: UIEvent<HTMLDivElement>) => {
    const carousel = event.currentTarget;
    const canScroll=()=>carousel.clientWidth&&!viewerNeedsPositionRef.current&&visibleMedia.length;
    if (!canScroll()) return;

    // Recenter the render window before the 90ms settled swipe to avoid gaps.
    const scrollIndex = viewerIndexAtScroll(
      carousel.scrollLeft, carousel.clientWidth, visibleMedia.length,
    );
    if (Math.abs(scrollIndex - viewerWindowCenter) >= 2) {
      setViewerWindowAnchor(scrollIndex);
    }

    if (viewerScrollTimerRef.current !== null) {
      window.clearTimeout(viewerScrollTimerRef.current);
    }
    viewerScrollTimerRef.current = window.setTimeout(() => {
      viewerScrollTimerRef.current=null;
      if(!canScroll())return;
      // Scroll position must be sampled again after the debounce, not captured.
      const nextIndex = viewerIndexAtScroll(
        carousel.scrollLeft, carousel.clientWidth, visibleMedia.length,
      );
      if (nextIndex === viewerSettledIndexRef.current) return;

      const nextItem = visibleMedia[nextIndex];
      viewerSettledIndexRef.current = nextIndex;

      for(const [key,video] of Object.entries(viewerVideoRefs.current)){
        if(video&&key!==nextItem?.key){video.pause();video.currentTime=0;}
      }

      onSwipe();
      setViewerIndex(nextIndex);
      setViewerPlaying(false);
      setViewerTime(0);
      setViewerDuration(nextItem ? (videoDurations[nextItem.key] ?? 0) : 0);
      setViewerControlsVisible(true);
      setViewerPhotoZoom(1);
    }, 90);
  };
}
