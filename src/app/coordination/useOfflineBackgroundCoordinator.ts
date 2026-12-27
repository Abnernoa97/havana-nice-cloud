import { useEffect } from 'react';
import type useAiState from '../../features/ai/useAiState';
import { type NativeUploadStatus } from '../../features/media/useNativeUploadStatus';
import type useDriveSetupState from '../../features/drive/useDriveSetupState';
import type useOfflineRuntimeState from '../../features/offline/useOfflineRuntimeState';
import type { FolderRecord } from '../../services/folder-types';
import { type GoogleStatus } from '../../services/auth-types';
import type { GoogleAccount } from '../../services/drive-types';
import type useDuplicatesState from '../../features/duplicates/useDuplicatesState';
import type { MediaRecord } from '../../services/media-types';
import { type AiReviewDetailState } from '../../features/ai/review-projection';
import { canStartAutomaticOfflineSync } from '../../features/offline/coordination';
import { canAutoSyncOnWifi } from '../../features/offline/engine';
import type { UseCloudLibraryStateValues } from './useCatalogState';
import type { UseSessionStateValues } from './useSessionState';

type UseOfflineBackgroundCoordinatorContext =
  Pick<ReturnType<typeof useAiState <AiReviewDetailState>>, 'aiPanelOpenRef' | 'aiScanning' | 'semanticIndexingRef'> &
  Pick<UseSessionStateValues, 'auth' | 'confirmedOnlineCatalogRef' | 'onlineCatalogVerified'> &
  { catalogReadOnly: boolean } &
  { uploading: boolean } &
  { driveSyncInFlightRef: { current: boolean } } &
  Pick<UseCloudLibraryStateValues, 'driveSyncing' | 'mediaItems'> &
  Pick<ReturnType<typeof useDuplicatesState>, 'duplicateBusy'> &
  { nativeUploadStatus: NativeUploadStatus | null } &
  Pick<ReturnType<typeof useOfflineRuntimeState <FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>, 'offlineAutoLastRef' | 'offlinePrefs' | 'offlineSyncActiveRef' | 'refreshOfflineOverview'> &
  { queueOfflinePhotoSync: (automatic?: boolean, nativeVideoOnly?: boolean) => void } &
  Pick<ReturnType<typeof useDriveSetupState>, 'showStorageInfo'>;

type UseOfflineBackgroundCoordinatorContextArgs = [
  aiPanelOpenRef: UseOfflineBackgroundCoordinatorContext['aiPanelOpenRef'],
  aiScanning: UseOfflineBackgroundCoordinatorContext['aiScanning'],
  auth: UseOfflineBackgroundCoordinatorContext['auth'],
  catalogReadOnly: UseOfflineBackgroundCoordinatorContext['catalogReadOnly'],
  confirmedOnlineCatalogRef: UseOfflineBackgroundCoordinatorContext['confirmedOnlineCatalogRef'],
  driveSyncInFlightRef: UseOfflineBackgroundCoordinatorContext['driveSyncInFlightRef'],
  driveSyncing: UseOfflineBackgroundCoordinatorContext['driveSyncing'],
  duplicateBusy: UseOfflineBackgroundCoordinatorContext['duplicateBusy'],
  mediaItems: UseOfflineBackgroundCoordinatorContext['mediaItems'],
  nativeUploadStatus: UseOfflineBackgroundCoordinatorContext['nativeUploadStatus'],
  offlineAutoLastRef: UseOfflineBackgroundCoordinatorContext['offlineAutoLastRef'],
  offlinePrefs: UseOfflineBackgroundCoordinatorContext['offlinePrefs'],
  offlineSyncActiveRef: UseOfflineBackgroundCoordinatorContext['offlineSyncActiveRef'],
  onlineCatalogVerified: UseOfflineBackgroundCoordinatorContext['onlineCatalogVerified'],
  queueOfflinePhotoSync: UseOfflineBackgroundCoordinatorContext['queueOfflinePhotoSync'],
  refreshOfflineOverview: UseOfflineBackgroundCoordinatorContext['refreshOfflineOverview'],
  semanticIndexingRef: UseOfflineBackgroundCoordinatorContext['semanticIndexingRef'],
  showStorageInfo: UseOfflineBackgroundCoordinatorContext['showStorageInfo'],
  uploading: UseOfflineBackgroundCoordinatorContext['uploading'],
];

