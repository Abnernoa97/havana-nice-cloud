import { FormEvent, StrictMode, TouchEvent as ReactTouchEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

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

interface FolderRecord {
  key: string;
  name: string;
  parentKey: string | null;
  createdAt: string;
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
  folderKey: string | null;
  uploadedAt: string;
}

function formatStorage(value: number | null) {
  if (value === null) return '—';
  const gigabytes = value / 1024 / 1024 / 1024;
  return `${gigabytes.toFixed(gigabytes >= 10 ? 0 : 1)} GB`;
}

function formatFileSize(value: number) {
  if (value >= 1024 * 1024 * 1024) return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${value} B`;
}

type PublicPage = 'ABOUT' | 'PRIVACY' | 'TERMS';

function PublicInfoPage({ page }: { page: PublicPage }) {
  const content = {
    ABOUT: {
      eyebrow: 'HAVANA NICE CLOUD',
      title: 'Almacenamiento privado en múltiples proveedores.',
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
      eyebrow: 'POLÍTICA DE PRIVACIDAD',
      title: 'Cómo HAVANA NICE CLOUD maneja los datos.',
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
      eyebrow: 'CONDICIONES DEL SERVICIO',
      title: 'Condiciones para usar HAVANA NICE CLOUD.',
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
            Las preguntas sobre estas condiciones pueden enviarse a <a href="mailto:havananice.cu@gmail.com">havananice.cu@gmail.com</a>.
          </p>
        </>
      ),
    },
  }[page];

  return (
    <main className="publicPage">
      <header className="publicHeader">
        <a href="/about" className="brandLink">HAVANA NICE CLOUD</a>
        <a href="/" className="privateLink">APP PRIVADA</a>
      </header>
      <section className="publicHero">
        <small>{content.eyebrow}</small>
        <h1>{content.title}</h1>
        <div className="publicBody">{content.body}</div>
      </section>
      <footer className="publicFooter">
        <a href="/about">ACERCA DE</a>
        <a href="/privacy">PRIVACIDAD</a>
        <a href="/terms">CONDICIONES</a>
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
  const [showStorageInfo, setShowStorageInfo] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccount[]>([]);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaRecord[]>([]);
  const [currentFolderKey, setCurrentFolderKey] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem('hn_current_folder') || null;
    } catch {
      return null;
    }
  });
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState('');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(
    window.matchMedia('(display-mode: standalone)').matches,
  );
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [viewDensity, setViewDensity] = useState<0 | 1 | 2 | 3>(2);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const pinchDistanceRef = useRef<number | null>(null);

  const loadPrivateData = useCallback(async () => {
    const [googleResponse, accountsResponse, foldersResponse, mediaResponse] = await Promise.all([
      fetch('/api/oauth/google/status', { credentials: 'same-origin' }),
      fetch('/api/google/accounts', { credentials: 'same-origin' }),
      fetch('/api/folders', { credentials: 'same-origin' }),
      fetch('/api/media', { credentials: 'same-origin' }),
    ]);

    if (googleResponse.ok) {
      setGoogleStatus(await googleResponse.json() as GoogleStatus);
    }

    if (accountsResponse.ok) {
      const data = await accountsResponse.json() as { accounts: GoogleAccount[] };
      setGoogleAccounts(data.accounts);
    }

    if (foldersResponse.ok) {
      const data = await foldersResponse.json() as { folders: FolderRecord[] };
      setFolders(data.folders);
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
        if (status.authenticated) void loadPrivateData();
      });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [loadPrivateData]);

  useEffect(() => {
    try {
      if (currentFolderKey) {
        window.localStorage.setItem('hn_current_folder', currentFolderKey);
      } else {
        window.localStorage.removeItem('hn_current_folder');
      }
    } catch {
      // Storage is optional; navigation still works without it.
    }
  }, [currentFolderKey]);

  useEffect(() => {
    if (
      currentFolderKey &&
      folders.length > 0 &&
      !folders.some((folder) => folder.key === currentFolderKey)
    ) {
      setCurrentFolderKey(null);
    }
  }, [folders, currentFolderKey]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem('hn_pending_uploads');
      if (!raw) return;
      const pending = JSON.parse(raw) as Array<{ name: string }>;
      if (Array.isArray(pending) && pending.length > 0) {
        setUploadMessage(
          `La subida anterior se interrumpió. ${pending.length} archivo${pending.length === 1 ? '' : 's'} quedaron pendientes.`,
        );
      }
    } catch {
      // Ignore malformed local recovery data.
    }
  }, []);

  const connectedBytes = useMemo(
    () => googleAccounts.reduce((total, account) => total + (account.quotaLimit ?? 0), 0),
    [googleAccounts],
  );

  const usedBytes = useMemo(
    () => googleAccounts.reduce((total, account) => total + (account.quotaUsage ?? 0), 0),
    [googleAccounts],
  );

  const availableBytes = Math.max(0, connectedBytes - usedBytes);
  const currentFolder = folders.find((folder) => folder.key === currentFolderKey) ?? null;
  const childFolders = folders.filter((folder) => folder.parentKey === currentFolderKey);
  const visibleMedia = mediaItems.filter((item) => (item.folderKey ?? null) === currentFolderKey);

  const oauthMessage = new URLSearchParams(window.location.search).get('google');

  async function login(event: FormEvent) {
    event.preventDefault();
    setLoginError('');

    const response = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({})) as { error?: string };
      setLoginError(
        data.error === 'too_many_attempts'
          ? 'Demasiados intentos. Intenta de nuevo en unos minutos.'
          : 'Contraseña incorrecta.',
      );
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
      if (choice.outcome === 'accepted') setInstallPrompt(null);
      return;
    }
    setShowInstallHelp(true);
  }

  async function createFolder(event: FormEvent) {
    event.preventDefault();
    const name = newFolderName.trim();
    if (!name || creatingFolder) return;

    setCreatingFolder(true);

    try {
      const response = await fetch('/api/folders', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          parentKey: currentFolderKey,
        }),
      });

      if (!response.ok) throw new Error('No se pudo crear la carpeta.');

      const data = await response.json() as { folder: FolderRecord };
      setFolders((current) => [...current, data.folder]);
      setNewFolderName('');
      setShowCreateFolder(false);
      setShowPlusMenu(false);
    } catch {
      setUploadMessage('No se pudo crear la carpeta.');
    } finally {
      setCreatingFolder(false);
    }
  }

  async function uploadFiles(files: File[]) {
    if (!files.length || uploading) return;

    if (!googleAccounts.length) {
      setShowStorageInfo(true);
      return;
    }

    setUploading(true);
    setShowPlusMenu(false);
    setUploadMessage('');

    const KiB = 1024;
    const MiB = 1024 * KiB;
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    const uploadedBytes = new Map<number, number>();
    const batchStarted = performance.now();
    let completed = 0;

    const pendingEntries = files.map((file, index) => ({
      id: `${Date.now()}:${index}:${file.name}:${file.size}`,
      name: file.name,
      size: file.size,
      type: file.type,
      folderKey: currentFolderKey,
    }));

    try {
      window.localStorage.setItem('hn_pending_uploads', JSON.stringify(pendingEntries));
    } catch {
      // Recovery metadata is optional.
    }

    const removePending = (id: string) => {
      const index = pendingEntries.findIndex((entry) => entry.id === id);
      if (index >= 0) pendingEntries.splice(index, 1);

      try {
        if (pendingEntries.length) {
          window.localStorage.setItem('hn_pending_uploads', JSON.stringify(pendingEntries));
        } else {
          window.localStorage.removeItem('hn_pending_uploads');
        }
      } catch {
        // Ignore local storage failures.
      }
    };

    const updateOverallProgress = (index: number, bytesForFile: number, retrying = false) => {
      const previous = uploadedBytes.get(index) ?? 0;
      uploadedBytes.set(index, Math.max(previous, bytesForFile));

      const sentBytes = files.reduce(
        (sum, _file, fileIndex) => sum + (uploadedBytes.get(fileIndex) ?? 0),
        0,
      );

      const percent = totalBytes > 0
        ? Math.min(100, Math.round((sentBytes / totalBytes) * 100))
        : 0;

      const elapsedSeconds = Math.max(0.1, (performance.now() - batchStarted) / 1000);
      const speed = sentBytes / elapsedSeconds;
      const speedLabel = speed >= MiB
        ? `${(speed / MiB).toFixed(1)} MB/s`
        : `${Math.max(1, Math.round(speed / KiB))} KB/s`;

      setUploadMessage(
        retrying
          ? `Reintentando · ${percent}% · ${speedLabel}`
          : `Subiendo ${Math.min(files.length, completed + 1)} de ${files.length} · ${percent}% · ${speedLabel}`,
      );
    };

    const registerUploadedFile = async (
      file: File,
      account: { id: string; email: string; displayName: string },
      uploaded: { id?: string; name?: string; size?: string; mimeType?: string },
      index: number,
      pendingId: string,
    ) => {
      if (!uploaded.id) {
        throw new Error('Google Drive no devolvió el identificador del archivo.');
      }

      const registerResponse = await fetch('/api/media/register', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          remoteId: uploaded.id,
          accountId: account.id,
          accountEmail: account.email,
          name: uploaded.name || file.name,
          size: Number(uploaded.size ?? file.size),
          mimeType: uploaded.mimeType || file.type || 'application/octet-stream',
          eventName: currentFolder?.name || 'RAÍZ',
          folderKey: currentFolderKey,
        }),
      });

      if (!registerResponse.ok) {
        throw new Error(`El archivo se subió, pero no se pudo registrar ${file.name}.`);
      }

      const registered = await registerResponse.json() as { item: MediaRecord };
      setMediaItems((current) => [
        registered.item,
        ...current.filter((item) => item.key !== registered.item.key),
      ]);

      completed += 1;
      uploadedBytes.set(index, file.size);
      removePending(pendingId);
      updateOverallProgress(index, file.size);

      void fetch('/api/google/accounts/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: account.id }),
      }).then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as { accounts: GoogleAccount[] };
        setGoogleAccounts(data.accounts);
      }).catch(() => undefined);
    };

    const fastUpload = (
      file: File,
      index: number,
    ) => new Promise<{
      file: {
        id?: string;
        name?: string;
        size?: string;
        mimeType?: string;
      };
      account: {
        id: string;
        email: string;
        displayName: string;
      };
    }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/google/upload/fast');
      xhr.withCredentials = true;
      xhr.timeout = 300_000;
      xhr.setRequestHeader('content-type', 'application/octet-stream');
      xhr.setRequestHeader('x-file-name', encodeURIComponent(file.name));
      xhr.setRequestHeader('x-file-size', String(file.size));
      xhr.setRequestHeader('x-file-type', file.type || 'application/octet-stream');

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        updateOverallProgress(index, event.loaded);
      };

      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          reject(new Error(`HTTP ${xhr.status}`));
          return;
        }

        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Respuesta inválida durante la subida.'));
        }
      };

      xhr.onerror = () => reject(new Error('Error de conexión durante la subida.'));
      xhr.ontimeout = () => reject(new Error('La conexión tardó demasiado.'));

      xhr.send(file);
    });

    const resumableUpload = async (file: File, index: number) => {
      const sessionResponse = await fetch('/api/google/upload/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          type: file.type || 'application/octet-stream',
        }),
      });

      if (!sessionResponse.ok) {
        if (sessionResponse.status === 413) {
          throw new Error('No hay suficiente espacio libre en las cuentas conectadas.');
        }
        throw new Error('No se pudo preparar la subida.');
      }

      const session = await sessionResponse.json() as {
        uploadKey: string;
        chunkSize: number;
        account: {
          id: string;
          email: string;
          displayName: string;
        };
      };

      let offset = 0;
      const chunkSize = Math.max(4 * MiB, Math.min(8 * MiB, session.chunkSize || 8 * MiB));
      let uploaded: {
        id?: string;
        name?: string;
        size?: string;
        mimeType?: string;
      } | null = null;

      while (offset < file.size) {
        const end = Math.min(file.size, offset + chunkSize);
        const chunk = file.slice(offset, end);
        let result: {
          complete: boolean;
          nextOffset?: number;
          file?: {
            id?: string;
            name?: string;
            size?: string;
            mimeType?: string;
          };
        } | null = null;

        let lastError: unknown = null;

        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            if (attempt > 0) updateOverallProgress(index, offset, true);

            result = await new Promise((resolve, reject) => {
              const xhr = new XMLHttpRequest();
              xhr.open('POST', '/api/google/upload/chunk');
              xhr.withCredentials = true;
              xhr.timeout = 300_000;
              xhr.setRequestHeader('content-type', 'application/octet-stream');
              xhr.setRequestHeader('x-upload-key', session.uploadKey);
              xhr.setRequestHeader('x-upload-start', String(offset));
              xhr.setRequestHeader('x-upload-length', String(chunk.size));

              xhr.upload.onprogress = (event) => {
                if (!event.lengthComputable) return;
                updateOverallProgress(index, offset + event.loaded);
              };

              xhr.onload = () => {
                if (xhr.status < 200 || xhr.status >= 300) {
                  reject(new Error(`HTTP ${xhr.status}`));
                  return;
                }

                try {
                  resolve(JSON.parse(xhr.responseText));
                } catch {
                  reject(new Error('Respuesta inválida durante la subida.'));
                }
              };

              xhr.onerror = () => reject(new Error('Error de conexión durante la subida.'));
              xhr.ontimeout = () => reject(new Error('La conexión tardó demasiado.'));
              xhr.send(chunk);
            });

            break;
          } catch (error) {
            lastError = error;
            await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
          }
        }

        if (!result) {
          throw lastError instanceof Error ? lastError : new Error(`No se pudo subir ${file.name}.`);
        }

        if (result.complete) {
          uploaded = result.file ?? null;
          break;
        }

        offset = result.nextOffset ?? end;
        updateOverallProgress(index, offset);
      }

      return {
        file: uploaded ?? {},
        account: session.account,
      };
    };

    let wakeLock: { release(): Promise<void> } | null = null;

    try {
      if ('wakeLock' in navigator) {
        wakeLock = await (navigator as Navigator & {
          wakeLock: { request(type: 'screen'): Promise<{ release(): Promise<void> }> };
        }).wakeLock.request('screen').catch(() => null);
      }

      const uploadOne = async (file: File, index: number) => {
        updateOverallProgress(index, 0);
        const pendingId = pendingEntries[index]?.id ?? '';

        // Photos and files under 80 MB go through one continuous stream.
        // Large videos keep the resumable path.
        const useFastPath = file.type.startsWith('image/') || file.size <= 80 * MiB;

        let result: {
          file: {
            id?: string;
            name?: string;
            size?: string;
            mimeType?: string;
          };
          account: {
            id: string;
            email: string;
            displayName: string;
          };
        };

        if (useFastPath) {
          let fastError: unknown = null;
          result = null as unknown as typeof result;

          for (let attempt = 0; attempt < 2; attempt += 1) {
            try {
              if (attempt > 0) updateOverallProgress(index, 0, true);
              result = await fastUpload(file, index);
              fastError = null;
              break;
            } catch (error) {
              fastError = error;
              await new Promise((resolve) => setTimeout(resolve, 700));
            }
          }

          if (fastError) throw fastError;
        } else {
          result = await resumableUpload(file, index);
        }

        await registerUploadedFile(file, result.account, result.file, index, pendingId);
      };

      const onlyImages = files.every((file) => file.type.startsWith('image/'));
      const concurrency = Math.min(files.length, onlyImages ? 3 : 2);
      let nextIndex = 0;

      const worker = async () => {
        while (nextIndex < files.length) {
          const index = nextIndex;
          nextIndex += 1;
          await uploadOne(files[index], index);
        }
      };

      await Promise.all(
        Array.from({ length: concurrency }, () => worker()),
      );

      try {
        window.localStorage.removeItem('hn_pending_uploads');
      } catch {
        // Ignore local storage failures.
      }

      setUploadMessage(
        `${files.length} archivo${files.length === 1 ? '' : 's'} subido${files.length === 1 ? '' : 's'}.`,
      );

      void loadPrivateData();
    } catch (error) {
      setUploadMessage(error instanceof Error ? error.message : 'La subida falló.');
    } finally {
      if (wakeLock) {
        void wakeLock.release().catch(() => undefined);
      }
      setUploading(false);
    }
  }

  const viewModeName = ['LISTA', 'GRANDES', 'MEDIANAS', 'PEQUEÑAS'][viewDensity];
  const viewModeClass = ['view-list', 'view-large', 'view-medium', 'view-small'][viewDensity];

  function cycleViewMode() {
    setViewDensity((current) => ((current + 1) % 4) as 0 | 1 | 2 | 3);
  }

  function touchDistance(touches: TouchList) {
    const first = touches.item(0);
    const second = touches.item(1);
    if (!first || !second) return null;
    return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
  }

  function handleGalleryTouchStart(event: ReactTouchEvent<HTMLDivElement>) {
    if (event.touches.length !== 2) return;
    pinchDistanceRef.current = touchDistance(event.touches);
  }

  function handleGalleryTouchMove(event: ReactTouchEvent<HTMLDivElement>) {
    if (event.touches.length !== 2 || pinchDistanceRef.current === null) return;

    const distance = touchDistance(event.touches);
    if (distance === null || distance <= 0) return;

    event.preventDefault();
    const ratio = distance / pinchDistanceRef.current;

    if (ratio > 1.18) {
      setViewDensity((current) => Math.max(0, current - 1) as 0 | 1 | 2 | 3);
      pinchDistanceRef.current = distance;
    } else if (ratio < 0.84) {
      setViewDensity((current) => Math.min(3, current + 1) as 0 | 1 | 2 | 3);
      pinchDistanceRef.current = distance;
    }
  }

  function handleGalleryTouchEnd(event: ReactTouchEvent<HTMLDivElement>) {
    if (event.touches.length < 2) {
      pinchDistanceRef.current = null;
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
    setFolders([]);
    setMediaItems([]);
    setCurrentFolderKey(null);
  }

  if (publicPage) return <PublicInfoPage page={publicPage} />;

  if (!auth) {
    return <main className="gate"><small>HAVANA NICE</small><h1>CLOUD</h1><p>Cargando nube privada…</p></main>;
  }

  if (!auth.configured) {
    return (
      <main className="gate">
        <small>HAVANA NICE</small>
        <h1>CLOUD</h1>
        <p>El acceso privado todavía no está configurado.</p>
      </main>
    );
  }

  if (!auth.authenticated) {
    return (
      <main className="gate">
        <small>HAVANA NICE</small>
        <h1>CLOUD</h1>
        <p>Acceso privado al almacenamiento.</p>
        <form onSubmit={login}>
          <label htmlFor="access-password">CONTRASEÑA</label>
          <input
            id="access-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          {loginError && <div className="loginError">{loginError}</div>}
          <button type="submit">ENTRAR</button>
        </form>
      </main>
    );
  }

  return (
    <main className="shell cloudBrowser">
      <header className="cloudTopbar">
        <div className="cloudBrand">
          <small>HAVANA NICE</small>
          <h1>CLOUD</h1>
        </div>

        <div className="cloudTopActions">
          {!isInstalled && (
            <button className="installMini" onClick={() => void installApp()}>INSTALAR</button>
          )}
          <button
            className="storageBubble"
            onClick={() => setShowStorageInfo(true)}
            aria-label="Información de almacenamiento"
          >
            <span>{formatStorage(availableBytes)}</span>
            <small>LIBRE</small>
          </button>
        </div>
      </header>

      {oauthMessage === 'connected' && (
        <div className="status success">Google Drive conectado de forma segura.</div>
      )}
      {oauthMessage === 'error' && (
        <div className="status error">La conexión con Google Drive falló. Intenta de nuevo.</div>
      )}

      <section className="browserHeader">
        <div className="browserPath">
          {currentFolder && (
            <button
              className="backFolder"
              onClick={() => setCurrentFolderKey(currentFolder.parentKey)}
              aria-label="Volver a la carpeta anterior"
            >
              ←
            </button>
          )}
          <div>
            <small>{currentFolder ? 'CARPETA' : 'BIBLIOTECA'}</small>
            <h2>{currentFolder?.name || 'CLOUD'}</h2>
          </div>
        </div>
        <div className="browserHeaderActions">
          <span className="itemCount">
            {childFolders.length + visibleMedia.length} ELEMENTO{childFolders.length + visibleMedia.length === 1 ? '' : 'S'}
          </span>
          <button
            className="viewModeButton"
            onClick={cycleViewMode}
            aria-label={`Cambiar vista. Vista actual: ${viewModeName.toLowerCase()}`}
            title="Cambiar vista"
          >
            <span className="viewModeIcon" aria-hidden="true">▦</span>
            <small>{viewModeName}</small>
          </button>
        </div>
      </section>

      <section className="browserContents">
        {childFolders.map((folder) => (
          <button
            key={folder.key}
            className="folderCard"
            onClick={() => setCurrentFolderKey(folder.key)}
          >
            <span className="folderGlyph">⌑</span>
            <div>
              <b>{folder.name}</b>
              <small>CARPETA</small>
            </div>
            <span className="folderChevron">›</span>
          </button>
        ))}

        {visibleMedia.length > 0 && (
          <div
            className={`mediaCollection ${viewModeClass}`}
            onTouchStart={handleGalleryTouchStart}
            onTouchMove={handleGalleryTouchMove}
            onTouchEnd={handleGalleryTouchEnd}
            onTouchCancel={handleGalleryTouchEnd}
          >
            {visibleMedia.map((item) => (
              <article className="mediaCard visualMediaCard" key={item.key}>
                <div className="mediaPreview">
                  {item.mimeType.startsWith('video/') ? (
                    <video
                      src={`/api/media/${encodeURIComponent(item.key)}/content`}
                      poster={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                      preload="metadata"
                      muted
                      playsInline
                      controls
                    />
                  ) : (
                    <img
                      src={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                      alt={item.name}
                      loading="lazy"
                      decoding="async"
                      onError={(event) => {
                        const image = event.currentTarget;
                        const fallback = `/api/media/${encodeURIComponent(item.key)}/content`;
                        if (image.src.endsWith('/thumbnail')) {
                          image.src = fallback;
                        }
                      }}
                    />
                  )}
                </div>
                <div className="mediaInfo">
                  <b>{item.name}</b>
                  <small>{formatFileSize(item.size)}</small>
                </div>
              </article>
            ))}
          </div>
        )}

        {!childFolders.length && !visibleMedia.length && (
          <div className="emptyCloud">
            <small>{currentFolder ? 'CARPETA VACÍA' : 'TU BIBLIOTECA'}</small>
            <h2>{currentFolder ? 'Todavía no hay nada aquí.' : 'Empieza con el botón +.'}</h2>
            <p>Crea una carpeta o sube una foto. Dentro de cada carpeta funciona el mismo botón +.</p>
          </div>
        )}
      </section>

      {uploadMessage && (
        <div className={`floatingStatus ${uploadMessage.includes('subido') ? 'success' : ''}`}>
          {uploadMessage}
        </div>
      )}

      <input
        ref={uploadInputRef}
        className="hiddenUploadInput"
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.currentTarget.value = '';
          void uploadFiles(files);
        }}
      />

      {showPlusMenu && (
        <div className="fabMenu" role="menu" aria-label="Añadir">
          <button
            onClick={() => {
              setShowPlusMenu(false);
              setShowCreateFolder(true);
            }}
          >
            CREAR CARPETA
          </button>
          <button
            onClick={() => {
              setShowPlusMenu(false);
              uploadInputRef.current?.click();
            }}
            disabled={uploading}
          >
            {uploading ? 'SUBIENDO…' : 'SUBIR FOTO'}
          </button>
        </div>
      )}

      <button
        className={`fabPlus ${showPlusMenu ? 'open' : ''}`}
        onClick={() => setShowPlusMenu((current) => !current)}
        aria-label="Crear carpeta o subir foto"
      >
        +
      </button>

      {showCreateFolder && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Crear carpeta">
          <form className="modal folderModal" onSubmit={createFolder}>
            <small>NUEVA CARPETA</small>
            <h2>Crear carpeta</h2>
            <input
              autoFocus
              type="text"
              placeholder="Nombre de la carpeta"
              value={newFolderName}
              onChange={(event) => setNewFolderName(event.target.value)}
              required
            />
            <button type="submit" disabled={creatingFolder || !newFolderName.trim()}>
              {creatingFolder ? 'CREANDO…' : 'CREAR'}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setShowCreateFolder(false);
                setNewFolderName('');
              }}
            >
              CANCELAR
            </button>
          </form>
        </div>
      )}

      {showInstallHelp && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Instalar aplicación">
          <div className="modal">
            <small>INSTALAR</small>
            <h2>Instalar HAVANA NICE CLOUD</h2>
            <p>
              Si no se abrió la ventana de instalación, abre esta página directamente en Chrome,
              toca el menú de tres puntos y elige “Añadir a pantalla de inicio” o “Instalar aplicación”.
            </p>
            <button className="secondary" onClick={() => setShowInstallHelp(false)}>
              CERRAR
            </button>
          </div>
        </div>
      )}

      {showStorageInfo && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Almacenamiento">
          <div className="modal">
            <small>ALMACENAMIENTO</small>
            <h2>{formatStorage(availableBytes)} disponibles</h2>
            <div className="storageModalStats">
              <div><span>TOTAL</span><b>{formatStorage(connectedBytes)}</b></div>
              <div><span>USADO</span><b>{formatStorage(usedBytes)}</b></div>
              <div><span>LIBRE</span><b>{formatStorage(availableBytes)}</b></div>
            </div>
            <p>{googleAccounts.length} cuenta{googleAccounts.length === 1 ? '' : 's'} de Google Drive conectada{googleAccounts.length === 1 ? '' : 's'}.</p>
            <button
              disabled={!googleStatus?.configured}
              onClick={() => {
                window.location.href = '/api/oauth/google/start';
              }}
            >
              + AÑADIR GOOGLE DRIVE
            </button>
            <button className="secondary" onClick={() => setShowStorageInfo(false)}>
              CERRAR
            </button>
            <button className="secondary logoutModal" onClick={() => void logout()}>
              CERRAR SESIÓN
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
