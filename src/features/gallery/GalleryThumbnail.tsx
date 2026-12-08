import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { parityProvider, recordParity } from '../../services/gallery-parity-metrics';
import { useDrimeRemoteImage } from '../../hooks/useDrimeRemoteImage';
import { drimeThumbnailProof, drimeSessionThumbnailMemory } from '../../services/drime-thumbnail-memory';
import { drimeDisplayProof } from '../../services/drime-display-proof';
import { offerVerifiedDrimeThumbnail } from '../offline/engine';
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
  const isDrime = item.storageProvider === 'drime' || item.accountId === 'drime:primary';
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [useOriginal, setUseOriginal] = useState(false);
  const retryTimerRef = useRef<number | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [nearby,setNearby]=useState(false);
  useEffect(()=>{
    if(!isDrime)return;
    const node=imageRef.current;
    if(!node||typeof IntersectionObserver==='undefined'){setNearby(true);return;}
    const observer=new IntersectionObserver(entries=>setNearby(entries.some(e=>e.isIntersecting)),{rootMargin:'500px'});
    observer.observe(node);return()=>observer.disconnect();
  },[isDrime]);
  const [localResult, setLocalResult] = useState<{ identity: string; url: string | null } | null>(null);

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
    setAttempt(0);
    setReady(false);
    setUseOriginal(false);
    return () => {
      if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    };
  }, [identity]);
  const proof=drimeThumbnailProof(item,authenticatedItem,localMode);
  const proofKey=proof?.key||'',proofSize=proof?.size||0;
  const hdProof=isDrime&&!isVideo?drimeDisplayProof(item,authenticatedItem,localMode):null;
  const fallbackKey=hdProof?identity+'|'+hdProof.key:'';
  const [hdFallback,setHdFallback]=useState('');
  const useHd=!!fallbackKey&&hdFallback===fallbackKey;
  const [sessionThumb,setSessionThumb]=useState<{key:string;url:string;blob:Blob;generation:number}|null>(null);
  // Existing verified session JPEG takes precedence over asynchronous
  // local receipt reads and the remote queue. No new cache or persistence.
  useLayoutEffect(()=>{
    setSessionThumb(null);
    if(!proofKey||!isDrime)return;
    const blob=drimeSessionThumbnailMemory.get({key:proofKey,size:proofSize});
    if(!blob)return;
    const url=URL.createObjectURL(blob);
    setSessionThumb({key:proofKey,url,blob,generation:drimeSessionThumbnailMemory.generation});
    return()=>URL.revokeObjectURL(url);
  },[proofKey,proofSize,isDrime]);
  const sessionUrl=proofKey&&sessionThumb?.key===proofKey?sessionThumb.url:undefined;
  const { canReadLocal, readLocalPhoto } = useLocalPhotoReadAccess({
    item, localMode, authenticatedItem, identity, rejectVideo: true,
  });

  useEffect(() => {
    if (!canReadLocal || sessionUrl) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    let observer: IntersectionObserver | null = null;
    let deadline: number | undefined;
    let expired = false;
    const start = () => {
      observer?.disconnect();
      observer = null;
      // Drime online: a stalled local receipt/bridge must not hold a visible
      // tile indefinitely. No timeout fallback while offline or unverified.
      if (isDrime && localMode === 'online') deadline = window.setTimeout(() => {
        expired = true;
        if (!cancelled) setLocalResult({ identity, url: null });
      }, 1500);
      void readLocalPhoto('thumbnail').then(result =>
        result.status !== 'hit' && !cancelled && !expired && localMode === 'offline'
          ? readLocalPhoto('preview') : result
      ).then(result => {
        window.clearTimeout(deadline);
        if (cancelled || expired) {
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
        window.clearTimeout(deadline);
        if (!cancelled && !expired) setLocalResult({ identity, url: null });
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
      window.clearTimeout(deadline);
      observer?.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [identity, canReadLocal, readLocalPhoto, isDrime, localMode, sessionUrl]);

  // A changed Drive revision must request a fresh edge/browser thumbnail.
  // The Service Worker still matches the existing, version-verified private
  // offline copy by its canonical path, even when this URL has ?v or ?retry.
  const thumbnailBase = `/api/media/${encodeURIComponent(item.key)}/thumbnail`;
  const revision = encodeURIComponent(item.driveModifiedAt || item.uploadedAt || '1');
  const remoteSrc = useHd
    ? `/api/media/${encodeURIComponent(item.key)}/display`
    : useOriginal
    ? `/api/media/${encodeURIComponent(item.key)}/content`
    : `${thumbnailBase}?v=${revision}${attempt > 0 ? `&retry=${attempt}` : ''}`;
  const localUrl = canReadLocal && localResult?.identity === identity
    ? localResult.url : undefined;
  // undefined = wait for nearby local verification; null = verified miss.
  // Online Drime can also fall back after the bounded local wait above.
  const candidateSrc = localMode === 'pending' ? undefined
    : sessionUrl || (!canReadLocal ? remoteSrc
      : localUrl === undefined ? undefined : localUrl || remoteSrc);
  const recoveringCatalog = localMode === 'offline';
  const drimeRemote = useDrimeRemoteImage(candidateSrc, isDrime && (nearby || ready) && localMode !== 'pending' && (!recoveringCatalog || navigator.onLine !== false) && !!candidateSrc && !candidateSrc.startsWith('blob:'), priority ? 1 : 0, identity, 1024*1024, useHd?hdProof:proof, recoveringCatalog, useHd?undefined:authenticatedItem);
  // Only an actual missing derivative may use a separately verified HD image.
  // No fallback on temporary provider errors, permission denial or offline mode.
  useEffect(()=>{
    if(!useHd&&fallbackKey&&drimeRemote.httpStatus===404)setHdFallback(fallbackKey);
  },[useHd,fallbackKey,drimeRemote.httpStatus]);
  const src = isDrime && candidateSrc && !candidateSrc.startsWith('blob:') ? drimeRemote.url || undefined : candidateSrc;

  const visualStart=useRef<{src:string;at:number}|null>(null);
  useEffect(()=>{if(src)visualStart.current={src,at:performance.now()};else visualStart.current=null;},[src]);
  const handleError = () => {
    recordDiagnosticAction('thumbnailError');
    setReady(false);

    if (isDrime && proof && sessionThumb && src === sessionUrl) {
      // A JPEG can fail browser decode even with matching MIME and size.
      // Release only these exact bytes, then resume the existing receipt/
      // remote path once. Never switch a Drime grid tile to the original.
      drimeSessionThumbnailMemory.discard(proof,sessionThumb.blob,sessionThumb.generation);
      setSessionThumb(null);
      return;
    }

    if (src?.startsWith('blob:') && src === localUrl) {
      // One corrupt local photo must not poison the entire gallery or trigger
      // original-size downloads. First fall back to the prior thumbnail path.
      recordCloudActivity('galleryLocalThumbnailFallback');
      setLocalResult({ identity, url: null });
      return;
    }

    if (isDrime || localMode === 'pending' || localMode === 'offline' || navigator.onLine === false) return;

    if (!isVideo && !isDrime) {
      if (!useOriginal) {
        recordDiagnosticAction('photoOriginalFallback');
        setUseOriginal(true);
      }
      return;
    }

    const delays = VIDEO_THUMBNAIL_RETRY_DELAYS;
    if (attempt >= delays.length || retryTimerRef.current !== null) return;

    const jitter = ((item.key.charCodeAt(item.key.length - 1) || 0) % 5) * 240;
    const delay = delays[attempt] + jitter;

    if (isVideo) recordDiagnosticAction('videoThumbnailRetry');
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null;
      if (navigator.onLine !== false && imageRef.current?.isConnected) {
        setAttempt((current) => current + 1);
      }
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
        if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
        setReady(true);
        if(proof&&authenticatedItem&&sessionThumb&&src===sessionUrl){
          const generation=sessionThumb.generation;
          offerVerifiedDrimeThumbnail(authenticatedItem,sessionThumb.blob,()=>generation===drimeSessionThumbnailMemory.generation);
        }
        if(visualStart.current&&visualStart.current.src===src){recordParity(parityProvider(item),'thumbnail-visible',src===localUrl?'local':'unknown',performance.now()-visualStart.current.at);visualStart.current=null;}
        if (src?.startsWith('blob:') && src === localUrl) recordCloudActivity('galleryLocalThumbnailHit');
      }}
      onError={handleError}
    />
  );
}

