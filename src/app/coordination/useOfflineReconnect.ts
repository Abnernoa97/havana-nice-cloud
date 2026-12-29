import { useEffect } from 'react';
import { clearThumbnailManifest } from '../../features/offline/thumbnails';
import { clearDrimeSessionThumbnails } from '../../services/drime-thumbnail-memory';
import { type AuthStatus } from '../../services/auth-types';
import type { MediaRecord } from '../../services/media-types';
import type { UseSessionStateValues } from './useSessionState';

type UseOfflineReconnectContext =
  Pick<UseSessionStateValues, 'auth' | 'awaitingOnlineSession' | 'cloudQuotaUntilRef' | 'confirmedOnlineCatalogRef' | 'setAuth' | 'setCatalogRecovery' | 'setFileSessionConfirmed' | 'setOfflineConnectionInfo' | 'setOfflineMode' | 'setOnlineCatalogVerified'> &
  { catalogReadOnly: boolean } &
  { clearStartupIndex: () => void } &
  { loadPrivateData: (recoverNativeView?: boolean) => Promise<MediaRecord[] | null | undefined> };

type UseOfflineReconnectContextArgs = [
  auth: UseOfflineReconnectContext['auth'],
  awaitingOnlineSession: UseOfflineReconnectContext['awaitingOnlineSession'],
  catalogReadOnly: UseOfflineReconnectContext['catalogReadOnly'],
  clearStartupIndex: UseOfflineReconnectContext['clearStartupIndex'],
  cloudQuotaUntilRef: UseOfflineReconnectContext['cloudQuotaUntilRef'],
  confirmedOnlineCatalogRef: UseOfflineReconnectContext['confirmedOnlineCatalogRef'],
  loadPrivateData: UseOfflineReconnectContext['loadPrivateData'],
  setAuth: UseOfflineReconnectContext['setAuth'],
  setCatalogRecovery: UseOfflineReconnectContext['setCatalogRecovery'],
  setFileSessionConfirmed: UseOfflineReconnectContext['setFileSessionConfirmed'],
  setOfflineConnectionInfo: UseOfflineReconnectContext['setOfflineConnectionInfo'],
  setOfflineMode: UseOfflineReconnectContext['setOfflineMode'],
  setOnlineCatalogVerified: UseOfflineReconnectContext['setOnlineCatalogVerified'],
];

