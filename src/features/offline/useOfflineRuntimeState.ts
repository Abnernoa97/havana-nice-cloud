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
  // Reuse one trusted catalog in memory even when opt-in offline is disabled.
  // The in-memory copy is never persisted unless Smart Offline Sync is enabled.
  // Overview belongs to Offline. Preserve the exact read/error semantics
  // and stable callback consumed by the existing App sync coordinator.
  const refreshOfflineOverview = useCallback(async (items: MediaRecord[]) => {
    try {
      const settings = await offlineSettings();
      setOfflinePrefs(settings);
      const state = await offlineProgress(items);
      setOfflineStats(state);
    } catch {
      setOfflineNote('El almacenamiento offline no está disponible en este dispositivo.');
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
