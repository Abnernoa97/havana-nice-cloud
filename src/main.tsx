import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { providers, totalNominalFreeGB } from './storage/providers';

type View = 'EVENTS' | 'MEDIA' | 'UPLOAD';

function App() {
  const [view, setView] = useState<View>('EVENTS');
  const [showStorageInfo, setShowStorageInfo] = useState(false);

  return (
    <main className="shell">
      <header className="hero">
        <small>HAVANA NICE</small>
        <h1>CLOUD</h1>
        <p>One private library across multiple storage providers.</p>
      </header>

      <section className="capacity" aria-label="Planned storage capacity">
        <span>PLANNED FREE CAPACITY</span>
        <strong>{totalNominalFreeGB} GB</strong>
        <em>Nominal provider allowance before existing account usage.</em>
      </section>

      <nav className="tabs" aria-label="Main navigation">
        {(['EVENTS', 'MEDIA', 'UPLOAD'] as View[]).map((item) => (
          <button
            key={item}
            className={view === item ? 'active' : ''}
            onClick={() => setView(item)}
          >
            {item}
          </button>
        ))}
      </nav>

      <section>
        <div className="title">
          <div>
            <small>CURRENT VIEW</small>
            <h2>{view}</h2>
          </div>
          <button className="add" onClick={() => setShowStorageInfo(true)}>
            + ADD STORAGE
          </button>
        </div>

        {view === 'UPLOAD' ? (
          <div className="notice">
            <b>Connect storage first.</b>
            <p>Uploads stay disabled until the first provider is securely connected.</p>
          </div>
        ) : (
          providers.map((provider) => (
            <article key={provider.id}>
              <div>
                <b>{provider.name}</b>
                <small>{provider.statusLabel}</small>
              </div>
              <span>{provider.nominalFreeGB} GB</span>
            </article>
          ))
        )}
      </section>

      {showStorageInfo && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Add storage">
          <div className="modal">
            <small>STORAGE</small>
            <h2>Add provider</h2>
            <p>
              Google Drive is first. OAuth credentials and refresh tokens will live only
              in the Cloudflare backend, never in the browser or GitHub.
            </p>
            <button onClick={() => setShowStorageInfo(false)}>CLOSE</button>
          </div>
        </div>
      )}
    </main>
  );
}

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
