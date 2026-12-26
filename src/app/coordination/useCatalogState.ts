import { useCallback, useRef, useState } from 'react';
import type { DrimeQuota } from '../../services/drime-types';
import type { FolderRecord } from '../../services/folder-types';
import { type GoogleStatus } from '../../services/auth-types';
import type { GoogleAccount } from '../../services/drive-types';
import type { MediaRecord } from '../../services/media-types';

export function useCloudLibraryState() {
// region useCloudLibraryState
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccount[]>([]);
  const [drimeQuota, setDrimeQuota] = useState<DrimeQuota|null>(null);
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [driveSyncText, setDriveSyncText] = useState('');
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaRecord[]>([]);
// endregion useCloudLibraryState
  return {
    googleStatus, setGoogleStatus, googleAccounts, setGoogleAccounts, drimeQuota,
    setDrimeQuota, driveSyncing, setDriveSyncing, driveSyncText, setDriveSyncText,
    folders, setFolders, mediaItems, setMediaItems,
  };
}

export function useCatalogReadState() {
// region useCatalogReadState
  const privateDataReadVersionRef = useRef(0);
  const automaticCatalogReadRef = useRef<{version:number; task:Promise<MediaRecord[]|null|undefined>}|null>(null);
// endregion useCatalogReadState
  return {
    privateDataReadVersionRef, automaticCatalogReadRef,
  };
}

export function useCatalogNotificationState() {
// region useCatalogNotificationState
  // Native progress/completion and remote invalidations share ONE automatic
  // catalog refresh owner. Keep the lock across effect re-subscriptions.
  const catalogNotificationRef = useRef<{
    request: (() => void) | null; pending: boolean; pendingFresh: boolean; busy: boolean; lastAttempt: number;
  }>({ request: null, pending: false, pendingFresh: false, busy: false, lastAttempt: 0 });
  const requestUploadCatalogRefresh = useCallback(async () => {
    const owner = catalogNotificationRef.current;
    owner.pending = true;
    owner.pendingFresh = true;
    owner.request?.();
  }, []);
// endregion useCatalogNotificationState
  return {
    catalogNotificationRef, requestUploadCatalogRefresh,
  };
}
