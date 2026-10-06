import { FormEvent, StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { providers, totalNominalFreeGB } from './storage/providers';

type View = 'EVENTS' | 'MEDIA' | 'UPLOAD';

interface AuthStatus {
  configured: boolean;
  authenticated: boolean;
}

interface GoogleStatus {
  configured: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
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
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [view, setView] = useState<View>('EVENTS');
  const [showStorageInfo, setShowStorageInfo] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccount[]>([]);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(
    window.matchMedia('(display-mode: standalone)').matches,
  );
  const [showInstallHelp, setShowInstallHelp] = useState(false);

  const loadPrivateData = useCallback(async () => {
    const [googleResponse, accountsResponse] = await Promise.all([
      fetch('/api/oauth/google/status', { credentials: 'same-origin' }),
      fetch('/api/google/accounts', { credentials: 'same-origin' }),
    ]);

    if (googleResponse.ok) {
      setGoogleStatus(await googleResponse.json() as GoogleStatus);
    }

    if (accountsResponse.ok) {
      const data = await accountsResponse.json() as { accounts: GoogleAccount[] };
      setGoogleAccounts(data.accounts);
    }
  }, []);

  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
      setShowInstallHelp(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    void fetch('/api/auth/status', { credentials: 'same-origin' })
      .then((response) => response.json() as Promise<AuthStatus>)
      .then((status) => {
        setAuth(status);

        if (status.authenticated) {
          void loadPrivateData();
        }
      });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [loadPrivateData]);

  const connectedBytes = useMemo(
    () => googleAccounts.reduce((total, account) => total + (account.quotaLimit ?? 0), 0),
    [googleAccounts],
  );

  const oauthMessage = new URLSearchParams(window.location.search).get('google');

  async function login(event: FormEvent) {
    event.preventDefault();
    setLoginError('');

    const response = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({ password }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({})) as {
        error?: string;
        retryAfterSeconds?: number;
      };

      if (data.error === 'too_many_attempts') {
        setLoginError('Too many attempts. Try again in a few minutes.');
      } else {
        setLoginError('Incorrect access password.');
      }

      return;
    }

    setPassword('');
    setAuth({ configured: true, authenticated: true });
    await loadPrivateData();
  }

  async function installApp() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;

      if (choice.outcome === 'accepted') {
        setInstallPrompt(null);
      }

      return;
    }

    setShowInstallHelp(true);
  }

  async function logout() {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });

    setAuth((current) => current ? { ...current, authenticated: false } : current);
    setGoogleAccounts([]);
    setGoogleStatus(null);
  }

  if (!auth) {
    return <main className="gate"><small>HAVANA NICE</small><h1>CLOUD</h1><p>Loading private cloud…</p></main>;
  }

  if (!auth.configured) {
    return (
      <main className="gate">
        <small>HAVANA NICE</small>
        <h1>CLOUD</h1>
        <p>Private access is not configured yet.</p>
      </main>
    );
  }

  if (!auth.authenticated) {
    return (
      <main className="gate">
        <small>HAVANA NICE</small>
        <h1>CLOUD</h1>
        <p>Private storage access.</p>
        <form onSubmit={login}>
          <label htmlFor="access-password">PASSWORD</label>
          <input
            id="access-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          {loginError && <div className="loginError">{loginError}</div>}
          <button type="submit">ENTER</button>
        </form>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="hero">
        <div>
          <small>HAVANA NICE</small>
          <h1>CLOUD</h1>
          <p>One private library across multiple storage providers.</p>
        </div>
        <div className="headerActions">
          {!isInstalled && (
            <button className="install" onClick={() => void installApp()}>INSTALL APP</button>
          )}
          <button className="logout" onClick={() => void logout()}>LOG OUT</button>
        </div>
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

      {showInstallHelp && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Install application">
          <div className="modal">
            <small>INSTALL</small>
            <h2>Install HAVANA NICE CLOUD</h2>
            <p>
              If the install window did not open, open this page directly in Chrome,
              then tap the three-dot menu and choose “Add to Home screen” or “Install app”.
            </p>
            <button className="secondary" onClick={() => setShowInstallHelp(false)}>
              CLOSE
            </button>
          </div>
        </div>
      )}

      {showStorageInfo && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Add storage">
          <div className="modal">
            <small>STORAGE</small>
            <h2>Add Google Drive</h2>
            {!googleStatus?.configured ? (
              <p>Google OAuth credentials are not available to the Worker yet.</p>
            ) : (
              <p>
                Connect a Google Drive account. The long-lived refresh token stays
                server-side in Cloudflare Durable Object storage.
              </p>
            )}
            <button
              disabled={!googleStatus?.configured}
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
