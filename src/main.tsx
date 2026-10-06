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

interface MediaRecord {
  key: string;
  remoteId: string;
  accountId: string;
  accountEmail: string;
  name: string;
  size: number;
  mimeType: string;
  eventName: string;
  uploadedAt: string;
}

function formatBytes(value: number | null) {
  if (value === null) {
    return '—';
  }

  const gigabytes = value / 1024 / 1024 / 1024;
  return `${gigabytes.toFixed(gigabytes >= 10 ? 0 : 1)} GB`;
}


type PublicPage = 'ABOUT' | 'PRIVACY' | 'TERMS';

function PublicInfoPage({ page }: { page: PublicPage }) {
  const content = {
    ABOUT: {
      eyebrow: 'HAVANA NICE CLOUD',
      title: 'Private multi-provider storage.',
      body: (
        <>
          <p>
            HAVANA NICE CLOUD is a private storage application that lets authorized users
            connect selected cloud-storage accounts and manage HAVANA NICE media from one place.
          </p>
          <p>
            Google Drive access is used only to connect accounts chosen by the user, read basic
            account storage information, and create or manage files handled through HAVANA NICE CLOUD.
          </p>
        </>
      ),
    },
    PRIVACY: {
      eyebrow: 'PRIVACY POLICY',
      title: 'How HAVANA NICE CLOUD handles data.',
      body: (
        <>
          <p>
            HAVANA NICE CLOUD uses Google OAuth to connect Google Drive accounts that the user
            explicitly authorizes. The application requests the Google Drive <code>drive.file</code>
            scope so it can work with files created or opened through the application.
          </p>
          <p>
            To operate the service, HAVANA NICE CLOUD may store the connected account email address,
            display name, Google Drive account identifier, storage quota information, connection date,
            and an OAuth refresh token on the application backend. OAuth refresh tokens are kept
            server-side and are not intentionally exposed to the browser after connection.
          </p>
          <p>
            Google user data is used only to provide the storage features requested by the user.
            It is not sold, used for advertising, or shared with third parties except infrastructure
            providers required to operate the application or when required by law.
          </p>
          <p>
            Users can revoke Google access at any time from their Google Account permissions.
            Questions about privacy can be sent to <a href="mailto:havananice.cu@gmail.com">havananice.cu@gmail.com</a>.
          </p>
        </>
      ),
    },
    TERMS: {
      eyebrow: 'TERMS OF SERVICE',
      title: 'Terms for using HAVANA NICE CLOUD.',
      body: (
        <>
          <p>
            HAVANA NICE CLOUD is a private application intended for authorized HAVANA NICE users.
            Users are responsible for the content they connect, upload, organize, or store through the service.
          </p>
          <p>
            The service depends on third-party platforms, including Google Drive and Cloudflare,
            and availability can be affected by changes or interruptions in those services.
          </p>
          <p>
            Users must not use HAVANA NICE CLOUD to store unlawful content or content they do not
            have the right to use. Access may be suspended when needed to protect the service or its data.
          </p>
          <p>
            Questions about these terms can be sent to <a href="mailto:havananice.cu@gmail.com">havananice.cu@gmail.com</a>.
          </p>
        </>
      ),
    },
  }[page];

  return (
    <main className="publicPage">
      <header className="publicHeader">
        <a href="/about" className="brandLink">HAVANA NICE CLOUD</a>
        <a href="/" className="privateLink">PRIVATE APP</a>
      </header>
      <section className="publicHero">
        <small>{content.eyebrow}</small>
        <h1>{content.title}</h1>
        <div className="publicBody">{content.body}</div>
      </section>
      <footer className="publicFooter">
        <a href="/about">ABOUT</a>
        <a href="/privacy">PRIVACY</a>
        <a href="/terms">TERMS</a>
      </footer>
    </main>
  );
}

