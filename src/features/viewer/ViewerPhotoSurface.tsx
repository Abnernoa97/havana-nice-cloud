import { MouseEvent as ReactMouseEvent, lazy, Suspense, useEffect, useRef, useState } from 'react';
const CloudExplanation=lazy(()=>import('../../components/common/CloudExplanation'));
import { parityProvider, recordParity } from '../../services/gallery-parity-metrics';
import { useDrimeRemoteImage, useDrimeSessionImage } from '../../hooks/useDrimeRemoteImage';
import { DRIME_LOCAL_READ_GRACE_MS, drimeThumbnailProof } from '../../services/drime-thumbnail-memory';
import { useLocalPhotoReadAccess } from '../../hooks/useLocalPhotoReadAccess';
import { recordCloudActivity } from '../../services/cloud-activity';
import type { MediaRecord, LocalThumbnailPermission, PrepareHistoricalDisplay } from '../../services/media-types';
import { originalMediaContentUrl, mediaSourceUrl } from '../../services/original-media-url';

const DrimeDisplayLayer=lazy(()=>import('./DrimeDisplayLayer'));

/** Preview stays visible until the original completes decoding.
 * All pinch and drag frames paint imperatively: React re-renders only when the
 * zoomed/unzoomed state changes, never for every touchmove. */
