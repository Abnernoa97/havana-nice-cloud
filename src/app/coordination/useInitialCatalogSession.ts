import { useEffect } from 'react';
import { hasReadableCatalogShape, hasVerifiedBootstrapCatalog } from '../../services/catalog-conditional-version';
import { clearThumbnailManifest } from '../../features/offline/thumbnails';
import type useOfflineRuntimeState from '../../features/offline/useOfflineRuntimeState';
import type { FolderRecord } from '../../services/folder-types';
import { clearDrimeSessionThumbnails } from '../../services/drime-thumbnail-memory';
import { type AuthStatus, type GoogleStatus } from '../../services/auth-types';
import type { GoogleAccount } from '../../services/drive-types';
import type { MediaRecord } from '../../services/media-types';
import { loadOfflineCatalog, loadOfflineCatalogVersion, offlineSettings, loadOnlineStartupCatalog, type OfflineSnapshot } from '../../features/offline/engine';
import type { UseCloudLibraryStateValues } from './useCatalogState';
import type { UseSessionStateValues } from './useSessionState';

type UseInitialCatalogSessionContext =
  Pick<UseSessionStateValues, 'auth' | 'catalogProofRef' | 'confirmedOnlineCatalogRef' | 'onlineStartupIndexRef' | 'onlineStartupSavedEtagRef' | 'setAuth' | 'setAwaitingOnlineSession' | 'setCatalogRecovery' | 'setFileSessionConfirmed' | 'setOfflineMode' | 'setOnlineCatalogVerified'> &
  { clearStartupIndex: () => void } &
  Pick<ReturnType<typeof useOfflineRuntimeState <FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>, 'liveCatalogRef' | 'setOfflinePrefs'> &
  { loadPrivateData: (recoverNativeView?: boolean) => Promise<MediaRecord[] | null | undefined> } &
  Pick<UseCloudLibraryStateValues, 'setFolders' | 'setGoogleAccounts' | 'setGoogleStatus' | 'setMediaItems'>;

type UseInitialCatalogSessionContextArgs = [
  auth: UseInitialCatalogSessionContext['auth'],
  catalogProofRef: UseInitialCatalogSessionContext['catalogProofRef'],
  clearStartupIndex: UseInitialCatalogSessionContext['clearStartupIndex'],
  confirmedOnlineCatalogRef: UseInitialCatalogSessionContext['confirmedOnlineCatalogRef'],
  liveCatalogRef: UseInitialCatalogSessionContext['liveCatalogRef'],
  loadPrivateData: UseInitialCatalogSessionContext['loadPrivateData'],
  onlineStartupIndexRef: UseInitialCatalogSessionContext['onlineStartupIndexRef'],
  onlineStartupSavedEtagRef: UseInitialCatalogSessionContext['onlineStartupSavedEtagRef'],
  setAuth: UseInitialCatalogSessionContext['setAuth'],
  setAwaitingOnlineSession: UseInitialCatalogSessionContext['setAwaitingOnlineSession'],
  setCatalogRecovery: UseInitialCatalogSessionContext['setCatalogRecovery'],
  setFileSessionConfirmed: UseInitialCatalogSessionContext['setFileSessionConfirmed'],
  setFolders: UseInitialCatalogSessionContext['setFolders'],
  setGoogleAccounts: UseInitialCatalogSessionContext['setGoogleAccounts'],
  setGoogleStatus: UseInitialCatalogSessionContext['setGoogleStatus'],
  setMediaItems: UseInitialCatalogSessionContext['setMediaItems'],
  setOfflineMode: UseInitialCatalogSessionContext['setOfflineMode'],
  setOfflinePrefs: UseInitialCatalogSessionContext['setOfflinePrefs'],
  setOnlineCatalogVerified: UseInitialCatalogSessionContext['setOnlineCatalogVerified'],
];

