import { useEffect } from 'react';
import type { AuthStatus } from '../../services/auth-types';
import type { MediaRecord } from '../../services/media-types';

/** The single online-session revalidation watcher (same 5min gate, 60s tick,
 * 9s abort and visibility listener). It does not read photos or write cache.
 * The App still owns the revoke operation and its protected state transitions.
 */
export default function useOnlineSessionVerification(
  authenticated: boolean | undefined,
  verifiedCatalog: Map<string, MediaRecord> | null,
  offlineMode: boolean,
  onSessionDenied: (status: AuthStatus | null) => void,
) {
    useEffect(() => {
      if (!authenticated || !verifiedCatalog || offlineMode) return;
      let disposed = false;
      let checking = false;
      let last = Date.now();
      const verify = () => {
        if (checking || disposed || document.visibilityState !== 'visible' ||
            Date.now() - last < 5 * 60_000) return;
        last = Date.now();
        checking = true;
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 9000);
        void fetch('/api/auth/status', {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        }).then(async response => {
          if (disposed) return;
          if (response.status === 401 || response.status === 403) {
            onSessionDenied(null);
            return;
          }
          if (!response.ok) return; // Network errors use existing offline flow.
          const status = await response.json() as AuthStatus;
          if (!disposed && !status.authenticated) {
            onSessionDenied(status);
          }
        }).catch(() => undefined).finally(() => {
          window.clearTimeout(timeout);
          checking = false;
        });
      };
      const id = window.setInterval(verify, 60_000);
      document.addEventListener('visibilitychange', verify);
      return () => {
        disposed = true;
        window.clearInterval(id);
        document.removeEventListener('visibilitychange', verify);
      };
    }, [authenticated, verifiedCatalog, offlineMode]);
}
