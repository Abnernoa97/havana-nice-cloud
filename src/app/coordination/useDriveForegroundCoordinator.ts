import { useEffect } from 'react';
import type useAiState from '../../features/ai/useAiState';
import { type NativeUploadStatus } from '../../features/media/useNativeUploadStatus';
import { dueAutoDriveAccounts, driveBaselineScope, ensureDriveBaseline, type DriveBaselineEntry } from '../../features/drive/schedule';
import useDriveInteractionActivity from '../../features/drive/useDriveInteractionActivity';
import type useOfflineRuntimeState from '../../features/offline/useOfflineRuntimeState';
import type { FolderRecord } from '../../services/folder-types';
import { type GoogleStatus } from '../../services/auth-types';
import type { GoogleAccount } from '../../services/drive-types';
import type useDuplicatesState from '../../features/duplicates/useDuplicatesState';
import type { MediaRecord } from '../../services/media-types';
import { type AiReviewDetailState } from '../../features/ai/review-projection';
import type { UseCloudLibraryStateValues } from './useCatalogState';
import type { UseSessionStateValues } from './useSessionState';

type UseDriveForegroundCoordinatorContext =
  Pick<ReturnType<typeof useAiState <AiReviewDetailState>>, 'aiPanelOpenRef' | 'aiScanning' | 'semanticIndexingRef'> &
  Pick<UseSessionStateValues, 'auth' | 'awaitingOnlineSession' | 'fileSessionConfirmed'> &
  { catalogReadOnly: boolean } &
  { uploading: boolean } &
  { driveSyncInFlightRef: { current: boolean } } &
  { oauthAutoSyncStartedRef: { current: boolean } } &
  Pick<UseCloudLibraryStateValues, 'driveSyncing' | 'googleAccounts' | 'setDriveSyncText'> &
  Pick<ReturnType<typeof useDuplicatesState>, 'duplicateBusy'> &
  { foregroundSyncBaselineRef: { current: DriveBaselineEntry | null } } &
  { foregroundSyncLastAttemptRef: { current: number } } &
  { lastUserInteractionRef: { current: number } } &
  { nativeUploadStatus: NativeUploadStatus | null } &
  { oauthAccountId: string | null } &
  { oauthMessage: string | null } &
  Pick<ReturnType<typeof useOfflineRuntimeState <FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>, 'offlineSyncActiveRef'> &
  { syncGoogleDrives: (accountIds?: string[], automatic?: boolean) => Promise<unknown> };

type UseDriveForegroundCoordinatorContextArgs = [
  aiPanelOpenRef: UseDriveForegroundCoordinatorContext['aiPanelOpenRef'],
  aiScanning: UseDriveForegroundCoordinatorContext['aiScanning'],
  auth: UseDriveForegroundCoordinatorContext['auth'],
  awaitingOnlineSession: UseDriveForegroundCoordinatorContext['awaitingOnlineSession'],
  catalogReadOnly: UseDriveForegroundCoordinatorContext['catalogReadOnly'],
  driveSyncInFlightRef: UseDriveForegroundCoordinatorContext['driveSyncInFlightRef'],
  driveSyncing: UseDriveForegroundCoordinatorContext['driveSyncing'],
  duplicateBusy: UseDriveForegroundCoordinatorContext['duplicateBusy'],
  fileSessionConfirmed: UseDriveForegroundCoordinatorContext['fileSessionConfirmed'],
  foregroundSyncBaselineRef: UseDriveForegroundCoordinatorContext['foregroundSyncBaselineRef'],
  foregroundSyncLastAttemptRef: UseDriveForegroundCoordinatorContext['foregroundSyncLastAttemptRef'],
  googleAccounts: UseDriveForegroundCoordinatorContext['googleAccounts'],
  lastUserInteractionRef: UseDriveForegroundCoordinatorContext['lastUserInteractionRef'],
  nativeUploadStatus: UseDriveForegroundCoordinatorContext['nativeUploadStatus'],
  oauthAccountId: UseDriveForegroundCoordinatorContext['oauthAccountId'],
  oauthAutoSyncStartedRef: UseDriveForegroundCoordinatorContext['oauthAutoSyncStartedRef'],
  oauthMessage: UseDriveForegroundCoordinatorContext['oauthMessage'],
  offlineSyncActiveRef: UseDriveForegroundCoordinatorContext['offlineSyncActiveRef'],
  semanticIndexingRef: UseDriveForegroundCoordinatorContext['semanticIndexingRef'],
  setDriveSyncText: UseDriveForegroundCoordinatorContext['setDriveSyncText'],
  syncGoogleDrives: UseDriveForegroundCoordinatorContext['syncGoogleDrives'],
  uploading: UseDriveForegroundCoordinatorContext['uploading'],
];

