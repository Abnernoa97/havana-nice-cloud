import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
const CloudExplanation=lazy(()=>import('../../components/common/CloudExplanation'));
import { parityProvider, recordParity } from '../../services/gallery-parity-metrics';
import { useDrimeRemoteImage, useDrimeSessionImage, offerGeneratedDrimePreview } from '../../hooks/useDrimeRemoteImage';
import { drimeSessionThumbnailMemory as memory, DRIME_LOCAL_READ_GRACE_MS, drimeThumbnailProof, drimePaintContinuityKey } from '../../services/drime-thumbnail-memory';
import { useLocalPhotoReadAccess } from '../../hooks/useLocalPhotoReadAccess';
import { recordCloudActivity } from '../../services/cloud-activity';
import { usePhotoGestures } from './usePhotoGestures';
import type { MediaRecord, LocalThumbnailPermission, PrepareHistoricalDisplay } from '../../services/media-types';
import { originalMediaContentUrl, mediaSourceUrl } from '../../services/original-media-url';
import { nativeViewerSourcePolicy } from './native-viewer-source-policy';

const DrimeDisplayLayer=lazy(()=>import('./DrimeDisplayLayer'));

/** Preview stays visible until the original completes decoding.
 * All pinch and drag frames paint imperatively: React re-renders only when the
 * zoomed/unzoomed state changes, never for every touchmove. */
