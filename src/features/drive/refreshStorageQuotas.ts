import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { GoogleAccount } from '../../services/drive-types';

export interface QuotaRefreshContext {
  quotaRefreshInFlightRef: RefObject<boolean>;
  quotaLastRefreshRef: RefObject<number>;
  setGoogleAccounts: Dispatch<SetStateAction<GoogleAccount[]>>;
}

/** Single existing quota refresh operation (30s cooldown, one in-flight request).
 * No new timer, polling loop, Google token, background call or storage engine.
 */
export async function runRefreshStorageQuotas(force: boolean, {
  quotaRefreshInFlightRef, quotaLastRefreshRef, setGoogleAccounts,
}: QuotaRefreshContext): Promise<void> {
    if (quotaRefreshInFlightRef.current) return;

    const now = Date.now();
    if (!force && now - quotaLastRefreshRef.current < 30_000) return;

    quotaRefreshInFlightRef.current = true;

    try {
      const response = await fetch('/api/google/accounts/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });

      if (!response.ok) return;
      const data = await response.json() as { accounts: GoogleAccount[] };
      setGoogleAccounts(data.accounts);
      quotaLastRefreshRef.current = Date.now();
    } catch {
      // The next foreground/open retries automatically.
    } finally {
      quotaRefreshInFlightRef.current = false;
    }
}
}