function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const publicPage: PublicPage | null =
    path === '/about' ? 'ABOUT' :
    path === '/privacy' ? 'PRIVACY' :
    path === '/terms' ? 'TERMS' :
    null;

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
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState('');
  const [uploadDestination, setUploadDestination] = useState('');
  const [eventName, setEventName] = useState('');
  const [mediaItems, setMediaItems] = useState<MediaRecord[]>([]);

  const loadPrivateData = useCallback(async () => {
    const [googleResponse, accountsResponse, mediaResponse] = await Promise.all([
      fetch('/api/oauth/google/status', { credentials: 'same-origin' }),
      fetch('/api/google/accounts', { credentials: 'same-origin' }),
      fetch('/api/media', { credentials: 'same-origin' }),
    ]);

    if (googleResponse.ok) {
      setGoogleStatus(await googleResponse.json() as GoogleStatus);
    }

    if (accountsResponse.ok) {
      const data = await accountsResponse.json() as { accounts: GoogleAccount[] };
      setGoogleAccounts(data.accounts);
    }

    if (mediaResponse.ok) {
      const data = await mediaResponse.json() as { items: MediaRecord[] };
      setMediaItems(data.items);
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

  const usedBytes = useMemo(
    () => googleAccounts.reduce((total, account) => total + (account.quotaUsage ?? 0), 0),
    [googleAccounts],
  );

  const availableBytes = Math.max(0, connectedBytes - usedBytes);

  const selectedBytes = useMemo(
    () => selectedFiles.reduce((total, file) => total + file.size, 0),
    [selectedFiles],
  );

  const eventGroups = useMemo(() => {
    const groups = new Map<string, { count: number; bytes: number }>();

    for (const item of mediaItems) {
      const current = groups.get(item.eventName) ?? { count: 0, bytes: 0 };
      current.count += 1;
      current.bytes += item.size;
      groups.set(item.eventName, current);
    }

    return Array.from(groups.entries())
      .map(([name, value]) => ({ name, ...value }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [mediaItems]);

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

  async function uploadFiles() {
    if (!selectedFiles.length || uploading) {
      return;
    }

    setUploading(true);
    setUploadDestination('');

    try {
      for (let index = 0; index < selectedFiles.length; index += 1) {
        const file = selectedFiles[index];
        setUploadMessage(`Preparing ${index + 1} of ${selectedFiles.length}: ${file.name}`);

        const sessionResponse = await fetch('/api/google/upload/session', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            name: file.name,
            size: file.size,
            type: file.type || 'application/octet-stream',
          }),
        });

        if (!sessionResponse.ok) {
          const data = await sessionResponse.json().catch(() => ({})) as { error?: string };

          if (sessionResponse.status === 413) {
            throw new Error('No connected Google Drive account has enough free space for this file.');
          }

          throw new Error(data.error || 'Could not prepare the Google Drive upload.');
        }

        const session = await sessionResponse.json() as {
          sessionUrl: string;
          account: {
            id: string;
            email: string;
            displayName: string;
          };
        };

        setUploadDestination(session.account.email);
        setUploadMessage(`Uploading ${index + 1} of ${selectedFiles.length} automatically…`);

        const uploadResponse = await fetch(session.sessionUrl, {
          method: 'PUT',
          headers: {
            'content-type': file.type || 'application/octet-stream',
          },
          body: file,
        });

        if (!uploadResponse.ok) {
          throw new Error(`Upload failed for ${file.name}.`);
        }

        const uploaded = await uploadResponse.json() as {
          id?: string;
          name?: string;
          size?: string;
          mimeType?: string;
        };

        if (!uploaded.id) {
          throw new Error(`Google Drive did not return a file ID for ${file.name}.`);
        }

        const registerResponse = await fetch('/api/media/register', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            remoteId: uploaded.id,
            accountId: session.account.id,
            accountEmail: session.account.email,
            name: uploaded.name || file.name,
            size: Number(uploaded.size ?? file.size),
            mimeType: uploaded.mimeType || file.type || 'application/octet-stream',
            eventName: eventName.trim() || 'UNSORTED',
          }),
        });

        if (!registerResponse.ok) {
          throw new Error(`File uploaded, but cataloging failed for ${file.name}.`);
        }

        const refreshResponse = await fetch('/api/google/accounts/refresh', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ id: session.account.id }),
        });

        if (refreshResponse.ok) {
          const refreshed = await refreshResponse.json() as { accounts: GoogleAccount[] };
          setGoogleAccounts(refreshed.accounts);
        }
      }

      setUploadMessage(`${selectedFiles.length} file${selectedFiles.length === 1 ? '' : 's'} uploaded successfully.`);
      setSelectedFiles([]);
      setUploadDestination('');
      await loadPrivateData();
    } catch (error) {
      setUploadMessage(error instanceof Error ? error.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function logout() {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });

    setAuth((current) => current ? { ...current, authenticated: false } : current);
    setGoogleAccounts([]);
    setGoogleStatus(null);
    setMediaItems([]);
  }

  if (publicPage) {
    return <PublicInfoPage page={publicPage} />;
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
        {googleAccounts.length ? (
          <>
            <div className="capacityGrid">
              <div>
                <small>TOTAL</small>
                <strong>{formatBytes(connectedBytes)}</strong>
              </div>
              <div>
                <small>USED</small>
                <strong>{formatBytes(usedBytes)}</strong>
              </div>
              <div>
                <small>AVAILABLE</small>
                <strong>{formatBytes(availableBytes)}</strong>
              </div>
            </div>
            <em>
              {googleAccounts.length} Google Drive account{googleAccounts.length === 1 ? '' : 's'} connected.
            </em>
          </>
        ) : (
          <>
            <strong>{totalNominalFreeGB} GB</strong>
            <em>Nominal provider allowance before existing account usage.</em>
          </>
        )}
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

        {view === 'EVENTS' && (
          eventGroups.length ? eventGroups.map((event) => (
            <article key={event.name}>
              <div>
                <b>{event.name}</b>
                <small>{event.count} FILE{event.count === 1 ? '' : 'S'}</small>
              </div>
              <span>{formatBytes(event.bytes)}</span>
            </article>
          )) : (
            <div className="notice">
              <b>No events yet.</b>
              <p>Uploads assigned to an event will appear here automatically.</p>
            </div>
          )
        )}

        {view === 'MEDIA' && (
          mediaItems.length ? mediaItems.map((item) => (
            <article key={item.key}>
              <div>
                <b>{item.name}</b>
                <small>{item.eventName} · {item.accountEmail}</small>
              </div>
              <span>{formatBytes(item.size)}</span>
            </article>
          )) : (
            <div className="notice">
              <b>No media yet.</b>
              <p>Files uploaded through HAVANA NICE CLOUD will appear here.</p>
            </div>
          )
        )}

        {view === 'UPLOAD' && !googleAccounts.length && (
          <div className="notice">
            <b>Connect storage first.</b>
            <p>Uploads stay disabled until the first provider is securely connected.</p>
          </div>
        )}

        {view === 'UPLOAD' && googleAccounts.length > 0 && (
          <div className="uploadPanel">
            <small>AUTOMATIC STORAGE ROUTING</small>
            <h3>Choose photos or videos.</h3>
            <p>
              HAVANA NICE CLOUD will automatically place each file in the connected
              Google Drive account with enough available space.
            </p>

            <label className="eventField">
              <span>EVENT / WEDDING NAME</span>
              <input
                type="text"
                placeholder="Example: Flora Farms · Jan 2026"
                value={eventName}
                disabled={uploading}
                onChange={(event) => setEventName(event.target.value)}
              />
            </label>

            <label className="filePicker">
              <span>{selectedFiles.length ? 'CHANGE SELECTION' : 'SELECT FILES'}</span>
              <input
                type="file"
                accept="image/*,video/*"
                multiple
                disabled={uploading}
                onChange={(event) => {
                  setSelectedFiles(Array.from(event.target.files ?? []));
                  setUploadMessage('');
                  setUploadDestination('');
                }}
              />
            </label>

            {selectedFiles.length > 0 && (
              <div className="uploadSummary">
                <b>{selectedFiles.length} file{selectedFiles.length === 1 ? '' : 's'}</b>
                <span>{formatBytes(selectedBytes)}</span>
              </div>
            )}

            {uploadMessage && (
              <div className={`uploadStatus ${uploadMessage.includes('successfully') ? 'success' : ''}`}>
                {uploadMessage}
                {uploadDestination && <small>Destination: {uploadDestination}</small>}
              </div>
            )}

            <button
              className="uploadAction"
              disabled={!selectedFiles.length || uploading}
              onClick={() => void uploadFiles()}
            >
              {uploading ? 'UPLOADING…' : 'UPLOAD AUTOMATICALLY'}
            </button>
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
