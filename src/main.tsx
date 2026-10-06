import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { providers, totalNominalFreeGB } from './storage/providers';

type View = 'EVENTS' | 'MEDIA' | 'UPLOAD';

interface GoogleStatus {
  configured: boolean;
  privateAccess: boolean;
}

interface GoogleAccount {
  id: string;
  email: string;
  displayName: string;
  quotaLimit: number | null;
  quotaUsage: number | null;
  connectedAt: string;
}

function formatBytes(value: number | null) {
  if (value === null) {
    return '—';
  }

  const gigabytes = value / 1024 / 1024 / 1024;
  return `${gigabytes.toFixed(gigabytes >= 10 ? 0 : 1)} GB`;
}

function App() {
  const [view, setView] = useState<View>('EVENTS');
  const [showStorageInfo, setShowStorageInfo] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccount[]>([]);

  useEffect(() => {
    void Promise.all([
      fetch('/api/oauth/google/status', { credentials: 'same-origin' })
        .then((response) => response.json() as Promise<GoogleStatus>)
        .then(setGoogleStatus),
      fetch('/api/google/accounts', { credentials: 'same-origin' }).then(async (response) => {
        if (!response.ok) {
          return;
        }

        const data = (await response.json()) as { accounts: GoogleAccount[] };
        setGoogleAccounts(data.accounts);
      }),
    ]);
  }, []);

  const connectedBytes = useMemo(
    () => googleAccounts.reduce((total, account) => total + (account.quotaLimit ?? 0), 0),
    [googleAccounts],
  );

  const oauthMessage = new URLSearchParams(window.location.search).get('google');

  return (
    <main className="shell">
      <header className="hero">
        <small>HAVANA NICE</small>
        <h1>CLOUD</h1>
        <p>One private library across multiple storage providers.</p>
      </header>

      <section className="capacity" aria-label="Storage capacity">
        <span>{googleAccounts.length ? 'CONNECTED GOOGLE CAPACITY' : 'PLANNED FREE CAPACITY'}</span>
        <strong>
          {googleAccounts.length ? formatBytes(connectedBytes) : `${totalNominalFreeGB} GB`}
        </strong>
        <em>
          {googleAccounts.length
            ? `${googleAccounts.length} Google Drive account${googleAccounts.length === 1 ? '' : 's'} connected.`
            : 'Nominal provider allowance before existing account usage.'}
        </em>
      </section>

      {oauthMessage === 'connected' && (
        <div className="status success">Google Drive connected securely.</div>
      )}
      {oauthMessage === 'error' && (
        <div className="status error">Google Drive connection failed. Try again.</div>
      )}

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

        {googleAccounts.map((account) => (
          <article key={account.id}>
            <div>
              <b>{account.displayName}</b>
              <small>Google Drive · {account.email}</small>
            </div>
            <span>
              {formatBytes(account.quotaUsage)} / {formatBytes(account.quotaLimit)}
            </span>
          </article>
        ))}

        {view === 'UPLOAD' && !googleAccounts.length && (
          <div className="notice">
            <b>Connect storage first.</b>
            <p>Uploads stay disabled until the first provider is securely connected.</p>
          </div>
        )}

        {!googleAccounts.length && view !== 'UPLOAD' &&
          providers.slice(7).map((provider) => (
            <article key={provider.id}>
              <div>
                <b>{provider.name}</b>
                <small>{provider.statusLabel}</small>
              </div>
              <span>{provider.nominalFreeGB} GB</span>
            </article>
          ))}
      </section>

      {showStorageInfo && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Add storage">
          <div className="modal">
            <small>STORAGE</small>
            <h2>Add Google Drive</h2>
            {!googleStatus?.privateAccess ? (
              <p>Private Cloudflare Access must be enabled before storage accounts can be connected.</p>
            ) : !googleStatus?.configured ? (
              <p>Google OAuth credentials are not available to the Worker yet.</p>
            ) : (
              <p>
                Connect a Google Drive account. HAVANA NICE CLOUD stores the long-lived
                refresh token only in encrypted Cloudflare Durable Object storage.
              </p>
            )}
            <button
              disabled={!googleStatus?.privateAccess || !googleStatus?.configured}
              onClick={() => {
                window.location.href = '/api/oauth/google/start';
              }}
            >
              CONNECT GOOGLE DRIVE
            </button>
            <button className="secondary" onClick={() => setShowStorageInfo(false)}>
              CLOSE
            </button>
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