export default function ViewerPhotoSurface({
  item,
  isActive,
  prepareLocal,
  prepareRemote=false,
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
  prepareRemote?: boolean;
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
  const [displayReady, setDisplayReady] = useState(false);
  const [displayFailed, setDisplayFailed] = useState(false);
  const [loadOriginal, setLoadOriginal] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [localPreview, setLocalPreview] = useState<{ identity: string; url: string | null } | null>(null);
  const [localThumbnail, setLocalThumbnail] = useState<{ identity: string; url: string | null } | null>(null);
  const originalRequestedRef = useRef(false);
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
  const derivativeKey=verifiedDerivative?.key||'';
  const previewIdentity = [
    item.key, item.accountId, item.mimeType,
    item.driveModifiedAt || item.uploadedAt || '1', item.trashedAt || '',
    localMode || 'remote',
    authenticatedItem?.key || '', authenticatedItem?.accountId || '',
    authenticatedItem?.mimeType || '',
    authenticatedItem?.driveModifiedAt || authenticatedItem?.uploadedAt || '1',
    authenticatedItem?.trashedAt || '', derivativeKey,
    ...(isDrime?[item.remoteId,item.remoteHash,item.size,item.sha256Checksum,authenticatedItem?.remoteId,authenticatedItem?.remoteHash,authenticatedItem?.size,authenticatedItem?.sha256Checksum]:[]),
  ].join('|');
  const {url:sessionUrl,discard:discardSessionPreview}=useDrimeSessionImage(verifiedDerivative,isDrime&&prepareLocal&&!offlineMode);
  const { canReadLocal, readLocalPhoto } = useLocalPhotoReadAccess({
    item, localMode, authenticatedItem, identity: previewIdentity, rejectVideo: false,
  });
  // Only the active slide and its immediate neighbor can prepare media.
  // These are reads of the same verified photo Cache Storage, with NO network
  // prefetch. This gives the next slide a decoded photo before the swipe lands.
  const canRecoverDirect=isDrime&&localMode==='offline'&&navigator.onLine!==false&&mediaSourceUrl(item,'preview').includes('?drimeId=');
  useEffect(() => {
    // A live verified Drime JPEG already in memory is the same preview.
    // Do not open two redundant local receipt/bridge reads in this case.
    if (!prepareLocal || !canReadLocal || (isDrime && sessionUrl)) return;
    let cancelled = false;
    let previewObjectUrl: string | null = null;
    let thumbnailObjectUrl: string | null = null;
    let previewExpired=false;
    const deadline=isDrime&&(localMode==='online'||canRecoverDirect)&&!sessionUrl?window.setTimeout(()=>{
      previewExpired=true;
      if(!cancelled)setLocalPreview({identity:previewIdentity,url:null});
    },DRIME_LOCAL_READ_GRACE_MS):undefined;
    // A verified Drime thumbnail and ordinary preview are the same JPEG.
    // Start with the thumbnail receipt; only a miss needs a preview receipt.
    // Offline and Google retain their existing two independent local layers.
    const sameDrimeDerivative=Boolean(isDrime&&localMode==='online'&&verifiedDerivative);
    const previewRead=sameDrimeDerivative
      ? readLocalPhoto('thumbnail').then(result=>result.status!=='hit'&&!cancelled&&!previewExpired?readLocalPhoto('preview'):result)
      : readLocalPhoto('preview');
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
    if (!sameDrimeDerivative) void readLocalPhoto('thumbnail').then(result => {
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
      window.clearTimeout(deadline);
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
      if (thumbnailObjectUrl) URL.revokeObjectURL(thumbnailObjectUrl);
    };
  }, [previewIdentity, canReadLocal, prepareLocal, readLocalPhoto,isDrime,localMode,sessionUrl,canRecoverDirect]);

  // A catalog version, account or authorization change invalidates decoded
  // viewer state as well as the object URL, preventing a previous photo from
  // staying visible after session/catalog transitions.
  useEffect(() => {
    setDisplayReady(false);
    setDisplayFailed(false);
    setDecodedOriginal(null);
    setLoadOriginal(false);
    setImageError(false);
    setLocalPreview(null);
    setLocalThumbnail(null);
    originalRequestedRef.current = false;
  }, [previewIdentity]);

  // Leaving the small preload window releases decoded layers and cached blob
  // URLs; no unbounded preloading when swiping through hundreds of photos.
  useEffect(() => {
    if (prepareLocal) return;
    setLocalPreview(null);
    setLocalThumbnail(null);
    if(!prepareRemote)setDisplayReady(false);
  }, [prepareLocal,prepareRemote]);

  // Never load a remote preview before the local receipt is checked.
  // If the catalog is awaiting authentication, do not start a network
  // preview request merely because a cached startup screen exists.
  const localUrl = canReadLocal && localPreview?.identity === previewIdentity
    ? localPreview.url : undefined;
  const canPrepareDrime=Boolean(isDrime&&(prepareLocal||prepareRemote&&fileSessionConfirmed&&previewBase.includes('?drimeId='))&&navigator.onLine!==false&&!item.trashedAt&&!item.driveTrashed&&(fileSessionConfirmed&&(localMode!=='offline'||previewBase.includes('?drimeId='))||verifiedDerivative&&!offlineMode&&localMode!=='pending'&&localMode!=='offline'));
  const remotePreview=isActive ? displayUrl : canPrepareDrime ? displayUrl : undefined;
  // Drime's ordinary preview and thumbnail carry the same small JPEG. A
  // verified local thumbnail can paint immediately without a second download.
  const drimeLocalThumb=isDrime&&canReadLocal&&localThumbnail?.identity===previewIdentity?localThumbnail.url:undefined;
  // An explicitly opened, directly addressable Drime file needs the HTTP
  // session, not a successful SQL catalog refresh or a local receipt read.
  const canOpenDirect=isDrime&&isActive&&navigator.onLine!==false&&(fileSessionConfirmed||previewBase.includes('?drimeId=')&&localMode!=='pending');
  const candidatePreviewSrc = canOpenDirect || canPrepareDrime ? (sessionUrl || localUrl || drimeLocalThumb || remotePreview) : localMode === 'pending' ? undefined
    : sessionUrl || (!canReadLocal ? remotePreview
      : localUrl || drimeLocalThumb || (localUrl === undefined ? undefined : remotePreview));
  // Only an immediate Drime neighbor with a confirmed session or verified proof may fetch its small derivative.
  // The second neighbor may fetch only with the confirmed direct provider locator.
  // Promotion to active changes queue priority, not request identity or decoded bytes.
  const recoveringCatalog = localMode === 'offline';
  const drimeRemote = useDrimeRemoteImage(candidatePreviewSrc, isDrime && (canOpenDirect || canPrepareDrime || (isActive && localMode !== 'pending' && ((!offlineMode && !recoveringCatalog) || (recoveringCatalog && isActive && navigator.onLine !== false)))) && !!candidatePreviewSrc && !candidatePreviewSrc.startsWith('blob:'), isActive?2:1, previewIdentity, 1024*1024, verifiedDerivative, recoveringCatalog, authenticatedItem, item);
  const originalUrl = originalMediaContentUrl(item,navigator.onLine!==false);
  // Normal authenticated browsing uses the original URL for every photo.
  // Preserve the legacy queue only for special recovery, never for neighbors.
  const queueOriginal = isDrime && (!fileSessionConfirmed || recoveringCatalog) && !originalUrl.includes('?drimeId=') && item.size > 0 && item.size <= 64*1024*1024;
  // Catalog recovery is not loss of Internet. The server still authorizes
  // the original against its current catalog; never send snapshot hints here.
  const canRequestOriginal=canOpenDirect||(localMode!=='pending'&&(isDrime?navigator.onLine!==false:localMode!=='offline'&&!offlineMode));
  const drimeOriginal = useDrimeRemoteImage(originalUrl, queueOriginal && isActive && loadOriginal && canRequestOriginal, 3, previewIdentity, Math.min(64*1024*1024,Math.max(1024*1024,item.size)));
  const originalSrc = queueOriginal ? drimeOriginal.url || undefined : originalUrl;
  // A previous object URL is not a decoded frame of the replacement.
  const originalReady=!!originalSrc&&decodedOriginal===originalSrc;
  const originalLoading=loadOriginal&&canRequestOriginal&&!originalReady&&!imageError&&(queueOriginal?drimeOriginal.status==='idle'||drimeOriginal.status==='loading'||drimeOriginal.status==='ready':true);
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
  const [decodedPreview,setDecodedPreview]=useState<string|null>(null);
  const visibleDisplay=displayReady&&!!previewSrc&&decodedPreview===previewSrc;
  const [placeholderReady,setPlaceholderReady]=useState<string|null>(null);
  // Permission failures and provider outages must not trigger an original download.
  const remoteAccessDenied=drimeRemote.httpStatus===401||drimeRemote.httpStatus===403;
  useEffect(()=>{if(isDrime && isActive && drimeRemote.status==='error'&&!remoteAccessDenied)setDisplayFailed(true);},[isDrime,isActive,drimeRemote.status,remoteAccessDenied]);
  // Display the exact gallery derivative while the visible layer decodes.
  // Never substitute another photo or bypass the current proof.
  const placeholderSrc = !prepareLocal || localMode === 'pending' ? undefined
    : canReadLocal && localThumbnail?.identity === previewIdentity && localThumbnail.url
      ? localThumbnail.url
      : sessionUrl || (!isDrime && isActive && displayFailed ? `/api/media/${encodeURIComponent(item.key)}/thumbnail` : undefined);

  // Drime preview and thumbnail reference the same verified derivative.
  // If that derivative fails, repeating it cannot guarantee a usable photo.
  // Recover only the explicitly opened photo, once, through the existing
  // authenticated original endpoint. No grid/neighbor full-file prefetch.
  useEffect(() => {
    if (!isDrime || !isActive || (!displayFailed&&!recoveringCatalog&&drimeRemote.status!=='limited'&&drimeRemote.status!=='error') || remoteAccessDenied || visibleHd ||
        !canRequestOriginal || navigator.onLine === false ||
        originalRequestedRef.current) return;
    originalRequestedRef.current = true;
    recordCloudActivity('galleryOriginalOnDemand');
    setLoadOriginal(true);
  }, [isDrime, isActive, displayFailed, remoteAccessDenied, visibleHd, canRequestOriginal, recoveringCatalog, previewIdentity, drimeRemote.status]);
  // An explicitly opened photo must not wait for a slow derivative request.
  // Give its small layer a short head start; if no pixels are visible yet,
  // the independent original lane can recover the active photo. Never prefetch
  // full neighbors or issue a second original, and cancel on slide/proof change.
  const hasVisiblePixels=visibleDisplay||visibleHd||originalReady||!!(placeholderSrc&&placeholderReady===placeholderSrc);
  useEffect(()=>{
    if(!isDrime||!isActive||!canRequestOriginal||remoteAccessDenied||hasVisiblePixels||
       originalRequestedRef.current||!originalUrl.includes('?drimeId='))return;
    const timer=window.setTimeout(()=>{
      if(originalRequestedRef.current||navigator.onLine===false)return;
      originalRequestedRef.current=true;
      recordCloudActivity('galleryOriginalOnDemand');
      setLoadOriginal(true);
    },1800);
    return()=>window.clearTimeout(timer);
  },[isDrime,isActive,canRequestOriginal,remoteAccessDenied,hasVisiblePixels,originalUrl,previewIdentity]);
  // A neighboring preview may decode before it becomes active. Count a
  // successful local view when the user actually sees it, not when preload
  // happens silently. Count at most once per active visit.
  const layerStart=useRef<number|null>(null);
  const originalStart=useRef<number|null>(null);
  useEffect(()=>{layerStart.current=isActive?performance.now():null;},[isActive,previewIdentity]);
  useEffect(()=>{originalStart.current=isActive&&loadOriginal?performance.now():null;},[isActive,loadOriginal,previewIdentity]);
  useEffect(()=>{
    if(!isActive||(!visibleDisplay&&!visibleHd&&!originalReady&&!(placeholderSrc&&placeholderReady===placeholderSrc))||layerStart.current===null)return;
    recordParity(parityProvider(item),'photo-layer-ready',previewSrc===localUrl&&!!localUrl?'local':'unknown',performance.now()-layerStart.current);layerStart.current=null;
  },[isActive,visibleDisplay,visibleHd,originalReady,previewSrc,localUrl,previewIdentity,placeholderSrc,placeholderReady]);
  useEffect(()=>{
    if(isActive&&originalReady&&originalStart.current!==null){recordParity(parityProvider(item),'original-layer-ready','unknown',performance.now()-originalStart.current);originalStart.current=null;}
  },[isActive,originalReady,previewIdentity]);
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

  const viewRef = useRef({ scale: 1, x: 0, y: 0 });
  // A native gallery reads its viewport once per gesture, not on every
  // touchmove. Keep these dimensions stable until the fingers are released.
  const gestureGeometryRef = useRef<{
    left: number; top: number; width: number; height: number;
    fitWidth: number; fitHeight: number;
  } | null>(null);
  const zoomedRef = useRef(false);
  const frameRef = useRef<number | null>(null);
  const animationTimerRef = useRef<number | null>(null);
  const gestureRef = useRef<{
    kind: 'pinch' | 'pan';
    distance: number;
    centerX: number;
    centerY: number;
    startScale: number;
    startX: number;
    startY: number;
    touchX: number;
    touchY: number;
  } | null>(null);
  const mouseRef = useRef<{ id: number; x: number; y: number; panX: number; panY: number; dragged: boolean } | null>(null);
  const tapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const suppressClickRef = useRef(0);

  const cancelTap = () => {
    tapRef.current = null;
    if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current);
    tapTimerRef.current = null;
  };

  const stopTapAnimation = () => {
    setIsTapAnimating(false);
    if (animationTimerRef.current !== null) window.clearTimeout(animationTimerRef.current);
    animationTimerRef.current = null;
  };

  const paint = () => {
    frameRef.current = null;
    const { scale, x, y } = viewRef.current;
    const value = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + scale + ')';
    if (previewRef.current) previewRef.current.style.transform = value;
    if (displayRef.current) displayRef.current.style.transform = value;
    if(hdRef.current)hdRef.current.style.transform=value;
    if (fullImageRef.current) fullImageRef.current.style.transform = value;
  };

  const schedulePaint = () => {
    if (frameRef.current === null) frameRef.current = window.requestAnimationFrame(paint);
  };

  const measureGestureGeometry = () => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    const width = rect?.width || window.innerWidth;
    const height = rect?.height || window.innerHeight;
    const image = fullImageRef.current?.naturalWidth ? fullImageRef.current
      : hdRef.current?.naturalWidth ? hdRef.current : displayRef.current?.naturalWidth ? displayRef.current : previewRef.current;
    const intrinsicWidth = image?.naturalWidth || width;
    const intrinsicHeight = image?.naturalHeight || height;
    const fit = Math.min(width / intrinsicWidth, height / intrinsicHeight);
    const geometry = {
      left: rect?.left ?? 0, top: rect?.top ?? 0, width, height,
      fitWidth: intrinsicWidth * fit, fitHeight: intrinsicHeight * fit,
    };
    gestureGeometryRef.current = geometry;
    return geometry;
  };

  const limits = (scale: number) => {
    const { width, height, fitWidth, fitHeight } =
      gestureGeometryRef.current ?? measureGestureGeometry();
    return {
      x: Math.max(0, (fitWidth * scale - width) / 2),
      y: Math.max(0, (fitHeight * scale - height) / 2),
    };
  };

  const bound = (scale: number, x: number, y: number) => {
    const max = limits(scale);
    return { scale, x: Math.max(-max.x, Math.min(max.x, x)), y: Math.max(-max.y, Math.min(max.y, y)) };
  };

  const markZoomed = (scale: number) => {
    // Hysteresis avoids repeatedly locking/unlocking the carousel when
    // two fingers tremble around 1x during the end of a pinch.
    const zoomed = zoomedRef.current ? scale > 1.005 : scale > 1.025;
    if (zoomed === zoomedRef.current) return;
    zoomedRef.current = zoomed;
    setIsZoomed(zoomed);
    onZoomChange(zoomed ? scale : 1);
  };

  const updateView = (scale: number, x: number, y: number) => {
    viewRef.current = bound(scale, x, y);
    markZoomed(scale);
    // Fetch the original only if the user intentionally zooms beyond the
    // display-size preview. Never fetch originals just by opening/swiping.
    if (isActive && canRequestOriginal && scale >= 2.25 && !originalRequestedRef.current && (!isDrime || !remoteAccessDenied)) {
      originalRequestedRef.current = true;
      recordCloudActivity('galleryOriginalOnDemand');
      setLoadOriginal(true);
    }
    schedulePaint();
  };

  const animateTapZoom = (scale: number, x: number, y: number) => {
    stopTapAnimation();
    setIsTapAnimating(true);
    updateView(scale, x, y);
    // Slightly longer than the CSS ease so the class is not removed mid-frame.
    animationTimerRef.current = window.setTimeout(stopTapAnimation, 225);
    gestureGeometryRef.current = null;
  };

  const relativeCenter = (clientX: number, clientY: number) => {
    const g = gestureGeometryRef.current ?? measureGestureGeometry();
    return { x: clientX - g.left - g.width / 2,
      y: clientY - g.top - g.height / 2 };
  };

  // Keep the exact photo pixel below the user's fingers while the pinch center moves.
  const startPinch = (touches: TouchList) => {
    measureGestureGeometry();
    const a = touches.item(0), b = touches.item(1);
    if (!a || !b) return;
    const center = relativeCenter((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    gestureRef.current = {
      kind: 'pinch',
      distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
      centerX: center.x, centerY: center.y,
      startScale: viewRef.current.scale, startX: viewRef.current.x, startY: viewRef.current.y,
      touchX: 0, touchY: 0,
    };
    stopTapAnimation();
    cancelTap();
    suppressClickRef.current = Date.now();
  };

  const startPan = (clientX: number, clientY: number) => {
    // A new finger gesture must immediately override any visual easing.
    stopTapAnimation();
    measureGestureGeometry();
    gestureRef.current = {
      kind: 'pan', distance: 0, centerX: 0, centerY: 0,
      startScale: viewRef.current.scale,
      startX: viewRef.current.x, startY: viewRef.current.y,
      touchX: clientX, touchY: clientY,
    };
  };

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface || !isActive) return;
    const onStart = (event: TouchEvent) => {
      if (event.touches.length >= 2) {
        event.preventDefault();
        startPinch(event.touches);
      } else if (event.touches.length === 1 && viewRef.current.scale > 1.015) {
        const t = event.touches.item(0);
        if (t) startPan(t.clientX, t.clientY);
      }
    };
    const onMove = (event: TouchEvent) => {
      if (event.touches.length >= 2) {
        event.preventDefault();
        if (gestureRef.current?.kind !== 'pinch') startPinch(event.touches);
        const g = gestureRef.current;
        const a = event.touches.item(0), b = event.touches.item(1);
        if (!g || !a || !b) return;
        const center = relativeCenter((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
        const scale = Math.max(1, Math.min(5, g.startScale *
          Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / g.distance));
        const ratio = scale / g.startScale;
        updateView(scale,
          center.x - (g.centerX - g.startX) * ratio,
          center.y - (g.centerY - g.startY) * ratio);
      } else if (event.touches.length === 1 && viewRef.current.scale > 1.015) {
        event.preventDefault();
        const t = event.touches.item(0);
        if (!t) return;
        if (gestureRef.current?.kind !== 'pan') startPan(t.clientX, t.clientY);
        const g = gestureRef.current;
        if (g) updateView(viewRef.current.scale,
          g.startX + t.clientX - g.touchX, g.startY + t.clientY - g.touchY);
        suppressClickRef.current = Date.now();
      }
    };
    const onEnd = (event: TouchEvent) => {
      const wasPinching = gestureRef.current?.kind === 'pinch';
      if (event.touches.length >= 2) {
        startPinch(event.touches);
        return;
      }
      if (event.touches.length === 1 && viewRef.current.scale > 1.015) {
        const t = event.touches.item(0);
        if (t) startPan(t.clientX, t.clientY);
      } else {
        gestureRef.current = null;
        gestureGeometryRef.current = null;
        const view = viewRef.current;
        if (view.scale > 1.005 && view.scale <= 1.045) {
          // Smooth only the tiny final settle after pinch; full pinch/drag
          // still follows the fingers without transitions.
          animateTapZoom(1, 0, 0);
        } else if (view.scale <= 1.045) {
          updateView(1, 0, 0);
        } else {
          updateView(view.scale, view.x, view.y);
        }
      }
      // A pinch-generated click must not count as one of the double taps.
      // Ordinary taps after a pinch must still be allowed.
      if (wasPinching) suppressClickRef.current = Date.now();
    };
    surface.addEventListener('touchstart', onStart, { passive: false });
    surface.addEventListener('touchmove', onMove, { passive: false });
    surface.addEventListener('touchend', onEnd);
    surface.addEventListener('touchcancel', onEnd);
    return () => {
      surface.removeEventListener('touchstart', onStart);
      surface.removeEventListener('touchmove', onMove);
      surface.removeEventListener('touchend', onEnd);
      surface.removeEventListener('touchcancel', onEnd);
    };
  }, [isActive, onZoomChange]);

  // Rotation, browser viewport changes and split-screen resizing can alter
  // the visible bounds. Re-clamp only after the current gesture has ended.
  useEffect(() => {
    if (!isActive) return;
    const remeasure = () => {
      if (gestureRef.current || mouseRef.current) return;
      gestureGeometryRef.current = null;
      const view = viewRef.current;
      updateView(view.scale, view.x, view.y);
    };
    window.addEventListener('resize', remeasure, { passive: true });
    return () => window.removeEventListener('resize', remeasure);
  }, [isActive, item.key]);

  useEffect(() => {
    if (isActive) {
      schedulePaint();
      return;
    }
    viewRef.current = { scale: 1, x: 0, y: 0 };
    zoomedRef.current = false;
    setIsZoomed(false);
    setDecodedOriginal(null);
    // Keep the neighboring cached preview decoded and visible. Clearing
    // displayReady here would hide a photo just as the user starts swiping
    // toward it, recreating the black gap we are eliminating.
    setDisplayFailed(false);
    setLoadOriginal(false);
    originalRequestedRef.current = false;
    setImageError(false);
    gestureRef.current = null;
    gestureGeometryRef.current = null;
    mouseRef.current = null;
    suppressClickRef.current = 0;
    cancelTap();
    stopTapAnimation();
    schedulePaint();
  }, [isActive, item.key]);

  // No timer-triggered originals. Only verified Drime derivatives for ±1
  // may use the shared bounded queue; Google and offline behavior unchanged.

  useEffect(() => () => {
    cancelTap();
    stopTapAnimation();
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
  }, []);

  const handleTap = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!isActive || Date.now() - suppressClickRef.current < 380) return;
    const now = Date.now();
    const previous = tapRef.current;
    if (previous && now - previous.time < 320 && Math.hypot(
      event.clientX - previous.x, event.clientY - previous.y) < 55) {
      cancelTap();
      const current = viewRef.current;
      if (current.scale > 1.015) {
        animateTapZoom(1, 0, 0);
      } else {
        const center = relativeCenter(event.clientX, event.clientY);
        const scale = 2.5;
        animateTapZoom(scale, center.x * (1 - scale), center.y * (1 - scale));
      }
      setControlsVisible(true);
      return;
    }
    cancelTap();
    tapRef.current = { time: now, x: event.clientX, y: event.clientY };
    tapTimerRef.current = window.setTimeout(() => {
      setControlsVisible((old) => !old);
      tapRef.current = null;
      tapTimerRef.current = null;
    }, 330);
  };

  return (
    <div
      ref={surfaceRef}
      className={`viewerMediaSurface photoSurface ${isActive && isZoomed ? 'is-zoomed' : ''} ${isActive && isTapAnimating ? 'is-tap-animating' : ''}`}
      onClick={handleTap}
      onPointerDown={(event) => {
        if (!isActive || event.pointerType !== 'mouse' || viewRef.current.scale <= 1.015) return;
        measureGestureGeometry();
        const v = viewRef.current;
        mouseRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
          panX: v.x, panY: v.y, dragged: false };
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Best effort. */ }
      }}
      onPointerMove={(event) => {
        const g = mouseRef.current;
        if (!g || g.id !== event.pointerId) return;
        const dx = event.clientX - g.x, dy = event.clientY - g.y;
        if (Math.hypot(dx, dy) > 6) g.dragged = true;
        if (g.dragged) updateView(viewRef.current.scale, g.panX + dx, g.panY + dy);
      }}
      onPointerUp={(event) => {
        const g = mouseRef.current;
        if (g?.id !== event.pointerId) return;
        if (g.dragged) suppressClickRef.current = Date.now();
        mouseRef.current = null;
        gestureGeometryRef.current = null;
        try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* Best effort. */ }
      }}
      onPointerCancel={() => { mouseRef.current = null; gestureGeometryRef.current = null; }}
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
      {(isActive || (prepareLocal && previewSrc?.startsWith('blob:')) || (canPrepareDrime && !!previewSrc)) && (isDrime || !originalReady) && (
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
            const source = node.currentSrc;
            void (async () => {
              // Native Drime URLs are ready at the browser's load event. Do not wait for a second decode.
              try { if ((!isDrime || source.startsWith('blob:')) && node.decode) await node.decode(); } catch { /* onLoad succeeded */ }
              if (node.isConnected && node.currentSrc === source && node.complete && node.naturalWidth) {
                setDecodedPreview(node.getAttribute('src'));
                setDisplayReady(true);
                setDisplayFailed(false);
                // A local view is recorded only when this slide is active.
                schedulePaint();
              }
            })();
          }}
          onError={() => {
            setDecodedPreview(null);
            if(isDrime&&previewSrc&&previewSrc===sessionUrl){
              setDisplayReady(false);
              discardSessionPreview();
            } else if(isDrime&&previewSrc&&previewSrc===drimeLocalThumb){
              setDisplayReady(false);
              setLocalThumbnail({identity:previewIdentity,url:null});
            } else if (previewSrc?.startsWith('blob:') && previewSrc===localUrl) {
              // Do not bypass authorization or download an original if a
              // cached display copy is corrupt. Retry normal preview path.
              recordCloudActivity('galleryLocalPreviewFallback');
              setLocalPreview({ identity: previewIdentity, url: null });
            } else {
              if(isDrime&&previewSrc===drimeRemote.url)drimeRemote.discardDecoded?.();
              setDisplayReady(false);
              setDisplayFailed(true);
            }
          }}
        />
      )}
      {isDrime && prepareLocal && (!offlineMode || canRecoverDirect) && item.drimeDisplayPreview && <Suspense fallback={null}><DrimeDisplayLayer item={item} live={authenticatedItem} mode={localMode} isActive={isActive} imageRef={hdRef} onReady={schedulePaint} onVisibilityChange={setVisibleHd}/></Suspense>}
      {isActive && loadOriginal && canRequestOriginal && (
        <img
          ref={fullImageRef}
          className={`viewerImage viewerImageFull ${originalReady ? 'is-ready' : ''}`}
          src={originalSrc}
          alt={item.name}
          decoding="async"
          loading="eager"
          draggable={false}
          onLoad={(event) => {
            const node = event.currentTarget;
            const source = node.currentSrc;
            void (async () => {
              // Native Drime URLs are ready at the browser's load event. Do not wait for a second decode.
              try { if ((!isDrime || source.startsWith('blob:')) && node.decode) await node.decode(); } catch { /* onLoad succeeded */ }
              if (node.isConnected && node.currentSrc === source && node.complete && node.naturalWidth) {
                setDecodedOriginal(node.getAttribute('src'));
                setImageError(false);
                schedulePaint();
              }
            })();
          }}
          onError={() => { setDecodedOriginal(null); setImageError(true); }}
        />
      )}
      {isDrime && isActive && !visibleDisplay && !visibleHd && !originalReady && !(placeholderSrc&&placeholderReady===placeholderSrc) && !imageError && !remoteAccessDenied && (originalLoading||(drimeRemote.status!=='limited' && drimeOriginal.status!=='limited')) && <span className="viewerImageError" role="status">Cargando fotografía…</span>}
      {isActive && !visibleDisplay && !visibleHd && !originalReady && !originalLoading && (remoteAccessDenied || drimeRemote.status==='limited' || drimeOriginal.status==='limited') && <span className="viewerImageError" role="status">{readCode?('Drime · HTTP '+readCode):'Drime: lectura pendiente.'}{readFailure.catalogUnavailable?<small style={{display:'block',marginTop:6}}>El catálogo no está disponible temporalmente. Se conserva la copia local autorizada si existe.</small>:readCode?<Suspense fallback={null}><CloudExplanation message={readMessage}/></Suspense>:<small style={{display:'block',marginTop:6}}>La solicitud no terminó dentro del tiempo disponible. Vuelve a abrir la foto más tarde.</small>}</span>}
      {isActive && !isDrime && !visibleDisplay && !originalReady && !(placeholderSrc&&placeholderReady===placeholderSrc) && displayFailed && !imageError && <span className="viewerImageError" role="status">No se pudo cargar la vista previa.{offlineMode?' La biblioteca está en recuperación del catálogo; no hay una copia local visible.':' Intenta volver a abrir la fotografía.'}</span>}
      {isActive && imageError && <span className="viewerImageError" role="status">No se pudo cargar el original.{displayReady || visibleHd ? ' La vista previa sigue disponible.' : ' Vuelve a abrir la foto para reintentar.'}{readCode&&<><small style={{display:'block',marginTop:6}}>HTTP {readCode}</small><Suspense fallback={null}><CloudExplanation message={readMessage}/></Suspense></>}</span>}
    </div>
  );
}

