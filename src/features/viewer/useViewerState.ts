import { useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';

/** The sole viewer state and ref owner; no HTTP, browser history, timers or effects here.
 * App retains the canonical popstate listener and Native/WebView player control.
 */
export default function useViewerState() {
  const [selectedMedia, setSelectedMedia] = useState<MediaRecord | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  // Mount active slide and a small overscan window, preserving absolute scroll position.
  const [viewerWindowAnchor, setViewerWindowAnchor] = useState<number | null>(null);
  const [viewerPlaying, setViewerPlaying] = useState(false);
  const [viewerTime, setViewerTime] = useState(0);
  const [viewerDuration, setViewerDuration] = useState(0);
  const [viewerControlsVisible, setViewerControlsVisible] = useState(true);
  const [viewerPhotoZoom, setViewerPhotoZoom] = useState(1);
  const viewerCarouselRef = useRef<HTMLDivElement>(null);
  const viewerVideoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const viewerNeedsPositionRef = useRef(false);
  const viewerScrollTimerRef = useRef<number | null>(null);
  const viewerSettledIndexRef = useRef<number | null>(null);
  return {
    selectedMedia, setSelectedMedia,
    viewerIndex, setViewerIndex,
    viewerWindowAnchor, setViewerWindowAnchor,
    viewerPlaying, setViewerPlaying,
    viewerTime, setViewerTime,
    viewerDuration, setViewerDuration,
    viewerControlsVisible, setViewerControlsVisible,
    viewerPhotoZoom, setViewerPhotoZoom,
    viewerCarouselRef, viewerVideoRefs,
    viewerNeedsPositionRef, viewerScrollTimerRef, viewerSettledIndexRef,
  };
}
