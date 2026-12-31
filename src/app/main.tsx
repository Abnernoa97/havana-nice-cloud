import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/base/global.css';
import '../styles/public/pages.css';
import '../styles/gallery/library-browser.css';
import '../styles/gallery/unified-library.css';
import '../styles/base/editorial-palette.css';
import '../styles/profile/screen.css';
import '../styles/media/details.css';
import '../styles/media/media-thumbnails.css';
import '../styles/media/swipe-viewer.css';
import '../styles/gallery/core.css';
import '../styles/gallery/proportions.css';
import '../styles/gallery/multi-select.css';
import '../styles/gallery/folder-action-sheet.css';
import '../styles/media/video-diagnostics.css';
import '../styles/gallery/media-delete.css';
import '../styles/profile/galaxy-profile.css';
import '../styles/profile/provider-breakdown.css';
import '../styles/trash/core.css';
import '../styles/trash/gallery-engine.css';
import '../styles/profile/account-access.css';
import '../styles/gallery/interactions.css';
import '../styles/media/gallery-viewer.css';
import '../styles/gallery/folder-actions.css';
import '../styles/gallery/drag-drop.css';
import '../styles/gallery/list.css';
import '../styles/gallery/album-separators.css';
import '../styles/gallery/folder-selection.css';
import '../styles/trash/storage-clarity.css';
import '../styles/duplicates/core.css';
import '../styles/duplicates/mobile-layout.css';
import '../styles/ai/center.css';
import '../styles/ai/quality-and-controls.css';
import '../styles/ai/module-accordion.css';
import '../styles/ai/review-detail.css';
import '../styles/ai/module-subscreens.css';
import '../styles/ai/review-large-media.css';
import '../styles/drive/setup.css';
import '../styles/offline/profile.css';
import '../styles/gallery/one-ui.css';
import '../styles/books/tab.css';
import '../styles/media/one-ui-viewer-feedback.css';
import '../styles/ai/review.css';
import App from './App';

/**
 * A new verified service-worker shell may take control of an old open tab.
 * Never force a reload during photo sync, OPFS compression or Drive uploads:
 * offer a user-initiated refresh that preserves all private offline storage.
 */
const bundledAndroidShell = document.documentElement.dataset.hnAndroidShell === '1';

function AppShellUpdateNotice() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (bundledAndroidShell || !('serviceWorker' in navigator)) return;
    let previous = navigator.serviceWorker.controller;
    const onChange = () => {
      const current = navigator.serviceWorker.controller;
      if (previous && current && previous !== current) setAvailable(true);
      previous = current;
    };
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onChange);
  }, []);
  if (!available) return null;
  return (
    <div role="status" style={{
      position: 'fixed', zIndex: 10000, left: 12, right: 12,
      bottom: 'calc(14px + env(safe-area-inset-bottom))',
      maxWidth: 640, margin: '0 auto', padding: 12, borderRadius: 12,
      background: '#173b53', color: '#fff', fontSize: 13,
      display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between',
      boxShadow: '0 6px 24px rgba(0,0,0,.25)',
    }}>
      <span>Nueva versión de HAVANA CLOUD disponible.</span>
      <button type="button" onClick={() => window.location.reload()} style={{
        border: 0, borderRadius: 8, padding: '9px 12px',
        background: '#fff', color: '#173b53', fontWeight: 700, cursor: 'pointer',
      }}>ACTUALIZAR</button>
      <button type="button" onClick={() => setAvailable(false)} aria-label="Actualizar más tarde" style={{
        border: 0, background: 'transparent', color: '#fff',
        fontSize: 21, cursor: 'pointer', padding: '2px 6px',
      }}>×</button>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <AppShellUpdateNotice />
  </StrictMode>,
);

if (bundledAndroidShell && 'serviceWorker' in navigator) {
  // Remove obsolete shell registrations only; never touch the media caches,
  // IndexedDB, localStorage, credentials or native offline copies.
  void navigator.serviceWorker.getRegistrations().then(registrations =>
    Promise.all(registrations.map(registration => registration.unregister()))
  ).catch(() => {});
} else if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then(registration => {
        let lastChecked = 0;
        const update = () => {
          if (!navigator.onLine || document.visibilityState === 'hidden') return;
          if (Date.now() - lastChecked < 5 * 60 * 1000) return;
          lastChecked = Date.now();
          void registration.update().catch(() => {});
        };
        update();
        window.addEventListener('focus', update);
        document.addEventListener('visibilitychange', update);
        window.addEventListener('online', update);
        // Keep these listeners through a back-forward cache suspension, but
        // release them if the document really unloads. No orphaned observers.
        const onPageHide = (event: PageTransitionEvent) => {
          if (event.persisted) return;
          window.removeEventListener('focus', update);
          document.removeEventListener('visibilitychange', update);
          window.removeEventListener('online', update);
          window.removeEventListener('pagehide', onPageHide);
        };
        window.addEventListener('pagehide', onPageHide);
      })
      .catch(() => {});
  });
}
