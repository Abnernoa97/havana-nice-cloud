import { useEffect } from 'react';
import { createViewerCarouselScrollHandler, projectViewerWindow } from '../../features/viewer/carousel-coordination';
import type useViewerState from '../../features/viewer/useViewerState';
import useViewerAutoHideControls from '../../features/viewer/useViewerAutoHideControls';
import type { MediaRecord } from '../../services/media-types';
import { recordDiagnosticAction } from '../../services/cloud-diagnostics';

type UseViewerCoordinatorContext =
  Pick<ReturnType<typeof useViewerState>, 'setViewerControlsVisible' | 'setViewerDuration' | 'setViewerIndex' | 'setViewerPhotoZoom' | 'setViewerPlaying' | 'setViewerTime' | 'setViewerWindowAnchor' | 'viewerCarouselRef' | 'viewerIndex' | 'viewerNeedsPositionRef' | 'viewerPlaying' | 'viewerScrollTimerRef' | 'viewerSettledIndexRef' | 'viewerVideoRefs' | 'viewerWindowAnchor'> &
  { videoDurations: Record<string, number> } &
  { viewerMedia: MediaRecord | null } &
  { visibleMedia: MediaRecord[] };

type UseViewerCoordinatorContextArgs = [
  setViewerControlsVisible: UseViewerCoordinatorContext['setViewerControlsVisible'],
  setViewerDuration: UseViewerCoordinatorContext['setViewerDuration'],
  setViewerIndex: UseViewerCoordinatorContext['setViewerIndex'],
  setViewerPhotoZoom: UseViewerCoordinatorContext['setViewerPhotoZoom'],
  setViewerPlaying: UseViewerCoordinatorContext['setViewerPlaying'],
  setViewerTime: UseViewerCoordinatorContext['setViewerTime'],
  setViewerWindowAnchor: UseViewerCoordinatorContext['setViewerWindowAnchor'],
  videoDurations: UseViewerCoordinatorContext['videoDurations'],
  viewerCarouselRef: UseViewerCoordinatorContext['viewerCarouselRef'],
  viewerIndex: UseViewerCoordinatorContext['viewerIndex'],
  viewerMedia: UseViewerCoordinatorContext['viewerMedia'],
  viewerNeedsPositionRef: UseViewerCoordinatorContext['viewerNeedsPositionRef'],
  viewerPlaying: UseViewerCoordinatorContext['viewerPlaying'],
  viewerScrollTimerRef: UseViewerCoordinatorContext['viewerScrollTimerRef'],
  viewerSettledIndexRef: UseViewerCoordinatorContext['viewerSettledIndexRef'],
  viewerVideoRefs: UseViewerCoordinatorContext['viewerVideoRefs'],
  viewerWindowAnchor: UseViewerCoordinatorContext['viewerWindowAnchor'],
  visibleMedia: UseViewerCoordinatorContext['visibleMedia'],
];

export function useViewerCoordinator([
    setViewerControlsVisible, setViewerDuration, setViewerIndex, setViewerPhotoZoom, setViewerPlaying,
    setViewerTime, setViewerWindowAnchor, videoDurations, viewerCarouselRef, viewerIndex,
    viewerMedia, viewerNeedsPositionRef, viewerPlaying, viewerScrollTimerRef, viewerSettledIndexRef,
    viewerVideoRefs, viewerWindowAnchor, visibleMedia,
  ]: UseViewerCoordinatorContextArgs) {
// region useViewerCoordinator
  useEffect(() => {
    if (!viewerMedia) return;
    recordDiagnosticAction(viewerMedia.mimeType.startsWith('video/') ? 'openVideoWeb' : 'openPhoto');
  }, [viewerMedia?.key]);
  const {
    center: viewerWindowCenter,
    start: viewerWindowStart,
    end: viewerWindowEnd,
  } = projectViewerWindow(viewerIndex, viewerWindowAnchor, visibleMedia.length);

  // The existing carousel owns one 90ms timer and the same viewer state refs.
  // No new effect or listener is added by delegating its scroll calculation.
  const handleViewerCarouselScroll = createViewerCarouselScrollHandler({
    visibleMedia, videoDurations, viewerWindowCenter,
    viewerNeedsPositionRef, viewerScrollTimerRef, viewerSettledIndexRef,
    viewerVideoRefs, setViewerWindowAnchor, setViewerIndex,
    setViewerPlaying, setViewerTime, setViewerDuration,
    setViewerControlsVisible, setViewerPhotoZoom,
    onSwipe: () => recordDiagnosticAction('viewerSwipe'),
  });

  useEffect(() => {
    if (viewerIndex === null) {
      setViewerWindowAnchor(null);
      return;
    }
    setViewerControlsVisible(true);
    setViewerPhotoZoom(1);
  }, [viewerIndex]);

  useViewerAutoHideControls(
    viewerMedia?.key,
    viewerMedia?.mimeType.startsWith('video/') === true,
    viewerPlaying,
    setViewerControlsVisible,
  );

  // The virtual viewer already mounts the preceding and next thumbnail.
  // Avoid creating two more detached Image objects on every slide change.

  useEffect(() => {
    if (viewerIndex === null || !viewerNeedsPositionRef.current) return;

    const frame = window.requestAnimationFrame(() => {
      const carousel = viewerCarouselRef.current;
      if (!carousel || !carousel.clientWidth) return;

      viewerSettledIndexRef.current = viewerIndex;
      carousel.scrollTo({
        left: viewerIndex * carousel.clientWidth,
        behavior: 'auto',
      });

      window.requestAnimationFrame(() => {
        viewerNeedsPositionRef.current = false;
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [viewerIndex]);
// endregion useViewerCoordinator
  return [ viewerWindowCenter, viewerWindowStart, viewerWindowEnd, handleViewerCarouselScroll ] as const;
}