export default function ViewerPhotoSurface({
  item,
  isActive,
  prepareLocal,
  offlineMode,
  localMode,
  fileSessionConfirmed,
  authenticatedItem,
  prepareHistoricalDisplay,
  onZoomChange,
  setControlsVisible,
}: {
  item: MediaRecord;
  isActive: boolean;
  prepareLocal: boolean;
  offlineMode: boolean;
  localMode: LocalThumbnailPermission;
  fileSessionConfirmed: boolean;
  authenticatedItem?: MediaRecord;
  prepareHistoricalDisplay?: PrepareHistoricalDisplay;
  onZoomChange: (value: number) => void;
  setControlsVisible: (value: boolean | ((previous: boolean) => boolean)) => void;
}) {
  const isDrime = item.storageProvider === 'drime' || item.accountId === 'drime:primary';
  const [decodedOriginal,setDecodedOriginal]=useState<string|null>(null);
  const [retainedOriginal,setRetainedOriginal]=useState<{proof:string;src:string}|null>(null);
  const [decodedPreview,setDecodedPreview]=useState<string|null>(null);
  const [displayFailed, setDisplayFailed] = useState(false);
  const [loadOriginal, setLoadOriginal] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [localPreview, setLocalPreview] = useState<{ identity: string; url: string | null } | null>(null);
  const [localThumbnail, setLocalThumbnail] = useState<{ identity: string; url: string | null } | null>(null);
  const originalRequestedRef = useRef(false);
  const activeReadPriority=useRef(isActive);
  useLayoutEffect(()=>{activeReadPriority.current=isActive;},[isActive]);
  const [isZoomed, setIsZoomed] = useState(false);
  // Visual-only transition state. Never updated for each finger movement.
  const [isTapAnimating, setIsTapAnimating] = useState(false);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLImageElement>(null);
  const displayRef = useRef<HTMLImageElement>(null);
  const fullImageRef = useRef<HTMLImageElement>(null);
  const hdRef=useRef<HTMLImageElement>(null);
  const [visibleHd,setVisibleHd]=useState(false);
  const previewBase=mediaSourceUrl(item,'preview',navigator.onLine!==false);
  const displayUrl = `${previewBase}${previewBase.includes('?')?'&':'?'}v=${encodeURIComponent(item.driveModifiedAt || item.uploadedAt || '1')}`;
  // The online proof is shared with cache-first thumbnails. For snapshots
  // saved offline, the existing consent and receipt verification still applies.
  const verifiedDerivative=drimeThumbnailProof(item,authenticatedItem,localMode);
  const repairKey=isDrime&&prepareLocal&&!offlineMode
    ?drimePaintContinuityKey(item,authenticatedItem,localMode===null?'online':localMode,fileSessionConfirmed,navigator.onLine!==false):'';
  const {url:repairedUrl}=useDrimeSessionImage(memory.gridProof(repairKey),!!repairKey);
  const derivativeKey=verifiedDerivative?.key||'';
  const originalIdentity = [
    item.key, item.accountId, item.mimeType,
    item.driveModifiedAt || item.uploadedAt || '1', item.trashedAt || '',
    localMode || 'remote',
    authenticatedItem?.key || '', authenticatedItem?.accountId || '',
    authenticatedItem?.mimeType || '',
    authenticatedItem?.driveModifiedAt || authenticatedItem?.uploadedAt || '1',
    authenticatedItem?.trashedAt || '',
    ...(isDrime?[item.remoteId,item.remoteHash,item.size,item.sha256Checksum,authenticatedItem?.remoteId,authenticatedItem?.remoteHash,authenticatedItem?.size,authenticatedItem?.sha256Checksum]:[]),
  ].join('|');
  const previewIdentity=originalIdentity+'|'+derivativeKey;
  const {url:sessionUrl,discard:discardSessionPreview}=useDrimeSessionImage(verifiedDerivative,isDrime&&prepareLocal&&!offlineMode);
  const { canReadLocal, readLocalPhoto } = useLocalPhotoReadAccess({
    item, localMode, authenticatedItem, identity: previewIdentity, rejectVideo: false,
  });
  // Only the active slide and its immediate neighbor can prepare media.
  // These are reads of the same verified photo Cache Storage, with NO network
  // prefetch. This gives the next slide a decoded photo before the swipe lands.
  const installedNative=document.documentElement.dataset.hnAndroidShell==='1'&&
    window.HavanaNativeUploads?.supportsNativePhotoQueue?.()===true;
  const nativeLocalFirst=installedNative&&prepareLocal&&canReadLocal;
  const localReadSessionUrl=nativeLocalFirst?null:sessionUrl;
  const canRecoverDirect=!nativeLocalFirst&&isDrime&&localMode==='offline'&&navigator.onLine!==false&&mediaSourceUrl(item,'preview').includes('?drimeId=');
  useEffect(() => {
    // A live verified Drime JPEG already in memory is the same preview.
    // Do not open two redundant local receipt/bridge reads in this case.
    if (!prepareLocal || !canReadLocal || (isDrime && localReadSessionUrl)) return;
    let cancelled = false;
    const controller=window.HavanaNativeUploads?.supportsNativePhotoQueue?.()===true?new AbortController():null;
    const nativeOptions=controller?{signal:controller.signal,priority:()=>activeReadPriority.current?3:0.5}:undefined;
    const readPreview=()=>nativeOptions?readLocalPhoto('preview',nativeOptions):readLocalPhoto('preview');
    const readThumbnail=()=>nativeOptions?readLocalPhoto('thumbnail',nativeOptions):readLocalPhoto('thumbnail');
    let previewObjectUrl: string | null = null;
    let thumbnailObjectUrl: string | null = null;
    let previewExpired=false;
    const deadline=!nativeLocalFirst&&isDrime&&(localMode==='online'||canRecoverDirect)&&!sessionUrl?window.setTimeout(()=>{
      previewExpired=true;
      if(!cancelled)setLocalPreview({identity:previewIdentity,url:null});
    },DRIME_LOCAL_READ_GRACE_MS):undefined;
    // A verified Drime thumbnail and ordinary preview are the same JPEG.
    // Start with the thumbnail receipt; only a miss needs a preview receipt.
    // Offline and Google retain their existing two independent local layers.
    const sameDrimeDerivative=Boolean(!nativeLocalFirst&&isDrime&&localMode==='online'&&verifiedDerivative);
    // Prioritize the small persistent body before the full local preview.
    // The native bridge serializes these reads; both remain cancellable.
    const earlyThumbnail=nativeLocalFirst?readThumbnail():null;
    const previewRead=sameDrimeDerivative
      ? readThumbnail().then(result=>result.status!=='hit'&&!cancelled&&!previewExpired?readPreview():result)
      : readPreview();
    void previewRead.then(result => {
      window.clearTimeout(deadline);
      if (cancelled || previewExpired) {
        if (result.status === 'hit') URL.revokeObjectURL(result.url);
        return;
      }
      if (result.status === 'hit') {
        previewObjectUrl = result.url;
        setLocalPreview({ identity: previewIdentity, url: result.url });
      } else {
        // Count only the active photo, not unviewed neighbors.
        if (isActive) recordCloudActivity('galleryLocalPreviewMiss');
        setLocalPreview({ identity: previewIdentity, url: null });
      }
    }).catch(() => {
      window.clearTimeout(deadline);
      if (!cancelled&&!previewExpired) setLocalPreview({ identity: previewIdentity, url: null });
    });
    // A cached thumbnail is a genuine photo immediately available while the
    // larger cached preview finishes reading/decoding. It MUST NOT trigger a
    // remote thumbnail request merely because a neighbor is being prepared.
    if (!sameDrimeDerivative) void (earlyThumbnail??readThumbnail()).then(result => {
      if (cancelled) {
        if (result.status === 'hit') URL.revokeObjectURL(result.url);
        return;
      }
      if (result.status === 'hit') {
        thumbnailObjectUrl = result.url;
        setLocalThumbnail({ identity: previewIdentity, url: result.url });
      } else {
        setLocalThumbnail({ identity: previewIdentity, url: null });
      }
    }).catch(() => {
      if (!cancelled) setLocalThumbnail({ identity: previewIdentity, url: null });
    });
    return () => {
      cancelled = true;
      controller?.abort();
      window.clearTimeout(deadline);
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
      if (thumbnailObjectUrl) URL.revokeObjectURL(thumbnailObjectUrl);
    };
  }, [previewIdentity, canReadLocal, prepareLocal, readLocalPhoto,isDrime,localMode,localReadSessionUrl,canRecoverDirect,nativeLocalFirst]);

  // A catalog version, account or authorization change invalidates decoded
  // viewer state as well as the object URL, preventing a previous photo from
  // staying visible after session/catalog transitions.
  useEffect(() => {
    setDecodedOriginal(null);
    setRetainedOriginal(null);
    setLoadOriginal(false);
    setImageError(false);
    originalRequestedRef.current = false;
  }, [originalIdentity]);
  // Attaching an optional JPEG must not reset the displayed original.
  useEffect(() => {
    setDisplayFailed(false);
    setLocalPreview(null);
    setLocalThumbnail(null);
  }, [previewIdentity]);

  // Leaving the small preload window releases decoded layers and cached blob
  // URLs; no unbounded preloading when swiping through hundreds of photos.
  useEffect(() => {
    if (prepareLocal) return;
    setLocalPreview(null);
    setLocalThumbnail(null);
    setDecodedPreview(null);
  }, [prepareLocal]);

  // Never load a remote preview before the local receipt is checked.
  // If the catalog is awaiting authentication, do not start a network
  // preview request merely because a cached startup screen exists.
  const localUrl = canReadLocal && localPreview?.identity === previewIdentity
    ? localPreview.url : undefined;
  const nativeThumb=canReadLocal&&localThumbnail?.identity===previewIdentity?localThumbnail.url:undefined;
  const localPolicy=nativeViewerSourcePolicy({installedNative,localFirst:nativeLocalFirst,online:navigator.onLine!==false,
    offline:offlineMode||localMode==='offline',sessionConfirmed:fileSessionConfirmed,
    preview:localUrl,thumbnail:nativeThumb});
  const nativeRemoteAllowed=localPolicy.allowAutomaticRemote;
  const canPrepareDrime=Boolean(nativeRemoteAllowed&&isDrime&&prepareLocal&&navigator.onLine!==false&&!item.trashedAt&&!item.driveTrashed&&(fileSessionConfirmed&&(localMode!=='offline'||previewBase.includes('?drimeId='))||verifiedDerivative&&!offlineMode&&localMode!=='pending'&&localMode!=='offline'));
  const remotePreview=repairedUrl&&!item.drimeThumbnail&&!item.drimeDisplayPreview ? undefined : isActive ? displayUrl : canPrepareDrime ? displayUrl : undefined;
  // Drime's ordinary preview and thumbnail carry the same small JPEG. A
  // verified local thumbnail can paint immediately without a second download.
  const drimeLocalThumb=isDrime&&canReadLocal&&localThumbnail?.identity===previewIdentity?localThumbnail.url:undefined;
  // An explicitly opened, directly addressable Drime file needs the HTTP
  // session, not a successful SQL catalog refresh or a local receipt read.
  const canOpenDirect=nativeRemoteAllowed&&isDrime&&isActive&&navigator.onLine!==false&&(fileSessionConfirmed||previewBase.includes('?drimeId=')&&localMode!=='pending');
  const legacyCandidatePreviewSrc = canOpenDirect || canPrepareDrime ? (sessionUrl || localUrl || drimeLocalThumb || remotePreview) : localMode === 'pending' ? undefined
    : sessionUrl || (!canReadLocal ? remotePreview
      : localUrl || drimeLocalThumb || (localUrl === undefined ? undefined : remotePreview));
  // Only an immediate Drime neighbor with a confirmed session or verified proof may fetch its small derivative.
  // Promotion to active changes queue priority, not request identity or decoded bytes.
  const candidatePreviewSrc=nativeLocalFirst
    ? localPolicy.source || (nativeRemoteAllowed?legacyCandidatePreviewSrc:undefined)
    : nativeRemoteAllowed?legacyCandidatePreviewSrc:undefined;
  const recoveringCatalog = localMode === 'offline';
  const drimeRemote = useDrimeRemoteImage(candidatePreviewSrc, isDrime && (canOpenDirect || canPrepareDrime || (isActive && localMode !== 'pending' && ((!offlineMode && !recoveringCatalog) || (recoveringCatalog && isActive && navigator.onLine !== false)))) && !!candidatePreviewSrc && !candidatePreviewSrc.startsWith('blob:'), isActive?2:1, previewIdentity, 1024*1024, verifiedDerivative, recoveringCatalog, authenticatedItem, item);
  const originalUrl = originalMediaContentUrl(item,navigator.onLine!==false);
  // Normal authenticated browsing uses the original URL for every photo.
  // Preserve the legacy queue only for special recovery, never for neighbors.
  const queueOriginal = isDrime && (!fileSessionConfirmed || recoveringCatalog) && !originalUrl.includes('?drimeId=') && item.size > 0 && item.size <= 64*1024*1024;
  // Catalog recovery is not loss of Internet. The server still authorizes
  // the original against its current catalog; never send snapshot hints here.
  const legacyCanRequestOriginal=canOpenDirect||(localMode!=='pending'&&(isDrime?navigator.onLine!==false:localMode!=='offline'&&!offlineMode));
  const canRequestOriginal=installedNative?localPolicy.allowExplicitOriginal&&legacyCanRequestOriginal:legacyCanRequestOriginal;
  // A directly addressable active photo with no derivative is a first-class
  // original image from the first render, not a fallback waiting on a timer.
  const directPrimary=nativeRemoteAllowed&&isDrime&&isActive&&canRequestOriginal&&originalUrl.includes('?drimeId=')&&!item.drimeThumbnail&&!item.drimeDisplayPreview;
  // Keep only a fully decoded, exact live original within the existing ±1
  // window. A cold neighbor never receives an original request.
  // Null localMode can mean Smart Offline is disabled; this is only the
  // existing online DOM node, never permission to read persistent storage.
  const continuity=nativeRemoteAllowed&&prepareLocal&&!offlineMode&&!queueOriginal&&item.size<=16*1024*1024
    ? drimePaintContinuityKey(item,authenticatedItem,localMode===null?'online':localMode,fileSessionConfirmed,navigator.onLine!==false):'';
  const retainDecodedOriginal=!!continuity&&retainedOriginal?.proof===continuity&&retainedOriginal.src===originalUrl&&decodedOriginal===originalUrl;
  useLayoutEffect(()=>{if(!continuity||retainedOriginal?.proof!==continuity)setRetainedOriginal(null);},[continuity,retainedOriginal?.proof]);
  const requestOriginalNow=loadOriginal||directPrimary||retainDecodedOriginal;
  // Keep a first-render original requested when its optional JPEG arrives.
  // The existing identity/deactivation resets still own its lifetime.
  useEffect(()=>{
    if(!directPrimary||originalRequestedRef.current)return;
    originalRequestedRef.current=true;
    recordCloudActivity('galleryOriginalOnDemand');
    setLoadOriginal(true);
  },[directPrimary,originalIdentity]);
  const drimeOriginal = useDrimeRemoteImage(originalUrl, queueOriginal && isActive && loadOriginal && canRequestOriginal, 3, originalIdentity, Math.min(64*1024*1024,Math.max(1024*1024,item.size)));
  const originalSrc = queueOriginal ? drimeOriginal.url || undefined : originalUrl;
  // A previous object URL is not a decoded frame of the replacement.
  const originalReady=!!originalSrc&&decodedOriginal===originalSrc;
  const originalLoading=requestOriginalNow&&canRequestOriginal&&!originalReady&&!imageError&&(queueOriginal?drimeOriginal.status==='idle'||drimeOriginal.status==='loading'||drimeOriginal.status==='ready':true);
  const readFailure = loadOriginal&&drimeOriginal.httpStatus ? drimeOriginal : drimeRemote;
  const readCode = readFailure.httpStatus;
  const readMessage=readFailure.upstreamStatus?'Drime proveedor HTTP '+readCode:'HTTP '+readCode;
  // Only reuse an already-decoded original in the active Drime slide.
  // The optional HD pilot must not affect original loading or neighbor work.
  const historicalLive=useRef({item:authenticatedItem,active:false,source:undefined as string|undefined});
  const historicalActive=Boolean(isDrime&&isActive&&!offlineMode&&localMode!=='pending'&&localMode!=='offline'&&authenticatedItem&&!item.drimeDisplayPreview&&!authenticatedItem.drimeDisplayPreview&&queueOriginal&&originalReady&&originalSrc&&decodedOriginal===originalSrc&&originalSrc.startsWith('blob:')&&item.size<=16*1024*1024);
  historicalLive.current={item:authenticatedItem,active:historicalActive,source:originalSrc};
  const historicalAttempt=useRef<string|null>(null);
  useEffect(()=>{
    if(!historicalActive||!originalSrc||!prepareHistoricalDisplay)return;
    const attempt=JSON.stringify([item.key,item.sha256Checksum,item.driveModifiedAt||item.uploadedAt]);
    if(historicalAttempt.current===attempt)return;
    historicalAttempt.current=attempt;
    const controller=new AbortController();
    const stillCurrent=()=>historicalLive.current.active&&historicalLive.current.source===originalSrc&&!controller.signal.aborted;
    void prepareHistoricalDisplay(item,originalSrc,()=>historicalLive.current.item,stillCurrent,controller.signal).catch(()=>{});
    return()=>controller.abort();
  },[historicalActive,originalSrc,item.key,item.sha256Checksum,item.driveModifiedAt,item.uploadedAt,prepareHistoricalDisplay]);

  useEffect(()=>{if(queueOriginal && drimeOriginal.status==='error')setImageError(true);},[queueOriginal,drimeOriginal.status]);
  const previewSrc = isDrime && candidatePreviewSrc && !candidatePreviewSrc.startsWith('blob:') ? drimeRemote.url || undefined : candidatePreviewSrc;
  // A ready flag belongs to an exact URL, not merely the current React slide.
  const visibleDisplay=!!previewSrc&&decodedPreview===previewSrc;
  const displayReady=visibleDisplay;
  // The browser can already own a complete cached image before a new load
  // event is dispatched. Recover the exact current URL before the next paint.
  useLayoutEffect(()=>{
    const node=displayRef.current;
    if(previewSrc&&node?.complete&&node.naturalWidth>0&&node.getAttribute('src')===previewSrc&&node.currentSrc===node.src){
      setDecodedPreview(previewSrc);
      setDisplayFailed(false);
    }
  },[previewSrc]);
  const [placeholderReady,setPlaceholderReady]=useState<string|null>(null);
  // Permission failures and provider outages must not trigger an original download.
  const remoteAccessDenied=drimeRemote.httpStatus===401||drimeRemote.httpStatus===403;
  useEffect(()=>{if(isDrime && isActive && drimeRemote.status==='error'&&!remoteAccessDenied)setDisplayFailed(true);},[isDrime,isActive,drimeRemote.status,remoteAccessDenied]);
  // Display the exact gallery derivative while the visible layer decodes.
  // Never substitute another photo or bypass the current proof.
  const placeholderSrc = !prepareLocal || localMode === 'pending' ? undefined
    : canReadLocal && localThumbnail?.identity === previewIdentity && localThumbnail.url
      ? localThumbnail.url
      : nativeLocalFirst&&!nativeRemoteAllowed?undefined:
        sessionUrl || repairedUrl || (nativeRemoteAllowed&&!isDrime && isActive && displayFailed ? `/api/media/${encodeURIComponent(item.key)}/thumbnail` : undefined);

  // Drime preview and thumbnail reference the same verified derivative.
  // If that derivative fails, repeating it cannot guarantee a usable photo.
  // Recover only the explicitly opened photo, once, through the existing
  // authenticated original endpoint. No grid/neighbor full-file prefetch.
  useEffect(() => {
    if (!nativeRemoteAllowed || !isDrime || !isActive || (!displayFailed&&!recoveringCatalog&&drimeRemote.status!=='limited'&&drimeRemote.status!=='error') || remoteAccessDenied || visibleHd ||
        !canRequestOriginal || navigator.onLine === false ||
        originalRequestedRef.current) return;
    originalRequestedRef.current = true;
    recordCloudActivity('galleryOriginalOnDemand');
    setLoadOriginal(true);
  }, [nativeRemoteAllowed,isDrime, isActive, displayFailed, remoteAccessDenied, visibleHd, canRequestOriginal, recoveringCatalog, previewIdentity, drimeRemote.status]);
  // As with the Google image path, a confirmed original does not depend on a
  // missing optional preview. Open only the active photo, not its neighbors.
  useEffect(() => {
    if (!nativeRemoteAllowed || !isDrime || !isActive || !canRequestOriginal || remoteAccessDenied ||
        item.drimeThumbnail || item.drimeDisplayPreview || visibleDisplay || visibleHd || originalReady ||
        (placeholderSrc && placeholderReady === placeholderSrc) || originalRequestedRef.current ||
        (!fileSessionConfirmed && !originalUrl.includes('?drimeId='))) return;
    originalRequestedRef.current = true;
    recordCloudActivity('galleryOriginalOnDemand');
    setLoadOriginal(true);
  }, [nativeRemoteAllowed,isDrime,isActive,canRequestOriginal,remoteAccessDenied,item.drimeThumbnail,item.drimeDisplayPreview,visibleDisplay,visibleHd,originalReady,placeholderSrc,placeholderReady,fileSessionConfirmed,originalUrl,previewIdentity]);
  // An explicitly opened photo must not wait for a slow derivative request.
  // Give its small layer a short head start; if no pixels are visible yet,
  // the independent original lane can recover the active photo. Never prefetch
  // full neighbors or issue a second original, and cancel on slide/proof change.
  const hasVisiblePixels=visibleDisplay||visibleHd||originalReady||!!(placeholderSrc&&placeholderReady===placeholderSrc);
  useEffect(()=>{
    if(!nativeRemoteAllowed||!isDrime||!isActive||!canRequestOriginal||remoteAccessDenied||hasVisiblePixels||
       originalRequestedRef.current||!originalUrl.includes('?drimeId='))return;
    const timer=window.setTimeout(()=>{
      if(originalRequestedRef.current||navigator.onLine===false)return;
      originalRequestedRef.current=true;
      recordCloudActivity('galleryOriginalOnDemand');
      setLoadOriginal(true);
    },1800);
    return()=>window.clearTimeout(timer);
  },[nativeRemoteAllowed,isDrime,isActive,canRequestOriginal,remoteAccessDenied,hasVisiblePixels,originalUrl,previewIdentity]);
  // A neighboring preview may decode before it becomes active. Count a
  // successful local view when the user actually sees it, not when preload
  // happens silently. Count at most once per active visit.
  const layerStart=useRef<number|null>(null);
  const originalStart=useRef<number|null>(null);
  useEffect(()=>{layerStart.current=isActive?performance.now():null;},[isActive,originalIdentity]);
  useEffect(()=>{originalStart.current=isActive&&requestOriginalNow?performance.now():null;},[isActive,requestOriginalNow,originalIdentity]);
  useEffect(()=>{
    if(!isActive||(!visibleDisplay&&!visibleHd&&!originalReady&&!(placeholderSrc&&placeholderReady===placeholderSrc))||layerStart.current===null)return;
    recordParity(parityProvider(item),'photo-layer-ready',previewSrc===localUrl&&!!localUrl?'local':'unknown',performance.now()-layerStart.current);layerStart.current=null;
  },[isActive,visibleDisplay,visibleHd,originalReady,previewSrc,localUrl,previewIdentity,placeholderSrc,placeholderReady]);
  useEffect(()=>{
    if(isActive&&originalReady&&originalStart.current!==null){recordParity(parityProvider(item),'original-layer-ready','unknown',performance.now()-originalStart.current);originalStart.current=null;}
  },[isActive,originalReady,originalIdentity]);
  const reportedLocalPreviewRef = useRef(false);
  useEffect(() => {
    if (!isActive) {
      reportedLocalPreviewRef.current = false;
      return;
    }
    if (displayReady && previewSrc?.startsWith('blob:') && previewSrc===localUrl && !reportedLocalPreviewRef.current) {
      reportedLocalPreviewRef.current = true;
      recordCloudActivity('galleryLocalPreviewHit');
    }
  }, [isActive, displayReady, previewSrc]);

  const { schedulePaint, handleTap, onPointerDown, onPointerMove, onPointerUp, onPointerCancel } = usePhotoGestures({
    isActive, itemKey: item.key, onZoomChange, setControlsVisible, surfaceRef, previewRef, displayRef, hdRef, fullImageRef, setIsZoomed, setIsTapAnimating, canRequestOriginal, originalRequestedRef, isDrime, remoteAccessDenied, setLoadOriginal, setDecodedOriginal, setDisplayFailed, setImageError, retainDecodedOriginal,
  });

  return (
    <div
      ref={surfaceRef}
      className={`viewerMediaSurface photoSurface ${isActive && isZoomed ? 'is-zoomed' : ''} ${isActive && isTapAnimating ? 'is-tap-animating' : ''}`}
      onClick={handleTap}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      {((isDrime && prepareLocal) || (!displayReady && !originalReady)) && placeholderSrc && (
        <img
          ref={previewRef}
          className="viewerImage viewerImagePreview"
          src={placeholderSrc}
          alt=""
          aria-hidden="true"
          decoding="async"
          draggable={false}
          onLoad={(event)=>{setPlaceholderReady(event.currentTarget.getAttribute('src'));schedulePaint();}}
          onError={()=>{setPlaceholderReady(null);if(isDrime&&placeholderSrc===sessionUrl)discardSessionPreview();}}
        />
      )}
      {(isActive || (prepareLocal && (previewSrc?.startsWith('blob:') || (canPrepareDrime && !!previewSrc)))) && (isDrime || !originalReady) && (
        <img
          ref={displayRef}
          className={`viewerImage viewerImageDisplay ${visibleDisplay && (isDrime || !originalReady) ? 'is-ready' : ''}`}
          src={previewSrc}
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          fetchPriority={isActive ? 'high' : 'low'}
          draggable={false}
          onLoad={(event) => {
            const node = event.currentTarget;
            // Both providers paint the complete base image on native load.
            // Keep the original's separate decode gate for the HD upgrade.
            if (node.isConnected && node.complete && node.naturalWidth && node.currentSrc===node.src) {
              setDecodedPreview(node.getAttribute('src'));
              setDisplayFailed(false);
              schedulePaint();
            }
          }}
          onError={() => {
            setDecodedPreview(null);
            if(isDrime&&previewSrc&&previewSrc===sessionUrl){
              discardSessionPreview();
            } else if(previewSrc&&(nativeLocalFirst&&previewSrc===nativeThumb||isDrime&&previewSrc===drimeLocalThumb)){
              setLocalThumbnail({identity:previewIdentity,url:null});
            } else if (previewSrc?.startsWith('blob:') && previewSrc===localUrl) {
              // Do not bypass authorization or download an original if a
              // cached display copy is corrupt. Retry normal preview path.
              recordCloudActivity('galleryLocalPreviewFallback');
              setLocalPreview({ identity: previewIdentity, url: null });
            } else {
              if(isDrime&&previewSrc===drimeRemote.url)drimeRemote.discardDecoded?.();
              setDisplayFailed(true);
            }
          }}
        />
      )}
      {nativeRemoteAllowed && isDrime && prepareLocal && (!offlineMode || canRecoverDirect) && item.drimeDisplayPreview && <Suspense fallback={null}><DrimeDisplayLayer item={item} live={authenticatedItem} mode={localMode} isActive={isActive} imageRef={hdRef} onReady={schedulePaint} onVisibilityChange={setVisibleHd}/></Suspense>}
      {((isActive && requestOriginalNow && canRequestOriginal) || retainDecodedOriginal) && (
        <img
          ref={fullImageRef}
          className={`viewerImage viewerImageFull ${originalReady ? 'is-ready' : ''}`}
          src={originalSrc}
          alt={item.name}
          decoding="async"
          loading="eager"
          fetchPriority={isActive?(isDrime?'high':'auto'):'low'}
          draggable={false}
          onLoad={(event) => {
            const node = event.currentTarget;
            const source = node.currentSrc;
            void (async () => {
              // Native Drime URLs are ready at the browser's load event. Do not wait for a second decode.
              try { if ((!isDrime || source.startsWith('blob:')) && node.decode) await node.decode(); } catch { /* onLoad succeeded */ }
              if (node.isConnected && node.currentSrc === source && node.complete && node.naturalWidth) {
                const src=node.getAttribute('src');
                setDecodedOriginal(src);
                if(repairKey&&!repairedUrl&&(!item.drimeThumbnail||displayFailed)&&src===originalUrl&&isActive){
                  const generation=memory.generation;
                  void import('../../services/drime-grid-recovery').then(m=>m.fromViewer(repairKey,node,originalUrl,generation,
                    localMode==='online'&&canReadLocal&&authenticatedItem
                      ? (blob,gen)=>offerGeneratedDrimePreview(authenticatedItem,blob,()=>gen===memory.generation)
                      : undefined)).catch(()=>{});
                }
                if(continuity&&src===originalUrl&&node.naturalWidth*node.naturalHeight<=16_000_000)setRetainedOriginal({proof:continuity,src});
                setImageError(false);
                schedulePaint();
              }
            })();
          }}
          onError={() => { setDecodedOriginal(null); setRetainedOriginal(null); setImageError(true); }}
        />
      )}
      {isDrime && isActive && !visibleDisplay && !visibleHd && !originalReady && !(placeholderSrc&&placeholderReady===placeholderSrc) && !imageError && !remoteAccessDenied && (originalLoading||(drimeRemote.status!=='limited' && drimeOriginal.status!=='limited')) && <span className="viewerImageError" role="status">Cargando fotografía…</span>}
      {isActive && !visibleDisplay && !visibleHd && !originalReady && !originalLoading && (remoteAccessDenied || drimeRemote.status==='limited' || drimeOriginal.status==='limited') && <span className="viewerImageError" role="status">{readCode?('Drime · HTTP '+readCode):'Drime: lectura pendiente.'}{readFailure.catalogUnavailable?<small style={{display:'block',marginTop:6}}>El catálogo no está disponible temporalmente. Se conserva la copia local autorizada si existe.</small>:readCode?<Suspense fallback={null}><CloudExplanation message={readMessage}/></Suspense>:<small style={{display:'block',marginTop:6}}>La solicitud no terminó dentro del tiempo disponible. Vuelve a abrir la foto más tarde.</small>}</span>}
      {isActive && !isDrime && !visibleDisplay && !originalReady && !(placeholderSrc&&placeholderReady===placeholderSrc) && displayFailed && !imageError && <span className="viewerImageError" role="status">No se pudo cargar la vista previa.{offlineMode?' La biblioteca está en recuperación del catálogo; no hay una copia local visible.':' Intenta volver a abrir la fotografía.'}</span>}
      {isActive && imageError && <span className="viewerImageError" role="status">No se pudo cargar el original.{displayReady || visibleHd ? ' La vista previa sigue disponible.' : ' Vuelve a abrir la foto para reintentar.'}{readCode&&<><small style={{display:'block',marginTop:6}}>HTTP {readCode}</small><Suspense fallback={null}><CloudExplanation message={readMessage}/></Suspense></>}</span>}
    </div>
  );
}

