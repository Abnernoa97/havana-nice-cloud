(() => {
  'use strict';
  // This is injected into the verified TOP document, never an iframe.
  if (window.top !== window) return;
  const pilotSecret = "__HN_NATIVE_PHOTO_NONCE__";

  // Bundled ONLY in the independent Android nativePilot APK. The remote PWA,
  // Cloudflare Worker and React viewer source are unchanged.
  if (window.__hnNativePhotoPilotHookInstalled) return;
  const native = window.HavanaNativePhotos;
  if (!native || typeof native.isAvailable !== 'function' ||
      native.isAvailable() !== true) return;
  window.__hnNativePhotoPilotHookInstalled = true;

  let currentUrl = '';
  let currentGeometry = '';
  let currentSurface = null;
  let currentMode = 'none';
  // A repeated URL is NOT the same viewer instance. Every withdraw advances
  // this counter; delayed Android events from an earlier opening fail closed.
  let currentFrameEpoch = 0;
  let pilotAddedZoomClass = false;
  let pilotZoomCarousel = null;
  let scheduled = false;
  let destroyed = false;
  let scrolling = false;
  let scrollSettleTimer = null;
  let labNonce = '';
  // A per-Activity secret is sent only to this top-level injected adapter.
  window.__hnNativePilotReceive = value => {
    if (typeof value !== 'string' || !/^[a-f0-9-]{36}$/.test(value)) return;
    labNonce = value;
    withdraw();
    schedule();
  };
  console.info('HN_NATIVE_PILOT_HELLO');

  function pilotSignal(operation, payload) {
    if (!labNonce) return;
    console.info('HN_NATIVE_PILOT::' + labNonce + '::' + operation +
      (payload ? '::' + JSON.stringify(payload) : ''));
  }

  function restoreSurface() {
    if (currentSurface) currentSurface.style.removeProperty('visibility');
    currentSurface = null;
  }

  function clearPilotZoom() {
    // React may already have detached its viewer before our popstate handler
    // executes. Retain only the carousel whose class WE added; never search
    // a potentially different/new viewer or strip a React-owned zoom state.
    if (pilotAddedZoomClass && pilotZoomCarousel) {
      pilotZoomCarousel.classList.remove('photoZoomed');
    }
    pilotAddedZoomClass = false;
    pilotZoomCarousel = null;
  }

  function withdraw() {
    currentFrameEpoch++;
    clearPilotZoom();
    if (currentUrl) {
      currentUrl = '';
      currentGeometry = '';
      currentMode = 'none';
      restoreSurface();
      pilotSignal('HIDE');
      native.hidePreview(pilotSecret);
    } else {
      currentMode = 'none';
      restoreSurface();
    }
  }

  function selectedPhoto() {
    const viewer = document.querySelector('.mediaViewerScreen');
    if (!viewer) return null;
    // Details, delete confirmation and any other dialog must be entirely
    // owned by the original WebView, not covered by Android Canvas.
    for (const dialog of document.querySelectorAll('[aria-modal="true"]')) {
      if (dialog === viewer) continue;
      const styles = getComputedStyle(dialog);
      const bounds = dialog.getBoundingClientRect();
      if (styles.display !== 'none' && styles.visibility !== 'hidden' &&
          bounds.width > 0 && bounds.height > 0) return null;
    }
    const carousel = viewer.querySelector('.mediaCarousel');
    if (!carousel || !carousel.clientWidth) return null;
    const center = carousel.getBoundingClientRect().left + carousel.clientWidth / 2;
    const slides = carousel.querySelectorAll('.mediaViewerSlide');
    let best = null;
    let distance = Infinity;
    for (const slide of slides) {
      const bounds = slide.getBoundingClientRect();
      const difference = Math.abs(bounds.left + bounds.width / 2 - center);
      if (difference < distance) {
        best = slide;
        distance = difference;
      }
    }
    if (!best || distance > carousel.clientWidth / 2) return null;
    const surface = best.querySelector('.photoSurface');
    // React owns any zoom/tap animation it already started. Never cover an
    // enlarged or animating WebView photo with a fresh unzoomed Canvas frame.
    // When React returns to the stable preview, its class mutation retriggers
    // the observer and the pilot may safely offer the native surface again.
    if (surface && (surface.classList.contains('is-zoomed') ||
                    surface.classList.contains('is-tap-animating'))) return null;
    const preview = surface && surface.querySelector('img.viewerImageDisplay.is-ready');
    return preview && preview.complete && preview.naturalWidth
      ? { surface, preview, slides: Array.from(slides),
          index: Array.from(slides).indexOf(best) } : null;
  }

  function refresh() {
    scheduled = false;
    if (destroyed) return;
    // Never mount an Android bitmap while a WebView carousel is moving.
    if (scrolling) { withdraw(); return; }
    const match = selectedPhoto();
    if (!match) {
      withdraw();
      return;
    }
    const url = match.preview.currentSrc || match.preview.src;
    let parsed;
    try { parsed = new URL(url, location.href); } catch { withdraw(); return; }
    // Local-first blob: URLs already belong to the unchanged viewer.
    // The pilot NEVER moves, downloads or reads them a second time.
    if (parsed.protocol !== 'https:' || parsed.origin !== location.origin ||
        !/^\/api\/media\/[^/]+\/preview$/.test(parsed.pathname) ||
        !parsed.searchParams.get('v')) {
      withdraw();
      return;
    }
    const viewer = document.querySelector('.mediaViewerScreen');
    const carousel = viewer && viewer.querySelector('.mediaCarousel');
    const toolbar = viewer && viewer.querySelector('.viewerTopBar');
    const actions = viewer && viewer.querySelector('.viewerBottomBar');
    if (!carousel || !carousel.clientWidth || !toolbar || !actions) {
      withdraw();
      return;
    }
    const viewportHeight = viewer.getBoundingClientRect().height;
    const top = toolbar.getBoundingClientRect().bottom - viewer.getBoundingClientRect().top;
    const bottom = viewer.getBoundingClientRect().bottom - actions.getBoundingClientRect().top;
    // Bail out completely rather than cover a button with a guessed inset.
    if (![viewportHeight, top, bottom].every(Number.isFinite) ||
        viewportHeight < 200 || top < 0 || bottom < 0 ||
        top > viewportHeight * 0.35 || bottom > viewportHeight * 0.35) {
      withdraw();
      return;
    }
    const geometry = [viewportHeight, top, bottom].map(n => Math.round(n * 10) / 10);
    // Neighbors do NOT need to be decoded by the WebView before the
    // selected image can enter Canvas. They do need to exist in React's
    // actual slide DOM with a verified versioned preview URL. A missing
    // URL/virtualized slide remains a WebView-only case (no invented edge).
    const adjacent = index => {
      if (index < 0 || index >= match.slides.length) return undefined;
      const neighbor = match.slides[index].querySelector(
        '.photoSurface img.viewerImageDisplay');
      if (!neighbor) return undefined;
      const raw = neighbor.currentSrc || neighbor.src;
      try {
        const parsed = new URL(raw, location.href);
        const parts = parsed.pathname.split('/');
        return parsed.protocol === 'https:' && parsed.origin === location.origin &&
          parts.length === 5 && parts[1] === 'api' && parts[2] === 'media' &&
          Boolean(parts[3]) && parts[4] === 'preview' &&
          parsed.searchParams.get('v') ? parsed.href : undefined;
      } catch { return undefined; }
    };
    const globalIndex = Math.round(carousel.scrollLeft / carousel.clientWidth);
    const globalLast = Math.max(0,
      Math.round(carousel.scrollWidth / carousel.clientWidth) - 1);
    const previous = labNonce
      ? (globalIndex > 0 ? adjacent(match.index - 1) : null) : null;
    const next = labNonce
      ? (globalIndex < globalLast ? adjacent(match.index + 1) : null) : null;
    const pilotReady = Boolean(labNonce && previous !== undefined && next !== undefined);
    const geometryKey = geometry.join(':') + (pilotReady ?
      ':pilot:' + previous + ':' + next : ':legacy');
    if (url === currentUrl && currentSurface === match.surface &&
        currentGeometry === geometryKey) return;
    withdraw();
    currentUrl = url;
    currentGeometry = geometryKey;
    currentSurface = match.surface;
    currentMode = pilotReady ? 'pilot' : 'legacy';
    if (pilotReady) {
      native.hidePreview(pilotSecret);
      pilotSignal('WINDOW', {
        selected: url, previous, next,
        height: geometry[0], top: geometry[1], bottom: geometry[2],
        viewerVisible: true, modalVisible: false,
        frameEpoch: currentFrameEpoch
      });
    } else {
      native.showPreview(url, ...geometry, pilotSecret);
    }
  }

  function schedule() {
    if (scheduled || destroyed) return;
    scheduled = true;
    requestAnimationFrame(refresh);
  }

  window.addEventListener('hn-native-photo-ready', event => {
    const detail = event.detail || {};
    // The pilot has a separate Canvas, and its bitmap callback can arrive
    // AFTER the viewer changes slides. Never hide the current WebView photo
    // when the callback refers to a stale image or a previous mode.
    if (detail.pilot === true) {
      if (currentMode !== 'pilot' ||
          detail.selected !== currentUrl ||
          detail.frameEpoch !== currentFrameEpoch) return;
      if (detail.active === true && currentSurface) {
        currentSurface.style.visibility = 'hidden';
      } else {
        clearPilotZoom();
        restoreSurface();
      }
      return;
    }
    // The original native overlay still uses the same event name. Its
    // acknowledgements are relevant ONLY while the legacy path owns pixels.
    if (currentMode !== 'legacy') return;
    if (detail.active === true && currentSurface) {
      currentSurface.style.visibility = 'hidden';
    } else {
      restoreSurface();
    }
  });

  function ownsCurrentGesture(detail) {
    // Reject delayed native actions if the React viewer has advanced, closed,
    // opened Details/Delete confirmation, or switched native overlays.
    if (detail.pilot === true) {
      if (currentMode !== 'pilot' ||
          detail.selected !== currentUrl ||
          detail.frameEpoch !== currentFrameEpoch) return false;
    } else if (currentMode !== 'legacy') return false;
    const match = selectedPhoto(); // also fails closed for ANY visible modal
    return Boolean(match &&
      (match.preview.currentSrc || match.preview.src) === currentUrl);
  }

  window.addEventListener('hn-native-photo-swipe', event => {
    const detail = event.detail || {};
    const direction = detail.direction;
    if ((direction !== 1 && direction !== -1) ||
        !ownsCurrentGesture(detail)) return;
    const carousel = document.querySelector('.mediaViewerScreen .mediaCarousel');
    if (!carousel || !carousel.clientWidth) return;
    withdraw(); // no stale Android image during swipe transition
    const index = Math.round(carousel.scrollLeft / carousel.clientWidth);
    const last = Math.max(0, Math.round(carousel.scrollWidth / carousel.clientWidth) - 1);
    const next = Math.max(0, Math.min(last, index + direction));
    carousel.scrollTo({left: next * carousel.clientWidth, behavior: 'auto'});
    setTimeout(schedule, 140);
  });

  window.addEventListener('hn-native-photo-tap', event => {
    if (!ownsCurrentGesture(event.detail || {})) return;
    const surface = currentSurface;
    if (surface) surface.click(); // original PWA controls/tap logic
  });

  window.addEventListener('hn-native-photo-zoom', event => {
    const detail = event.detail || {};
    if (!ownsCurrentGesture(detail)) return;
    const carousel = document.querySelector('.mediaViewerScreen .mediaCarousel');
    if (!carousel) return;
    if (detail.pilot === true) {
      // Never remove a photoZoomed class owned by React's own state.
      if (detail.zoomed) {
        if (!carousel.classList.contains('photoZoomed')) {
          carousel.classList.add('photoZoomed');
          pilotAddedZoomClass = true;
          pilotZoomCarousel = carousel;
        }
      } else clearPilotZoom();
    } else {
      carousel.classList.toggle('photoZoomed', Boolean(detail.zoomed));
    }
  });

  // A document-wide observer of EVERY class mutation creates needless work
  // while the user browses albums, searches, uploads or runs AI. Observe
  // structural changes globally, but photo class/src changes ONLY while the
  // fullscreen viewer exists. No polling and no extra media requests.
  let viewerWatcher = null;
  let watchedViewer = null;
  let watchedCarousel = null;
  function onCarouselScroll() {
    if (currentUrl) withdraw(); // never leave a stale native photo on a new slide
    scrolling = true;
    if (scrollSettleTimer !== null) clearTimeout(scrollSettleTimer);
    scrollSettleTimer = setTimeout(() => {
      scrollSettleTimer = null;
      scrolling = false;
      schedule(); // only decode the settled slide, never every scroll frame
    }, 140);
  }
  function bindViewer() {
    const viewer = document.querySelector('.mediaViewerScreen');
    if (viewer === watchedViewer) {
      // Modals are mounted as SIBLINGS of the viewer, so its observer does
      // not see them. Recheck once after structural changes to hide the
      // native surface for Details/Delete dialogs and restore it on close.
      if (viewer) schedule();
      return;
    }
    if (viewerWatcher) viewerWatcher.disconnect();
    if (watchedCarousel) watchedCarousel.removeEventListener('scroll', onCarouselScroll);
    if (scrollSettleTimer !== null) clearTimeout(scrollSettleTimer);
    scrollSettleTimer = null;
    scrolling = false;
    watchedViewer = viewer;
    watchedCarousel = viewer && viewer.querySelector('.mediaCarousel');
    viewerWatcher = null;
    if (watchedViewer) {
      viewerWatcher = new MutationObserver(schedule);
      viewerWatcher.observe(watchedViewer, {
        subtree: true, childList: true,
        attributes: true, attributeFilter: ['class', 'src'],
      });
      if (watchedCarousel) {
        watchedCarousel.addEventListener('scroll', onCarouselScroll, {passive:true});
      }
    } else withdraw();
    schedule();
  }
  const structureWatcher = new MutationObserver(bindViewer);
  structureWatcher.observe(document.body, {subtree:true, childList:true});
  bindViewer();
  document.addEventListener('visibilitychange', () => {
    // Android's Activity.onPause evicts private decoded bitmaps. On resume,
    // the visible URL and geometry can be byte-identical, but native pixels
    // no longer exist. Clear the local handshake before re-admitting ONLY
    // cached/session-authorized previews; never keep stale hidden WebView UI.
    withdraw();
    if (!document.hidden) schedule();
  });
  window.addEventListener('hn-native-pilot-resume', () => {
    // Some Android pauses do not cause document.hidden or visibilitychange.
    // Activity lifecycle is authoritative: require a new preview lease.
    if (destroyed || document.hidden) return;
    withdraw();
    schedule();
  });
  // The existing Logout button remains owned by React. Before its network
  // request completes, revoke ONLY Android pilot previews and their private
  // cache. Do not intercept fetch, modify logout logic or clear offline sync.
  function onLogoutTap(event) {
    const target = event.target;
    if (!(target instanceof Element) ||
        !target.closest('.galaxySettingsRow.logout')) return;
    pilotSignal('LOGOUT');
    withdraw();
    native.beginLogout(pilotSecret);
  }
  document.addEventListener('click', onLogoutTap, true);

  window.addEventListener('popstate', () => {
    // Android Back and React's Volver button can close the viewer before the
    // next animation frame. Release private pixels immediately, not after RAF.
    withdraw();
    schedule();
  });
  window.addEventListener('resize', () => {
    // Rotations, split-screen and changing window insets invalidate the
    // Canvas' old pixel geometry and any in-flight swipe animation. Release
    // private pixels immediately; re-measure the existing React chrome on
    // the next frame. The original WebView photo remains available.
    withdraw();
    schedule();
  }, {passive:true});
  window.addEventListener('pagehide', () => {
    destroyed = true;
    structureWatcher.disconnect();
    document.removeEventListener('click', onLogoutTap, true);
    if (scrollSettleTimer !== null) clearTimeout(scrollSettleTimer);
    if (viewerWatcher) viewerWatcher.disconnect();
    if (watchedCarousel) watchedCarousel.removeEventListener('scroll', onCarouselScroll);
    withdraw();
    delete window.__hnNativePilotReceive;
  });
  schedule();
})();
