import { useCallback, useRef, useState } from 'react';
import useOfflineStoragePersistence from './useOfflineStoragePersistence';
import {
  offlineSettings, offlineProgressFromInventory, readOfflineCopyInventory,
  type OfflineCopyInventory, type OfflineSettings, type OfflineProgress, type OfflineSyncProgress, type OfflineSnapshot,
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
  // One actual inventory read per cold start. Later catalog hydration
  // reprojects the same physical receipts rather than re-scanning 6000+ keys.
  const offlineCopyInventoryRef = useRef<Promise<OfflineCopyInventory> | null>(null);
  const offlineInventoryVerifiedAtRef = useRef(0);
  // Reuse one trusted catalog in memory even when opt-in offline is disabled.
  // The in-memory copy is never persisted unless Smart Offline Sync is enabled.
  // Read the actual IndexedDB receipts AND physical Cache Storage keys. This
  // is a local-only overview: never fetch Drive/Cloudflare or start downloads.
  // A new catalog can arrive while an older scan is pending. Only the newest
  // scan may publish numbers; otherwise first launch can show stale 0 / N.
  const refreshOfflineOverview = useCallback(async (items: MediaRecord[], forcePhysicalRead = false) => {
    const readId = ++offlineOverviewReadRef.current;
    // Browser storage eviction can invalidate an older index. A later visit
    // or catalog refresh after 60s rechecks physical Cache Storage keys.
    // Sync, clear and verified delete force a new physical inventory now.
    const expired = offlineInventoryVerifiedAtRef.current > 0 &&
      Date.now() - offlineInventoryVerifiedAtRef.current > 60_000;
    if (forcePhysicalRead || !offlineCopyInventoryRef.current || expired) {
      const promise = readOfflineCopyInventory();
      offlineCopyInventoryRef.current = promise;
      offlineInventoryVerifiedAtRef.current = 0;
      void promise.then(() => {
        if (offlineCopyInventoryRef.current === promise) {
          offlineInventoryVerifiedAtRef.current = Date.now();
        }
      }, () => {
        if (offlineCopyInventoryRef.current === promise) offlineCopyInventoryRef.current = null;
      });
    }
    try {
      // Read settings concurrently with the phone's physical inventory.
      // No network access, no downloads, no persisted/simulated counter.
      const [settings, inventory] = await Promise.all([
        offlineSettings(),
        offlineCopyInventoryRef.current!,
      ]);
      const state = offlineProgressFromInventory(items, settings, inventory);
      if (readId !== offlineOverviewReadRef.current) return;
      setOfflinePrefs(settings);
      setOfflineStats(state);
      setOfflineNote(current => current === 'El almacenamiento offline no está disponible en este dispositivo.' ? '' : current);
    } catch {
      if (readId === offlineOverviewReadRef.current) {
        setOfflineNote('El almacenamiento offline no está disponible en este dispositivo.');
      }
    }
  }, []);
  const invalidateOfflineOverview = useCallback(() => {
    ++offlineOverviewReadRef.current;
    offlineCopyInventoryRef.current = null;
    offlineInventoryVerifiedAtRef.current = 0;
  }, []);
  const liveCatalogRef = useRef<{
    data: OfflineSnapshot<F, M, A, G>;
    etag: string | null;
  } | null>(null);
  return {
    refreshOfflineOverview,
    invalidateOfflineOverview,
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
