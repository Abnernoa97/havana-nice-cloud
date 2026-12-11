import { useEffect, useRef, useSyncExternalStore, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { observeUploadDone } from '../../services/gallery-parity-metrics';
import { recordDiagnosticAction, recordDiagnosticIssue } from '../../services/cloud-diagnostics';

export interface NativeUploadStatus {
  active: boolean;
  transferState?: 'transferring' | 'waiting' | 'queued' | 'completed';
  total: number;
  current: number;
  percent: number;
  sentBytes?: number;
  confirmedBytes?: number;
  done?: number;
  skipped?: number;
  cancelable?: number;
  totalBytes?: number;
  text: string;
  completed?: boolean;
  hideNotice?: boolean;
  error?: string | null;
  queueId?: string;
  completedRemoteIds?: string[];
  completedDrimeRemoteIds?: string[];
  gallery?: NativeUploadStatus;
  audio?: NativeUploadStatus;
}

// The single bridge observer owns this ephemeral presentation snapshot.
let bannerStatus: NativeUploadStatus | null = null;
const bannerListeners = new Set<() => void>();
const subscribeBanner = (listener: () => void) => {
  bannerListeners.add(listener);
  return () => { bannerListeners.delete(listener); };
};
const getBannerStatus = () => bannerStatus;
export function useNativeUploadBannerStatus() {
  return useSyncExternalStore(subscribeBanner, getBannerStatus);
}

/**
 * Single native bridge status observer, used by the existing App coordinator.
 * Keeps its original 1s polling, event handlers, first-poll baseline and
 * catalog refresh signals during upload. App routes these signals through
 * the same bounded notification queue as WebSocket events. Completion
 * requests a final refresh; the shared owner decides when to issue it.
 */
export default function useNativeUploadStatus(
  setNativeUploadStatus: Dispatch<SetStateAction<NativeUploadStatus | null>>,
  nativeUploadProgressRef: RefObject<{ current: number; completed: boolean } | null>,
  requestCatalogRefresh: () => Promise<unknown>,
): void {
  // Persist across effect re-subscription so a pending refresh is not lost.
  const catalogRefresh = useRef({ pending: false, lastAt: 0 });
  useEffect(() => {
    if (!window.HavanaNativeUploads?.isAvailable?.()) return;

    // Suppress old successful completion only. Failures remain visible on resume.
    let gallerySeen = false, audioSeen = false, lastSnapshot = '', lastAppSnapshot = '';
    let seenDrimeIds: Set<string> | null = null;
    let seenGoogleIds: Set<string> | null = null;
    let seenDrimeBatch: string | undefined;
    const readNativeStatus = () => {
      try {
        const raw = window.HavanaNativeUploads?.getStatus?.();
        if (!raw) return;
        const combined = JSON.parse(raw) as NativeUploadStatus;
        const status = combined.gallery ?? combined;
        const previous = nativeUploadProgressRef.current;
        const ids = new Set(status.completedDrimeRemoteIds ?? []);
        const googleIds = Array.isArray(status.completedDrimeRemoteIds) && Array.isArray(status.completedRemoteIds)
          ? new Set(status.completedRemoteIds.filter(id=>!ids.has(id))) : null;
        // First poll establishes the baseline, including old completed batches.
        if (seenDrimeIds && document.visibilityState === 'visible') {
          const prior = seenDrimeBatch === status.queueId ? seenDrimeIds : new Set<string>();
          observeUploadDone('drime',[...ids].filter(id => !prior.has(id)));
          if(googleIds&&seenGoogleIds){
            const googlePrior=seenDrimeBatch===status.queueId?seenGoogleIds:new Set<string>();
            observeUploadDone('google',[...googleIds].filter(id=>!googlePrior.has(id)));
          }
        }
        seenDrimeBatch = status.queueId;
        seenDrimeIds = ids;
        seenGoogleIds = googleIds;

        if (document.visibilityState === 'visible') {
          gallerySeen ||= status.active;
          audioSeen ||= !!combined.audio?.active;
        }
        status.hideNotice = !gallerySeen && !!status.completed && !status.active && !status.error && !(status.skipped??0);
        if (combined.audio) combined.audio.hideNotice = !audioSeen && !!combined.audio.completed && !combined.audio.active && !combined.audio.error && !(combined.audio.skipped??0);
        // Progress belongs to the banners. App only needs the busy flag
        // and AUDIO registration receipts, not every transferred byte.
        const snapshot = JSON.stringify(combined);
        if (snapshot !== lastSnapshot) {
          lastSnapshot = snapshot;
          bannerStatus = combined;
          bannerListeners.forEach(listener => listener());
        }
        const appSnapshot = JSON.stringify([combined.active, combined.audio?.queueId, combined.audio?.done, combined.audio?.completedRemoteIds]);
        if (appSnapshot !== lastAppSnapshot) {
          lastAppSnapshot = appSnapshot;
          setNativeUploadStatus(combined);
        }

        // The native worker registers each file as soon as that file finishes.
        // Keep the gallery live, but combine successive file registrations
        // into at most one catalog refresh per 15 seconds during a batch.
        const advancedToNextFile = status.active
          && status.current > 1
          && (previous === null || status.current > previous.current);
        // First poll after reopening can report an OLD completed native batch.
        // Establish that status as a baseline, never count it as a fresh upload
        // or launch a second catalog refresh beside the startup auth refresh.
        const batchJustCompleted = status.completed
          && previous !== null && previous.completed !== true;
        if (batchJustCompleted) {
          recordDiagnosticAction(status.error ? 'uploadNativeError' : 'uploadNativeDone');
          if (status.error) recordDiagnosticIssue('Subida Android', 'Error Android');
        }

        nativeUploadProgressRef.current = {
          current: status.current,
          completed: Boolean(status.completed),
        };

        const refresh = catalogRefresh.current;
        if (advancedToNextFile) refresh.pending = true;
        const now = Date.now();
        const shouldRefresh = batchJustCompleted || (refresh.pending && (!status.active || now - refresh.lastAt >= 15_000));
        if (shouldRefresh) {
          refresh.pending = false;
          refresh.lastAt = now;
          void requestCatalogRefresh();
        }
      } catch {
        // Native status is best-effort; the web app continues to work without it.
      }
    };

    readNativeStatus();
    const timer = window.setInterval(readNativeStatus, 1000);

    const handleNativeStatus = readNativeStatus;

    // Android can dispatch duplicate visible events on a single resume.
    // Suppress only a duplicate event within 2 seconds; all explicit,
    // upload-completion, login and remote-operation catalog reads remain intact.
    let lastVisibleCatalogRefreshAt = 0;
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') {
        gallerySeen = audioSeen = false;
        return;
      }
      readNativeStatus();
      const now = Date.now();
      if (now - lastVisibleCatalogRefreshAt < 2_000) return;
      lastVisibleCatalogRefreshAt = now;
      void requestCatalogRefresh();
    };

    window.addEventListener('hn-native-upload-status', handleNativeStatus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('hn-native-upload-status', handleNativeStatus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [requestCatalogRefresh]);

}
