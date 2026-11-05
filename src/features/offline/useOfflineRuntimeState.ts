import { useCallback, useRef, useState } from 'react';
import useOfflineStoragePersistence from './useOfflineStoragePersistence';
import {
  offlineSettings, offlineProgress,
  type OfflineSettings, type OfflineProgress, type OfflineSyncProgress, type OfflineSnapshot,
} from './engine';
import type { MediaRecord } from '../../services/media-types';

/** Owns offline state and cancellation refs only. Original sync, receipt,
 * Drive catalog and cache writers retain their single existing implementation.
 */
export default function useOfflineRuntimeState<F, M, A, G>(authenticated: boolean) {
  const [offlinePrefs, setOfflinePrefs] = useState<(OfflineSettings & {lastSyncedAt: string | null}) | null>(null);
  // One best-effort persistence request on re-opening an already opted-in PWA.
  // No data migration, cache deletion or additional sync pass.
  const requestOfflinePersistence = useOfflineStoragePersistence(
    authenticated && offlinePrefs?.enabled === true,
  );
  const [offlineStats, setOfflineStats] = useState<OfflineProgress | null>(null);
  const [offlineSyncDetail, setOfflineSyncDetail] = useState<OfflineSyncProgress | null>(null);
  const [offlineNote, setOfflineNote] = useState('');
  const offlineAbortRef = useRef<AbortController | null>(null);
  const offlineSyncActiveRef = useRef(false);
  const offlineAutoLastRef = useRef(0);
  const offlineSyncTaskRef = useRef<Promise<void> | null>(null);
  const offlineCatalogSaveRef = useRef<Promise<void>>(Promise.resolve());
  const offlineOverviewReadRef = useRef(0);
  // Reuse one trusted catalog in memory even when opt-in offline is disabled.
  // The in-memory copy is never persisted unless Smart Offline Sync is enabled.
  // Read the actual IndexedDB receipts AND physical Cache Storage keys. This
  // is a local-only overview: never fetch Drive/Cloudflare or start downloads.
  // A new catalog can arrive while an older scan is pending. Only the newest
  // scan may publish numbers; otherwise first launch can show stale 0 / N.
  const refreshOfflineOverview = useCallback(async (items: MediaRecord[]) => {
    const readId = ++offlineOverviewReadRef.current;
    try {
      const settings = await offlineSettings();
      const state = await offlineProgress(items, settings);
      if (readId !== offlineOverviewReadRef.current) return;
      setOfflinePrefs(settings);
      setOfflineStats(state);
    } catch {
      if (readId === offlineOverviewReadRef.current) {
        setOfflineNote('El almacenamiento offline no está disponible en este dispositivo.');
      }
    }
  }, []);
  const liveCatalogRef = useRef<{
    data: OfflineSnapshot<F, M, A, G>;
    etag: string | null;
  } | null>(null);
  return {
    refreshOfflineOverview,
    requestOfflinePersistence,
    offlinePrefs,
    setOfflinePrefs,
    offlineStats,
    setOfflineStats,
    offlineSyncDetail,
    setOfflineSyncDetail,
    offlineNote,
    setOfflineNote,
    offlineAbortRef,
    offlineSyncActiveRef,
    offlineAutoLastRef,
    offlineSyncTaskRef,
    offlineCatalogSaveRef,
    liveCatalogRef,
  };
}
