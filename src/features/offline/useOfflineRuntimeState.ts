import { useCallback, useRef, useState } from 'react';
import useOfflineStoragePersistence from './useOfflineStoragePersistence';
import {
  offlineSettings, offlineProgressFromInventory, readOfflineCopyInventory,
  recoverMissingOfflinePhotoReceipts,
  recoverNativeOfflineMetadata,
  loadLastVerifiedOfflineOverview, saveLastVerifiedOfflineOverview,
  type OfflineCopyInventory, type OfflineSettings, type OfflineProgress, type OfflineSyncProgress, type OfflineSnapshot,
} from './engine';
import type { MediaRecord } from '../../services/media-types';

/** Owns offline state and cancellation refs only. Original sync, receipt,
 * Drive catalog and cache writers retain their single existing implementation.
 */
export default function useOfflineRuntimeState<F, M extends MediaRecord, A, G>(authenticated: boolean) {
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
  const liveCatalogRef = useRef<{
    data: OfflineSnapshot<F, M, A, G>;
    etag: string | null;
  } | null>(null);
  const offlineOverviewReadRef = useRef(0);
  const receiptRecoveryAttempted = useRef(false);
  const recoveredNativeInventories = useRef(new WeakSet<OfflineCopyInventory>());
  // One actual inventory read per cold start. Later catalog hydration
  // reprojects the same physical receipts rather than re-scanning 6000+ keys.
  const offlineCopyInventoryRef = useRef<Promise<OfflineCopyInventory> | null>(null);
  const offlineInventoryVerifiedAtRef = useRef(0);
  // A verified local catalog can begin inspecting its actual device copies
  // while the network is still checking authentication. Prewarm never sets
  // UI numbers and never contacts the server, writes data or downloads media.
  // Cache Storage keys + IndexedDB receipts are read only once per physical
  // inventory, and authentication is still required to display the results.
  const prewarmOfflineCopyInventory = useCallback((): Promise<OfflineCopyInventory> => {
    if (offlineCopyInventoryRef.current) return offlineCopyInventoryRef.current;
    const promise = readOfflineCopyInventory();
    offlineCopyInventoryRef.current = promise;
    offlineInventoryVerifiedAtRef.current = 0;
    void promise.then(() => {
      if (offlineCopyInventoryRef.current === promise) {
        offlineInventoryVerifiedAtRef.current = Date.now();
      }
    }, () => {
      if (offlineCopyInventoryRef.current === promise) {
        offlineCopyInventoryRef.current = null;
      }
    });
    return promise;
  }, []);

  // Keep only readings from the latest catalog; never publish stale 0 / N.
  const refreshOfflineOverview = useCallback(async (items: MediaRecord[], forcePhysicalRead = false, authorized?:()=>boolean) => {
    const readId = ++offlineOverviewReadRef.current;
    // Browser eviction can invalidate a scan over time; writers/explicit
    // clears demand a new physical verification immediately.
    const expired = offlineInventoryVerifiedAtRef.current > 0 &&
      Date.now() - offlineInventoryVerifiedAtRef.current > 60_000;
    if (forcePhysicalRead || expired) {
      offlineCopyInventoryRef.current = null;
      offlineInventoryVerifiedAtRef.current = 0;
    }
    const inventoryPromise = prewarmOfflineCopyInventory();
    try {
      // Tiny private IndexedDB checkpoint and settings read in parallel with
      // physical receipt/key scan. "previous" is explicitly time-qualified;
      // no checkpoint ever grants access or substitutes the current verifier.
      const [settings, previous] = await Promise.all([
        offlineSettings(),
        forcePhysicalRead ? Promise.resolve(null) : loadLastVerifiedOfflineOverview(items),
      ]);
      if (readId !== offlineOverviewReadRef.current) return;
      setOfflinePrefs(settings);
      if (settings.enabled && previous) {
        setOfflineStats({
          ...previous.progress, maxBytes: settings.maxBytes, enabled: true,
          autoWifi: settings.autoWifi, lastSyncedAt: settings.lastSyncedAt,
        });
      } else if (!settings.enabled) {
        setOfflineStats(null);
      }
      let inventory = await inventoryPromise.catch(async error => {
        if (!settings.enabled || !authorized?.() || readId !== offlineOverviewReadRef.current) throw error;
        return (await import('./native-catalog-admission')).recoverProfileInventory({liveCatalogRef,offlineCatalogSaveRef},
          () => readId === offlineOverviewReadRef.current && authorized() && !offlineSyncActiveRef.current,
          prewarmOfflineCopyInventory,error);
      });
      if (readId !== offlineOverviewReadRef.current) return;
      if (settings.enabled && inventory.native && !recoveredNativeInventories.current.has(inventory)) {
        const restored = await recoverNativeOfflineMetadata(inventory,()=>readId===offlineOverviewReadRef.current,settings.maxBytes).catch(()=>null);
        if (readId !== offlineOverviewReadRef.current) return;
        if (restored !== null) recoveredNativeInventories.current.add(inventory);
        if (restored && restored>0)
          setOfflineNote(restored+' copias Android reconocidas al recuperar el índice local.');
      }
      if (settings.enabled && !receiptRecoveryAttempted.current &&
          inventory.cachedUrls.size > inventory.all.length) {
        receiptRecoveryAttempted.current = true;
        const restored = await recoverMissingOfflinePhotoReceipts(() => readId === offlineOverviewReadRef.current);
        if (readId !== offlineOverviewReadRef.current) { receiptRecoveryAttempted.current = false; return; }
        if (restored > 0) {
          offlineCopyInventoryRef.current = null;
          inventory = await prewarmOfflineCopyInventory();
          setOfflineNote(restored + ' miniaturas reconocidas desde las copias existentes.');
        }
      }
      const state = offlineProgressFromInventory(items, settings, inventory);
      if (readId !== offlineOverviewReadRef.current) return;
      const verifiedAt = new Date().toISOString();
      setOfflineStats(state);
      setOfflineNote(current => current==='Inventario offline no confirmado.' ? '' : current);
      // The only checkpoint writer follows the canonical physical verifier.
      // It is read-only display metadata, not a second offline sync engine.
      if (state.enabled) void saveLastVerifiedOfflineOverview(items, state, verifiedAt);
    } catch {
      if (readId === offlineOverviewReadRef.current) {
        setOfflineStats(null);
        setOfflineNote('Inventario offline no confirmado.');
      }
    }
  }, [prewarmOfflineCopyInventory]);
  const invalidateOfflineOverview = useCallback(() => {
    ++offlineOverviewReadRef.current;
    offlineCopyInventoryRef.current = null;
    offlineInventoryVerifiedAtRef.current = 0;
  }, []);
  return {
    refreshOfflineOverview,
    prewarmOfflineCopyInventory,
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
