import { useEffect, useState } from 'react';
import { findPlayableOpfsVideo } from './opfs-video-local';

/**
 * Gallery playback source selector. Each active offline video gets a single
 * short-lived blob URL to its existing OPFS file; the original remote URL
 * remains the viewer's normal online source.
 *
 * The hook never downloads, transcodes, deletes or moves any media.
 */
export interface OfflineVideoPlayback {
  key: string;
  url: string | null;
  loading: boolean;
  found: boolean;
}

export default function useOpfsGalleryPlayback(
  activeVideoKey: string | null,
  offline: boolean,
): OfflineVideoPlayback | null {
  const [resolved, setResolved] = useState<OfflineVideoPlayback | null>(null);

  useEffect(() => {
    if (!offline || !activeVideoKey) {
      setResolved(null);
      return;
    }
    const key = activeVideoKey;
    let cancelled = false;
    let objectUrl: string | null = null;
    setResolved({ key, url: null, loading: true, found: false });

    void findPlayableOpfsVideo(key).then(file => {
      if (cancelled) return;
      if (!file) {
        setResolved({ key, url: null, loading: false, found: false });
        return;
      }
      objectUrl = URL.createObjectURL(file);
      setResolved({ key, url: objectUrl, loading: false, found: true });
    }).catch(() => {
      if (!cancelled) setResolved({ key, url: null, loading: false, found: false });
    });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [activeVideoKey, offline]);

  if (!offline || !activeVideoKey) return null;
  // Before effect settles, prevent the gallery from making a doomed remote
  // request in airplane mode. Cache misses retain the previous remote path.
  return resolved?.key === activeVideoKey
    ? resolved
    : { key: activeVideoKey, url: null, loading: true, found: false };
}
