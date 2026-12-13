import { useEffect, useRef, type RefObject, type Dispatch, type SetStateAction, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { recordCloudActivity } from '../../services/cloud-activity';

type PhotoGestureOptions = {
  isActive: boolean;
  itemKey: string;
  onZoomChange: (value: number) => void;
  setControlsVisible: (value: boolean | ((previous: boolean) => boolean)) => void;
  surfaceRef: RefObject<HTMLDivElement | null>;
  previewRef: RefObject<HTMLImageElement | null>;
  displayRef: RefObject<HTMLImageElement | null>;
  hdRef: RefObject<HTMLImageElement | null>;
  fullImageRef: RefObject<HTMLImageElement | null>;
  setIsZoomed: Dispatch<SetStateAction<boolean>>;
  setIsTapAnimating: Dispatch<SetStateAction<boolean>>;
  canRequestOriginal: boolean;
  originalRequestedRef: RefObject<boolean>;
  isDrime: boolean;
  remoteAccessDenied: boolean;
  setLoadOriginal: Dispatch<SetStateAction<boolean>>;
  setDecodedOriginal: Dispatch<SetStateAction<string | null>>;
  retainDecodedOriginal: boolean;
  setDisplayFailed: Dispatch<SetStateAction<boolean>>;
  setImageError: Dispatch<SetStateAction<boolean>>;
};

// Single owner of photo gesture refs, RAF, pointer events and cleanup.
// Keep the original effect order and on-demand original gate.
export function usePhotoGestures({ isActive, itemKey, onZoomChange, setControlsVisible, surfaceRef, previewRef, displayRef, hdRef, fullImageRef, setIsZoomed, setIsTapAnimating, canRequestOriginal, originalRequestedRef, isDrime, remoteAccessDenied, setLoadOriginal, setDecodedOriginal, setDisplayFailed, setImageError, retainDecodedOriginal }: PhotoGestureOptions) {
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
  }, [isActive, itemKey]);

  useEffect(() => {
    if (isActive) {
      schedulePaint();
      return;
    }
    viewRef.current = { scale: 1, x: 0, y: 0 };
    zoomedRef.current = false;
    setIsZoomed(false);
    if(!retainDecodedOriginal){
      setDecodedOriginal(null);
      setLoadOriginal(false);
      originalRequestedRef.current = false;
    }
    // Keep the neighboring cached preview decoded and visible. Clearing
    // displayReady here would hide a photo just as the user starts swiping
    // toward it, recreating the black gap we are eliminating.
    setDisplayFailed(false);
    setImageError(false);
    gestureRef.current = null;
    gestureGeometryRef.current = null;
    mouseRef.current = null;
    suppressClickRef.current = 0;
    cancelTap();
    stopTapAnimation();
    schedulePaint();
  }, [isActive, itemKey, retainDecodedOriginal]);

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

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (!isActive || event.pointerType !== 'mouse' || viewRef.current.scale <= 1.015) return;
        measureGestureGeometry();
        const v = viewRef.current;
        mouseRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
          panX: v.x, panY: v.y, dragged: false };
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Best effort. */ }
      };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        const g = mouseRef.current;
        if (!g || g.id !== event.pointerId) return;
        const dx = event.clientX - g.x, dy = event.clientY - g.y;
        if (Math.hypot(dx, dy) > 6) g.dragged = true;
        if (g.dragged) updateView(viewRef.current.scale, g.panX + dx, g.panY + dy);
      };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
        const g = mouseRef.current;
        if (g?.id !== event.pointerId) return;
        if (g.dragged) suppressClickRef.current = Date.now();
        mouseRef.current = null;
        gestureGeometryRef.current = null;
        try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* Best effort. */ }
      };
  const onPointerCancel = () => { mouseRef.current = null; gestureGeometryRef.current = null; };
  return { schedulePaint, handleTap, onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