export function useOfflineReconnect([
    auth, awaitingOnlineSession, catalogReadOnly, clearStartupIndex, cloudQuotaUntilRef,
    confirmedOnlineCatalogRef, loadPrivateData, setAuth, setCatalogRecovery, setFileSessionConfirmed,
    setOfflineConnectionInfo, setOfflineMode, setOnlineCatalogVerified,
  ]: UseOfflineReconnectContextArgs) {
// region useOfflineReconnect
  useEffect(() => {
    if (!auth?.authenticated || awaitingOnlineSession || !catalogReadOnly) return;
    let disposed = false;
    let reconnectInProgress = false;
    let lastAttemptAt = 0;
    let failedAttempts = 0;
    let retryTimer: number | null = null;
    // The reconnect probe belongs to this effect lifecycle: abort it when
    // leaving Offline, logging out or unmounting, without touching photo sync.
    let activeReconnectController: AbortController | null = null;

    const reconnect = () => {
      if (disposed || reconnectInProgress || document.visibilityState === 'hidden') return;
      if (!navigator.onLine) return;
      // Even an exhausted SQL quota cannot suppress this session/network probe.
      // Android can fire "online" before Wi-Fi actually routes traffic. A failed
      // probe must not impose the old 90-second blackout on every later event.
      if (Date.now() - lastAttemptAt < 2_500) return;
      lastAttemptAt = Date.now();
      reconnectInProgress = true;
      let authReachable = false;
      let resolved = false;
      const controller = new AbortController();
      activeReconnectController = controller;
      const timeout = window.setTimeout(() => controller.abort(), 9_000);
      void fetch('/api/auth/status', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      }).then(async response => {
        if (disposed) return;
        authReachable = true;
        if (!response.ok && response.status!==401 && response.status!==403) {
          setOfflineConnectionInfo('Sesión: HTTP ' + response.status);
          return;
        }
        const status:AuthStatus = response.ok ? await response.json() as AuthStatus : {configured:true,authenticated:false};
        if (!status.authenticated) {
          confirmedOnlineCatalogRef.current=false;
          if(window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()===true)
            await (await import('../../features/offline/native-offline-access')).revokeNativeOfflineAccess().catch(()=>undefined);
          if(disposed)return;
          setFileSessionConfirmed(false);
          setCatalogRecovery(false);
          clearStartupIndex();
          setOfflineConnectionInfo('Sesión no autenticada · recuperación de acceso necesaria');
          confirmedOnlineCatalogRef.current=false;
          setOnlineCatalogVerified(null);
          clearDrimeSessionThumbnails();
          clearThumbnailManifest();
          setAuth(status);
          setOfflineMode(false);
          resolved = true;
          return;
        }
        setFileSessionConfirmed(true);
        setOfflineMode(false);
        // Keep administrative operations guarded until a fresh catalog succeeds.
        setCatalogRecovery(true);
        if(Date.now()<cloudQuotaUntilRef.current){
          setOfflineConnectionInfo('Catálogo: límite diario de Cloudflare SQL · se conserva la última vista verificada.');
          resolved=true;
          return;
        }
        setOfflineConnectionInfo('Sesión confirmada · consultando catálogo…');
        // Only a verified 200/304 can reopen online mutations. Images remain
        // usable from their existing local cache during an interrupted probe.
        const items = window.HavanaNativeUploads?.isAvailable?.()
          ? await loadPrivateData(true) : await loadPrivateData();
        resolved = items !== null;
      }).catch((error: unknown) => {
        if (disposed) return;
        if(!authReachable){setOfflineMode(true);setFileSessionConfirmed(false);}
        const kind = controller.signal.aborted ? 'tiempo de espera agotado (9 s)' :
          error instanceof Error ? error.name : 'error de red';
        setOfflineConnectionInfo('Sesión: sin respuesta · ' + kind);
      }).finally(() => {
        window.clearTimeout(timeout);
        if (activeReconnectController === controller) activeReconnectController = null;
        reconnectInProgress = false;
        if (disposed || resolved) return;
        // Retry only while the offline screen is active. Auth probes are cheap;
        // once the server answers, slow down catalog retries to protect D.O.
        // free-tier reads when the backend is reachable but the catalog fails.
        failedAttempts += 1;
        const baseDelay = authReachable ? 45_000 : 4_000;
        const maxDelay = authReachable ? 180_000 : 30_000;
        const delay = Math.min(baseDelay * 2 ** Math.min(failedAttempts - 1, 3), maxDelay);
        if (retryTimer !== null) window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          reconnect();
        }, delay);
      });
    };
    // Resume and connectivity events wake the same recovery path; short
    // bounded retries also cover Android WebViews that emit no second event.
    const onVisible = () => {
      if (document.visibilityState === 'visible') reconnect();
    };
    const first = window.setTimeout(reconnect, 600);
    const interval = window.setInterval(reconnect, 15 * 60_000);
    window.addEventListener('online', reconnect);
    window.addEventListener('focus', reconnect);
    window.addEventListener('pageshow', reconnect);
    window.addEventListener('hn-native-catalog-resume', reconnect);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      activeReconnectController?.abort();
      activeReconnectController = null;
      window.clearTimeout(first);
      window.clearInterval(interval);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('focus', reconnect);
      window.removeEventListener('pageshow', reconnect);
      window.removeEventListener('hn-native-catalog-resume', reconnect);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [auth?.authenticated, awaitingOnlineSession, catalogReadOnly, loadPrivateData]);
// endregion useOfflineReconnect
}
