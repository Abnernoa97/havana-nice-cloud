import { StrictMode } from 'react';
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
import '../styles/trash/core.css';
import '../styles/trash/gallery-engine.css';
import '../styles/profile/account-access.css';
import '../styles/gallery/interactions.css';
import '../styles/media/gallery-viewer.css';
import '../styles/gallery/folder-actions.css';
import '../styles/gallery/drag-drop.css';
import '../styles/gallery/list.css';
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
import '../styles/media/one-ui-viewer-feedback.css';
import '../styles/ai/review.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js');
  });
}
