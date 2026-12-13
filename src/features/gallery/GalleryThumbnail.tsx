import { mediaSourceUrl } from '../../services/original-media-url';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { googleThumbnailProof, offerVerifiedGoogleThumbnail } from '../offline/engine';
import { drimeSessionThumbnailMemory } from '../../services/drime-thumbnail-memory';
import { parityProvider, recordParity, observeUploadThumbnail } from '../../services/gallery-parity-metrics';
import { useDrimeRemoteImage, useDrimeSessionImage, retainDecodedDrimeThumbnail } from '../../hooks/useDrimeRemoteImage';
import { DRIME_LOCAL_READ_GRACE_MS, drimeThumbnailProof, drimePaintContinuityKey, retainPaintedNetworkSource, liveDrimeDerivatives, acceptLateDrimeThumbnail } from '../../services/drime-thumbnail-memory';
import { drimeDisplayProof } from '../../services/drime-display-proof';
import {drimeCachedSnapshotHint} from '../../../integrations/drime/edge-thumbnail';
import { useLocalPhotoReadAccess } from '../../hooks/useLocalPhotoReadAccess';
import { recordCloudActivity } from '../../services/cloud-activity';
import { recordDiagnosticAction } from '../../services/cloud-diagnostics';
import type { MediaRecord, LocalThumbnailPermission } from '../../services/media-types';

// Only App's authenticated online session can grant a remote locator read.
// This never authorizes a local cache receipt or a catalog mutation.
export const GalleryFileSession = createContext(false);

const VIDEO_THUMBNAIL_RETRY_DELAYS = [2500, 6000, 12000, 25000, 45000, 90000];

/** Every album cover and gallery tile goes through this one component.
 * Online local thumbnails require a server-confirmed catalog record.
 * Offline thumbnails require the user's existing opt-in/saved snapshot.
 * Missing/unverified images retain the exact original network fallback.
 */
