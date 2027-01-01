import { mediaSourceUrl } from '../../services/original-media-url';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { parityProvider, recordParity, observeUploadThumbnail } from '../../services/gallery-parity-metrics';
import { useDrimeRemoteImage, useDrimeSessionImage, retainDecodedDrimeThumbnail, useGoogleThumbnailRetention, offerGeneratedDrimePreview } from '../../hooks/useDrimeRemoteImage';
import { DRIME_LOCAL_READ_GRACE_MS, drimeSessionThumbnailMemory, drimeThumbnailProof, drimePaintContinuityKey, retainPaintedNetworkSource, liveDrimeDerivatives, acceptLateDrimeThumbnail } from '../../services/drime-thumbnail-memory';
import { drimeDisplayProof } from '../../services/drime-display-proof';
import {drimeCachedSnapshotHint} from '../../../integrations/drime/edge-thumbnail';
import { nativeGalleryMediaKey, retainNativeGalleryNetworkSource, nativeDrimeRevisitAllowed, chooseNativeDrimeRevisitSource } from './native-gallery-continuity';
import { hasWarmNativeThumbnail, discardWarmNativeThumbnail } from '../offline/native-photo-reader-state';
import { NATIVE_GALLERY_COPIES_CLEARED } from '../../features/offline/thumbnails';
import { useLocalPhotoReadAccess, readLocalGeneratedDrimePreview } from '../../hooks/useLocalPhotoReadAccess';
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
  const nativeLocalHost=window.HavanaNativeUploads?.supportsNativePhotoQueue?.()===true;
  const isDrime = item.storageProvider === 'drime' || item.accountId === 'drime:primary';
  const [attempt, setAttempt] = useState(0);
  // Decoded readiness belongs to the actual image URL, not catalog mode.
  const [decodedSrc, setDecodedSrc] = useState<string|null>(null);
  const ready=decodedSrc!==null;
  const [useOriginal, setUseOriginal] = useState(false);
  const [failedPreview,setFailedPreview]=useState('');
  const [repaired,setRepaired]=useState<{id:string;url:string}>();
  const retryTimerRef = useRef<number | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [nearby,setNearby]=useState(false);
  useLayoutEffect(()=>{
    if(!isDrime)return;
    const node=imageRef.current;
    if(!node||typeof IntersectionObserver==='undefined'){setNearby(true);return;}
    const tile=node.closest('.mediaPreview,.folderPreview')??node;
    if(nativeLocalHost){
      // A remounted cover already has a layout box. Don't wait for the
      // asynchronous first observer delivery to restore its painted bytes.
      const rect=tile.getBoundingClientRect();
      setNearby(rect.bottom>=-500&&rect.top<=window.innerHeight+500&&rect.right>0&&rect.left<window.innerWidth);
    }
    const observer=new IntersectionObserver(entries=>setNearby(entries.some(e=>e.isIntersecting)),{rootMargin:'500px'});
    observer.observe(nativeLocalHost?tile:node);return()=>observer.disconnect();
  },[isDrime,nativeLocalHost]);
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
    ...(isDrime ? [item.remoteId,item.remoteHash,item.size,item.drimeThumbnail?.remoteId,item.drimeThumbnail?.remoteHash,item.drimeThumbnail?.size,item.drimeThumbnail?.sha256,
      item.drimeDisplayPreview?.remoteId,item.drimeDisplayPreview?.remoteHash,item.drimeDisplayPreview?.size,item.drimeDisplayPreview?.sha256,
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
  // Match the existing remote visibility gate: a cold, far-offscreen tile
  // must not reserve a blob URL or perform its sole memory lookup too early.
  // On approach it can reuse bytes delivered by another mounted surface.
  // A decoded tile keeps its existing URL while it remains mounted.
  const {session:sessionThumb,url:sessionUrl,discard:discardSessionThumb}=useDrimeSessionImage(proof,isDrime && (priority || nearby || ready));
  const continuityKey=drimePaintContinuityKey(item,authenticatedItem,localMode===null?'online':localMode,fileSessionConfirmed,navigator.onLine!==false);
  const revisitAllowed=nativeDrimeRevisitAllowed(item,authenticatedItem,localMode,nativeLocalHost,fileSessionConfirmed,navigator.onLine!==false);
  const revisitProof=revisitAllowed&&continuityKey?drimeSessionThumbnailMemory.gridProof(continuityKey,identity):null;
  const {url:revisitUrl,discard:discardRevisit}=useDrimeSessionImage(revisitProof,!!revisitProof&&(priority||nearby||ready));
  const { canReadLocal, readLocalPhoto, acquireWarmThumbnail } = useLocalPhotoReadAccess({
    item, localMode, authenticatedItem, identity, rejectVideo: false,
  });

  // Native receipt ownership is tied to media identity and access, not the
  // transient session/catalog request. A successful read survives refreshes.
  const nativeKey = nativeLocalHost ? nativeGalleryMediaKey(item) : '';
  const resultIdentity = nativeLocalHost ? nativeKey : identity;
  const localAccess = canReadLocal && (!nativeLocalHost || (!item.driveTrashed && (localMode !== 'online' || !authenticatedItem?.driveTrashed)));
  const nativeLease = useRef<{identity:string;url:string;release:()=>void;warm:boolean}|null>(null);
  const revokeNativeLease = () => {
    const lease = nativeLease.current;
    nativeLease.current = null;
    if (lease) lease.release();
  };
  useLayoutEffect(() => {
    if (!nativeLocalHost || !localAccess) return;
    const clear = () => { revokeNativeLease(); setLocalResult({identity:nativeKey,url:null}); };
    window.addEventListener(NATIVE_GALLERY_COPIES_CLEARED, clear);
    return () => {
      window.removeEventListener(NATIVE_GALLERY_COPIES_CLEARED, clear);
      revokeNativeLease();
    };
  }, [nativeLocalHost, nativeKey, localAccess]);
  // A hot, exact Android thumbnail can acquire its existing display URL
  // before the first paint. Cold or not-yet-authorized entries keep the
  // normal async local reader. Do not materialize distant tiles.
  useLayoutEffect(()=>{
    if(!nativeLocalHost||!localAccess||nativeLease.current?.identity===nativeKey)return;
    const node=imageRef.current;
    const box=(node?.closest('.mediaPreview,.folderPreview')??node)?.getBoundingClientRect();
    if(box&&!priority&&(box.bottom<0||box.top>window.innerHeight||box.right<0||box.left>window.innerWidth))return;
    const warm=acquireWarmThumbnail();
    if(!warm)return;
    nativeLease.current={identity:nativeKey,url:warm.url,release:warm.release,warm:true};
    setLocalResult({identity:nativeKey,url:warm.url});
  },[nativeLocalHost,localAccess,nativeKey,acquireWarmThumbnail,priority]);
  const admittedLocal=localAccess&&localResult?.identity===resultIdentity&&
    (!nativeLocalHost||!localResult.url||nativeLease.current?.url===localResult.url)?localResult.url:undefined;
  const warmRevisit=chooseNativeDrimeRevisitSource(revisitUrl,admittedLocal,decodedSrc);
  const sessionCandidateUrl = warmRevisit ?? (isDrime && admittedLocal &&
    (nativeLocalHost || decodedSrc===admittedLocal) ? null : sessionUrl);
  const canRecoverDirect=isDrime&&localMode==='offline'&&navigator.onLine!==false&&mediaSourceUrl(item,'thumbnail').includes('?drimeId=');
  useEffect(() => {
    if (!localAccess || (!nativeLocalHost && sessionCandidateUrl)) return;
    if (nativeLocalHost && nativeLease.current?.identity === nativeKey) return;
    if(isDrime && !nativeLocalHost)setLocalResult(null);
    let cancelled = false;
    let objectUrl: string | null = null;
    let observer: IntersectionObserver | null = null;
    let deadline: number | undefined;
    let expired = false;
    const nativeScheduled=nativeLocalHost;
    const controller=nativeScheduled?new AbortController():null;
    let visibleObserver:IntersectionObserver|null=null;
    let visible=false;
    const nativeOptions=controller?{signal:controller.signal,priority:()=>visible?(priority?2:1):0}:undefined;
    const clearRead = () => { cancelled=true; controller?.abort(); observer?.disconnect(); visibleObserver?.disconnect(); };
    if(nativeScheduled)window.addEventListener(NATIVE_GALLERY_COPIES_CLEARED, clearRead);
    const start = () => {
      observer?.disconnect();
      observer = null;
      const started=performance.now();
      const node=imageRef.current;
      if(controller){
        if(node&&typeof IntersectionObserver!=='undefined'){
          // Initialize before requesting: IntersectionObserver delivers its
          // first event asynchronously, which otherwise ranks a visible tile
          // as speculative work at the exact time its request is queued.
          const tile=node.closest('.mediaPreview,.folderPreview') ?? node;
          const box=tile.getBoundingClientRect();
          visible=box.bottom>0&&box.top<window.innerHeight&&box.right>0&&box.left<window.innerWidth;
          visibleObserver=new IntersectionObserver(entries=>{visible=entries.some(entry=>entry.isIntersecting);});
          visibleObserver.observe(tile);
        } else visible=true;
      }
      // Drime online: a stalled local receipt/bridge must not hold a visible
      // tile indefinitely. No timeout fallback while offline or unverified.
      if (!nativeScheduled && ((localMode === 'online'&&(isDrime||fileSessionConfirmed&&navigator.onLine!==false))||canRecoverDirect)) deadline = window.setTimeout(() => {
        expired = true;
        if (!cancelled) {
          if(isDrime||nativeScheduled)recordParity(isDrime?'drime':'google','thumbnail-local-wait','unknown',performance.now()-started);
          setLocalResult({ identity, url: null });
        }
      }, DRIME_LOCAL_READ_GRACE_MS);
      void (nativeOptions?readLocalPhoto('thumbnail',nativeOptions):readLocalPhoto('thumbnail')).then(result =>
        result.status !== 'hit' && !cancelled && !expired && localMode === 'offline'
          ? (nativeOptions?readLocalPhoto('preview',nativeOptions):readLocalPhoto('preview')) : result
      ).then(result => {
        window.clearTimeout(deadline);
        visibleObserver?.disconnect();
        if (cancelled || expired && !acceptLateDrimeThumbnail(isDrime||fileSessionConfirmed,localMode,fileSessionConfirmed,navigator.onLine!==false,result.status==='hit',!!imageRef.current?.naturalWidth)) {
          if (result.status === 'hit') URL.revokeObjectURL(result.url);
          return;
        }
        if((isDrime||nativeScheduled)&&!expired)recordParity(isDrime?'drime':'google','thumbnail-local-wait',result.status==='hit'?'local':'unknown',performance.now()-started);
        if (result.status === 'hit') {
          if (nativeScheduled) {
            revokeNativeLease();
            const warm=acquireWarmThumbnail();
            if(warm){
              URL.revokeObjectURL(result.url);
              nativeLease.current={identity:nativeKey,url:warm.url,release:warm.release,warm:true};
            }else nativeLease.current={identity:nativeKey,url:result.url,release:()=>URL.revokeObjectURL(result.url),warm:false};
          } else objectUrl = result.url;
          setLocalResult({ identity: resultIdentity, url: nativeScheduled?nativeLease.current?.url??result.url:result.url });
        } else {
          recordCloudActivity('galleryLocalThumbnailMiss');
          setLocalResult({ identity: resultIdentity, url: null });
        }
      }).catch(() => {
        visibleObserver?.disconnect();
        window.clearTimeout(deadline);
        if (!cancelled && !expired) setLocalResult({ identity: resultIdentity, url: null });
      });
    };

    // Only check visible/nearby thumbnails. Avoid opening thousands of
    // IndexedDB transactions for an album that hasn't been scrolled into view.
    const image = imageRef.current;
    const warm=nativeScheduled&&hasWarmNativeThumbnail(item);
    const rect=nativeScheduled?(image?.closest('.mediaPreview,.folderPreview')??image)?.getBoundingClientRect():undefined;
    const visibleNow=!!rect&&rect.bottom>0&&rect.top<window.innerHeight&&rect.right>0&&rect.left<window.innerWidth;
    const warmNearby=warm&&(priority||!!rect&&rect.bottom>=-500&&rect.top<=window.innerHeight+500);
    if (visibleNow || warmNearby || !image || typeof IntersectionObserver === 'undefined') {
      start();
    } else {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) start();
      }, { rootMargin: '500px' });
      observer.observe(nativeScheduled ? image.closest('.mediaPreview,.folderPreview') ?? image : image);
    }

    return () => {
      cancelled = true;
      controller?.abort();
      if(nativeScheduled)window.removeEventListener(NATIVE_GALLERY_COPIES_CLEARED, clearRead);
      visibleObserver?.disconnect();
      window.clearTimeout(deadline);
      observer?.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [identity, localAccess, readLocalPhoto, acquireWarmThumbnail, isDrime, localMode, sessionCandidateUrl,canRecoverDirect,fileSessionConfirmed,nativeLocalHost,nativeKey,resultIdentity]);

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
  const localUrl = localAccess && localResult?.identity === resultIdentity &&
    (!nativeLocalHost || !localResult.url || nativeLease.current?.url === localResult.url) ? localResult.url : undefined;
  // undefined = wait for nearby local verification; null = verified miss.
  // Online Drime can also fall back after the bounded local wait above.
  const canReadDirect = isDrime && fileSessionConfirmed && navigator.onLine !== false && thumbnailBase.includes('?drimeId=');
  // Native offline admission is not permission to contact the server.
  // Allow online fallback only after the independent session is confirmed.
  const allowRemoteFallback=!(nativeLocalHost && localMode==='offline' && !fileSessionConfirmed);
  const normalCandidateSrc = localMode === 'pending' ? (canReadDirect ? remoteSrc : undefined)
    : sessionCandidateUrl || (!canReadLocal ? (allowRemoteFallback?remoteSrc:undefined)
      : localUrl === undefined ? undefined : localUrl || (allowRemoteFallback?remoteSrc:undefined));
  const recoveringCatalog = localMode === 'offline';
  const recoveredRoute=!!continuityKey&&!!drimeSessionThumbnailMemory.gridProof(continuityKey,identity);
  // Try the normal direct provider thumbnail first, even without a sidecar.
  // Only a confirmed failed paint enters the serial recovery lane.
  // A newly attached JPEG changes identity and immediately cancels recovery.
  const repairKey=canReadDirect && normalCandidateSrc===remoteSrc && (nearby||priority||ready) &&
    (recoveredRoute || failedPreview===identity)
    ? continuityKey : '';
  useEffect(()=>{
    const node=imageRef.current;
    if(!repairKey||!node)return;
    const controller=new AbortController();
    void import('../../services/drime-grid-recovery').then(m=>
      m.watchGridPreview(repairKey,item,node,controller.signal,url=>setRepaired({id:identity,url}),identity,
        proof&&authenticatedItem ? (blob,generation)=>retainDecodedDrimeThumbnail(authenticatedItem,blob,generation) : undefined,
        localMode==='online'&&canReadLocal&&authenticatedItem ? {
          restore:current=>readLocalGeneratedDrimePreview(authenticatedItem,current),
          retain:(blob,generation)=>offerGeneratedDrimePreview(authenticatedItem,blob,()=>generation===drimeSessionThumbnailMemory.generation),
        } : undefined)
    ).catch(()=>{if(!controller.signal.aborted)recordDiagnosticAction('thumbnailError');});
    return ()=>{controller.abort();setRepaired(undefined);};
  },[repairKey,identity]);
  const candidateSrc=repairKey?undefined:normalCandidateSrc;
  const drimeRemote = useDrimeRemoteImage(candidateSrc, isDrime && (priority || nearby || ready) && (localMode !== 'pending' || canReadDirect) && (!recoveringCatalog || navigator.onLine !== false) && !!candidateSrc && !candidateSrc.startsWith('blob:'), priority ? 1 : 0, identity, 1024*1024, useHd?hdProof:proof, recoveringCatalog, useHd?undefined:authenticatedItem, item);
  // Only an actual missing derivative may use a separately verified HD image.
  // No fallback on temporary provider errors, permission denial or offline mode.
  useEffect(()=>{
    if(drimeRemote.httpStatus!==404||!fallbackKey)return;
    if(useHd)setUnavailableHd(fallbackKey);
    else if(unavailableHd!==fallbackKey)setHdFallback(fallbackKey);
  },[useHd,fallbackKey,unavailableHd,drimeRemote.httpStatus]);
  const srcBase = repairKey ? (repaired?.id===identity?repaired.url:undefined) : (isDrime && candidateSrc && !candidateSrc.startsWith('blob:') ? drimeRemote.url || undefined : candidateSrc);
  const src=useGoogleThumbnailRetention(item,authenticatedItem,srcBase,localMode==='online'&&fileSessionConfirmed&&!useOriginal&&srcBase===remoteSrc);


  // Keep the same already decoded native image element if a catalog update
  // temporarily withdraws its next source. No second image, fetch or cache.
  const paintedKey=useRef('');
  const nativePaintedKey=useRef('');
  const nativeNetworkAllowed = nativeLocalHost && fileSessionConfirmed && navigator.onLine!==false &&
    localMode!=='pending' && !item.trashedAt && !item.driveTrashed;
  const displayedSrc=nativeLocalHost
    ? retainNativeGalleryNetworkSource(src,nativePaintedKey.current,nativeKey,decodedSrc,nativeNetworkAllowed)
    : retainPaintedNetworkSource(src,paintedKey.current,continuityKey,decodedSrc);
  useEffect(()=>{if(paintedKey.current!==continuityKey)paintedKey.current='';},[continuityKey]);
  const visualStart=useRef<{src:string;at:number}|null>(null);
  useEffect(()=>{if(src)visualStart.current={src,at:performance.now()};else visualStart.current=null;},[src]);
  const handleError = () => {
    recordDiagnosticAction('thumbnailError');
    setDecodedSrc(null);

    if (revisitUrl && src===revisitUrl) {
      // A failed display-only bitmap must not poison a native receipt.
      discardRevisit();
      return;
    }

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
      if(nativeLocalHost){discardWarmNativeThumbnail(item);revokeNativeLease();}
      setLocalResult({ identity: resultIdentity, url: null });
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
      loading={priority || (nativeLocalHost && displayedSrc?.startsWith('blob:')) ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding={nativeLocalHost&&nativeLease.current?.warm&&displayedSrc===nativeLease.current.url?"sync":"async"}
      draggable={false}
      onLoad={(event) => {
        if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
        const node=event.currentTarget;
        if(node.complete&&node.naturalWidth>0){
          const decoded=node.getAttribute('src');
          setDecodedSrc(decoded);
          paintedKey.current=decoded===src?continuityKey:'';
          if(nativeLocalHost&&decoded===src)nativePaintedKey.current=nativeKey;
          if(continuityKey&&authenticatedItem&&(!proof||useHd||revisitAllowed&&!sessionThumb)&&decoded&&decoded===src&&decoded.startsWith('/api/media/')){
            const generation=drimeSessionThumbnailMemory.generation;
            // For a verified derivative without already available session
            // bytes, retain only painted pixels in the existing RAM owner.
            // Do not introduce a new native write or a second network read.
            const retain=(!proof||useHd)?(blob:Blob,g:number)=>offerGeneratedDrimePreview(authenticatedItem,blob,()=>g===drimeSessionThumbnailMemory.generation):undefined;
            void import('../../services/drime-grid-recovery').then(m=>m.fromViewer(continuityKey,node,decoded,generation,retain,identity)).catch(()=>{});
          }
          if(authenticatedItem&&authenticatedItem.key===item.key&&authenticatedItem.accountId===item.accountId&&authenticatedItem.remoteId===item.remoteId&&!item.trashedAt&&!item.driveTrashed&&!authenticatedItem.trashedAt&&!authenticatedItem.driveTrashed)
            observeUploadThumbnail(item);
        }
        if(proof&&authenticatedItem&&sessionThumb&&src===sessionUrl){
          const generation=sessionThumb.generation;
          retainDecodedDrimeThumbnail(authenticatedItem,sessionThumb.blob,generation);
        }
        if(visualStart.current&&visualStart.current.src===src){
          const elapsed=performance.now()-visualStart.current.at;
          recordParity(parityProvider(item),'thumbnail-visible',src===localUrl?'local':'unknown',elapsed);
          if(isDrime&&sessionThumb&&src===sessionUrl)recordParity('drime','thumbnail-session-memory','local',elapsed);
          visualStart.current=null;
        }
        if (src?.startsWith('blob:') && src === localUrl) recordCloudActivity('galleryLocalThumbnailHit');
      }}
      onError={()=>{
        if(displayedSrc!==src){paintedKey.current='';nativePaintedKey.current='';setDecodedSrc(null);return;}
        if(repairKey){setDecodedSrc(null);recordDiagnosticAction('thumbnailError');return;}
        if(canReadDirect&&continuityKey&&(nearby||priority||ready)&&!useHd&&(!fallbackKey||unavailableHd===fallbackKey)&&
           src&&src===drimeRemote.url&&!src.startsWith('blob:')){
          setDecodedSrc(null);recordDiagnosticAction('thumbnailError');setFailedPreview(identity);return;
        }
        handleError();
      }}
    />
  );
}
