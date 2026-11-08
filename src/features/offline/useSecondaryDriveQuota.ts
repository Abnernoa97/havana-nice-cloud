import { useCallback, useState } from 'react';

/** One read-only quota source: the independent OPFS Google Drive account. */
export interface SecondaryQuota {
  email: string;
  usedBytes: number;
  totalBytes: number;
  freeBytes: number;
  checkedAt: string;
}

export function useSecondaryDriveQuota() {
  const [secondaryQuota, setSecondaryQuota] = useState<SecondaryQuota | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState(false);

  const refreshQuota = useCallback(async () => {
    setQuotaLoading(true);
    try {
      const response = await fetch('/api/opfs/google/quota', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('secondary_quota_unavailable');
      const data = await response.json() as SecondaryQuota;
      if (!Number.isSafeInteger(data.usedBytes) || data.usedBytes < 0 ||
          !Number.isSafeInteger(data.totalBytes) || data.totalBytes <= 0 ||
          !Number.isSafeInteger(data.freeBytes) || data.freeBytes < 0) {
        throw new Error('secondary_quota_invalid');
      }
      setSecondaryQuota(data);
      setQuotaError(false);
    } catch {
      setSecondaryQuota(null);
      setQuotaError(true);
    } finally {
      setQuotaLoading(false);
    }
  }, []);

  return { secondaryQuota, quotaLoading, quotaError, refreshQuota };
}
