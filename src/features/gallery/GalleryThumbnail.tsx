import { useEffect, useRef, useState } from 'react';
import { readLocalThumbnailObjectUrl } from '../../local-first-thumbnails';
import { sameLocalPhotoVersion } from '../../local-first-cache';
import { recordCloudActivity } from '../../services/cloud-activity';
import { recordDiagnosticAction } from '../../services/cloud-diagnostics';
import type { MediaRecord, LocalThumbnailPermission } from '../media/types';

const VIDEO_THUMBNAIL_RETRY_DELAYS = [2500, 6000, 12000, 25000, 45000, 90000];

type LocalThumbnailPermission = 'online' | 'offline' | 'pending' | null;

/** Every album cover and gallery tile goes through this one component.
 * Online local thumbnails require a server-confirmed catalog record.
 * Offline thumbnails require the user's existing opt-in/saved snapshot.
 * Missing/unverified images retain the exact original network fallback.
 */
export default function GalleryThumbnail({
  item,
  localMode,
  authenticatedItem,
}: {
  item: MediaRecord;
  localMode: LocalThumbnailPermission;
  authenticatedItem?: MediaRecord;
}) {
  const isVideo = item.mimeType.startsWith('video/');
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [useOriginal, setUseOriginal] = useState(false);
  const retryTimerRef = useRef<number | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [localResult, setLocalResult] = useState<{ identity: string; url: string | null } | null>(null);

  useEffect(() => () => {
    if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
  }, []);

  const canReadLocal = !isVideo && !item.trashedAt &&
    (localMode === 'offline' || (
      localMode === 'online' && authenticatedItem !== undefined &&
      sameLocalPhotoVersion(item, authenticatedItem) &&
      !authenticatedItem.trashedAt
    ));
  const identity = [
    item.key, item.accountId, item.mimeType,
    item.driveModifiedAt || item.uploadedAt || '1',
    localMode || 'remote',
    authenticatedItem?.key || '',
    authenticatedItem?.accountId || '',
    authenticatedItem?.mimeType || '',
    authenticatedItem?.driveModifiedAt || authenticatedItem?.uploadedAt || '1',
    authenticatedItem?.trashedAt || '',
    item.trashedAt || '',
  ].join('|');

  useEffect(() => {
    if (!canReadLocal) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    let observer: IntersectionObserver | null = null;
    const start = () => {
      observer?.disconnect();
      observer = null;
      const access = localMode === 'offline'
        ? { mode: 'offline' as const, offlineOptIn: true as const }
        : { mode: 'authenticated' as const, sessionConfirmed: true as const, catalogItem: authenticatedItem! };
      void readLocalThumbnailObjectUrl(item, access).then(result => {
        if (cancelled) {
          if (result.status === 'hit') URL.revokeObjectURL(result.url);
          return;
        }
        if (result.status === 'hit') {
          objectUrl = result.url;
          setLocalResult({ identity, url: result.url });
        } else {
          recordCloudActivity('galleryLocalThumbnailMiss');
          setLocalResult({ identity, url: null });
        }
      }).catch(() => {
        if (!cancelled) setLocalResult({ identity, url: null });
      });
    };

    // Only check visible/nearby thumbnails. Avoid opening thousands of
    // IndexedDB transactions for an album that hasn't been scrolled into view.
    const image = imageRef.current;
    if (!image || typeof IntersectionObserver === 'undefined') {
      start();
    } else {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) start();
      }, { rootMargin: '500px' });
      observer.observe(image);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [identity, canReadLocal]);

  const thumbnailBase = `/api/media/${encodeURIComponent(item.key)}/thumbnail`;
  const remoteSrc = useOriginal
    ? `/api/media/${encodeURIComponent(item.key)}/content`
    : `${thumbnailBase}${attempt > 0 ? `?retry=${attempt}` : ''}`;
  const localUrl = canReadLocal && localResult?.identity === identity
    ? localResult.url : undefined;
  // undefined = wait for nearby local verification; null = verified miss.
  // Never start a remote image request before this lookup has finished.
  const src = localMode === 'pending' && !isVideo ? undefined
    : !canReadLocal ? remoteSrc
      : localUrl === undefined ? undefined : localUrl || remoteSrc;

  const handleError = () => {
    recordDiagnosticAction('thumbnailError');
    setReady(false);

    if (src?.startsWith('blob:')) {
      // One corrupt local photo must not poison the entire gallery or trigger
      // original-size downloads. First fall back to the prior thumbnail path.
      recordCloudActivity('galleryLocalThumbnailFallback');
      setLocalResult({ identity, url: null });
      return;
    }

    if (!isVideo) {
      if (!useOriginal) {
        recordDiagnosticAction('photoOriginalFallback');
        setUseOriginal(true);
      }
      return;
    }

    if (attempt >= VIDEO_THUMBNAIL_RETRY_DELAYS.length || retryTimerRef.current !== null) return;

    const seed = item.key.charCodeAt(item.key.length - 1) || 0;
    const jitter = (seed % 5) * 240;
    const delay = VIDEO_THUMBNAIL_RETRY_DELAYS[attempt] + jitter;

    recordDiagnosticAction('videoThumbnailRetry');
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null;
      setAttempt((current) => current + 1);
    }, delay);
  };

  return (
    <img
      ref={imageRef}
      className={`galleryThumbImage ${ready ? 'is-ready' : 'is-pending'}`}
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={() => {
        setReady(true);
        if (src?.startsWith('blob:')) recordCloudActivity('galleryLocalThumbnailHit');
      }}
      onError={handleError}
    />
  );
}