export default function GalleryThumbnail({
  item: sourceItem,
  localMode,
  authenticatedItem,
  priority = false,
}: {
  item: MediaRecord;
  localMode: LocalThumbnailPermission;
  authenticatedItem?: MediaRecord;
  priority?: boolean;
}) {
  const fileSessionConfirmed = useContext(GalleryFileSession);
  // A retained album row can lag behind the authenticated catalog delta.
  const item=liveDrimeDerivatives(sourceItem,authenticatedItem,localMode,fileSessionConfirmed,navigator.onLine!==false);
  const isVideo = item.mimeType.startsWith('video/');
  const isDrime = item.storageProvider === 'drime' || item.accountId === 'drime:primary';
  const [attempt, setAttempt] = useState(0);
  // Decoded readiness belongs to the actual image URL, not catalog mode.
  const [decodedSrc, setDecodedSrc] = useState<string|null>(null);
  const ready=decodedSrc!==null;
  const [useOriginal, setUseOriginal] = useState(false);
  const [directFallbackIdentity,setDirectFallbackIdentity]=useState('');
  const [vendorFallbackIdentity,setVendorFallbackIdentity]=useState('');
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
    ...(isDrime ? [item.remoteId,item.remoteHash,item.size,item.drimeThumbnail?.sha256,item.drimeDisplayPreview?.sha256,
      authenticatedItem?.drimeThumbnail?.sha256,authenticatedItem?.drimeDisplayPreview?.sha256] : []),
  ].join('|');
  useEffect(() => {
    setAttempt(0);
    setUseOriginal(false);
    return () => {
      if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    };
  }, [identity]);
  const proof=drimeThumbnailProof(item,authenticatedItem,localMode);
  const hdProof=isDrime&&!isVideo?drimeDisplayProof(item,authenticatedItem,localMode):null;
  const recoveryHdHint=isDrime&&!isVideo&&localMode==='offline'&&navigator.onLine!==false&&mediaSourceUrl(item,'display').includes('?drimeId=')?drimeCachedSnapshotHint(item,true):'';
  const fallbackKey=hdProof||recoveryHdHint?identity+'|'+(hdProof?.key||recoveryHdHint):'';
  const [hdFallback,setHdFallback]=useState('');
  const [decodeRetry,setDecodeRetry]=useState('');
  const [unavailableHd,setUnavailableHd]=useState('');
  // Historical files with a verified HD but no small sidecar need not wait
  // for the vendor thumbnail to fail. A real HD 404 restores the old route.
  const useHd=!!fallbackKey&&unavailableHd!==fallbackKey&&(hdFallback===fallbackKey||!item.drimeThumbnail);
  const {session:sessionThumb,url:sessionUrl,discard:discardSessionThumb}=useDrimeSessionImage(proof,isDrime);
  const { canReadLocal, readLocalPhoto } = useLocalPhotoReadAccess({
    item, localMode, authenticatedItem, identity, rejectVideo: true,
  });

  const canRecoverDirect=isDrime&&localMode==='offline'&&navigator.onLine!==false&&mediaSourceUrl(item,'thumbnail').includes('?drimeId=');
  useEffect(() => {
    if (!canReadLocal || sessionUrl) return;
    if(isDrime)setLocalResult(null);
    let cancelled = false;
    let objectUrl: string | null = null;
    let observer: IntersectionObserver | null = null;
    let deadline: number | undefined;
    let expired = false;
    const start = () => {
      observer?.disconnect();
      observer = null;
      const started=performance.now();
      // Drime online: a stalled local receipt/bridge must not hold a visible
      // tile indefinitely. No timeout fallback while offline or unverified.
      if (isDrime && (localMode === 'online'||canRecoverDirect)) deadline = window.setTimeout(() => {
        expired = true;
        if (!cancelled) {
          recordParity('drime','thumbnail-local-wait','unknown',performance.now()-started);
          setLocalResult({ identity, url: null });
        }
      }, DRIME_LOCAL_READ_GRACE_MS);
      void readLocalPhoto('thumbnail').then(result =>
        result.status !== 'hit' && !cancelled && !expired && localMode === 'offline'
          ? readLocalPhoto('preview') : result
      ).then(result => {
        window.clearTimeout(deadline);
        if (cancelled || expired && !acceptLateDrimeThumbnail(isDrime,localMode,fileSessionConfirmed,navigator.onLine!==false,result.status==='hit',!!imageRef.current?.naturalWidth)) {
          if (result.status === 'hit') URL.revokeObjectURL(result.url);
          return;
        }
        if(isDrime&&!expired)recordParity('drime','thumbnail-local-wait',result.status==='hit'?'local':'unknown',performance.now()-started);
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
  }, [identity, canReadLocal, readLocalPhoto, isDrime, localMode, sessionUrl,canRecoverDirect,fileSessionConfirmed]);

  // A changed Drive revision must request a fresh edge/browser thumbnail.
  // The Service Worker still matches the existing, version-verified private
  // offline copy by its canonical path, even when this URL has ?v or ?retry.
  const thumbnailBase = isDrime && item.trashedAt && navigator.onLine!==false
    ? `/api/media/${encodeURIComponent(item.key)}/thumbnail?trash=1`
    : mediaSourceUrl(item,'thumbnail',navigator.onLine!==false);
  const revision = encodeURIComponent(item.driveModifiedAt || item.uploadedAt || '1');
  const displayBase=mediaSourceUrl(item,'display',navigator.onLine!==false);
  const remoteSrc = useHd
    ? `${displayBase}${decodeRetry===fallbackKey?(displayBase.includes('?')?'&':'?')+'retry=1':''}`
    : useOriginal
    ? `/api/media/${encodeURIComponent(item.key)}/content`
    : `${thumbnailBase}${thumbnailBase.includes('?')?'&':'?'}v=${revision}${attempt > 0 ? `&retry=${attempt}` : ''}${isDrime&&decodeRetry===identity?'&retry=decode':''}`;
  const localUrl = canReadLocal && localResult?.identity === identity
    ? localResult.url : undefined;
  // undefined = wait for nearby local verification; null = verified miss.
  // Online Drime can also fall back after the bounded local wait above.
  const canReadDirect = isDrime && fileSessionConfirmed && navigator.onLine !== false && thumbnailBase.includes('?drimeId=');
  const normalCandidateSrc = localMode === 'pending' ? (canReadDirect ? remoteSrc : undefined)
    : sessionUrl || (!canReadLocal ? remoteSrc
      : localUrl === undefined ? undefined : localUrl || remoteSrc);
  const recoveringCatalog = localMode === 'offline';
  // Same raster fallback as Google: only a visible photo lacking a derivative.
  // Use the exact authorized provider URL, never a video original as a poster.
  const directFallbackSrc=isDrime&&!isVideo&&canReadDirect&&directFallbackIdentity===identity&&nearby&&!item.drimeThumbnail&&!item.drimeDisplayPreview&&!item.trashedAt&&!item.driveTrashed
    ? mediaSourceUrl(item,'content',true) : undefined;
  // A failed stored derivative may try the provider's bounded thumbnail once.
  // Separate URL and no stored-JPEG proof: never cache vendor bytes as that receipt.
  const vendorFallbackSrc=isDrime&&canReadDirect&&vendorFallbackIdentity===identity&&nearby&&!!item.drimeThumbnail&&!item.trashedAt&&!item.driveTrashed
    ? thumbnailBase+'&v='+revision+'&retry=vendor' : undefined;
  // A verified local image always wins over a previously selected network fallback.
  // A fallback is not a new cache owner and must not hide pixels already available.
  const localCandidateReady=!!normalCandidateSrc&&normalCandidateSrc.startsWith('blob:')&&
    (normalCandidateSrc===sessionUrl||normalCandidateSrc===localUrl);
  const activeVendorFallback=localCandidateReady?undefined:vendorFallbackSrc;
  const activeDirectFallback=localCandidateReady?undefined:directFallbackSrc;
  const candidateSrc=activeVendorFallback||normalCandidateSrc;
  const drimeRemote = useDrimeRemoteImage(candidateSrc, !activeDirectFallback && isDrime && (priority || nearby || ready) && (localMode !== 'pending' || canReadDirect) && (!recoveringCatalog || navigator.onLine !== false) && !!candidateSrc && !candidateSrc.startsWith('blob:'), priority ? 1 : 0, identity, 1024*1024, activeVendorFallback?null:useHd?hdProof:proof, recoveringCatalog, activeVendorFallback||useHd?undefined:authenticatedItem, activeVendorFallback?undefined:item);
  // Only an actual missing derivative may use a separately verified HD image.
  // No fallback on temporary provider errors, permission denial or offline mode.
  useEffect(()=>{
    if(drimeRemote.httpStatus!==404||!fallbackKey)return;
    if(useHd)setUnavailableHd(fallbackKey);
    else if(unavailableHd!==fallbackKey)setHdFallback(fallbackKey);
  },[useHd,fallbackKey,unavailableHd,drimeRemote.httpStatus]);
  const srcBase = activeDirectFallback || (isDrime && candidateSrc && !candidateSrc.startsWith('blob:') ? drimeRemote.url || undefined : candidateSrc);
  const googleProof=!isDrime&&localMode==='online'&&fileSessionConfirmed&&navigator.onLine!==false&&authenticatedItem&&
    !isVideo&&!useOriginal&&srcBase===remoteSrc&&googleThumbnailProof(item)===googleThumbnailProof(authenticatedItem)
    ? googleThumbnailProof(item) : null;
  const src=googleProof&&srcBase?srcBase+'&hnRetain=1':srcBase;
  // Keep the native <img> as the sole request owner. Only the originating
  // page may adopt its verified response; no second fetch or new cache.
  useLayoutEffect(()=>{
    if(!googleProof||!src||!authenticatedItem||!navigator.serviceWorker)return;
    const generation=drimeSessionThumbnailMemory.generation,url=new URL(src,location.href).href;
    let active=true;
    const receive=(event:MessageEvent)=>{
      const data=event.data;
      if(!active||generation!==drimeSessionThumbnailMemory.generation||data?.type!=='hn-google-thumbnail'||
         data.url!==url||data.proof!==googleProof||!(data.blob instanceof Blob))return;
      offerVerifiedGoogleThumbnail(authenticatedItem,data.blob,googleProof,()=>generation===drimeSessionThumbnailMemory.generation);
    };
    navigator.serviceWorker.addEventListener('message',receive);
    return()=>{active=false;navigator.serviceWorker.removeEventListener('message',receive);};
  },[googleProof,src]);

  // Keep the same already decoded native image element if a catalog update
  // temporarily withdraws its next source. No second image, fetch or cache.
  const continuityKey=drimePaintContinuityKey(item,authenticatedItem,localMode,fileSessionConfirmed,navigator.onLine!==false);
  const paintedKey=useRef('');
  const displayedSrc=retainPaintedNetworkSource(src,paintedKey.current,continuityKey,decodedSrc);
  useEffect(()=>{if(paintedKey.current!==continuityKey)paintedKey.current='';},[continuityKey]);
  const visualStart=useRef<{src:string;at:number}|null>(null);
  useEffect(()=>{if(src)visualStart.current={src,at:performance.now()};else visualStart.current=null;},[src]);
  const handleError = () => {
    recordDiagnosticAction('thumbnailError');
    setDecodedSrc(null);

    if (isDrime && proof && sessionThumb && src === sessionUrl) {
      // A JPEG can fail browser decode even with matching MIME and size.
      // Release only these exact bytes, then resume the existing receipt/
      // remote path once. Never switch a Drime grid tile to the original.
      discardSessionThumb();
      return;
    }

    if (src?.startsWith('blob:') && src === localUrl) {
      // One corrupt local photo must not poison the entire gallery or trigger
      // original-size downloads. First fall back to the prior thumbnail path.
      recordCloudActivity('galleryLocalThumbnailFallback');
      setLocalResult({ identity, url: null });
      return;
    }

    if (isDrime) {
      // Network JPEG decoding can fail independently of HTTP success.
      // Drop the precise failed blob, prefer the existing verified HD, or
      // give this visible derivative one fresh URL. Never request originals.
      if(src&&src===drimeRemote.url) {
        drimeRemote.discardDecoded?.();
        if((localMode==='pending'&&!canReadDirect)||(localMode==='offline'&&!canRecoverDirect)||navigator.onLine===false)return;
        if(!useHd&&fallbackKey&&unavailableHd!==fallbackKey){setHdFallback(fallbackKey);return;}
        const retryKey=useHd?fallbackKey:identity;
        if(decodeRetry!==retryKey)setDecodeRetry(retryKey);
        else if(useHd&&fallbackKey)setUnavailableHd(fallbackKey);
      }
      return;
    }
    if (localMode === 'pending' || localMode === 'offline' || navigator.onLine === false) return;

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
      className={`galleryThumbImage ${isVideo ? 'is-video ' : ''}${displayedSrc && decodedSrc===displayedSrc ? 'is-ready' : 'is-pending'}`}
      src={displayedSrc}
      alt=""
      aria-hidden="true"
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      draggable={false}
      onLoad={(event) => {
        if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
        const node=event.currentTarget;
        if(node.complete&&node.naturalWidth>0){
          const decoded=node.getAttribute('src');
          setDecodedSrc(decoded);
          paintedKey.current=decoded===src?continuityKey:'';
          if(authenticatedItem&&authenticatedItem.key===item.key&&authenticatedItem.accountId===item.accountId&&authenticatedItem.remoteId===item.remoteId&&!item.trashedAt&&!item.driveTrashed&&!authenticatedItem.trashedAt&&!authenticatedItem.driveTrashed)
            observeUploadThumbnail(item);
        }
        if(proof&&authenticatedItem&&sessionThumb&&src===sessionUrl){
          const generation=sessionThumb.generation;
          retainDecodedDrimeThumbnail(authenticatedItem,sessionThumb.blob,generation);
        }
        if(visualStart.current&&visualStart.current.src===src){recordParity(parityProvider(item),'thumbnail-visible',src===localUrl?'local':'unknown',performance.now()-visualStart.current.at);visualStart.current=null;}
        if (src?.startsWith('blob:') && src === localUrl) recordCloudActivity('galleryLocalThumbnailHit');
      }}
      onError={()=>{
        if(!src&&displayedSrc){paintedKey.current='';setDecodedSrc(null);return;}
        // Native image errors do not expose HTTP status. The original endpoint
        // performs its own session and exact live identity authorization.
        if(activeDirectFallback||activeVendorFallback){setDecodedSrc(null);recordDiagnosticAction('thumbnailError');return;}
        if(isDrime&&canReadDirect&&nearby&&item.drimeThumbnail&&!item.trashedAt&&!item.driveTrashed&&
           !useHd&&(!fallbackKey||unavailableHd===fallbackKey)&&src&&src===drimeRemote.url&&!src.startsWith('blob:')){
          setDecodedSrc(null);recordDiagnosticAction('thumbnailError');setVendorFallbackIdentity(identity);return;
        }
        if(isDrime&&!isVideo&&canReadDirect&&nearby&&!item.drimeThumbnail&&!item.drimeDisplayPreview&&!item.trashedAt&&!item.driveTrashed&&src&&src===drimeRemote.url&&!src.startsWith('blob:')){
          recordDiagnosticAction('photoOriginalFallback');setDirectFallbackIdentity(identity);return;
        }
        handleError();
      }}
    />
  );
}