export function useInitialCatalogSession([
    auth, catalogProofRef, clearStartupIndex, confirmedOnlineCatalogRef, liveCatalogRef,
    loadPrivateData, onlineStartupIndexRef, onlineStartupSavedEtagRef, setAuth, setAwaitingOnlineSession,
    setCatalogRecovery, setFileSessionConfirmed, setFolders, setGoogleAccounts, setGoogleStatus,
    setMediaItems, setOfflineMode, setOfflinePrefs, setOnlineCatalogVerified,
  ]: UseInitialCatalogSessionContextArgs) {
// region useInitialCatalogSession
  useEffect(() => {
    void (async () => {
      // Begin the online session check before waiting on IndexedDB catalog
      // hydration. Its result is consumed through the same existing auth
      // gate; no thumbnail, profile or private API access is granted early.
      const requestInitialSession = async (): Promise<AuthStatus> => {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 9000);
        try {
          const response = await fetch('/api/auth/status', {
            credentials: 'same-origin', signal: controller.signal,
          });
          if((response.status===401||response.status===403)&&window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()===true)
            return {configured:true,authenticated:false};
          if (!response.ok) throw Error('session_check_failed');
          return await response.json() as AuthStatus;
        } finally { window.clearTimeout(timeout); }
      };
      // Resolve rejection into a result so IndexedDB completion cannot
      // produce an unhandled promise rejection before we consume the check.
      const onlineSessionCheck = navigator.onLine
        ? requestInitialSession().then(
          status => ({ok: true as const, status}),
          error => ({ok: false as const, error}),
        ) : null;
      const credentialScope=window.HavanaNativeUploads?.supportsNativeDeviceCredential?.()===true
        ? import('../../features/offline/native-device-credential').then(port=>({port,ticket:port.credentialGeneration()})).catch(()=>null) : Promise.resolve(null);
      // Read the online launch index concurrently with the session request.
      const onlineIndexRead=navigator.onLine?loadOnlineStartupCatalog<OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>().catch(()=>null):Promise.resolve(null);
      // Render the already verified phone catalog IMMEDIATELY, whether
      // Android reports Wi-Fi or not. Authentication is then checked silently.
      // Nothing here downloads photos or turns on offline storage for opt-outs.
      // The online index is deliberately lightweight and already verified.
      // Do not block a normal online cold start on reconstructing the much
      // larger native/offline catalog if this index is usable. Still require
      // the existing server session before exposing the online index.
      let fastIndexTimeout: number | undefined;
      const startupIndex = navigator.onLine ? await Promise.race([
        onlineIndexRead,
        new Promise<null>(resolve => { fastIndexTimeout = window.setTimeout(() => resolve(null), 100); }),
      ]).finally(() => window.clearTimeout(fastIndexTimeout)) : null;
      const fastOnlineIndex = navigator.onLine && startupIndex &&
        hasVerifiedBootstrapCatalog(startupIndex.data, startupIndex.etag) ? startupIndex : null;
      const previous = fastOnlineIndex ? null : await loadOfflineCatalogVersion<
        OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>
      >().catch(() => null);
      const cached = previous?.data;
      if (cached && hasReadableCatalogShape(cached)) {
        liveCatalogRef.current = previous;
        // The saved catalog is allowed only under the existing opt-in and
        // authentication rules. Don't block the ONLINE first gallery paint
        // on Offline settings or a scan of thousands of cache keys.
        const offlinePrefsRead = offlineSettings().catch(() => null);
        if (navigator.onLine) {
          void offlinePrefsRead.then(prefs => { if (prefs) setOfflinePrefs(prefs); });
        } else {
          const prefs = await offlinePrefsRead;
          if (prefs) setOfflinePrefs(prefs);
        }
        // Withhold online thumbnail requests while restoring an existing
        // offline catalog; the server still must confirm session/canonical
        // catalog before a local-first image can be exposed.
        if (navigator.onLine) setAwaitingOnlineSession(true);
        setAuth({ configured: true, authenticated: true });
        setOfflineMode(!navigator.onLine);
        setGoogleStatus(cached.google);
        setGoogleAccounts(cached.accounts);
        setFolders(cached.folders);
        setMediaItems(cached.items);
        if (!navigator.onLine) return;
      }
      // Only a confirmed live session can expose the separate online index.
      const restoreOnlineStartupIndex=async()=>{
        const saved=await onlineIndexRead;
        const verifiedSaved=saved&&hasVerifiedBootstrapCatalog(saved.data,saved.etag)?saved:null;
        onlineStartupSavedEtagRef.current=verifiedSaved?.etag??null;
        const index=verifiedSaved?verifiedSaved:
          previous&&hasVerifiedBootstrapCatalog(previous.data,previous.etag)?previous:null;
        if(!navigator.onLine||!index)return;
        setAwaitingOnlineSession(true);
        setCatalogRecovery(true);
        liveCatalogRef.current=index;
        catalogProofRef.current=verifiedSaved===index&&verifiedSaved.etag&&verifiedSaved.snapshotProof
          ? {data:index.data,etag:verifiedSaved.etag,proof:verifiedSaved.snapshotProof}:null;
        onlineStartupIndexRef.current=true;
        setOfflineMode(!navigator.onLine);
        setGoogleStatus(index.data.google);
        setGoogleAccounts(index.data.accounts);
        setFolders(index.data.folders);
        setMediaItems(index.data.items);
      };
      let sessionRefused=false;
      try {
        const sessionCheck = await (onlineSessionCheck ?? requestInitialSession().then(
          status => ({ok: true as const, status}),
          error => ({ok: false as const, error}),
        ));
        if (!sessionCheck.ok) throw sessionCheck.error;
        const status = sessionCheck.status;

        if (status.authenticated) {
          await restoreOnlineStartupIndex();
          setOfflineMode(!navigator.onLine);
          setFileSessionConfirmed(true);
          setAuth(status);
          try { await loadPrivateData(); }
          finally { setAwaitingOnlineSession(false); }
          void credentialScope.then(scope=>scope?.port.migrateDeviceCredential(scope.ticket)).catch(()=>undefined);
          return;
        }

        sessionRefused=window.HavanaNativeUploads?.supportsNativeDeviceCredential?.()===true;
        if (window.HavanaNativeUploads?.isAvailable?.()) {
          const scope=await credentialScope;
          if(sessionRefused&&!scope)throw Error('native_credential_unconfirmed');
          const nativeCredential=scope?.port;
          const token = scope?await scope.port.readDeviceCredential(scope.ticket):window.localStorage.getItem('hn_trusted_device_token');

          if (token) {
            const trustedResponse = await fetch('/api/auth/device', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ token }),
            });

            if (trustedResponse.ok) {
              const trusted = await trustedResponse.json() as {
                ok: boolean;
                deviceToken?: string;
              };

              if(scope&&scope.ticket!==scope.port.credentialGeneration())return;
              sessionRefused=false;
              if (trusted.deviceToken) {
                if(scope)await scope.port.saveDeviceCredential(trusted.deviceToken,scope.ticket).catch(()=>undefined);
                else window.localStorage.setItem('hn_trusted_device_token', trusted.deviceToken);
              }

              if(scope&&scope.ticket!==scope.port.credentialGeneration())return;
              await restoreOnlineStartupIndex();
              setOfflineMode(!navigator.onLine);
              setFileSessionConfirmed(true);
              setAuth({ configured: true, authenticated: true });
              try { await loadPrivateData(); }
              finally { setAwaitingOnlineSession(false); }
              return;
            }

            if(nativeCredential){
              if(scope&&scope.ticket===scope.port.credentialGeneration()&&(trustedResponse.status===401||trustedResponse.status===403))await nativeCredential.revokeDeviceCredential();
            }else window.localStorage.removeItem('hn_trusted_device_token');
          }
        }

        if(sessionRefused&&window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()===true)
          await (await import('../../features/offline/native-offline-access')).revokeNativeOfflineAccess().catch(()=>undefined);
        liveCatalogRef.current = null; catalogProofRef.current = null;
        confirmedOnlineCatalogRef.current=false;
        setOnlineCatalogVerified(null);
        clearDrimeSessionThumbnails();
        clearThumbnailManifest();
        clearStartupIndex();
        setFileSessionConfirmed(false);
        setAwaitingOnlineSession(false);
        if(sessionRefused){setMediaItems([]);setFolders([]);setGoogleAccounts([]);}
        setAuth(status);
      } catch {
        setAwaitingOnlineSession(false);
        // Offline access is explicit opt-in on this device. Never override an
        // authoritative unauthenticated server response with a local snapshot.
        try {
          if(sessionRefused)throw Error('session_refused');
          const cached = await loadOfflineCatalog<OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>();
          if (cached && hasReadableCatalogShape(cached)) {
            setAuth({configured: true, authenticated: true});
            setOfflineMode(true);
            setGoogleStatus(cached.google);
            setGoogleAccounts(cached.accounts);
            setFolders(cached.folders);
            setMediaItems(cached.items);
            return;
          }
        } catch { /* Offline storage may not be available. */ }
        if(sessionRefused){
          if(window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()===true)
            await (await import('../../features/offline/native-offline-access')).revokeNativeOfflineAccess().catch(()=>undefined);
          liveCatalogRef.current=null;catalogProofRef.current=null;confirmedOnlineCatalogRef.current=false;
          setOnlineCatalogVerified(null);clearDrimeSessionThumbnails();clearThumbnailManifest();clearStartupIndex();
          setFileSessionConfirmed(false);setMediaItems([]);setFolders([]);setGoogleAccounts([]);
        }
        setAuth({ configured: true, authenticated: false });
      }
    })();
  }, [loadPrivateData]);
// endregion useInitialCatalogSession
}