export function useDriveForegroundCoordinator([
    aiPanelOpenRef, aiScanning, auth, awaitingOnlineSession, catalogReadOnly,
    driveSyncInFlightRef, driveSyncing, duplicateBusy, fileSessionConfirmed, foregroundSyncBaselineRef,
    foregroundSyncLastAttemptRef, googleAccounts, lastUserInteractionRef, nativeUploadStatus, oauthAccountId,
    oauthAutoSyncStartedRef, oauthMessage, offlineSyncActiveRef, semanticIndexingRef, setDriveSyncText,
    syncGoogleDrives, uploading,
  ]: UseDriveForegroundCoordinatorContextArgs) {
// region useDriveForegroundCoordinator
  // Drive alone owns the gesture-clock subscription; same effect position and ref.
  useDriveInteractionActivity(lastUserInteractionRef);

  const baselineScope=driveBaselineScope(googleAccounts);
  useEffect(()=>{
    if(!auth?.authenticated||!baselineScope){foregroundSyncBaselineRef.current=null;return;}
    if(foregroundSyncBaselineRef.current?.scope!==baselineScope)foregroundSyncBaselineRef.current=null;
  },[auth?.authenticated,baselineScope]);

  // Foreground-only: establish a non-destructive Drive import boundary,
  // then reconcile approximately every ten minutes while the app is visible.
  useEffect(() => {
    if (!auth?.authenticated || !fileSessionConfirmed || awaitingOnlineSession || catalogReadOnly || !baselineScope) return;

    const prepareBaseline = () => ensureDriveBaseline(foregroundSyncBaselineRef,baselineScope,async()=>{
      const response=await fetch('/api/google/auto-sync/baseline',{method:'POST',credentials:'same-origin'});
      return response.ok;
    });

    const runForegroundSync = () => {
      if (foregroundSyncBaselineRef.current?.scope!==baselineScope || !foregroundSyncBaselineRef.current.ready) {
        void prepareBaseline();
        return;
      }
      if (
        document.visibilityState !== 'visible' ||
        offlineSyncActiveRef.current ||
        driveSyncInFlightRef.current ||
        driveSyncing ||
        uploading ||
        nativeUploadStatus?.active ||
        aiScanning ||
        semanticIndexingRef.current ||
        aiPanelOpenRef.current ||
        duplicateBusy
      ) return;

      // A full Drive scan rewrites the catalog. Keep it infrequent across
      // restarts; users can always request an immediate manual synchronization.
      let lastFullSync = 0;
      try { lastFullSync = Number(window.localStorage.getItem('hn-cloud-drive-last-full-sync-v1')) || 0; }
      catch { /* Private browsing may reject localStorage. */ }
      const dueAccountIds = dueAutoDriveAccounts(
        googleAccounts, Date.now(), lastFullSync, lastUserInteractionRef.current,
      );
      if (!dueAccountIds.length) return;
      if (Date.now() - foregroundSyncLastAttemptRef.current < 10 * 60_000) return;
      // Only old accounts need a scan; another phone's recent successful
      // Drive reconciliation is already visible in server lastSyncAt.
      void syncGoogleDrives(dueAccountIds, true);
    };

    void prepareBaseline();
    const initial = window.setTimeout(runForegroundSync, 45_000);
    const interval = window.setInterval(runForegroundSync, 2 * 60_000);
    document.addEventListener('visibilitychange', runForegroundSync);
    window.addEventListener('online', runForegroundSync);

    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', runForegroundSync);
      window.removeEventListener('online', runForegroundSync);
    };
  }, [
    auth?.authenticated, fileSessionConfirmed, awaitingOnlineSession, catalogReadOnly, baselineScope,
    googleAccounts,
    driveSyncing,
    uploading,
    nativeUploadStatus?.active,
    aiScanning,
    duplicateBusy,
  ]);

  useEffect(() => {
    if (
      !auth?.authenticated ||
      oauthAutoSyncStartedRef.current ||
      driveSyncing ||
      !googleAccounts.length
    ) {
      return;
    }

    const oauthTarget = oauthAccountId
      ? googleAccounts.find((account) => account.id === oauthAccountId)
      : null;

    if (oauthMessage === 'connected' && oauthAccountId && !oauthTarget) return;

    const unsyncedAccounts = googleAccounts.filter(
      (account) => account.fullDriveAccess && !account.lastSyncAt,
    );

    const targets = oauthMessage === 'connected'
      ? (oauthTarget
          ? [oauthTarget]
          : googleAccounts.filter((account) => account.fullDriveAccess))
      : unsyncedAccounts;

    if (!targets.length) return;

    oauthAutoSyncStartedRef.current = true;
    setDriveSyncText(
      oauthMessage === 'connected'
        ? 'Cuenta conectada · buscando fotos y videos…'
        : 'Buscando fotos y videos de Google Drive…',
    );

    if (oauthMessage === 'connected') {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('google');
      cleanUrl.searchParams.delete('accountId');
      window.history.replaceState(
        window.history.state,
        '',
        cleanUrl.pathname + cleanUrl.search + cleanUrl.hash,
      );
    }

    void syncGoogleDrives(targets.map((account) => account.id));
  }, [
    oauthMessage,
    oauthAccountId,
    auth?.authenticated,
    googleAccounts,
    driveSyncing,
  ]);
// endregion useDriveForegroundCoordinator
}
