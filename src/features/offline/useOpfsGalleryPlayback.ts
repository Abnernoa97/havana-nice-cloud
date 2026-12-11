import { useEffect, useState } from 'react';
import { findPlayableOpfsVideo } from './opfs-video-local';
import type { MediaRecord, OfflineVideoPlayback } from '../../services/media-types';
import { videoSourceProof } from '../../services/video-source-identity';

/**
 * Gallery playback source selector. Each active offline video gets a single
 * short-lived blob URL to its existing OPFS file; the original remote URL
 * remains the viewer's normal online source.
 *
 * The hook never downloads, transcodes, deletes or moves any media.
 */
export default function useOpfsGalleryPlayback(
  activeVideo: MediaRecord | null,
  offline: boolean,
): OfflineVideoPlayback | null {
  const activeVideoKey=activeVideo?.key??null;
  const proof=activeVideo?.key.startsWith('drime:')?videoSourceProof(activeVideo):undefined;
  const [resolved, setResolved] = useState<(OfflineVideoPlayback & {proof?:string|null}) | null>(null);

  useEffect(() => {
    if (!offline || !activeVideoKey) {
      setResolved(null);
      return;
    }
    const key = activeVideoKey;
    let cancelled = false;
    let objectUrl: string | null = null;
    setResolved({ key, proof, url: null, loading: true, found: false });

    void findPlayableOpfsVideo(key,proof).then(file => {
      if (cancelled) return;
      if (!file) {
        setResolved({ key, proof, url: null, loading: false, found: false });
        return;
      }
      objectUrl = URL.createObjectURL(file);
      setResolved({ key, proof, url: objectUrl, loading: false, found: true });
    }).catch(() => {
      if (!cancelled) setResolved({ key, proof, url: null, loading: false, found: false });
    });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [activeVideoKey, offline, proof]);

  if (!offline || !activeVideoKey) return null;
  // Before effect settles, prevent the gallery from making a doomed remote
  // request in airplane mode. Cache misses retain the previous remote path.
  return resolved?.key === activeVideoKey && resolved.proof===proof
    ? resolved
    : { key: activeVideoKey, url: null, loading: true, found: false };
}
