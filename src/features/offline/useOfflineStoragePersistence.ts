import { useCallback, useEffect, useRef } from 'react';
import { requestPersistentOfflineStorage } from './storage-persistence';

/** A single owner for the storage persistence request across startup/enabling.
 * Retry after a later launch, when install status may have changed. Never
 * promise OS persistence, and never block UI or media downloads on this API.
 */
export default function useOfflineStoragePersistence(enabled: boolean): () => void {
  const attempted = useRef(false);
  const requestOnce = useCallback(() => {
    if (attempted.current) return;
    attempted.current = true;
    const storage = typeof navigator === 'undefined' ? null : navigator.storage;
    void requestPersistentOfflineStorage(storage);
  }, []);
  useEffect(() => {
    if (enabled) requestOnce();
    else attempted.current = false;
  }, [enabled, requestOnce]);
  return requestOnce;
}
