import { useEffect, useRef, useState } from 'react';
import { useLocalPhotoReadAccess } from '../../hooks/useLocalPhotoReadAccess';
import { recordCloudActivity } from '../../services/cloud-activity';
import { recordDiagnosticAction } from '../../services/cloud-diagnostics';
import type { MediaRecord, LocalThumbnailPermission } from '../../services/media-types';

const VIDEO_THUMBNAIL_RETRY_DELAYS = [2500, 6000, 12000, 25000, 45000, 90000];

/** Every album cover and gallery tile goes through this one component.
 * Online local thumbnails require a server-confirmed catalog record.
 * Offline thumbnails require the user's existing opt-in/saved snapshot.
 * Missing/unverified images retain the exact original network fallback.
 */
export default function GalleryThumbnail({
  item,
  localMode,
  authenticatedItem,
  priority = false,
}: {
  item: MediaRecord;
  localMode: LocalThumbnailPermission;
  authenticatedItem?: MediaRecord;
  priority?: boolean;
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
  const { canReadLocal, readLocalPhoto } = useLocalPhotoReadAccess({
    item, localMode, authenticatedItem, identity, rejectVideo: true,
  });

  useEffect(() => {
    if (!canReadLocal) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    let observer: IntersectionObserver | null = null;
    const start = () => {
      observer?.disconnect();
      observer = null;
      void readLocalPhoto('thumbnail').then(result => {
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
  }, [identity, canReadLocal, readLocalPhoto]);

  // A changed Drive revision must request a fresh edge/browser thumbnail.
  // The Service Worker still matches the existing, version-verified private
  // offline copy by its canonical path, even when this URL has ?v or ?retry.
  const thumbnailBase = `/api/media/${encodeURIComponent(item.key)}/thumbnail`;
  const revision = encodeURIComponent(item.driveModifiedAt || item.uploadedAt || '1');
  const remoteSrc = useOriginal
    ? `/api/media/${encodeURIComponent(item.key)}/content`
    : `${thumbnailBase}?v=${revision}${attempt > 0 ? `&retry=${attempt}` : ''}`;
  const localUrl = canReadLocal && localResult?.identity === identity
    ? localResult.url : undefined;
  // undefined = wait for nearby local verification; null = verified miss.
  // Never start a remote image request before this lookup has finished.
  const src = localMode === 'pending' ? undefined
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
      className={`galleryThumbImage ${isVideo ? 'is-video ' : ''}${ready ? 'is-ready' : 'is-pending'}`}
      src={src}
      alt=""
      aria-hidden="true"
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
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

