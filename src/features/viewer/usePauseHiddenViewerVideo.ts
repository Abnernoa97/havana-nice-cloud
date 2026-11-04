import { useEffect, type RefObject } from 'react';

/** Single WebView visibility listener for the one real viewer. */
export default function usePauseHiddenViewerVideo(
  viewerVideoRefs: RefObject<Record<string, HTMLVideoElement | null>>,
): void {
  useEffect(() => {
    const pauseWhenHidden = () => {
      if (document.visibilityState !== 'hidden') return;
      Object.values(viewerVideoRefs.current).forEach((video) => video?.pause());
    };
    document.addEventListener('visibilitychange', pauseWhenHidden);
    return () => document.removeEventListener('visibilitychange', pauseWhenHidden);
  }, [viewerVideoRefs]);
}
