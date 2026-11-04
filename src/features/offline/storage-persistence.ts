/** Best-effort origin storage retention for an opted-in Offline library.
 * `persisted()` can become true after PWA installation, even if the browser
 * denied `persist()` when Offline was first enabled. Never delete, migrate
 * or alter the private catalog, cache or receipts here.
 */
export interface OfflineStoragePersistencePort {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
}
export type OfflinePersistenceResult = 'already' | 'granted' | 'denied' | 'unavailable';

export async function requestPersistentOfflineStorage(
  storage: OfflineStoragePersistencePort | null | undefined,
): Promise<OfflinePersistenceResult> {
  if (!storage || typeof storage.persist !== 'function') return 'unavailable';
  try {
    if (typeof storage.persisted === 'function' && await storage.persisted()) {
      return 'already';
    }
  } catch {
    // Some WebViews omit or reject persisted() yet still support persist().
  }
  try {
    return (await storage.persist()) === true ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}