export function useOfflineBackgroundCoordinator([
    aiPanelOpenRef, aiScanning, auth, catalogReadOnly, confirmedOnlineCatalogRef,
    driveSyncInFlightRef, driveSyncing, duplicateBusy, mediaItems, nativeUploadStatus,
    offlineAutoLastRef, offlinePrefs, offlineSyncActiveRef, onlineCatalogVerified, queueOfflinePhotoSync,
    refreshOfflineOverview, semanticIndexingRef, showStorageInfo, uploading,
  ]: UseOfflineBackgroundCoordinatorContextArgs) {
// region useOfflineBackgroundCoordinator
  useEffect(() => {
    if (!auth?.authenticated) return;
    // Gallery-first startup: do not let a 6,000+ key physical Offline scan
    // compete with the first online album covers and video thumbnails.
    // Profile requests an immediate real scan; airplane mode retains the
    // existing local-first behavior. An unchanged catalog is checked idle.
    const check = () => { void refreshOfflineOverview(mediaItems, false, showStorageInfo && !catalogReadOnly ? () => confirmedOnlineCatalogRef.current : undefined); };
    if (showStorageInfo || catalogReadOnly) {
      check();
      return;
    }
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(check, {timeout: 4000});
      return () => window.cancelIdleCallback(handle);
    }
    const handle = window.setTimeout(check, 1800);
    return () => window.clearTimeout(handle);
  }, [auth?.authenticated, showStorageInfo, mediaItems, catalogReadOnly, refreshOfflineOverview, onlineCatalogVerified]);

  useEffect(() => {
    if (!auth?.authenticated || catalogReadOnly || !offlinePrefs?.enabled || !offlinePrefs.autoWifi) return;
    const attempt = () => {
      // A busy phone is NOT a completed attempt. Defer silently, do not
      // consume the 15-minute cooldown; keep all manual actions unchanged.
      const now = Date.now();
      const browserWifi=canAutoSyncOnWifi();
      const nativeWifi=(() => {
        try {
          const bridge=(window as Window & {HavanaNativeUploads?: {
            isNativeVideoWifiAvailable?:()=>boolean;
          }}).HavanaNativeUploads;
          return bridge?.isNativeVideoWifiAvailable?.()===true;
        } catch { return false; }
      })();
      if (!canStartAutomaticOfflineSync({
        authenticated: auth?.authenticated === true,
        offlineMode: catalogReadOnly,
        enabled: offlinePrefs?.enabled === true,
        autoWifi: offlinePrefs?.autoWifi === true,
        confirmedWifi: browserWifi || nativeWifi,
        visible: document.visibilityState === 'visible',
        offlineSyncBusy: offlineSyncActiveRef.current,
        driveSyncBusy: driveSyncInFlightRef.current || driveSyncing,
        uploadBusy: uploading || Boolean(nativeUploadStatus?.active),
        analysisBusy: semanticIndexingRef.current || aiPanelOpenRef.current ||
          aiScanning || duplicateBusy,
        now,
        lastAttemptAt: offlineAutoLastRef.current,
      })) return;
      offlineAutoLastRef.current = now;
      if (browserWifi) queueOfflinePhotoSync(true);
      else if (nativeWifi) queueOfflinePhotoSync(true,true);
    };
    const start = window.setTimeout(attempt, 20_000);
    const repeat = window.setInterval(attempt, 15 * 60_000);
    window.addEventListener('online', attempt);
    document.addEventListener('visibilitychange', attempt);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(repeat);
      window.removeEventListener('online', attempt);
      document.removeEventListener('visibilitychange', attempt);
    };
  }, [auth?.authenticated, catalogReadOnly, offlinePrefs?.enabled, offlinePrefs?.autoWifi, mediaItems.length, uploading, nativeUploadStatus?.active, driveSyncing, aiScanning, duplicateBusy]);

// endregion useOfflineBackgroundCoordinator
}
