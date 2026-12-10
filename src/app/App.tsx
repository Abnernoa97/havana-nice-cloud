import { FormEvent, PointerEvent as ReactPointerEvent, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SemanticSearch, { clearSemanticSearchIndex } from '../features/ai/SemanticSearch';
import useAiState from '../features/ai/useAiState';


import AiOverviewCard from '../features/ai/AiOverviewCard';
const AiModulesPanel=lazy(()=>import('../features/ai/AiModulesPanel'));
const AiReviewScreen=lazy(()=>import('../features/ai/AiReviewScreen'));

 import type { DrimeQuota } from '../services/drime-types';
import { runMediaDownloads } from '../features/media/runMediaDownloads';
import useNativeUploadStatus, { type NativeUploadStatus } from '../features/media/useNativeUploadStatus';
import NativeUploadBanner from '../features/media/NativeUploadBanner';

import OfflineConnectionBanner from '../features/offline/OfflineConnectionBanner';
import { previewMediaMove, reconcileMediaRecords } from '../features/media/media-move';

import { toggleSelectedKey } from '../services/media-utilities';
import { normalizeAppRoutePath, resolveAppPublicPage, connectedStorageBytes, usedStorageBytes, freeStorageBytes, trashStorageBytes, selectedTrashStorageBytes, findTrashViewerMedia, galleryViewDensityClass, mediaSelectedForDownload } from './view-projections';
import type { PublicPage } from '../features/public/PublicInfoPage';
import { recordCloudActivity } from '../services/cloud-activity';
import { postCloudMutation } from '../services/mutation-client';
import { catalogVersionRequestHeaders, hasReadableCatalogShape, hasVerifiedBootstrapCatalog, describeBootstrapFailure, nextCloudQuotaProbeUtc, negotiateCatalogBootstrap, type BootstrapFailureDetail } from '../services/catalog-conditional-version';
import { dueAutoDriveAccounts } from '../features/drive/schedule';
import useDriveInteractionActivity from '../features/drive/useDriveInteractionActivity';
import useDriveSetupState from '../features/drive/useDriveSetupState';
import { runDriveSync } from '../features/drive/runDriveSync';
import { runRefreshStorageQuotas } from '../features/drive/refreshStorageQuotas';
import { clearThumbnailManifest, clearPhotoCopiesIncludingNative, setPhotoRepairWifi } from '../features/offline/thumbnails';
import useOfflineRuntimeState from '../features/offline/useOfflineRuntimeState';
import { runPhotoSync } from '../features/offline/runPhotoSync';
import { shouldCloseViewerOnHistoryChange, buildFolderNavigationState, buildFolderNavigationChain, buildInitialCloudHistoryState, shouldSkipStaleHistoryEntry, shouldNavigateBackForLayer, clearHistoryFlagState, activeHistoryLayerCount, resetHistoryLayersState, projectCloudHistoryLayers } from '../components/navigation/history';


import GalleryThumbnail, { GalleryFileSession } from '../features/gallery/GalleryThumbnail';

import GalleryCollection from '../features/gallery/GalleryCollection';
import MoveMediaSheet from '../features/gallery/MoveMediaSheet';
import FolderActionSheet from '../features/gallery/FolderActionSheet';
import CloudBottomDock from '../components/navigation/CloudBottomDock';
import CloudStatus from '../components/common/CloudStatus';
import GalleryPlusMenu from '../features/gallery/GalleryPlusMenu';
import CreateFolderSheet from '../features/gallery/CreateFolderSheet';
import DeleteMediaSheet from '../features/gallery/DeleteMediaSheet';
import type { FolderRecord } from '../services/folder-types';
import GalleryToolbar from '../features/gallery/GalleryToolbar';

import ViewerMediaCarousel from '../features/viewer/ViewerMediaCarousel';
import { ViewerTopBar } from '../features/viewer/ViewerControls';
import { createViewerCarouselScrollHandler, projectViewerWindow } from '../features/viewer/carousel-coordination';
import ViewerPlaybackActions from '../features/viewer/ViewerPlaybackActions';
import ViewerScreenFrame from '../features/viewer/ViewerScreenFrame';

import useViewerState from '../features/viewer/useViewerState';
import useViewerAutoHideControls from '../features/viewer/useViewerAutoHideControls';
import useGalleryVirtualWindow from '../features/gallery/useGalleryVirtualWindow';
import useGalleryPinchDensity from '../features/gallery/useGalleryPinchDensity';
import useGalleryViewPreferences from '../features/gallery/useGalleryViewPreferences';
import useGalleryCatalogView from '../features/gallery/useGalleryCatalogView';
import usePauseHiddenViewerVideo from '../features/viewer/usePauseHiddenViewerVideo';
import TrashGalleryScreen from '../features/trash/TrashGalleryScreen';

import TrashViewer from '../features/trash/TrashViewer';
import TrashPermanentSheet from '../features/trash/TrashPermanentSheet';
import useTrashState from '../features/trash/useTrashState';
import { prependMissingTrashItems } from '../features/trash/prependMissingTrashItems';
import { describeTrashFailure } from '../features/trash/describeTrashFailure';
import { runQueuedMediaTrashWrites, runTrashRestoreWrites, runConfirmedTrashDeleteWrites } from '../features/trash/runTrashMutations';
import ProfileScreenFrame from '../features/profile/ProfileScreenFrame';
// Load the complete profile only when opened, not in the gallery entry bundle.
const CloudExplanation=lazy(()=>import('../components/common/CloudExplanation'));
const ProfileOverview = lazy(() => import('./ProfileOverview'));
const PublicInfoPage = lazy(() => import('../features/public/PublicInfoPage'));
const NativeVideoDiagnosticDialog=lazy(()=>import('../features/media/NativeVideoDiagnosticDialog'));
const ViewerDetailsSheet=lazy(()=>import('../features/viewer/ViewerDetailsSheet'));






import useInstallHelp from '../features/profile/useInstallHelp';
import useOnlineSessionVerification from '../features/profile/useOnlineSessionVerification';
import { clearDrimeSessionThumbnails } from '../services/drime-thumbnail-memory';
import { runLogin } from '../features/profile/runLogin';
import PrivateAccessGate from '../features/profile/PrivateAccessGate';
import { thumbnailReadPermission, type AuthStatus, type GoogleStatus } from '../services/auth-types';

import type { GoogleAccount } from '../services/drive-types';
import DuplicatesScreen from '../features/duplicates/DuplicatesScreen';
import useDuplicatesState from '../features/duplicates/useDuplicatesState';
import { projectScannedDuplicateGroups, keepDuplicateGroupSelections, protectedDuplicateReviewKey, excludeQueuedDuplicateItems, disposableExactDuplicateKeys } from '../features/duplicates/scan-projections';
import type { DuplicateGroup, DuplicateScanResponse } from '../services/duplicate-types';
import type { MediaRecord, LocalThumbnailPermission } from '../services/media-types';
import { nextFolderDragOrder, shouldPreviewFolderDrag } from '../features/gallery/drag-order';
import { captureDragPointer, releaseDragPointer, dragPointerStart, dragStartFields, dragVisualOrigin, renderFolderDragFrame, renderMediaDragFrame, pointerMovedBeyond, copyFolderCoverToGhost } from '../features/gallery/drag-runtime';
import GalleryDragOverlays from '../features/gallery/GalleryDragOverlays';
import useDragTouchGuard from '../features/gallery/useDragTouchGuard';
import { retainUnchangedCatalogRecords, replaceFolderByKey, getFolderDescendantKeys, getFolderStats, updateFolderSortOrder, buildOptimisticFolderMove, mergeGroupedFolderRecords } from '../features/gallery/catalog';
import { buildFolderPath, buildDriveLocation, formatFolderDisplayPath } from '../features/gallery/paths';
import { buildAiQualityItems, suggestSimilarReviewPhoto, selectPendingVisualScan, wouldRemoveAllSimilarReviewItems } from '../features/ai/review-pure';
import { buildAiReviewProjection, type AiReviewDetailState } from '../features/ai/review-projection';
import { createSharedVisualFingerprint, buildAiSimilarGroupsInBackground, yieldAiWorkToInterface } from '../features/ai/visual-analysis';
import { saveAiVisualCache, type AiVisualFingerprint } from '../features/ai/fingerprint-cache';
import { canStartAutomaticOfflineSync } from '../features/offline/coordination';
import { nativeVideoContentUrl, originalMediaContentUrl, noteNativeVideoOpenedOffline, readPreviouslyOpenedOfflineVideos } from '../features/media/native-video-cache-recovery';
import { mediaPosterUrl } from '../services/mediaPosterUrl';
import { findPlayableOpfsVideo } from '../features/offline/opfs-video-local';
import useOpfsGalleryPlayback from '../features/offline/useOpfsGalleryPlayback';
import { isIncidentVideo, shouldProbeWithExistingWebViewer, describeWebVideoError } from '../features/media/video-web-probe';
import { observeGalleryMediaResources } from '../services/gallery-resource-telemetry';
import { installCloudDiagnostics, recordDiagnosticAction, recordDiagnosticIssue } from '../services/cloud-diagnostics';
import {
  canAutoSyncOnWifi, changeOfflineSettings, clearAllOfflineData,
  clearOfflinePhotoCopies, removeConfirmedDeletedOfflineCopies, loadOfflineCatalog, loadOfflineCatalogVersion,
  offlineSettings, saveOfflineCatalog, loadOnlineStartupCatalog, saveOnlineStartupCatalog, clearOnlineStartupCatalog,
  type OfflineSnapshot,
} from '../features/offline/engine';


declare global {
  interface Window {
    HavanaNativeUploads?: {
      isAvailable(): boolean;
      supportsAudioPicker?(): boolean;
      supportsNativeAudioUpload?(): boolean;
      pickAudioFiles?(folderKey: string, folderName: string): void;
      cancelAudioPending?(): void;
      supportsQueueRecovery?(): boolean;
      retryPending?(): void;
      pickFiles(folderKey: string, folderName: string): void;
      getStatus(): string;
      cancelAll?(): void;
    };
    HavanaNativeMedia?: {
      isAvailable(): boolean;
      openVideos(payload: string): void;
    };
    HavanaNativeDownloads?: {
      isAvailable(): boolean;
      downloadItems(payload: string): number;
    };
    HavanaNativeDiagnostics?: {
      isAvailable(): boolean;
      getReport(): string;
      clearReport(): void;
      copyReport(): boolean;
    };
  }
}






// Books loads only when the user enters its separate library.
const BooksScreen = lazy(() => import('../features/books/BooksScreen'));

// Load AUDIO's network and upload code only on entering its dedicated screen.
// The bottom dock styles remain in the already-imported lightweight CSS.
const AudioLibraryScreen = lazy(() => import('../features/audio/AudioLibraryScreen'));

const prepareHistoricalDrimeDisplay: import('../services/media-types').PrepareHistoricalDisplay =
  (...args) => import('../features/drime/historical-display').then(m=>m.prepareHistoricalDisplay(...args));

export default function App() {
  const path = normalizeAppRoutePath(window.location.pathname);
  const publicPage: PublicPage | null = resolveAppPublicPage(path);

  const [auth, setAuth] = useState<AuthStatus | null>(null);
  // Connectivity and catalog availability are separate facts.
  const [offlineMode, setOfflineMode] = useState(!navigator.onLine);
  const [catalogRecovery,setCatalogRecovery]=useState(false);
  const catalogReadOnly=offlineMode||catalogRecovery;
  useEffect(()=>{
    const disconnected=()=>{setOfflineMode(true);setFileSessionConfirmed(false);};
    window.addEventListener('offline',disconnected);
    return()=>window.removeEventListener('offline',disconnected);
  },[]);
  // Only a successful, authenticated /api/bootstrap (200 or 304) grants
  // cache-first thumbnail access while online. Never trust the optimistic
  // saved-catalog state at startup before the server answers.
  const [onlineCatalogVerified, setOnlineCatalogVerified] = useState<Map<string, MediaRecord> | null>(null);
  const confirmedOnlineCatalogRef=useRef(false);
  const [awaitingOnlineSession, setAwaitingOnlineSession] = useState(false);
  // Separate confirmed HTTP session from the catalog's bootstrap completion.
  const [fileSessionConfirmed,setFileSessionConfirmed]=useState(false);
  // A previously verified index is for startup browsing, not a current SQL proof.
  const onlineStartupIndexRef=useRef(false);
  const onlineStartupSavedEtagRef=useRef<string|null>(null);
  // Read-only, device-local diagnosis of private API access; no secrets or tokens.
  const [offlineConnectionInfo, setOfflineConnectionInfo] = useState('');
  // Cloudflare's free Durable Object row quota resets at midnight UTC.
  // Keep this local backoff across WebView restarts, never in the photo cache.
  const cloudQuotaUntilRef = useRef<number>((() => {
    try {
      const stored = Number(window.localStorage.getItem('hn-cloud-quota-until') || 0);
      return stored > Date.now() && stored <= nextCloudQuotaProbeUtc(new Date()) ? stored : 0;
    } catch { return 0; }
  })());
  // The certificate belongs to the exact in-memory catalog, never IndexedDB.
  const catalogProofRef = useRef<{ data: unknown; etag: string; proof: string } | null>(null);
  // Authentication revalidation retains the original effect position/order.
  useOnlineSessionVerification(auth?.authenticated, onlineCatalogVerified, offlineMode, (status) => {
    privateDataReadVersionRef.current += 1;
    liveCatalogRef.current = null; catalogProofRef.current = null;
    confirmedOnlineCatalogRef.current=false;
    setOnlineCatalogVerified(null);
    clearDrimeSessionThumbnails();
    clearThumbnailManifest();
    clearStartupIndex();
    setFileSessionConfirmed(false);
    if (status) setAuth(status);
    else setAuth(current => current ? { ...current, authenticated: false } : current);
  });

  const {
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
  } = useOfflineRuntimeState<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>(
    auth?.authenticated === true,
  );
  // All session refusals share the same serialized metadata-only invalidation.
  function clearStartupIndex(){
    onlineStartupIndexRef.current=false;
    onlineStartupSavedEtagRef.current=null;
    offlineCatalogSaveRef.current=offlineCatalogSaveRef.current.catch(()=>undefined).then(clearOnlineStartupCatalog).catch(()=>undefined);
  }
  async function persistStartupIndex(data:OfflineSnapshot,etag:string|null){
    await saveOnlineStartupCatalog(data,etag);
    onlineStartupSavedEtagRef.current=etag;
  }
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const {
    showStorageInfo,
    setShowStorageInfo,
    showAddDriveSetup,
    driveLinkConfirmed,
    toggleDriveSetup,
    startDriveOAuth,
    finishDriveSetup,
  } = useDriveSetupState();
  const {
    showTrash, setShowTrash,
    trashItems, setTrashItems,
    trashBusy, setTrashBusy,
    trashViewerKey, setTrashViewerKey,
    trashSelectedKeys, setTrashSelectedKeys,
    showTrashViewMenu, setShowTrashViewMenu,
    trashDeleteKeys, setTrashDeleteKeys,
    trashFailure, setTrashFailure,
    trashReadVersionRef,
  } = useTrashState();
  const {
    showDuplicates, setShowDuplicates,
    duplicateGroups, setDuplicateGroups,
    duplicateBusy, setDuplicateBusy,
    duplicateScanInFlightRef,
    duplicateScan, setDuplicateScan,
    duplicateKeepKeys, setDuplicateKeepKeys,
  } = useDuplicatesState();
  const {
    showAiPanel,
    setShowAiPanel,
    showSemanticSearch,
    setShowSemanticSearch,
    semanticIndexingRef,
    aiPanelOpenRef,
    semanticSessionMounted,
    setSemanticSessionMounted,
    aiFingerprints,
    setAiFingerprints,
    aiSimilarGroups,
    setAiSimilarGroups,
    aiSimilarRefreshTick,
    setAiSimilarRefreshTick,
    aiScanning,
    setAiScanning,
    aiModuleRunning,
    setAiModuleRunning,
    aiScanMessage,
    setAiScanMessage,
    aiModuleMessages,
    setAiModuleMessages,
    aiRunMode,
    setAiRunMode,
    aiExpandedModule,
    setAiExpandedModule,
    aiReviewDetail,
    setAiReviewDetail,
    aiReviewSelectedKeys,
    setAiReviewSelectedKeys,
    aiFingerprintRef,
    aiActiveModesRef,
    aiFullScanInFlightRef,
  } = useAiState<AiReviewDetailState>();
  // Mutations continue after closing or switching AI views. The set prevents
  // a second tap from sending the same file to the server twice.
  const mediaTrashPendingRef = useRef<Set<string>>(new Set());
  const mediaTrashQueueRef = useRef<Promise<void>>(Promise.resolve());
  const mediaTrashJobsRef = useRef(0);
  const mediaTrashReconcileTimerRef = useRef<number | null>(null);
  const mediaTrashNeedsDuplicateRefreshRef = useRef(false);
  const privateDataReadVersionRef = useRef(0);
  const automaticCatalogReadRef = useRef<{version:number; task:Promise<MediaRecord[]|null|undefined>}|null>(null);
  const [showGallerySearch, setShowGallerySearch] = useState(false);
  const [showGalleryMenu, setShowGalleryMenu] = useState(false);
  const [gallerySearch, setGallerySearch] = useState('');
  const {
    selectedMedia, setSelectedMedia,
    viewerIndex, setViewerIndex,
    viewerWindowAnchor, setViewerWindowAnchor,
    viewerPlaying, setViewerPlaying,
    viewerTime, setViewerTime,
    viewerDuration, setViewerDuration,
    viewerControlsVisible, setViewerControlsVisible,
    viewerPhotoZoom, setViewerPhotoZoom,
    viewerCarouselRef, viewerVideoRefs,
    viewerNeedsPositionRef, viewerScrollTimerRef, viewerSettledIndexRef,
  } = useViewerState();
  // Diagnostic UI is shown only for the one previously working HEVC video.
  const [videoWebProbeResult, setVideoWebProbeResult] = useState<{key: string; message: string} | null>(null);
  const [actionMedia, setActionMedia] = useState<MediaRecord | null>(null);
  const [selectedMediaKeys, setSelectedMediaKeys] = useState<string[]>([]);
  const [showMoveMedia, setShowMoveMedia] = useState(false);
  const [movingMedia, setMovingMedia] = useState(false);
  const [mediaDragVisual, setMediaDragVisual] = useState<{
    keys: string[];
    key: string;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
    targetFolderKey: string | null;
    targetMediaKey: string | null;
  } | null>(null);
  const [deleteMediaKeys, setDeleteMediaKeys] = useState<string[] | null>(null);
  const [deletingMedia, setDeletingMedia] = useState(false);
  const [folderAction, setFolderAction] = useState<FolderRecord | null>(null);
  const [folderActionMode, setFolderActionMode] = useState<'details' | 'rename' | 'move' | 'delete'>('details');
  const [folderRename, setFolderRename] = useState('');
  const [folderDragVisual, setFolderDragVisual] = useState<{
    key: string;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    width: number;
    groupTargetKey: string | null;
  } | null>(null);
  const [folderDragOrder, setFolderDragOrder] = useState<string[] | null>(null);
  const [videoDurations, setVideoDurations] = useState<Record<string, number>>({});
  // Central request/action monitor: local only; no extra backend requests.
  useEffect(() => installCloudDiagnostics(), []);
  // Passive resource timings do not trigger any gallery or backend requests.
  useEffect(() => observeGalleryMediaResources(), []);
  // One viewer-owned listener; no parallel listener in App.
  usePauseHiddenViewerVideo(viewerVideoRefs);
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccount[]>([]);
  const [drimeQuota, setDrimeQuota] = useState<DrimeQuota|null>(null);
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [driveSyncText, setDriveSyncText] = useState('');
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaRecord[]>([]);
  const [currentFolderKey, setCurrentFolderKey] = useState<string | null>(null);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showAudioLibrary, setShowAudioLibrary] = useState(false);
  const [showBooks, setShowBooks] = useState(false);
  const [bookRoute, setBookRoute] = useState<'library' | 'editor' | 'reader'>('library');
  const [bookId, setBookId] = useState<string | null>(null);
  const [audioFolderKey, setAudioFolderKey] = useState<string | null>(null);
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const [audioCreateOpen, setAudioCreateOpen] = useState(false);
  const [audioFolderActionKey, setAudioFolderActionKey] = useState<string | null>(null);
  // Deleting a virtual AUDIO folder must never reopen it via Android/PWA Back.
  const deletedAudioFolderFallbacksRef = useRef<Map<string, string | null>>(new Map());
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [uploading, setUploading] = useState(false);
  const webUploadLoadingRef = useRef(false);
  const [uploadMessage, setUploadMessage] = useState('');
  const { showInstallHelp, setShowInstallHelp } = useInstallHelp();
  const [nativeUploadStatus, setNativeUploadStatus] = useState<NativeUploadStatus | null>(null);
  const [nativeVideoDiagnostic, setNativeVideoDiagnostic] = useState<string | null>(null);
  const { viewDensity, setViewDensity, trashViewDensity, setTrashViewDensity } =
    useGalleryViewPreferences(currentFolderKey);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  // The existing pinch handler targets the location actually being viewed.
  // No new gesture listeners or gallery state machine are introduced.
  const setActiveViewDensity = showStorageInfo && showTrash ? setTrashViewDensity : setViewDensity;
  const { handleGalleryTouchStart, handleGalleryTouchMove, handleGalleryTouchEnd } =
    useGalleryPinchDensity(setActiveViewDensity);
  const mediaLongPressTimerRef = useRef<number | null>(null);
  const mediaLongPressStartRef = useRef<{
    key: string;
    x: number;
    y: number;
    pointerId: number;
    element: HTMLButtonElement;
  } | null>(null);
  const mediaDragRef = useRef<{
    key: string;
    keys: string[];
    startX: number;
    startY: number;
    pointerId: number;
    element: HTMLButtonElement;
    moved: boolean;
    targetFolderKey: string | null;
    targetMediaKey: string | null;
  } | null>(null);
  const mediaDragGhostRef = useRef<HTMLDivElement | null>(null);
  const mediaDragFrameRef = useRef<number | null>(null);
  const mediaDragPendingPointRef = useRef<{ x: number; y: number } | null>(null);
  const suppressMediaClickRef = useRef<string | null>(null);
  const trashLongPressTimerRef = useRef<number | null>(null);
  const trashLongPressStartRef = useRef<{ key: string; x: number; y: number } | null>(null);
  const suppressTrashClickRef = useRef<string | null>(null);
  const folderLongPressTimerRef = useRef<number | null>(null);
  const folderLongPressStartRef = useRef<{
    key: string;
    x: number;
    y: number;
    pointerId: number;
    element: HTMLButtonElement;
  } | null>(null);
  const folderDragRef = useRef<{
    key: string;
    folder: FolderRecord;
    startX: number;
    startY: number;
    pointerId: number;
    element: HTMLButtonElement;
    moved: boolean;
    groupTargetKey: string | null;
  } | null>(null);
  const folderDragOrderRef = useRef<string[] | null>(null);
  const folderDragLastReorderPreviewAtRef = useRef<number | null>(null);
  const folderGroupHoverTimerRef = useRef<number | null>(null);
  const folderGroupHoverKeyRef = useRef<string | null>(null);
  const folderDragGhostRef = useRef<HTMLDivElement | null>(null);
  const folderDragFrameRef = useRef<number | null>(null);
  const folderDragPendingPointRef = useRef<{ x: number; y: number } | null>(null);
  const suppressFolderClickRef = useRef<string | null>(null);
  const navigationHistoryReadyRef = useRef(false);
  const oauthAutoSyncStartedRef = useRef(false);
  const foregroundSyncBaselineReadyRef = useRef(false);
  const foregroundSyncBaselineBusyRef = useRef(false);
  const foregroundSyncLastAttemptRef = useRef(0);
  const lastUserInteractionRef = useRef(Date.now());
  const driveSyncInFlightRef = useRef(false);
  const driveSyncAutomaticRef = useRef(false);
  const quotaRefreshInFlightRef = useRef(false);
  const quotaLastRefreshRef = useRef(0);
  const nativeUploadProgressRef = useRef<{ current: number; completed: boolean } | null>(null);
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

  // Preserve the one document-level drag scroll guard in its gallery owner.
  useDragTouchGuard(folderDragRef, mediaDragRef);

  const trashCatalogRevisionRef=useRef<string|null>(null);
  const loadTrashItems = useCallback(async () => {
    const readVersion = ++trashReadVersionRef.current;
    const requestedRevision=liveCatalogRef.current?.etag??null;
    const response = await fetch('/api/trash', {
      credentials: 'same-origin',
    }).catch(() => null);

    if (!response?.ok) return;

    const data = await response.json().catch(() => null) as { items?: MediaRecord[] } | null;
    if (readVersion !== trashReadVersionRef.current || !Array.isArray(data?.items)) return;
    setTrashItems((current) => retainUnchangedCatalogRecords(current, data.items!));
    trashCatalogRevisionRef.current=requestedRevision;
  }, []);

  const loadDuplicateGroups = useCallback(async (fullScan = false) => {
    if (semanticIndexingRef.current || duplicateScanInFlightRef.current) return;
    duplicateScanInFlightRef.current = true;
    setDuplicateBusy(true);

    try {
      let latest: DuplicateScanResponse | null = null;
      const maxPasses = fullScan ? 120 : 1;
      let lastRemaining: number | null = null;
      let stalledPasses = 0;

      for (let pass = 0; pass < maxPasses; pass += 1) {
        // A scan started just before indexing must stop before its next full catalog read.
        if (semanticIndexingRef.current) break;
        recordCloudActivity('duplicateRequests');
        const response = await fetch('/api/media/duplicates', {
          credentials: 'same-origin',
        }).catch(() => null);

        if (!response?.ok) break;

        latest = await response.json() as DuplicateScanResponse;
        const visibleGroups = projectScannedDuplicateGroups(latest.groups ?? [], mediaTrashPendingRef.current);
        setDuplicateScan({
          ...latest,
          groups: visibleGroups,
          duplicateFiles: visibleGroups.reduce((sum, group) => sum + group.count, 0),
          reclaimableBytes: visibleGroups.reduce((sum, group) => sum + group.reclaimableBytes, 0),
        });
        setDuplicateGroups(visibleGroups);
        setDuplicateKeepKeys((current) => keepDuplicateGroupSelections(current, visibleGroups));

        if (!latest.remaining) break;

        if (lastRemaining === latest.remaining) {
          stalledPasses += 1;
        } else {
          stalledPasses = 0;
        }
        lastRemaining = latest.remaining;

        // Avoid an endless loop if Google repeatedly refuses metadata for a few files.
        if (fullScan && stalledPasses >= 4) break;

        await new Promise((resolve) => window.setTimeout(resolve, fullScan ? 80 : 120));
      }
    } finally {
      duplicateScanInFlightRef.current = false;
      setDuplicateBusy(false);
    }
  }, []);

  const runAiVisualScan = useCallback(async (
    limit: number | null = 18,
    mode: 'background' | 'all' | 'similar' | 'quality' = 'background',
  ) => {
    const activeModes = aiActiveModesRef.current;
    if (
      uploading ||
      nativeUploadStatus?.active ||
      (mode === 'background' && semanticIndexingRef.current) ||
      !mediaItems.length ||
      activeModes.has(mode) ||
      (mode === 'background' && (activeModes.size > 0 || aiFullScanInFlightRef.current)) ||
      (mode === 'all' && activeModes.size > 0) ||
      ((mode === 'similar' || mode === 'quality') &&
        (activeModes.has('all') || aiFullScanInFlightRef.current))
    ) return;

    activeModes.add(mode);
    if (mode === 'similar') recordDiagnosticAction('aiSimilarStart');
    if (mode === 'quality') recordDiagnosticAction('aiQualityStart');
    if (mode === 'all') recordDiagnosticAction('aiAllStart');
    setAiScanning(true);
    if (mode === 'similar' || mode === 'quality') {
      setAiModuleRunning((previous) => ({ ...previous, [mode]: true }));
    }

    // Single owner of both main progress and per-module visual messages.
    const publishAiScanMessage = (message: string) => {
      setAiScanMessage(message);
      if (mode === 'similar' || mode === 'quality') {
        setAiModuleMessages((previous) => ({ ...previous, [mode]: message }));
      }
    };

    try {
    // Each card runs its own job. Quality only checks photographs; Similar
    // checks photos/videos and builds visual groups. Both reuse fingerprints
    // that were already calculated, avoiding a second thumbnail download.
    const current = aiFingerprintRef.current;
    const { relevantItems, pending, candidates } = selectPendingVisualScan(mediaItems, current, mode, limit);

    if (!candidates.length) {
      if (mode !== 'quality') {
        setAiScanMessage('Actualizando grupos similares en segundo plano…');
        const groups = await buildAiSimilarGroupsInBackground(mediaItems, current);
        setAiSimilarGroups(groups);
      }
      const message = mode === 'quality'
        ? 'Calidad al día · todas las fotos ya fueron revisadas.'
        : mode === 'similar'
          ? 'Similares al día · archivos y grupos revisados.'
          : 'Biblioteca visual al día.';
      publishAiScanMessage(message);
      return;
    }

    if (mode === 'similar' || mode === 'quality') {
      setAiModuleMessages((previous) => ({
        ...previous,
        [mode]: mode === 'quality' ? 'Revisando calidad de las fotos…' : 'Buscando similares…',
      }));
    }

      let analyzed = 0;
      let processedSincePublish = 0;
      let lastUiPublishAt = performance.now();
      const alreadyAnalyzed = Math.max(0, relevantItems.length - pending.length);

      // Two thumbnails at a time keeps network use moving without saturating
      // the Android WebView/main interface.
      for (let offset = 0; offset < candidates.length; offset += 2) {
        await yieldAiWorkToInterface();

        const batch = candidates.slice(offset, offset + 2);
        const results = await Promise.all(
          batch.map(async (item) => {
            const cached = aiFingerprintRef.current[item.key];
            const validCache = cached &&
              cached.size === item.size &&
              cached.mimeType === item.mimeType &&
              cached.analysisVersion === 2;
            return {
              item,
              analysis: validCache ? cached : await createSharedVisualFingerprint(item),
            };
          }),
        );

        const updates: Record<string, AiVisualFingerprint> = {};
        for (const { item, analysis } of results) {
          if (!analysis) continue;
          updates[item.key] = {
            key: item.key,
            size: item.size,
            mimeType: item.mimeType,
            hash: analysis.hash,
            brightness: analysis.brightness,
            contrast: analysis.contrast,
            sharpness: analysis.sharpness,
            analysisVersion: 2,
            analyzedAt: new Date().toISOString(),
          };
          analyzed += 1;
          processedSincePublish += 1;
        }

        if (Object.keys(updates).length) {
          // Merge fresh results from other simultaneous modules, never replace
          // them with the snapshot captured when this scan first started.
          aiFingerprintRef.current = { ...aiFingerprintRef.current, ...updates };
        }

        const processed = Math.min(offset + batch.length, candidates.length);
        const now = performance.now();
        const shouldPublish =
          processed === candidates.length ||
          processedSincePublish >= 24 ||
          now - lastUiPublishAt >= 350;

        if (shouldPublish) {
          setAiFingerprints(aiFingerprintRef.current);
          const progress = limit === null
            ? `${Math.min(relevantItems.length, alreadyAnalyzed + processed)} de ${relevantItems.length}`
            : `${processed} de ${candidates.length}`;
          const message = mode === 'quality'
            ? `Revisando calidad · ${progress} fotos`
            : mode === 'similar'
              ? `Buscando similares · ${progress} archivos`
              : `Analizando en segundo plano · ${progress} archivos`;
          publishAiScanMessage(message);
          processedSincePublish = 0;
          lastUiPublishAt = now;
        }

        // localStorage serialization is intentionally much less frequent than
        // thumbnail analysis because it can momentarily occupy the UI thread.
        if (processed === candidates.length || processed % 60 === 0) {
          saveAiVisualCache(aiFingerprintRef.current);
        }
      }

      setAiFingerprints(aiFingerprintRef.current);
      saveAiVisualCache(aiFingerprintRef.current);

      // Quality never triggers the expensive visual-similarity regrouping.
      if (mode !== 'quality') {
        setAiScanMessage('Calculando grupos similares en segundo plano…');
        const groups = await buildAiSimilarGroupsInBackground(mediaItems, aiFingerprintRef.current);
        setAiSimilarGroups(groups);
      }

      const failed = candidates.length - analyzed;
      const scope = mode === 'quality' ? 'Calidad' : mode === 'similar' ? 'Similares' : 'Análisis';
      const message = limit === null
        ? failed
          ? `${scope} terminado · ${analyzed} estudiados · ${failed} sin lectura.`
          : `${scope} completo · archivos al día.`
        : analyzed
          ? `${analyzed} archivo${analyzed === 1 ? '' : 's'} estudiado${analyzed === 1 ? '' : 's'} en segundo plano.`
          : 'No se pudieron estudiar nuevos archivos en esta pasada.';
      publishAiScanMessage(message);
    } finally {
      activeModes.delete(mode);
      setAiScanning(activeModes.size > 0);
      if (mode === 'similar' || mode === 'quality') {
        setAiModuleRunning((previous) => ({ ...previous, [mode]: false }));
      }
    }
  }, [mediaItems, nativeUploadStatus?.active, uploading]);

  async function runAiFullAnalysis() {
    if (
      aiFullScanInFlightRef.current ||
      aiActiveModesRef.current.size > 0 ||
      duplicateScanInFlightRef.current ||
      uploading ||
      nativeUploadStatus?.active
    ) return;

    aiFullScanInFlightRef.current = true;
    setAiRunMode('all');
    setAiScanMessage('1 de 2 · Analizando duplicados exactos de inicio a fin…');

    try {
      await loadDuplicateGroups(true);
      setAiScanMessage('2 de 2 · Analizando similares y calidad de inicio a fin…');
      await runAiVisualScan(null, 'all');
    } finally {
      aiFullScanInFlightRef.current = false;
      setAiRunMode(null);
    }
  }

  function openAiReviewDetail(detail: AiReviewDetailState) {
    setAiReviewSelectedKeys([]);
    setAiReviewDetail(detail);
  }

  function protectedAiDuplicateKey(): string | null {
    if (aiReviewDetail?.kind !== 'duplicate') return null;
    return protectedDuplicateReviewKey(aiReviewDetail.keys, aiReviewDetail.id, mediaItems, duplicateKeepKeys);
  }

  function toggleAiReviewSelection(key: string) {
    if (protectedAiDuplicateKey() === key) {
      flashGalleryMessage('Esta copia está protegida. Siempre conservamos una.');
      return;
    }
    setAiReviewSelectedKeys((current) => toggleSelectedKey(current, key));
  }

  function closeAiReviewDetail() {
    closeHistoryLayer('hnAiReview', () => {
      setAiReviewDetail(null);
      setAiReviewSelectedKeys([]);
    });
  }

  // Shared first-response-immediate operation used by Duplicados, Similares,
  // Calidad and normal gallery deletion. Nothing here deletes a Drive original:
  // that remains exclusive to the separate confirmed permanent-delete action.
  function denyOfflineWrite(): boolean {
    if (!catalogReadOnly) return false;
    flashGalleryMessage(offlineMode?'Sin conexión: puedes ver tus archivos guardados. Para organizarlos o borrarlos, vuelve a conectarte.':'Catálogo temporalmente no disponible. Puedes navegar; la organización y el borrado requieren que se recupere.');
    return true;
  }

  function queueMediaTrash(keys: string[], context: 'ai' | 'gallery' = 'gallery', duplicateKeepKey?:string) {
    if (denyOfflineWrite()) return;
    const requested = [...new Set(keys)];
    const originals = mediaItems.filter((item) =>
      requested.includes(item.key) && !mediaTrashPendingRef.current.has(item.key),
    );
    if (!originals.length) return;

    const uniqueKeys = originals.map((item) => item.key);
    const keySet = new Set(uniqueKeys);
    uniqueKeys.forEach((key) => mediaTrashPendingRef.current.add(key));
    mediaTrashJobsRef.current += 1;
    mediaTrashNeedsDuplicateRefreshRef.current ||= context === 'ai';
    // An earlier network read must not undo new optimistic deletions.
    privateDataReadVersionRef.current += 1;
    trashReadVersionRef.current += 1;
    if (mediaTrashReconcileTimerRef.current !== null) {
      window.clearTimeout(mediaTrashReconcileTimerRef.current);
      mediaTrashReconcileTimerRef.current = null;
    }

    // Release UI synchronously, before any fetch or catalog reload.
    setMediaItems((current) => current.filter((item) => !keySet.has(item.key)));
    setSelectedMediaKeys((current) => current.filter((key) => !keySet.has(key)));
    setAiReviewSelectedKeys((current) => current.filter((key) => !keySet.has(key)));
    setDuplicateGroups((current) => excludeQueuedDuplicateItems(current, keySet));
    // Remove affected cards immediately. Do not rerun all similarity pairs
    // while several items are being processed by the background trash queue.
    setAiSimilarGroups((current) => {
      if (!current.some((group) => group.items.some((item) => keySet.has(item.key)))) return current;
      return current.flatMap((group) => {
        const remaining = group.items.filter((item) => !keySet.has(item.key));
        return remaining.length >= 2 ? [{ ...group, items: remaining }] : [];
      });
    });
    flashGalleryMessage(
      uniqueKeys.length === 1
        ? 'Moviendo archivo a Papelera en segundo plano…'
        : `Moviendo ${uniqueKeys.length} archivos a Papelera en segundo plano…`,
    );

    const work = async () => {
      const success: string[] = [];
      const failures: Array<{ key: string; error: string }> = [];
      try {
        if(duplicateKeepKey) await runQueuedMediaTrashWrites(uniqueKeys, success, failures, duplicateKeepKey);
        else await runQueuedMediaTrashWrites(uniqueKeys, success, failures);
      } finally {
        // Invalidate reads started while Drive was still accepting the delete.
        // A late /api/bootstrap response must never resurrect a completed job.
        privateDataReadVersionRef.current += 1;
        // Only confirmed files enter the visible bin; never invent a success.
        const succeeded = new Set(success);
        if (succeeded.size) {
          // Reject a trash response started before these confirmed mutations.
          trashReadVersionRef.current += 1;
          const now = new Date().toISOString();
          const confirmedRecords = originals
            .filter((item) => succeeded.has(item.key))
            .map((item) => ({ ...item, trashedAt: now, driveTrashed: false }));
          setTrashItems((current) => {
            const existing = new Set(current.map((item) => item.key));
            const added = confirmedRecords.filter((item) => !existing.has(item.key));
            return added.length ? [...added, ...current] : current;
          });
        }
        // Never leave a pending key locked if the request fails or stalls.
        uniqueKeys.forEach((key) => mediaTrashPendingRef.current.delete(key));
        const failedKeys = new Set(failures.map((entry) => entry.key));
        if (failedKeys.size) {
          const failedRecords = originals.filter((item) => failedKeys.has(item.key));
          setMediaItems((current) => {
            const alreadyPresent = new Set(current.map((item) => item.key));
            return [...failedRecords.filter((item) => !alreadyPresent.has(item.key)), ...current];
          });
        }

        flashGalleryMessage(
          failures.length
            ? `${success.length} enviados a Papelera · ${failures.length} requieren revisión.`
            : success.length === 1
              ? 'Archivo movido a Papelera.'
              : `${success.length} archivos movidos a Papelera.`,
        );

        // No full catalog / trash / checksum scan per click: one authoritative
        // reconciliation after ALL queued jobs have settled.
        mediaTrashJobsRef.current = Math.max(0, mediaTrashJobsRef.current - 1);
        if (mediaTrashJobsRef.current === 0) {
          mediaTrashReconcileTimerRef.current = window.setTimeout(() => {
            mediaTrashReconcileTimerRef.current = null;
            if (mediaTrashJobsRef.current !== 0) return;
            privateDataReadVersionRef.current += 1;
            void loadPrivateData();
            void loadTrashItems();
            // Rebuild visual groups just once after the complete series.
            setAiSimilarRefreshTick((current) => current + 1);
            if (mediaTrashNeedsDuplicateRefreshRef.current) {
              mediaTrashNeedsDuplicateRefreshRef.current = false;
              void loadDuplicateGroups(false);
            }
          }, 650);
        }
      }
    };

    // Serialize server writes while allowing unlimited UI navigation and
    // unrelated analysis. A rejected job never poisons the next one.
    const job = mediaTrashQueueRef.current.then(work, work);
    mediaTrashQueueRef.current = job.catch(() => undefined);
  }

  function trashExactDuplicateCopies(group: DuplicateGroup) {
    const keys = disposableExactDuplicateKeys(group, mediaItems, mediaTrashPendingRef.current, duplicateKeepKeys);
    const keep=group.items.find(item=>!keys.includes(item.key)&&mediaItems.some(record=>record.key===item.key)&&!mediaTrashPendingRef.current.has(item.key));
    if (keys.length&&keep) queueMediaTrash(keys, 'ai', keep.key);
  }

  const refreshStorageQuotas = useCallback((force = false) =>
    runRefreshStorageQuotas(force, {
      quotaRefreshInFlightRef, quotaLastRefreshRef, setGoogleAccounts,
    }), []);

  const loadPrivateData = useCallback(async (recoverNativeView = false) => {
    const readVersion = ++privateDataReadVersionRef.current;
    const isLatestRead = () => readVersion === privateDataReadVersionRef.current;
    const visibleRecords = (records: MediaRecord[]) =>
      records.filter((item) => !mediaTrashPendingRef.current.has(item.key));
    // This is the ONLY failure recovery path. It reads an already opted-in
    // device snapshot without authorizing a new online catalog revision.
    // No four-endpoint reconstruction, no mutation of local catalog receipts.
    const restoreOfflineView = async (): Promise<void> => {
      // A failed refresh is not a session revocation. Preserve the last
      // authenticated live view and decoded bytes while connectivity remains.
      // Explicit 401/403 and logout still revoke the proof below.
      if (!isLatestRead()) return;
      // A catalog failure is never evidence that the network is down.
      setCatalogRecovery(true);
      if(!navigator.onLine)setOfflineMode(true);
      if (navigator.onLine && confirmedOnlineCatalogRef.current) return;
      // Retain the authenticated index and existing read-only safeguards.
      if(navigator.onLine && onlineStartupIndexRef.current)return;
      const cached = await loadOfflineCatalog<
        OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>
      >().catch(() => null);
      if (!cached || !hasReadableCatalogShape(cached) || !isLatestRead() || (navigator.onLine && confirmedOnlineCatalogRef.current)) return;
      catalogProofRef.current = null;
      confirmedOnlineCatalogRef.current=false;
      setOnlineCatalogVerified(null);
      clearDrimeSessionThumbnails();
      clearThumbnailManifest();
      if(!navigator.onLine)setOfflineMode(true);
      setGoogleStatus(cached.google);
      setGoogleAccounts(cached.accounts);
      setFolders(current => current.length ? current : cached.folders);
      setMediaItems(current => current.length ? current : visibleRecords(cached.items));
    };
    // Pause expensive reads, but do not treat a delayed quota error as proof
    // of unavailability until tomorrow. Keep the local catalogue readable.
    if (Date.now() < cloudQuotaUntilRef.current) {
      if(isLatestRead())setOfflineConnectionInfo('Catálogo: límite diario de Cloudflare SQL · se conserva la última vista verificada.');
      await restoreOfflineView();
      return null;
    }
    // Use the saved version only with its corresponding verified local
    // snapshot. A 304 response then needs no account/folder/media scans.
    const localCatalog = liveCatalogRef.current ?? await loadOfflineCatalogVersion<
      OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>
    >().catch(() => null);
    // A legacy/unverified snapshot must request a fresh full response instead
    // of using 304 to perpetuate a potentially incomplete private catalog.
    const verifiedLocalCatalog = localCatalog &&
      hasVerifiedBootstrapCatalog(localCatalog.data, localCatalog.etag) ? localCatalog : null;
    const controller = new AbortController();
    const deadline = Date.now() + 30_000;
    let timeout: number | undefined;
    const savedProof = catalogProofRef.current;
    const baseProof = savedProof && verifiedLocalCatalog &&
      savedProof.data === verifiedLocalCatalog.data && savedProof.etag === verifiedLocalCatalog.etag
      ? savedProof.proof : null;
    const requestBootstrap = async (incremental: boolean) => {
      if (controller.signal.aborted || Date.now() >= deadline) return null;
      window.clearTimeout(timeout);
      // Keep the original fast header deadline. A successful response can
      // finish transferring its body on a congested connection, within the
      // same absolute budget (including the existing single delta fallback).
      timeout = window.setTimeout(() => controller.abort(), Math.min(9000, deadline - Date.now()));
      recordCloudActivity('bootstrapRequests');
      const headers = incremental ? {
        ...catalogVersionRequestHeaders(verifiedLocalCatalog?.etag),
        'X-HN-Catalog-Delta': '1',
        ...(baseProof ? { 'X-HN-Catalog-Snapshot-Proof': baseProof } : {}),
      } : {};
      if (!incremental || !verifiedLocalCatalog?.etag) recordCloudActivity('bootstrapWithoutEtag');
      return fetch('/api/bootstrap', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
        signal: controller.signal,
      }).then(response => {
        if (response.ok && !controller.signal.aborted) {
          window.clearTimeout(timeout);
          timeout = window.setTimeout(() => controller.abort(), Math.max(0, deadline - Date.now()));
        }
        return response;
      }).catch((error: unknown) => {
        const kind = controller.signal.aborted ? 'tiempo de espera del servidor agotado' :
          error instanceof Error ? error.name : 'error de red';
        if (isLatestRead()) setOfflineConnectionInfo('Catálogo: sin respuesta · ' + kind);
        return null;
      });
    };
    const negotiated = await negotiateCatalogBootstrap(
      verifiedLocalCatalog, baseProof, requestBootstrap, isLatestRead,
      event => recordCloudActivity(event === 'deltaAccepted' ? 'bootstrapDeltaResponse' : 'bootstrapDeltaRejected'),
    ).finally(() => window.clearTimeout(timeout));
    const bootstrapResponse = negotiated.response;
    // Report response outcomes, not SQL cost per response.
    if (!bootstrapResponse) recordCloudActivity('bootstrapFailed');
    else if (bootstrapResponse.status === 304) recordCloudActivity('bootstrapNotModified');
    else if (bootstrapResponse.ok) {
      if (!negotiated.usedDelta) {
        recordCloudActivity('bootstrapFullResponse');
        const responseEtag = bootstrapResponse.headers.get('etag');
        if (!responseEtag) recordCloudActivity('bootstrapFullMissingResponseEtag');
        else if (verifiedLocalCatalog?.etag === responseEtag) recordCloudActivity('bootstrapFullMatchingEtag');
        else if (verifiedLocalCatalog?.etag) recordCloudActivity('bootstrapFullChangedEtag');
      }
    }
    else recordCloudActivity('bootstrapFailed');
    if (bootstrapResponse?.status === 304 && verifiedLocalCatalog) {
      // A superseded 304 is not proof for the *current* offline sync.
      // Ignore it for UI AND for the caller that may start media downloads.
      if (!isLatestRead()) return null;
      confirmedOnlineCatalogRef.current=true;
      onlineStartupIndexRef.current=false;
      if(verifiedLocalCatalog.etag && onlineStartupSavedEtagRef.current!==verifiedLocalCatalog.etag){
        offlineCatalogSaveRef.current=offlineCatalogSaveRef.current.catch(()=>undefined)
          .then(()=>persistStartupIndex(verifiedLocalCatalog.data,verifiedLocalCatalog.etag)).catch(()=>undefined);
      }
      setOnlineCatalogVerified(new Map(verifiedLocalCatalog.data.items.map(item => [item.key, item])));
      setOfflineConnectionInfo('');
      setCatalogRecovery(false);
      if(navigator.onLine)setOfflineMode(false);
      setGoogleStatus(verifiedLocalCatalog.data.google);
      setGoogleAccounts(verifiedLocalCatalog.data.accounts);
      // A native offline screen may hold nonempty, stale lists. The verified
      // snapshot, including an empty folder list, is authoritative on recovery.
      // Normal online 304s retain optimistic UI while mutations are in flight.
      if (recoverNativeView) {
        liveCatalogRef.current = verifiedLocalCatalog;
        setFolders(current => retainUnchangedCatalogRecords(current, verifiedLocalCatalog.data.folders));
        setMediaItems(current => retainUnchangedCatalogRecords(current, visibleRecords(verifiedLocalCatalog.data.items)));
      } else {
        setFolders((current) => current.length ? current : verifiedLocalCatalog.data.folders);
        setMediaItems((current) => current.length ? current : visibleRecords(verifiedLocalCatalog.data.items));
      }
      return verifiedLocalCatalog.data.items;
    }
    if (bootstrapResponse?.status === 401 || bootstrapResponse?.status === 403) {
      // A real authorization refusal cannot be reinterpreted as offline
      // consent. Keep private bytes untouched, but revoke their display gate.
      if (isLatestRead()) {
        confirmedOnlineCatalogRef.current=false;
        setOnlineCatalogVerified(null);
        clearStartupIndex();
        setFileSessionConfirmed(false);
        clearDrimeSessionThumbnails();
        clearThumbnailManifest();
        liveCatalogRef.current = null; catalogProofRef.current = null;
        setCatalogRecovery(false);
        setOfflineMode(!navigator.onLine);
        setAuth(current=>current?{...current,authenticated:false}:current);
        setMediaItems([]);
        setFolders([]);
        setGoogleAccounts([]);
        setOfflineConnectionInfo('Catálogo: HTTP ' + bootstrapResponse.status + ' · sesión no autorizada.');
      }
      return null;
    }
    if (bootstrapResponse && !bootstrapResponse.ok && isLatestRead()) {
      const detail = await bootstrapResponse.clone().json().catch(() => null) as
        BootstrapFailureDetail | null;
      if (isLatestRead()) {
        setOfflineConnectionInfo(describeBootstrapFailure(bootstrapResponse.status, detail));
      }
      if (detail?.error === 'bootstrap_storage_read_failed' && detail.reason === 'daily_quota') {
        const reset = nextCloudQuotaProbeUtc(new Date());
        cloudQuotaUntilRef.current = reset;
        try { window.localStorage.setItem('hn-cloud-quota-until', String(reset)); } catch { /* optional */ }
        await restoreOfflineView();
        // Do not retry older catalog endpoints: they hit the same exhausted
        // SQLite quota and amplify daily read usage.
        return null;
      }
    }

    if (bootstrapResponse?.ok) {
      const payload: unknown = negotiated.payload;
      const responseEtag = bootstrapResponse.headers.get('etag');
      if (!hasVerifiedBootstrapCatalog(payload, responseEtag)) {
        // A 200 with broken/missing proof must NOT overwrite UI or IndexedDB.
        // Use the last authorized local snapshot if the page has no live list.
        if (isLatestRead()) {
          setOfflineConnectionInfo(controller.signal.aborted
            ? 'Catálogo: descarga agotó el tiempo de espera; se conservan las fotos guardadas.'
            : payload === null
              ? 'Catálogo: descarga interrumpida o JSON inválido; se conservan las fotos guardadas.'
              : 'Catálogo: respuesta incompleta; se conservan las fotos guardadas.');
          await restoreOfflineView();
        }
        return null;
      }
      const data = payload as {
        google: GoogleStatus;
        accounts: GoogleAccount[];
        folders: FolderRecord[];
        items: MediaRecord[];
      };

      // A completed but superseded 200 must never enter offline synchronization.
      if (!isLatestRead()) return null;
      cloudQuotaUntilRef.current = 0;
      try { window.localStorage.removeItem('hn-cloud-quota-until'); } catch { /* optional */ }
      setOfflineConnectionInfo('');
      setCatalogRecovery(false);
      if(navigator.onLine)setOfflineMode(false);
      confirmedOnlineCatalogRef.current=true;
      onlineStartupIndexRef.current=false;
      setOnlineCatalogVerified(new Map(data.items.map(item => [item.key, item])));
      clearThumbnailManifest();
      liveCatalogRef.current = { data, etag: responseEtag };
      catalogProofRef.current = negotiated.snapshotProof && responseEtag
        ? { data, etag: responseEtag, proof: negotiated.snapshotProof } : null;
      setGoogleStatus(data.google);
      setGoogleAccounts(data.accounts);
      setFolders((current) => retainUnchangedCatalogRecords(current, data.folders));
      setMediaItems((current) => retainUnchangedCatalogRecords(current, visibleRecords(data.items)));
      offlineCatalogSaveRef.current = offlineCatalogSaveRef.current
        .catch(() => undefined)
        .then(()=>persistStartupIndex(data,responseEtag).catch(()=>undefined))
        .then(() => saveOfflineCatalog(
          data, bootstrapResponse.headers.get('etag') ?? undefined,
        ))
        .catch(() => { /* Optional local storage. */ });
      return data.items;
    }

    // The only failure path is read-only recovery from the existing opted-in
    // private snapshot. Four independent legacy endpoints cannot certify one
    // atomic catalog revision and must never repopulate the live gallery.
    if (bootstrapResponse?.status === 304 && !verifiedLocalCatalog) {
      if (isLatestRead()) {
        setOfflineConnectionInfo('Catálogo: HTTP 304 sin copia verificada; se conservan las fotos guardadas.');
      }
    }
    await restoreOfflineView();
    return null;
  }, []);

  // Share only currently running routine automatic reads, not manual reads,
  // recovery, writes or push invalidations. A version change breaks sharing.
  const loadAutomaticPrivateData = useCallback(() => {
    const pending=automaticCatalogReadRef.current;
    if(pending && pending.version===privateDataReadVersionRef.current) return pending.task;
    const task=loadPrivateData();
    const entry={version:privateDataReadVersionRef.current,task};
    automaticCatalogReadRef.current=entry;
    void task.finally(()=>{
      if(automaticCatalogReadRef.current===entry)automaticCatalogReadRef.current=null;
    }).catch(()=>undefined);
    return task;
  }, [loadPrivateData]);

  useEffect(() => {
    if (!auth?.authenticated || navigationHistoryReadyRef.current) return;

    const initialFolderKey = currentFolderKey;
    if (initialFolderKey && !folders.some((folder) => folder.key === initialFolderKey)) {
      return;
    }

    const chain = buildFolderNavigationChain(initialFolderKey, folders);

    window.history.replaceState(
      buildInitialCloudHistoryState(window.history.state),
      '',
      window.location.href,
    );

    chain.forEach((folderKey) => {
      window.history.pushState(
        {
          ...(window.history.state ?? {}),
          hnFolder: folderKey,
        },
        '',
        window.location.href,
      );
    });

    navigationHistoryReadyRef.current = true;
  }, [auth?.authenticated, folders, currentFolderKey]);

  useEffect(() => {
    const handleCloudBack = (event: PopStateEvent) => {
      let state = (event.state ?? {}) as Record<string, unknown>;
      // Repair old history entries after AUDIO folder deletion without a new
      // listener or redirects. Only AUDIO state is changed; gallery is untouched.
      if (state.hnAudio === true && typeof state.hnAudioFolderKey === 'string'
        && deletedAudioFolderFallbacksRef.current.has(state.hnAudioFolderKey)) {
        state = {
          ...state,
          hnAudioFolderKey: deletedAudioFolderFallbacksRef.current.get(state.hnAudioFolderKey) ?? null,
          hnAudioFolderActionKey: null,
          hnAudioPlus: false,
          hnAudioCreate: false,
        };
        window.history.replaceState(state, '', window.location.href);
      }
      const targetFolderKey = typeof state.hnFolder === 'string' ? state.hnFolder : null;

      // Temporary screens sometimes close directly after moving, organizing or
      // selecting files, leaving a stale pushState entry behind. Android Back
      // must NOT replay invisible actions in the same folder. If no overlay is
      // actually open, skip those entries until a different folder (or the
      // previous real browser page) is reached.
      const hasVisibleHistoryLayer = Boolean(
        viewerIndex !== null ||
        selectedMediaKeys.length ||
        selectedMedia ||
        actionMedia ||
        folderAction ||
        showStorageInfo ||
        showAudioLibrary ||
        showBooks ||
        showTrash ||
        showDuplicates ||
        trashViewerKey ||
        trashSelectedKeys.length ||
        showTrashViewMenu ||
        trashDeleteKeys?.length ||
        showAiPanel ||
        showSemanticSearch ||
        aiExpandedModule ||
        aiReviewDetail ||
        showCreateFolder ||
        showInstallHelp ||
        showMoveMedia ||
        deleteMediaKeys?.length ||
        showPlusMenu ||
        showGallerySearch ||
        showGalleryMenu
      );
      if (shouldSkipStaleHistoryEntry({
        historyReady: navigationHistoryReadyRef.current,
        destination: state,
        targetFolderKey, currentFolderKey, hasVisibleHistoryLayer,
      })) {
        window.history.back();
        return;
      }

      // The gallery and its fullscreen viewer share the SAME popstate owner.
      // Android WebView Back, browser Back and iPhone PWA Back all pass through
      // this handler; a nested layer retaining hnViewer does not close media.
      if (shouldCloseViewerOnHistoryChange(viewerIndex !== null, state)) {
        Object.values(viewerVideoRefs.current).forEach((video) => video?.pause());
        setViewerIndex(null);
        setViewerPlaying(false);
        setViewerTime(0);
        setViewerDuration(0);
        setViewerControlsVisible(true);
        setViewerPhotoZoom(1);
        viewerSettledIndexRef.current = null;
        if (viewerScrollTimerRef.current !== null) {
          window.clearTimeout(viewerScrollTimerRef.current);
          viewerScrollTimerRef.current = null;
        }
      }

      const layers = projectCloudHistoryLayers(state, selectedMediaKeys.length);
      setCurrentFolderKey(targetFolderKey);
      setGallerySearch('');
      setShowGallerySearch(layers.gallerySearchOpen);
      setShowGalleryMenu(layers.galleryMenuOpen);
      setShowPlusMenu(layers.plusMenuOpen);

      if (layers.clearPlusOnSelectionExit) {
        window.history.replaceState(
          {
            ...state,
            hnPlus: false,
          },
          '',
          window.location.href,
        );
      }

      setShowStorageInfo(layers.profileOpen);
      setShowAudioLibrary(layers.audioOpen);
      setShowBooks(state.hnBooks === true);
      setBookRoute(state.hnBooksMode === 'editor' || state.hnBooksMode === 'reader' ? state.hnBooksMode : 'library');
      setBookId(typeof state.hnBooksId === 'string' ? state.hnBooksId : null);
      setAudioFolderKey(layers.audioFolderKey);
      setAudioMenuOpen(layers.audioMenuOpen);
      setAudioCreateOpen(layers.audioCreateOpen);
      setAudioFolderActionKey(layers.audioFolderActionKey);
      setShowTrash(layers.trashOpen);
      setShowDuplicates(layers.duplicatesOpen);
      setTrashViewerKey(layers.trashViewerKey);
      if (layers.clearTrashSelection) setTrashSelectedKeys([]);
      setShowTrashViewMenu(layers.trashMenuOpen);
      if (layers.clearTrashDelete) setTrashDeleteKeys(null);
      setShowAiPanel(layers.aiOpen);
      setShowSemanticSearch(layers.semanticOpen);
      setAiExpandedModule(layers.aiModule);
      if (layers.clearAiReview) {
        setAiReviewDetail(null);
        setAiReviewSelectedKeys([]);
      }
      setShowCreateFolder(layers.createFolderOpen);
      setShowInstallHelp(layers.installHelpOpen);
      setShowMoveMedia(layers.moveMediaOpen);

      if (layers.clearDeleteConfirm) {
        setDeleteMediaKeys(null);
      }

      if (layers.clearMediaSelection) {
        setSelectedMediaKeys([]);
      }

      setSelectedMedia(
        layers.mediaDetailsKey
          ? mediaItems.find((item) => item.key === layers.mediaDetailsKey) ?? null
          : null,
      );

      setFolderAction(
        layers.folderActionKey
          ? folders.find((folder) => folder.key === layers.folderActionKey) ?? null
          : null,
      );

      if (!layers.folderActionKey) {
        setFolderActionMode('details');
      }

      setActionMedia(null);
    };

    window.addEventListener('popstate', handleCloudBack);
    return () => window.removeEventListener('popstate', handleCloudBack);
  }, [
    folders, mediaItems, currentFolderKey, viewerIndex,
    selectedMediaKeys.length, selectedMedia?.key, actionMedia?.key,
    folderAction?.key, showStorageInfo, showAudioLibrary, showBooks, audioFolderKey, audioMenuOpen, audioCreateOpen, audioFolderActionKey, showTrash, showDuplicates,
    trashViewerKey, trashSelectedKeys.length, showTrashViewMenu,
    trashDeleteKeys?.length, showAiPanel, showSemanticSearch, aiExpandedModule,
    aiReviewDetail?.id, showCreateFolder, showInstallHelp,
    showMoveMedia, deleteMediaKeys?.length, showPlusMenu,
    showGallerySearch, showGalleryMenu,
  ]);

  useEffect(() => {
    if (!showStorageInfo || window.history.state?.hnProfile === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnProfile: true },
      '',
      window.location.href,
    );
  }, [showStorageInfo]);

  // Reuse the sole App history owner for Android and PWA Back.
  useEffect(() => {
    if (!showAudioLibrary || window.history.state?.hnAudio === true) return;
    window.history.pushState(
      {
        ...(window.history.state ?? {}),
        hnAudio: true,
        hnAudioFolderKey: null,
        hnAudioPlus: false,
        hnAudioCreate: false,
      },
      '',
      window.location.href,
    );
  }, [showAudioLibrary]);

  // Nested AUDIO layers use the same sole App popstate owner as Álbumes.
  useEffect(() => {
    if (!showAudioLibrary || !audioMenuOpen || window.history.state?.hnAudioPlus === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnAudio: true, hnAudioPlus: true },
      '', window.location.href,
    );
  }, [showAudioLibrary, audioMenuOpen]);

  useEffect(() => {
    if (!showAudioLibrary || !audioCreateOpen || window.history.state?.hnAudioCreate === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnAudio: true, hnAudioCreate: true },
      '', window.location.href,
    );
  }, [showAudioLibrary, audioCreateOpen]);

  useEffect(() => {
    if (!showTrash || window.history.state?.hnTrash === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnTrash: true },
      '',
      window.location.href,
    );
  }, [showTrash]);

  useEffect(() => {
    if (!showDuplicates || window.history.state?.hnDuplicates === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnDuplicates: true },
      '',
      window.location.href,
    );
  }, [showDuplicates]);

  useEffect(() => {
    if (!showDuplicates) return;
    void loadDuplicateGroups(true);
  }, [showDuplicates]);

  // No speculative checksum scans at startup or while resuming the app.
  // The Duplicados screen and explicit ANALIZAR buttons still work normally.

  useEffect(() => {
    if (!trashViewerKey || window.history.state?.hnTrashViewerKey === trashViewerKey) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnTrashViewerKey: trashViewerKey },
      '',
      window.location.href,
    );
  }, [trashViewerKey]);

  useEffect(() => {
    if (!trashSelectedKeys.length || window.history.state?.hnTrashSelection === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnTrashSelection: true },
      '',
      window.location.href,
    );
  }, [trashSelectedKeys.length]);

  useEffect(() => {
    if (!showTrashViewMenu || window.history.state?.hnTrashViewMenu === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnTrashViewMenu: true },
      '',
      window.location.href,
    );
  }, [showTrashViewMenu]);

  useEffect(() => {
    if (!trashDeleteKeys?.length || window.history.state?.hnTrashDelete === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnTrashDelete: true },
      '',
      window.location.href,
    );
  }, [trashDeleteKeys?.length]);

  useEffect(() => {
    if (!showAiPanel || window.history.state?.hnAi === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnAi: true },
      '',
      window.location.href,
    );
  }, [showAiPanel]);

  // Android's native Back gesture returns from semantic search to the AI hub.
  // The semantic layer must have its own history entry, just like other panels.
  useEffect(() => {
    if (!showAiPanel || !showSemanticSearch || window.history.state?.hnSemantic === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnAi: true, hnSemantic: true },
      '',
      window.location.href,
    );
  }, [showAiPanel, showSemanticSearch]);

  useEffect(() => {
    if (!showAiPanel || !aiExpandedModule || window.history.state?.hnAiModule === aiExpandedModule) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnAi: true, hnAiModule: aiExpandedModule },
      '',
      window.location.href,
    );
  }, [showAiPanel, aiExpandedModule]);

  useEffect(() => {
    if (!aiReviewDetail || window.history.state?.hnAiReview === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnAiReview: true },
      '',
      window.location.href,
    );
  }, [aiReviewDetail?.id, aiReviewDetail?.kind]);

  useEffect(() => {
    if (!aiReviewSelectedKeys.length) return;
    const validKeys = new Set(mediaItems.map((item) => item.key));
    setAiReviewSelectedKeys((current) => current.filter((key) => validKeys.has(key)));
  }, [mediaItems]);

  // A changed library invalidates the previous per-card "up to date" message.
  // Keep cached fingerprints, but don't claim newly added media were reviewed.
  useEffect(() => {
    setAiModuleMessages((current) => current.similar || current.quality
      ? { similar: '', quality: '' }
      : current);
  }, [mediaItems]);

  useEffect(() => {
    let cancelled = false;
    let debounceTimer: number | null = null;
    if (!mediaItems.length) {
      setAiSimilarGroups((current) => current.length ? [] : current);
      return () => { cancelled = true; };
    }

    // The queue already patched only the affected cards. Avoid spawning
    // multiple expensive similarity workers during rapid-fire deletions.
    if (mediaTrashJobsRef.current > 0) return () => { cancelled = true; };

    debounceTimer = window.setTimeout(() => {
      void buildAiSimilarGroupsInBackground(
        mediaItems,
        aiFingerprintRef.current,
      ).then((groups) => {
        if (!cancelled && mediaTrashJobsRef.current === 0) {
          setAiSimilarGroups(groups);
        }
      });
    }, 420);

    return () => {
      cancelled = true;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    };
  }, [mediaItems, aiSimilarRefreshTick]);

  // Opening Centro IA never starts a costly duplicate checksum scan.

  // Similares y Calidad are now strictly opt-in. Preserve cached results,
  // existing explicit analysis buttons, and the full "Analizar todo" action.
  // Never download thumbnails on a foreground timer or during gallery browsing.

  useEffect(() => {
    if (!showCreateFolder || window.history.state?.hnCreateFolder === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnCreateFolder: true },
      '',
      window.location.href,
    );
  }, [showCreateFolder]);

  useEffect(() => {
    if (!showInstallHelp || window.history.state?.hnInstallHelp === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnInstallHelp: true },
      '',
      window.location.href,
    );
  }, [showInstallHelp]);

  useEffect(() => {
    if (!selectedMedia || window.history.state?.hnMediaDetailsKey === selectedMedia.key) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnMediaDetailsKey: selectedMedia.key },
      '',
      window.location.href,
    );
  }, [selectedMedia?.key]);

  useEffect(() => {
    if (!folderAction || window.history.state?.hnFolderActionKey === folderAction.key) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnFolderActionKey: folderAction.key },
      '',
      window.location.href,
    );
  }, [folderAction?.key]);

  useEffect(() => {
    if (!showMoveMedia || window.history.state?.hnMoveMedia === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnMoveMedia: true },
      '',
      window.location.href,
    );
  }, [showMoveMedia]);

  useEffect(() => {
    if (!deleteMediaKeys?.length || window.history.state?.hnDeleteConfirm === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnDeleteConfirm: true },
      '',
      window.location.href,
    );
  }, [deleteMediaKeys?.length]);

  useEffect(() => {
    if (!selectedMediaKeys.length || window.history.state?.hnSelection === true) return;

    const currentState = (window.history.state ?? {}) as Record<string, unknown>;
    if (currentState.hnPlus === true && !showPlusMenu) {
      window.history.replaceState(
        {
          ...currentState,
          hnPlus: false,
        },
        '',
        window.location.href,
      );
    }

    window.history.pushState(
      {
        ...(window.history.state ?? {}),
        hnSelection: true,
        hnPlus: false,
      },
      '',
      window.location.href,
    );
  }, [selectedMediaKeys.length, showPlusMenu]);

  useEffect(() => {
    if (!showPlusMenu || window.history.state?.hnPlus === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnPlus: true },
      '',
      window.location.href,
    );
  }, [showPlusMenu]);

  useEffect(() => {
    if (!showGallerySearch || window.history.state?.hnSearch === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnSearch: true },
      '',
      window.location.href,
    );
  }, [showGallerySearch]);

  useEffect(() => {
    if (!showGalleryMenu || window.history.state?.hnGalleryMenu === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnGalleryMenu: true },
      '',
      window.location.href,
    );
  }, [showGalleryMenu]);

  useEffect(() => {
    let lastReported = '';
    const readNativeDiagnostic = () => {
      try {
        if (!window.HavanaNativeDiagnostics?.isAvailable?.()) return;
        const report = window.HavanaNativeDiagnostics.getReport?.().trim();
        if (report && report !== lastReported) recordDiagnosticAction('nativeVideoError');
        lastReported = report || '';
        setNativeVideoDiagnostic(report || null);
      } catch {
        // Diagnostics are best-effort and must never block the app.
      }
    };

    readNativeDiagnostic();
    window.addEventListener('hn-native-diagnostics', readNativeDiagnostic);

    return () => {
      window.removeEventListener('hn-native-diagnostics', readNativeDiagnostic);
    };
  }, []);

  useEffect(() => {
    void (async () => {
      // Begin the online session check before waiting on IndexedDB catalog
      // hydration. Its result is consumed through the same existing auth
      // gate; no thumbnail, profile or private API access is granted early.
      const requestInitialSession = async (): Promise<AuthStatus> => {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 9000);
        try {
          const response = await fetch('/api/auth/status', {
            credentials: 'same-origin', signal: controller.signal,
          });
          if (!response.ok) throw Error('session_check_failed');
          return await response.json() as AuthStatus;
        } finally { window.clearTimeout(timeout); }
      };
      // Resolve rejection into a result so IndexedDB completion cannot
      // produce an unhandled promise rejection before we consume the check.
      const onlineSessionCheck = navigator.onLine
        ? requestInitialSession().then(
          status => ({ok: true as const, status}),
          error => ({ok: false as const, error}),
        ) : null;
      // Read the online launch index concurrently with the session request.
      const onlineIndexRead=navigator.onLine?loadOnlineStartupCatalog<OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>().catch(()=>null):Promise.resolve(null);
      // Render the already verified phone catalog IMMEDIATELY, whether
      // Android reports Wi-Fi or not. Authentication is then checked silently.
      // Nothing here downloads photos or turns on offline storage for opt-outs.
      const previous = await loadOfflineCatalogVersion<
        OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>
      >().catch(() => null);
      const cached = previous?.data;
      if (cached && hasReadableCatalogShape(cached)) {
        liveCatalogRef.current = previous;
        // The saved catalog is allowed only under the existing opt-in and
        // authentication rules. Don't block the ONLINE first gallery paint
        // on Offline settings or a scan of thousands of cache keys.
        const offlinePrefsRead = offlineSettings().catch(() => null);
        if (navigator.onLine) {
          void offlinePrefsRead.then(prefs => { if (prefs) setOfflinePrefs(prefs); });
        } else {
          const prefs = await offlinePrefsRead;
          if (prefs) setOfflinePrefs(prefs);
        }
        // Withhold online thumbnail requests while restoring an existing
        // offline catalog; the server still must confirm session/canonical
        // catalog before a local-first image can be exposed.
        if (navigator.onLine) setAwaitingOnlineSession(true);
        setAuth({ configured: true, authenticated: true });
        setOfflineMode(!navigator.onLine);
        setGoogleStatus(cached.google);
        setGoogleAccounts(cached.accounts);
        setFolders(cached.folders);
        setMediaItems(cached.items);
        if (!navigator.onLine) return;
      }
      // Only a confirmed live session can expose the separate online index.
      const restoreOnlineStartupIndex=async()=>{
        const saved=await onlineIndexRead;
        const verifiedSaved=saved&&hasVerifiedBootstrapCatalog(saved.data,saved.etag)?saved:null;
        onlineStartupSavedEtagRef.current=verifiedSaved?.etag??null;
        const index=verifiedSaved?verifiedSaved:
          previous&&hasVerifiedBootstrapCatalog(previous.data,previous.etag)?previous:null;
        if(!navigator.onLine||!index)return;
        setAwaitingOnlineSession(true);
        setCatalogRecovery(true);
        liveCatalogRef.current=index;
        onlineStartupIndexRef.current=true;
        setOfflineMode(!navigator.onLine);
        setGoogleStatus(index.data.google);
        setGoogleAccounts(index.data.accounts);
        setFolders(index.data.folders);
        setMediaItems(index.data.items);
      };
      try {
        const sessionCheck = await (onlineSessionCheck ?? requestInitialSession().then(
          status => ({ok: true as const, status}),
          error => ({ok: false as const, error}),
        ));
        if (!sessionCheck.ok) throw sessionCheck.error;
        const status = sessionCheck.status;

        if (status.authenticated) {
          await restoreOnlineStartupIndex();
          setOfflineMode(!navigator.onLine);
          setFileSessionConfirmed(true);
          setAuth(status);
          try { await loadPrivateData(); }
          finally { setAwaitingOnlineSession(false); }
          return;
        }

        if (window.HavanaNativeUploads?.isAvailable?.()) {
          const token = window.localStorage.getItem('hn_trusted_device_token');

          if (token) {
            const trustedResponse = await fetch('/api/auth/device', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ token }),
            });

            if (trustedResponse.ok) {
              const trusted = await trustedResponse.json() as {
                ok: boolean;
                deviceToken?: string;
              };

              if (trusted.deviceToken) {
                window.localStorage.setItem('hn_trusted_device_token', trusted.deviceToken);
              }

              await restoreOnlineStartupIndex();
              setOfflineMode(!navigator.onLine);
              setFileSessionConfirmed(true);
              setAuth({ configured: true, authenticated: true });
              try { await loadPrivateData(); }
              finally { setAwaitingOnlineSession(false); }
              return;
            }

            window.localStorage.removeItem('hn_trusted_device_token');
          }
        }

        liveCatalogRef.current = null; catalogProofRef.current = null;
        confirmedOnlineCatalogRef.current=false;
        setOnlineCatalogVerified(null);
        clearDrimeSessionThumbnails();
        clearThumbnailManifest();
        clearStartupIndex();
        setFileSessionConfirmed(false);
        setAwaitingOnlineSession(false);
        setAuth(status);
      } catch {
        setAwaitingOnlineSession(false);
        // Offline access is explicit opt-in on this device. Never override an
        // authoritative unauthenticated server response with a local snapshot.
        try {
          const cached = await loadOfflineCatalog<OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>();
          if (cached && hasReadableCatalogShape(cached)) {
            setAuth({configured: true, authenticated: true});
            setOfflineMode(true);
            setGoogleStatus(cached.google);
            setGoogleAccounts(cached.accounts);
            setFolders(cached.folders);
            setMediaItems(cached.items);
            return;
          }
        } catch { /* Offline storage may not be available. */ }
        setAuth({ configured: true, authenticated: false });
      }
    })();
  }, [loadPrivateData]);

  useEffect(() => {
    try {
      window.localStorage.removeItem('hn_current_folder');
    } catch {
      // Old persisted folder state is optional and can be ignored.
    }
  }, []);

  useEffect(() => {
    if (
      currentFolderKey &&
      folders.length > 0 &&
      !folders.some((folder) => folder.key === currentFolderKey)
    ) {
      setCurrentFolderKey(null);
    }
  }, [folders, currentFolderKey]);

  useEffect(() => {
    setSelectedMediaKeys([]);
    setShowMoveMedia(false);
    setActionMedia(null);

    clearMediaLongPress();
    suppressMediaClickRef.current = null;

    clearFolderLongPress();
    suppressFolderClickRef.current = null;
    setFolderAction(null);
    setFolderActionMode('details');
  }, [currentFolderKey]);

  useEffect(() => {
    // Opening the profile/SQL monitor must never scan the media catalog.
    // Only entering Trash explicitly requests its authoritative contents.
    if (!showStorageInfo || !showTrash) return;
    void loadTrashItems();
  }, [showStorageInfo, showTrash, loadTrashItems]);

  useEffect(() => {
    if (!auth?.authenticated || !googleAccounts.length) return;

    void refreshStorageQuotas();

    const handleQuotaVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshStorageQuotas();
      }
    };

    document.addEventListener('visibilitychange', handleQuotaVisibility);
    return () => document.removeEventListener('visibilitychange', handleQuotaVisibility);
  }, [auth?.authenticated, googleAccounts.length, refreshStorageQuotas]);

  useNativeUploadStatus(setNativeUploadStatus, nativeUploadProgressRef, requestUploadCatalogRefresh);

  // Only recompute and sort quality flags when their source data changes,
  // never for every button press, panel transition or progress message.
  const aiQualityItems = useMemo(
    () => buildAiQualityItems(mediaItems, aiFingerprints),
    [mediaItems, aiFingerprints],
  );
  // Review hints reuse current local metrics and do not re-sort on ordinary
  // photo swipes, progress updates or other unrelated React renders.
  const aiSimilarReviewHints = useMemo(() => {
    const hints = new Map<string, ReturnType<typeof suggestSimilarReviewPhoto>>();
    for (const group of aiSimilarGroups.slice(0, 30)) {
      hints.set(group.id, suggestSimilarReviewPhoto(group.items, aiFingerprints));
    }
    return hints;
  }, [aiSimilarGroups, aiFingerprints]);

  const connectedBytes = useMemo(
    () => connectedStorageBytes(googleAccounts),
    [googleAccounts],
  );

  const usedBytes = useMemo(
    () => usedStorageBytes(googleAccounts),
    [googleAccounts],
  );

  const availableBytes = freeStorageBytes(connectedBytes, usedBytes);
  const trashBytes = useMemo(
    () => trashStorageBytes(trashItems),
    [trashItems],
  );
  const trashDeleteBytes = useMemo(
    () => selectedTrashStorageBytes(trashItems, trashDeleteKeys),
    [trashItems, trashDeleteKeys],
  );
  const trashViewerItem = findTrashViewerMedia(trashItems, trashViewerKey);
  // Existing Smart Offline Sync opt-in controls whether the very same copies
  // can be used for faster thumbnails while online. Videos keep their path.
  const thumbnailLocalMode: LocalThumbnailPermission = thumbnailReadPermission({
    authenticated: auth?.authenticated === true,
    offlineMode: catalogReadOnly,
    offlineEnabled: offlinePrefs?.enabled === true,
    awaitingOnlineSession,
    onlineCatalogVerified: onlineCatalogVerified !== null,
  });

  const {
    currentFolder, childFolders, visibleMedia, albumCoverIndex,
    normalizedSearch, shownFolders, shownMedia,
  } = useGalleryCatalogView({
    folders, mediaItems, currentFolderKey, gallerySearch, folderDragOrder,
  });

  const {
    galleryGridRef, virtualizeGalleryGrid, galleryRenderMedia,
    galleryTopSpacer, galleryBottomSpacer,
  } = useGalleryVirtualWindow({
    currentFolderKey, viewDensity, normalizedSearch,
    shownFoldersCount: shownFolders.length,
    shownMedia, mediaDragging: Boolean(mediaDragVisual),
    folderDragging: Boolean(folderDragVisual),
  });
  const viewerMedia = viewerIndex !== null ? (visibleMedia[viewerIndex] ?? null) : null;
  // OPFS is consulted only for the active gallery video when there is no internet.
  // The normal Google Drive source and native Android route remain unchanged online.
  const offlineVideoPlayback = useOpfsGalleryPlayback(
    viewerMedia?.mimeType.startsWith('video/') ? viewerMedia.key : null,
    (offlineMode || navigator.onLine === false) && !(viewerMedia && navigator.onLine !== false && originalMediaContentUrl(viewerMedia).includes('?drimeId=')),
  );
  // Counts actual viewer transitions, independent of which tile opened it.
  useEffect(() => {
    if (!viewerMedia) return;
    recordDiagnosticAction(viewerMedia.mimeType.startsWith('video/') ? 'openVideoWeb' : 'openPhoto');
  }, [viewerMedia?.key]);
  const {
    center: viewerWindowCenter,
    start: viewerWindowStart,
    end: viewerWindowEnd,
  } = projectViewerWindow(viewerIndex, viewerWindowAnchor, visibleMedia.length);

  // The existing carousel owns one 90ms timer and the same viewer state refs.
  // No new effect or listener is added by delegating its scroll calculation.
  const handleViewerCarouselScroll = createViewerCarouselScrollHandler({
    visibleMedia, videoDurations, viewerWindowCenter,
    viewerNeedsPositionRef, viewerScrollTimerRef, viewerSettledIndexRef,
    viewerVideoRefs, setViewerWindowAnchor, setViewerIndex,
    setViewerPlaying, setViewerTime, setViewerDuration,
    setViewerControlsVisible, setViewerPhotoZoom,
    onSwipe: () => recordDiagnosticAction('viewerSwipe'),
  });

  useEffect(() => {
    if (viewerIndex === null) {
      setViewerWindowAnchor(null);
      return;
    }
    setViewerControlsVisible(true);
    setViewerPhotoZoom(1);
  }, [viewerIndex]);

  useViewerAutoHideControls(
    viewerMedia?.key,
    viewerMedia?.mimeType.startsWith('video/') === true,
    viewerPlaying,
    setViewerControlsVisible,
  );

  // The virtual viewer already mounts the preceding and next thumbnail.
  // Avoid creating two more detached Image objects on every slide change.

  useEffect(() => {
    if (viewerIndex === null || !viewerNeedsPositionRef.current) return;

    const frame = window.requestAnimationFrame(() => {
      const carousel = viewerCarouselRef.current;
      if (!carousel || !carousel.clientWidth) return;

      viewerSettledIndexRef.current = viewerIndex;
      carousel.scrollTo({
        left: viewerIndex * carousel.clientWidth,
        behavior: 'auto',
      });

      window.requestAnimationFrame(() => {
        viewerNeedsPositionRef.current = false;
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [viewerIndex]);

  useEffect(() => {
    if (!viewerMedia || window.history.state?.hnViewer === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnViewer: true },
      '',
      window.location.href,
    );
  }, [viewerMedia?.key]);

  const oauthParams = new URLSearchParams(window.location.search);
  const oauthMessage = oauthParams.get('google');
  const oauthAccountId = oauthParams.get('accountId');

  async function login(event: FormEvent) {
    event.preventDefault();
    return runLogin(password, { setLoginError, setPassword, setAuth, loadPrivateData:async()=>{setOfflineMode(false);setFileSessionConfirmed(true);return loadPrivateData();} });
  }

  async function createFolder(event: FormEvent) {
    event.preventDefault();
    if (denyOfflineWrite()) return;
    const name = newFolderName.trim();
    if (!name || creatingFolder) return;

    setCreatingFolder(true);

    try {
      const response = await fetch('/api/folders', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          parentKey: currentFolderKey,
        }),
      });

      if (!response.ok) throw new Error('No se pudo crear la carpeta.');

      const data = await response.json() as { folder: FolderRecord };
      setFolders((current) => [...current, data.folder]);
      setNewFolderName('');
      setShowCreateFolder(false);
      clearCurrentHistoryFlag('hnCreateFolder');
      hidePlusMenuWithoutNavigation();
    } catch {
      setUploadMessage('No se pudo crear la carpeta.');
    } finally {
      setCreatingFolder(false);
    }
  }

  async function uploadFiles(files: File[]) {
    if (denyOfflineWrite()) return;
    if (!files.length || uploading) return;
    if (webUploadLoadingRef.current) return;
    if (!googleAccounts.length) {
      if (!(drimeQuota?.connected && drimeQuota.writeReady)) {
        setShowStorageInfo(true);
        return;
      }
    }
    webUploadLoadingRef.current=true;
    setUploading(true);
    try {
      const {runWebUploadBatch}=await import('../features/media/runWebUploadBatch');
      const alternative = import('../features/drime/upload').then(({createDrimeBatchUploader}) => createDrimeBatchUploader(currentFolderKey,currentFolder?.name||'RAÍZ'));
      await runWebUploadBatch(files, {
        currentFolderKey, folderName: currentFolder?.name,
        setUploading, setUploadMessage, setMediaItems, setGoogleAccounts,
        hidePlusMenuWithoutNavigation, loadPrivateData,
        tryAlternativeUpload:async (file,progress)=>(await alternative)(file,progress),
      });
    } catch {
      setUploadMessage('No se pudo iniciar la subida. Intenta nuevamente.');
    } finally {
      webUploadLoadingRef.current=false;
      setUploading(false);
    }
  }

  const viewModeClass = galleryViewDensityClass(viewDensity);
  const trashViewModeClass = galleryViewDensityClass(trashViewDensity);

  function toggleMediaSelection(key: string) {
    setSelectedMediaKeys((current) => toggleSelectedKey(current, key));
    setActionMedia(null);
  }

  function clearMediaLongPress() {
    if (mediaLongPressTimerRef.current !== null) {
      window.clearTimeout(mediaLongPressTimerRef.current);
      mediaLongPressTimerRef.current = null;
    }
    mediaLongPressStartRef.current = null;
  }

  function resetMediaDrag() {
    clearMediaLongPress();

    const drag = mediaDragRef.current;
    if (drag) {
      releaseDragPointer(drag);
    }

    if (mediaDragFrameRef.current !== null) {
      window.cancelAnimationFrame(mediaDragFrameRef.current);
      mediaDragFrameRef.current = null;
    }

    mediaDragPendingPointRef.current = null;
    mediaDragRef.current = null;
    setMediaDragVisual(null);
    document.body.classList.remove('hnMediaDragging');
  }

  function beginMediaLongPress(key: string, event: ReactPointerEvent<HTMLButtonElement>) {
    if (selectedMediaKeys.length > 0 && !selectedMediaKeys.includes(key)) return;

    clearMediaLongPress();
    mediaLongPressStartRef.current = { key, ...dragPointerStart(event) };

    mediaLongPressTimerRef.current = window.setTimeout(() => {
      const start = mediaLongPressStartRef.current;
      if (!start || start.key !== key) return;

      const dragKeys = selectedMediaKeys.length > 0
        ? [...selectedMediaKeys]
        : [key];
      const rect = start.element.getBoundingClientRect();

      suppressMediaClickRef.current = key;
      if (!selectedMediaKeys.length) setSelectedMediaKeys([key]);
      setActionMedia(null);

      mediaLongPressTimerRef.current = null;
      mediaLongPressStartRef.current = null;

      mediaDragRef.current = {
        key,
        keys: dragKeys,
        ...dragStartFields(start),
        targetFolderKey: null,
        targetMediaKey: null,
      };

      setMediaDragVisual({
        keys: dragKeys,
        key,
        ...dragVisualOrigin(start, rect),
        height: rect.height,
        targetFolderKey: null,
        targetMediaKey: null,
      });

      document.body.classList.add('hnMediaDragging');

      captureDragPointer(start);

      if ('vibrate' in navigator) navigator.vibrate?.(18);
    }, 340);
  }

  function processMediaDragFrame() {
    mediaDragFrameRef.current = null;
    const drag = mediaDragRef.current;
    const point = mediaDragPendingPointRef.current;
    if (!drag || !point) return;
    renderMediaDragFrame({
      drag, point, ghost: mediaDragGhostRef.current,
      onTargetsChanged: (targetFolderKey, targetMediaKey) => {
        setMediaDragVisual((current) => current ? {
          ...current, targetFolderKey, targetMediaKey,
        } : current);
      },
    });
  }

  function trackMediaLongPress(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = mediaDragRef.current;

    if (!drag) {
      const start = mediaLongPressStartRef.current;
      if (!start) return;

      if (pointerMovedBeyond(start, event, 20)) {
        clearMediaLongPress();
      }
      return;
    }

    if (event.pointerId !== drag.pointerId) return;
    event.preventDefault();

    if (pointerMovedBeyond({ x: drag.startX, y: drag.startY }, event, 6)) {
      drag.moved = true;
    }

    mediaDragPendingPointRef.current = {
      x: event.clientX,
      y: event.clientY,
    };

    if (mediaDragFrameRef.current === null) {
      mediaDragFrameRef.current = window.requestAnimationFrame(processMediaDragFrame);
    }
  }

  async function moveDraggedMedia(keys: string[], folderKey: string) {
    if (!keys.length || movingMedia) return;

    setMovingMedia(true);

    try {
      const response = await postCloudMutation('/api/media/move', { keys, folderKey });

      const data = await response.json().catch(() => ({})) as {
        items?: MediaRecord[];
        error?: string;
      };

      if (!response.ok || !data.items) {
        throw new Error(data.error || 'No se pudieron mover los archivos.');
      }

      const movedByKey = new Map(data.items.map((item) => [item.key, item]));
      setMediaItems((current) => current.map((item) => movedByKey.get(item.key) ?? item));
      setSelectedMediaKeys([]);
      setShowMoveMedia(false);

      flashGalleryMessage(
        data.items.length === 1
          ? 'Archivo movido.'
          : `${data.items.length} archivos movidos.`,
      );
    } catch (error) {
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudieron mover los archivos.');
    } finally {
      setMovingMedia(false);
    }
  }

  // Both media grouping and folder grouping must open the same rename UI.
  // Keep backend mutations and their error/rollback paths separate.
  function presentFolderAction(folder: FolderRecord, mode: 'rename' | 'details') {
    setFolderAction(folder);
    setFolderActionMode(mode);
    setFolderRename(folder.name);
    setShowGalleryMenu(false);
    setShowGallerySearch(false);
    setActionMedia(null);
  }

  function presentNewGroupedFolder(folder: FolderRecord) {
    presentFolderAction(folder, 'rename');
  }

  async function groupDraggedMedia(keys: string[], targetKey: string) {
    if (!keys.length || movingMedia) return;

    setMovingMedia(true);

    try {
      const response = await postCloudMutation('/api/media/group', { keys, targetKey });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        items?: MediaRecord[];
        error?: string;
      };

      if (!response.ok || !data.folder || !data.items) {
        throw new Error(data.error || 'No se pudo crear la carpeta.');
      }

      const movedByKey = new Map(data.items.map((item) => [item.key, item]));
      setMediaItems((current) => current.map((item) => movedByKey.get(item.key) ?? item));
      setFolders((current) => [...current, data.folder as FolderRecord]);
      setSelectedMediaKeys([]);
      setShowMoveMedia(false);

      presentNewGroupedFolder(data.folder);

      flashGalleryMessage('Carpeta creada · ponle un nombre.');
    } catch (error) {
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo crear la carpeta.');
    } finally {
      setMovingMedia(false);
    }
  }

  function finishMediaPointer(key: string, event: ReactPointerEvent<HTMLButtonElement>) {
    clearMediaLongPress();

    const drag = mediaDragRef.current;
    if (!drag || drag.key !== key) return;

    event.preventDefault();

    const moved = drag.moved;
    const keys = [...drag.keys];
    const targetFolderKey = drag.targetFolderKey;
    const targetMediaKey = drag.targetMediaKey;

    resetMediaDrag();

    if (!moved) return;

    if (targetFolderKey) {
      void moveDraggedMedia(keys, targetFolderKey);
      return;
    }

    if (targetMediaKey) {
      void groupDraggedMedia(keys, targetMediaKey);
    }
  }

  function cancelMediaPointer() {
    if (mediaDragRef.current) {
      suppressMediaClickRef.current = mediaDragRef.current.key;
      resetMediaDrag();
      return;
    }

    clearMediaLongPress();
  }

  function leaveMediaPointer() {
    if (!mediaDragRef.current) clearMediaLongPress();
  }

  function toggleTrashSelection(key: string) {
    setTrashSelectedKeys((current) => toggleSelectedKey(current, key));
    setShowTrashViewMenu(false);
  }

  function clearTrashLongPress() {
    if (trashLongPressTimerRef.current !== null) {
      window.clearTimeout(trashLongPressTimerRef.current);
      trashLongPressTimerRef.current = null;
    }
    trashLongPressStartRef.current = null;
  }

  function beginTrashLongPress(key: string, event: ReactPointerEvent<HTMLButtonElement>) {
    if (trashSelectedKeys.length > 0) return;

    clearTrashLongPress();
    trashLongPressStartRef.current = {
      key,
      x: event.clientX,
      y: event.clientY,
    };

    trashLongPressTimerRef.current = window.setTimeout(() => {
      suppressTrashClickRef.current = key;
      setTrashSelectedKeys([key]);
      setShowTrashViewMenu(false);
      trashLongPressTimerRef.current = null;
      trashLongPressStartRef.current = null;

      if ('vibrate' in navigator) navigator.vibrate?.(18);
    }, 430);
  }

  function trackTrashLongPress(event: ReactPointerEvent<HTMLButtonElement>) {
    const start = trashLongPressStartRef.current;
    if (!start) return;

    if (pointerMovedBeyond(start, event, 12)) {
      clearTrashLongPress();
    }
  }

  function clearFolderLongPress() {
    if (folderLongPressTimerRef.current !== null) {
      window.clearTimeout(folderLongPressTimerRef.current);
      folderLongPressTimerRef.current = null;
    }
    folderLongPressStartRef.current = null;
  }

  function clearFolderGroupHover() {
    if (folderGroupHoverTimerRef.current !== null) {
      window.clearTimeout(folderGroupHoverTimerRef.current);
      folderGroupHoverTimerRef.current = null;
    }
    folderGroupHoverKeyRef.current = null;

    if (folderDragRef.current?.groupTargetKey) {
      folderDragRef.current.groupTargetKey = null;
      setFolderDragVisual((current) => current ? { ...current, groupTargetKey: null } : current);
    }
  }

  // Snapshot existing album cover DOM. Do not mount another set of
  // GalleryThumbnail components or start new local-first reads for the ghost.
  // A cover not yet loaded can be visually incomplete: physical QA is required.
  function cloneFolderDragCover(node: HTMLSpanElement | null) {
    copyFolderCoverToGhost(node, folderDragRef.current?.element);
  }

  function resetFolderDrag(restoreOrder = false) {
    clearFolderLongPress();
    clearFolderGroupHover();

    const drag = folderDragRef.current;
    if (drag) {
      releaseDragPointer(drag);
    }

    if (folderDragFrameRef.current !== null) {
      window.cancelAnimationFrame(folderDragFrameRef.current);
      folderDragFrameRef.current = null;
    }
    folderDragPendingPointRef.current = null;
    folderDragRef.current = null;
    folderDragOrderRef.current = null;
    folderDragLastReorderPreviewAtRef.current = null;
    setFolderDragVisual(null);
    setFolderDragOrder(null);
    document.body.classList.remove('hnFolderDragging');

    if (restoreOrder) {
      setFolders((current) => [...current]);
    }
  }

  function openFolderAction(folder: FolderRecord) {
    presentFolderAction(folder, 'details');
  }

  function beginFolderLongPress(folder: FolderRecord, event: ReactPointerEvent<HTMLButtonElement>) {
    if (selectedMediaKeys.length > 0) return;

    clearFolderLongPress();
    folderLongPressStartRef.current = { key: folder.key, ...dragPointerStart(event) };

    folderLongPressTimerRef.current = window.setTimeout(() => {
      const start = folderLongPressStartRef.current;
      if (!start || start.key !== folder.key) return;

      suppressFolderClickRef.current = folder.key;
      folderLongPressTimerRef.current = null;
      folderLongPressStartRef.current = null;

      // Search results keep the familiar long-press action sheet. Reordering only
      // applies when the full sibling set is visible.
      if (normalizedSearch) {
        openFolderAction(folder);
        if ('vibrate' in navigator) navigator.vibrate?.(18);
        return;
      }

      const rect = start.element.getBoundingClientRect();
      const order = childFolders.map((entry) => entry.key);

      folderDragRef.current = {
        key: folder.key,
        folder,
        ...dragStartFields(start),
        groupTargetKey: null,
      };
      folderDragOrderRef.current = order;
      folderDragLastReorderPreviewAtRef.current = null;
      setFolderDragOrder(order);
      setFolderDragVisual({
        key: folder.key,
        ...dragVisualOrigin(start, rect),
        groupTargetKey: null,
      });

      document.body.classList.add('hnFolderDragging');

      captureDragPointer(start);

      if ('vibrate' in navigator) navigator.vibrate?.(18);
    }, 340);
  }

  function scheduleFolderGroupTarget(targetKey: string) {
    const drag = folderDragRef.current;
    if (!drag || targetKey === drag.key) return;

    if (folderGroupHoverKeyRef.current === targetKey) return;

    clearFolderGroupHover();
    folderGroupHoverKeyRef.current = targetKey;
    folderGroupHoverTimerRef.current = window.setTimeout(() => {
      const currentDrag = folderDragRef.current;
      if (!currentDrag || folderGroupHoverKeyRef.current !== targetKey) return;

      currentDrag.groupTargetKey = targetKey;
      setFolderDragVisual((current) => (
        current ? { ...current, groupTargetKey: targetKey } : current
      ));
      folderGroupHoverTimerRef.current = null;

      if ('vibrate' in navigator) navigator.vibrate?.(10);
    }, 360);
  }

  function reorderFolderDragAround(targetKey: string, clientX: number, clientY: number, finalize = false) {
    const drag = folderDragRef.current;
    const order = folderDragOrderRef.current;
    if (!drag || !order || targetKey === drag.key) return;

    const targetElement = document.querySelector<HTMLElement>(
      `[data-folder-key="${CSS.escape(targetKey)}"]`,
    );
    if (!targetElement) return;
    const rect = targetElement.getBoundingClientRect();
    const next = nextFolderDragOrder(order, drag.key, targetKey, clientX, clientY, rect);
    if (!next) return;

    const now = performance.now();
    if (!shouldPreviewFolderDrag(folderDragLastReorderPreviewAtRef.current, now, finalize)) return;
    folderDragLastReorderPreviewAtRef.current = now;
    folderDragOrderRef.current = next;
    if (!finalize) setFolderDragOrder(next);
  }

  function processFolderDragFrame() {
    folderDragFrameRef.current = null;
    const drag = folderDragRef.current;
    const point = folderDragPendingPointRef.current;
    if (!drag || !point) return;
    renderFolderDragFrame({
      drag, point, ghost: folderDragGhostRef.current,
      onClearGroup: clearFolderGroupHover,
      onScheduleGroup: scheduleFolderGroupTarget,
      onReorder: reorderFolderDragAround,
    });
  }

  function trackFolderLongPress(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = folderDragRef.current;

    if (!drag) {
      const start = folderLongPressStartRef.current;
      if (!start) return;

      if (pointerMovedBeyond(start, event, 20)) {
        clearFolderLongPress();
      }
      return;
    }

    if (event.pointerId !== drag.pointerId) return;
    event.preventDefault();

    if (pointerMovedBeyond({ x: drag.startX, y: drag.startY }, event, 6)) {
      drag.moved = true;
    }

    folderDragPendingPointRef.current = {
      x: event.clientX,
      y: event.clientY,
    };

    if (folderDragFrameRef.current === null) {
      folderDragFrameRef.current = window.requestAnimationFrame(processFolderDragFrame);
    }
  }

  async function persistFolderOrder(orderedKeys: string[]) {
    if (denyOfflineWrite()) return;
    const originalOrder = childFolders.map((folder) => folder.key);
    if (orderedKeys.join('|') === originalOrder.join('|')) return;

    setFolders((current) => updateFolderSortOrder(current, currentFolderKey, orderedKeys));

    try {
      const response = await postCloudMutation('/api/folders/reorder', {
          parentKey: currentFolderKey,
          orderedKeys,
        });

      if (!response.ok) throw new Error('folder_reorder_failed');
      flashGalleryMessage('Orden guardado.');
    } catch {
      flashGalleryMessage('No se pudo guardar el orden.');
      void loadPrivateData();
    }
  }

  async function groupDraggedFolders(sourceKey: string, targetKey: string) {
    if (denyOfflineWrite()) return;
    const targetAlreadyContainsSomething =
      folders.some((folder) => folder.parentKey === targetKey) ||
      mediaItems.some((item) => item.folderKey === targetKey);

    // Existing container = move directly inside it. No wrapper, no rename prompt.
    if (targetAlreadyContainsSomething) {
      const original = folders.find((folder) => folder.key === sourceKey);
      if (!original) {
        flashGalleryMessage('No se pudo mover la carpeta.');
        return;
      }

      const optimistic = buildOptimisticFolderMove(original, targetKey, folders);

      setFolders((current) => replaceFolderByKey(current, sourceKey, optimistic));
      setShowGalleryMenu(false);
      setShowGallerySearch(false);
      setActionMedia(null);
      flashGalleryMessage('Moviendo carpeta…');

      try {
        const response = await postCloudMutation('/api/folders/update', {
            key: sourceKey,
            parentKey: targetKey,
          });

        const data = await response.json().catch(() => ({})) as {
          folder?: FolderRecord;
          error?: string;
        };

        if (!response.ok || !data.folder) {
          throw new Error(data.error || 'folder_move_failed');
        }

        setFolders((current) => current.map((folder) => (
          folder.key === data.folder?.key ? data.folder : folder
        )));
        flashGalleryMessage('Carpeta movida.');
        void loadPrivateData();
      } catch {
        setFolders((current) => replaceFolderByKey(current, original.key, original));
        flashGalleryMessage('No se pudo mover la carpeta.');
        void loadPrivateData();
      }
      return;
    }

    // Two loose folders = create one wrapper once, then ask for its name.
    try {
      const response = await postCloudMutation('/api/folders/group', {
          sourceKey,
          targetKey,
          orderedKeys: folderDragOrderRef.current ?? childFolders.map((folder) => folder.key),
      });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        children?: FolderRecord[];
        error?: string;
      };

      if (!response.ok || !data.folder) {
        throw new Error(data.error || 'folder_group_failed');
      }

      if (data.children?.length) {
        setFolders((current) => mergeGroupedFolderRecords(current, data.folder as FolderRecord, data.children as FolderRecord[]));
      } else {
        setFolders((current) => (
          current.some((folder) => folder.key === data.folder?.key)
            ? current
            : [...current, data.folder as FolderRecord]
        ));
      }

      presentNewGroupedFolder(data.folder);
      flashGalleryMessage('Carpeta creada · ponle un nombre.');
      void loadPrivateData();
    } catch {
      flashGalleryMessage('No se pudieron agrupar las carpetas.');
      void loadPrivateData();
    }
  }

  function finishFolderPointer(folder: FolderRecord, event: ReactPointerEvent<HTMLButtonElement>) {
    clearFolderLongPress();

    const drag = folderDragRef.current;
    if (!drag || drag.key !== folder.key) return;

    event.preventDefault();
    const groupTargetKey = drag.groupTargetKey;
    const moved = drag.moved;

    // Final drop must be exact even if the most recent preview was throttled.
    if (moved && !groupTargetKey) {
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      const targetKey = (hit?.closest?.('[data-folder-key]') as HTMLElement | null)?.dataset.folderKey;
      if (targetKey && targetKey !== drag.key) {
        reorderFolderDragAround(targetKey, event.clientX, event.clientY, true);
      }
    }
    const orderedKeys = folderDragOrderRef.current;
    resetFolderDrag();

    if (!moved) {
      openFolderAction(folder);
      return;
    }

    if (groupTargetKey) {
      void groupDraggedFolders(folder.key, groupTargetKey);
      return;
    }

    if (orderedKeys) {
      void persistFolderOrder(orderedKeys);
    }
  }

  function cancelFolderPointer() {
    if (folderDragRef.current) {
      suppressFolderClickRef.current = folderDragRef.current.key;
      resetFolderDrag(true);
      return;
    }
    clearFolderLongPress();
  }

  function leaveFolderPointer() {
    if (!folderDragRef.current) clearFolderLongPress();
  }

  async function renameFolderAction() {
    if (denyOfflineWrite()) return;
    if (!folderAction) return;

    const name = folderRename.trim();
    if (!name) {
      flashGalleryMessage('Escribe un nombre para el álbum.');
      return;
    }

    const original = folderAction;
    const optimistic: FolderRecord = { ...original, name };

    setFolders((current) => replaceFolderByKey(current, optimistic.key, optimistic));
    closeFolderActionAfterSuccess();
    flashGalleryMessage('Guardando nombre…');

    try {
      const response = await postCloudMutation('/api/folders/update', {
          key: original.key,
          name,
        });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        error?: string;
      };

      if (!response.ok || !data.folder) {
        throw new Error(data.error || 'No se pudo actualizar el álbum.');
      }

      setFolders((current) => current.map((entry) => (
        entry.key === data.folder?.key ? data.folder : entry
      )));
      flashGalleryMessage('Nombre actualizado.');
    } catch (error) {
      setFolders((current) => replaceFolderByKey(current, original.key, original));
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo actualizar el álbum.');
      void loadPrivateData();
    }
  }

  async function moveFolderAction(parentKey: string | null) {
    if (denyOfflineWrite()) return;
    if (!folderAction) return;

    const original = folderAction;
    const optimistic = buildOptimisticFolderMove(original, parentKey, folders);

    // Reject catalog reads started before this optimistic folder move.
    privateDataReadVersionRef.current += 1;
    // Navigation must never wait for the network mutation.
    setFolders((current) => replaceFolderByKey(current, optimistic.key, optimistic));
    closeFolderActionAfterSuccess();
    flashGalleryMessage('Moviendo álbum…');

    try {
      const response = await postCloudMutation('/api/folders/update', {
          key: original.key,
          parentKey,
        });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        error?: string;
      };

      if (!response.ok || !data.folder) {
        throw new Error(data.error || 'No se pudo mover el álbum.');
      }

      setFolders((current) => current.map((entry) => (
        entry.key === data.folder?.key ? data.folder : entry
      )));
      flashGalleryMessage('Álbum movido.');

      // Reconcile sibling sort order later; never block Back or the next gesture.
      void loadPrivateData();
    } catch (error) {
      setFolders((current) => replaceFolderByKey(current, original.key, original));
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo mover el álbum.');
      void loadPrivateData();
    }
  }

  async function deleteFolderAction() {
    if (denyOfflineWrite()) return;
    if (!folderAction) return;

    const originalAction = folderAction;
    const originalFolders = folders;
    const originalMedia = mediaItems;
    const originalCurrentFolderKey = currentFolderKey;

    const descendantKeys = getFolderDescendantKeys(originalAction.key, folders);
    const optimisticDeleteKeys = new Set<string>([
      originalAction.key,
      ...descendantKeys,
    ]);
    const optimisticMediaKeys = new Set(
      mediaItems
        .filter((item) => item.folderKey !== null && optimisticDeleteKeys.has(item.folderKey))
        .map((item) => item.key),
    );

    // UI-first: disappear immediately, free navigation, finish server work behind it.
    setFolders((current) => current.filter((entry) => !optimisticDeleteKeys.has(entry.key)));
    setMediaItems((current) => current.filter((item) => !optimisticMediaKeys.has(item.key)));

    if (currentFolderKey && optimisticDeleteKeys.has(currentFolderKey)) {
      setCurrentFolderKey(originalAction.parentKey);
    }

    closeFolderActionAfterSuccess();
    flashGalleryMessage(
      optimisticMediaKeys.size
        ? 'Borrando carpeta · enviando archivos a Papelera…'
        : 'Borrando carpeta…',
    );

    try {
      const serverTrashedMediaKeys = new Set<string>();
      let serverDeletedFolderKeys = new Set<string>();
      let deletionCompleted = false;

      // A large folder is processed in safe backend batches. Its tree is only
      // deleted after all its media were moved to the HAVANA NICE CLOUD bin.
      for (let pass = 0; pass < 1000; pass += 1) {
        const response = await fetch('/api/folders/delete', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ key: originalAction.key }),
        });

        const data = await response.json().catch(() => ({})) as {
          ok?: boolean;
          partial?: boolean;
          remaining?: number;
          deletedFolderKeys?: string[];
          trashedMediaKeys?: string[];
          error?: string;
        };

        if (
          response.status === 202 &&
          data.partial === true &&
          Array.isArray(data.trashedMediaKeys) &&
          data.trashedMediaKeys.length > 0 &&
          typeof data.remaining === 'number' &&
          data.remaining > 0
        ) {
          data.trashedMediaKeys.forEach((key) => serverTrashedMediaKeys.add(key));
          continue;
        }

        if (
          !response.ok || data.ok !== true ||
          !Array.isArray(data.deletedFolderKeys) ||
          !Array.isArray(data.trashedMediaKeys) ||
          data.remaining !== 0
        ) {
          throw new Error(data.error || 'No se pudo completar el borrado de la carpeta.');
        }

        serverDeletedFolderKeys = new Set(data.deletedFolderKeys);
        data.trashedMediaKeys.forEach((key) => serverTrashedMediaKeys.add(key));
        deletionCompleted = true;
        break;
      }

      if (!deletionCompleted) {
        throw new Error('La carpeta es demasiado grande para completar el borrado de una sola vez.');
      }

      setFolders((current) => current.filter((entry) => !serverDeletedFolderKeys.has(entry.key)));
      setMediaItems((current) => current.filter((item) => !serverTrashedMediaKeys.has(item.key)));

      flashGalleryMessage(
        serverTrashedMediaKeys.size
          ? 'Carpeta borrada · archivos enviados a Papelera.'
          : 'Carpeta borrada.',
      );

      void loadTrashItems();
    } catch (error) {
      setFolders(originalFolders);
      setMediaItems(originalMedia);
      setCurrentFolderKey(originalCurrentFolderKey);
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo borrar la carpeta.');
      // Earlier batches might already be in Papelera: server is authoritative.
      void loadPrivateData();
      void loadTrashItems();
    }
  }

  const folderDisplayPath = (folder: FolderRecord) => formatFolderDisplayPath(folder, folders);

  async function copyNativeVideoDiagnostic() {
    if (!nativeVideoDiagnostic) return;

    let copied = false;

    try {
      copied = window.HavanaNativeDiagnostics?.copyReport?.() === true;
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        await navigator.clipboard.writeText(nativeVideoDiagnostic);
        copied = true;
      } catch {
        copied = false;
      }
    }

    flashGalleryMessage(copied ? 'Diagnóstico copiado.' : 'No se pudo copiar el diagnóstico.');
  }

  function dismissNativeVideoDiagnostic() {
    try {
      window.HavanaNativeDiagnostics?.clearReport?.();
    } catch {
      // Clearing is best-effort.
    }
    setNativeVideoDiagnostic(null);
  }

  function flashGalleryMessage(message: string) {
    setUploadMessage(message);
    window.setTimeout(() => {
      setUploadMessage((current) => current === message ? '' : current);
    }, 1800);
  }

  function downloadMediaRecords(items: MediaRecord[]) {
    if (!items.length) return;
    setActionMedia(null);
    runMediaDownloads(items, flashGalleryMessage, () => setSelectedMediaKeys([]));
  }

  function downloadSelectedMedia() {
    const selected = mediaSelectedForDownload(mediaItems, selectedMediaKeys);
    downloadMediaRecords(selected);
  }

  function removesEveryPhotoFromSimilarReview(keys: string[]) {
    return wouldRemoveAllSimilarReviewItems(
      aiReviewDetail?.kind === 'similar' ? aiReviewDetail.keys : null,
      keys, mediaItems,
    );
  }

  function requestDeleteMedia(keys: string[]) {
    const validKeys = [...new Set(keys)]
      .filter((key) =>
        mediaItems.some((item) => item.key === key) &&
        !mediaTrashPendingRef.current.has(key),
      );

    if (!validKeys.length) return;
    if (removesEveryPhotoFromSimilarReview(validKeys)) {
      flashGalleryMessage('Conserva al menos una foto de este grupo antes de mover las demás a Papelera.');
      return;
    }

    // In the exact-duplicate review, never allow even a confirmation prompt
    // that would remove the group's protected copy.
    const protectedKey = protectedAiDuplicateKey();
    if (protectedKey && validKeys.includes(protectedKey)) {
      flashGalleryMessage('La última copia de este grupo debe conservarse.');
      return;
    }

    setActionMedia(null);
    setDeleteMediaKeys(validKeys);
  }

  function cancelDeleteMedia() {
    if (deletingMedia) return;
    closeHistoryLayer('hnDeleteConfirm', () => setDeleteMediaKeys(null));
  }

  async function restoreTrashItems(keys: string[]) {
    if (denyOfflineWrite()) return false;
    if (!keys.length) return false;
    setTrashFailure(null);

    const uniqueKeys = [...new Set(keys)];
    const originals = trashItems.filter((item) => uniqueKeys.includes(item.key));
    if (!originals.length) return false;

    const keySet = new Set(uniqueKeys);
    const restoringViewer = Boolean(trashViewerKey && keySet.has(trashViewerKey));

    // Invalidate any older catalog read before optimistic restoration.
    privateDataReadVersionRef.current += 1;
    // UI-first: leave Papelera selection/view immediately.
    setTrashItems((current) => current.filter((item) => !keySet.has(item.key)));
    setTrashSelectedKeys((current) => current.filter((key) => !keySet.has(key)));
    setMediaItems((current) => {
      const currentKeys = new Set(current.map((item) => item.key));
      return [
        ...originals.filter((item) => !currentKeys.has(item.key)),
        ...current,
      ];
    });

    if (restoringViewer) setTrashViewerKey(null);

    leaveHistoryLayersImmediately(
      restoringViewer
        ? ['hnTrashViewerKey']
        : ['hnTrashSelection'],
    );

    flashGalleryMessage(
      originals.length === 1 ? 'Restaurando archivo…' : `Restaurando ${originals.length} archivos…`,
    );

    setTrashBusy(true);
    const restoredItems: MediaRecord[] = [];
    const failures: Array<{ key: string; error: string }> = [];

    try {
      await runTrashRestoreWrites(uniqueKeys, restoredItems, failures);

      const restoredMap = new Map(restoredItems.map((item) => [item.key, item]));
      const failedKeys = new Set(failures.map((entry) => entry.key));

      setMediaItems((current) => current
        .filter((item) => !failedKeys.has(item.key))
        .map((item) => restoredMap.get(item.key) ?? item));

      if (failedKeys.size) {
        const failedOriginals = originals.filter((item) => failedKeys.has(item.key));
        setTrashItems((current) => prependMissingTrashItems(current, failedOriginals));
        if (failures[0]) setTrashFailure(describeTrashFailure(failures[0].error, 'restore', failedOriginals[0]?.name));
        void loadPrivateData();
      }

      flashGalleryMessage(
        failures.length
          ? `${restoredItems.length} restaurados · ${failures.length} con error.`
          : restoredItems.length === 1
            ? 'Archivo restaurado.'
            : `${restoredItems.length} archivos restaurados.`,
      );

      void loadPrivateData();
      void loadTrashItems();
      return restoredItems.length > 0;
    } finally {
      setTrashBusy(false);
    }
  }

  async function permanentlyDeleteTrashItems(keys: string[]) {
    if (denyOfflineWrite()) return;
    if (!keys.length) return;
    setTrashFailure(null);

    const uniqueKeys = [...new Set(keys)];
    const originals = trashItems.filter((item) => uniqueKeys.includes(item.key));
    const keySet = new Set(uniqueKeys);
    const deletingOpenViewer = Boolean(trashViewerKey && keySet.has(trashViewerKey));

    // UI-first: remove immediately and release Back/navigation.
    setTrashItems((current) => current.filter((item) => !keySet.has(item.key)));
    setTrashSelectedKeys((current) => current.filter((key) => !keySet.has(key)));
    setTrashDeleteKeys(null);
    if (deletingOpenViewer) setTrashViewerKey(null);

    leaveHistoryLayersImmediately(
      deletingOpenViewer
        ? ['hnTrashDelete', 'hnTrashViewerKey']
        : (window.history.state?.hnTrashSelection
            ? ['hnTrashDelete', 'hnTrashSelection']
            : ['hnTrashDelete']),
    );

    flashGalleryMessage(
      uniqueKeys.length === 1 ? 'Eliminando definitivamente…' : `Eliminando ${uniqueKeys.length} archivos…`,
    );

    setTrashBusy(true);
    const deletedKeys: string[] = [];
    const failures: Array<{ key: string; error: string }> = [];

    try {
      await runConfirmedTrashDeleteWrites(uniqueKeys, deletedKeys, failures);

            // This path is NEVER triggered by an optimistic UI delete, a failed
      // request, or moving a photo to Papelera. It uses only confirmed keys
      // and checks the locally saved account/version before removing bytes.
      if (deletedKeys.length) {
        offlineAbortRef.current?.abort();
        await offlineSyncTaskRef.current?.catch(() => undefined);
        await offlineCatalogSaveRef.current.catch(() => undefined);
        const confirmed = new Set(deletedKeys);
        const confirmedPhotos = originals.filter(item =>
          confirmed.has(item.key) && item.mimeType.startsWith('image/')
        );
        try {
          const removed = await removeConfirmedDeletedOfflineCopies(confirmedPhotos);
          if (removed) void refreshOfflineOverview(mediaItems, true);
        } catch {
          // A failed device cleanup must not turn a confirmed server deletion
          // into a false failure or delete any other offline photograph.
          setOfflineNote('No se pudieron liberar todas las copias locales eliminadas.');
        }
      }

      const failedKeys = new Set(failures.map((entry) => entry.key));
      if (failedKeys.size) {
        const failedOriginals = originals.filter((item) => failedKeys.has(item.key));
        setTrashItems((current) => prependMissingTrashItems(current, failedOriginals));
        if (failures[0]) setTrashFailure(describeTrashFailure(failures[0].error, 'delete', failedOriginals[0]?.name));
      }

      flashGalleryMessage(
        failures.length
          ? `${deletedKeys.length} eliminados · ${failures.length} con error.`
          : deletedKeys.length === 1
            ? 'Archivo eliminado definitivamente.'
            : `${deletedKeys.length} archivos eliminados definitivamente.`,
      );

      // Refresh only providers with confirmed deletions. No optimistic quota
      // subtraction: Drime reports actual capacity including derived files.
      void loadPrivateData();
      void loadTrashItems();
      const confirmedProviders = originals.filter(item=>deletedKeys.includes(item.key));
      const isDrimeDeleted = (item:MediaRecord)=>item.storageProvider==='drime'||item.accountId.startsWith('drime:');
      if(confirmedProviders.some(isDrimeDeleted)){
        void fetch('/api/storage/drime',{credentials:'same-origin',cache:'no-store'}).then(async response=>{
          if(!response.ok)return;
          const quota=await response.json() as DrimeQuota;
          if(quota.connected&&Number.isSafeInteger(quota.totalBytes)&&Number.isSafeInteger(quota.usedBytes)&&
             Number.isSafeInteger(quota.availableBytes)&&quota.totalBytes>=0&&quota.usedBytes>=0&&
             quota.availableBytes===Math.max(0,quota.totalBytes-quota.usedBytes))setDrimeQuota(quota);
        }).catch(()=>undefined);
      }
      if(confirmedProviders.some(item=>!isDrimeDeleted(item))){
        // Preserve the existing Google propagation windows.
        void refreshStorageQuotas(true);
        window.setTimeout(() => void refreshStorageQuotas(true), 5_000);
        window.setTimeout(() => void refreshStorageQuotas(true), 20_000);
        window.setTimeout(() => void refreshStorageQuotas(true), 60_000);
      }
    } finally {
      setTrashBusy(false);
    }
  }

  function confirmDeleteMedia() {
    if (!deleteMediaKeys?.length) return;

    const keys = [...new Set(deleteMediaKeys)];
    if (removesEveryPhotoFromSimilarReview(keys)) {
      setDeleteMediaKeys(null);
      flashGalleryMessage('Borrado cancelado: conserva al menos una foto de este grupo.');
      return;
    }
    const protectedKey = protectedAiDuplicateKey();
    if (protectedKey && keys.includes(protectedKey)) {
      setDeleteMediaKeys(null);
      flashGalleryMessage('Borrado cancelado: conserva al menos una copia exacta.');
      return;
    }

    const keySet = new Set(keys);
    const deletingViewer = Boolean(viewerMedia && keySet.has(viewerMedia.key));

    // Release confirmation/viewer/navigation synchronously; the shared queue
    // owns server writes, rollback and reconciliation after this function exits.
    setDeleteMediaKeys(null);
    setActionMedia(null);
    if (selectedMedia && keySet.has(selectedMedia.key)) {
      setSelectedMedia(null);
    }
    if (deletingViewer) {
      setViewerIndex(null);
      setViewerPlaying(false);
      setViewerTime(0);
      setViewerDuration(0);
    }
    leaveHistoryLayersImmediately(
      deletingViewer
        ? ['hnDeleteConfirm', 'hnViewer']
        : (window.history.state?.hnSelection
            ? ['hnDeleteConfirm', 'hnSelection']
            : ['hnDeleteConfirm']),
    );
    setDeletingMedia(false);

    // The same nonblocking workflow now powers quick duplicate cleanup and
    // BORRAR in exact duplicates, visual similarity, quality and the gallery.
    queueMediaTrash(keys, aiReviewDetail ? 'ai' : 'gallery');
  }

  async function moveSelectedMedia(folderKey: string | null) {
    if (denyOfflineWrite()) return;
    if (!selectedMediaKeys.length) return;

    const keys = [...new Set(selectedMediaKeys)];
    const keySet = new Set(keys);
    const originals = mediaItems.filter((item) => keySet.has(item.key));

    // UI-first: reflect destination and close selection/move sheet immediately.
    setMediaItems((current) => previewMediaMove(current, keySet, folderKey));
    setSelectedMediaKeys([]);
    setShowMoveMedia(false);
    setMovingMedia(false);

    leaveHistoryLayersImmediately(
      window.history.state?.hnSelection
        ? ['hnMoveMedia', 'hnSelection']
        : ['hnMoveMedia'],
    );

    flashGalleryMessage(
      keys.length === 1 ? 'Moviendo archivo…' : `Moviendo ${keys.length} archivos…`,
    );

    try {
      const response = await postCloudMutation('/api/media/move', {
          keys,
          folderKey,
        });

      const data = await response.json().catch(() => ({})) as {
        items?: MediaRecord[];
        error?: string;
      };

      if (!response.ok || !data.items) {
        throw new Error(data.error || 'No se pudieron mover los archivos.');
      }

      setMediaItems((current) => reconcileMediaRecords(current, data.items as MediaRecord[]));
      flashGalleryMessage(
        `${data.items.length} archivo${data.items.length === 1 ? '' : 's'} movido${data.items.length === 1 ? '' : 's'}.`,
      );
    } catch (error) {
      setMediaItems((current) => reconcileMediaRecords(current, originals));
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudieron mover los archivos.');
      void loadPrivateData();
    }
  }

  function openFolderWithHistory(folderKey: string | null) {
    if (folderKey) recordDiagnosticAction('openFolder');
    setGallerySearch('');
    setShowGallerySearch(false);
    setShowGalleryMenu(false);

    if (navigationHistoryReadyRef.current) {
      window.history.pushState(
        buildFolderNavigationState(window.history.state, folderKey),
        '',
        window.location.href,
      );
    }

    setCurrentFolderKey(folderKey);
  }

  function backFromFolder(fallbackParentKey: string | null) {
    if (
      navigationHistoryReadyRef.current &&
      window.history.state?.hnFolder === currentFolderKey &&
      window.history.length > 1
    ) {
      window.history.back();
      return;
    }

    setCurrentFolderKey(fallbackParentKey);
  }

  function closeHistoryLayer(
    marker: string,
    fallback: () => void,
  ) {
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    if (shouldNavigateBackForLayer(state, marker)) {
      window.history.back();
      return;
    }
    fallback();
  }

  function closeAiExpandedModule() {
    closeHistoryLayer('hnAiModule', () => setAiExpandedModule(null));
  }

  function hidePlusMenuWithoutNavigation() {
    setShowPlusMenu(false);

    const state = (window.history.state ?? {}) as Record<string, unknown>;
    if (state.hnPlus === true) {
      window.history.replaceState(
        {
          ...state,
          hnPlus: false,
        },
        '',
        window.location.href,
      );
    }
  }

  function clearCurrentHistoryFlag(marker: string) {
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    const next = clearHistoryFlagState(state, marker);
    if (!next) return;
    window.history.replaceState(next, '', window.location.href);
  }

  function leaveHistoryLayersImmediately(markers: string[]) {
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    const backDepth = activeHistoryLayerCount(state, markers);
    if (backDepth > 0) {
      window.history.go(-backDepth);
      return;
    }
    window.history.replaceState(resetHistoryLayersState(state, markers), '', window.location.href);
  }

  function closeFolderActionAfterSuccess() {
    const state = (window.history.state ?? {}) as Record<string, unknown>;

    setFolderAction(null);
    setFolderActionMode('details');

    if (state.hnFolderActionKey) {
      window.history.back();
      return;
    }

    clearCurrentHistoryFlag('hnFolderActionKey');
  }

  function authorizeFullDrive(account: GoogleAccount) {
    if (driveSyncing) return;
    window.location.href = `/api/oauth/google/start?accountId=${encodeURIComponent(account.id)}`;
  }

  async function syncGoogleDrives(accountIds?: string[], automatic = false) {
    return runDriveSync(accountIds, automatic, {
      offlineMode: catalogReadOnly, semanticIndexingRef, aiPanelOpenRef, offlineSyncActiveRef,
      driveSyncInFlightRef, driveSyncAutomaticRef, foregroundSyncLastAttemptRef,
      privateDataReadVersionRef, driveSyncing, googleAccounts, setDriveSyncText,
      setDriveSyncing, flashGalleryMessage, loadPrivateData,
    });
  }

  // Drive alone owns the gesture-clock subscription; same effect position and ref.
  useDriveInteractionActivity(lastUserInteractionRef);

  // Foreground-only: establish a non-destructive Drive import boundary,
  // then reconcile approximately every ten minutes while the app is visible.
  useEffect(() => {
    if (!auth?.authenticated || !googleAccounts.some((account) =>
      account.fullDriveAccess && account.lastSyncAt
    )) return;

    let cancelled = false;
    const prepareBaseline = async () => {
      if (foregroundSyncBaselineReadyRef.current || foregroundSyncBaselineBusyRef.current) return;
      foregroundSyncBaselineBusyRef.current = true;
      try {
        const response = await fetch('/api/google/auto-sync/baseline', {
          method: 'POST',
          credentials: 'same-origin',
        });
        if (!cancelled && response.ok) foregroundSyncBaselineReadyRef.current = true;
      } catch {
        // A later foreground timer will retry; nothing is imported until then.
      } finally {
        foregroundSyncBaselineBusyRef.current = false;
      }
    };

    const runForegroundSync = () => {
      if (!foregroundSyncBaselineReadyRef.current) {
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
      cancelled = true;
      window.clearTimeout(initial);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', runForegroundSync);
      window.removeEventListener('online', runForegroundSync);
    };
  }, [
    auth?.authenticated,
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

  async function synchronizeOfflinePhotos(automatic = false, nativeVideoOnly = false) {
    return runPhotoSync(automatic, {
      semanticIndexingRef, aiPanelOpenRef, driveSyncInFlightRef,
      offlineSyncActiveRef, offlineAbortRef, privateDataReadVersionRef,
      driveSyncing, aiScanning, duplicateBusy,
      authenticated: auth?.authenticated === true,
      uploading, nativeUploadActive: nativeUploadStatus?.active,
      offlineMode: catalogReadOnly, mediaItems, offlineStats,
      setOfflineNote, setOfflineSyncDetail,
      loadPrivateData: automatic ? loadAutomaticPrivateData : loadPrivateData, refreshOfflineOverview, nativeVideoOnly,
      syncVideoCopies: async signal => {
        if(!offlinePrefs?.enabled || !window.HavanaNativeMedia?.isAvailable?.() || signal.aborted) return;
        const port=await import('../features/offline/native-photo-port');
        const result=await port.syncNativeCompressedVideos(signal,status=>{
          // Existing progress area, no new panel or photo counters.
          const ready=status.ready??0,total=status.total??0;
          const kind=status.state==='ENQUEUED'||status.state==='BLOCKED'
            ? 'Videos: esperando conexión o reintento'
            : 'Videos: '+ready+' de '+total+' copias preparadas';
          setOfflineSyncDetail(previous=>previous?{...previous,kind,done:0,total:0,errorCount:0}:previous);
        });
        if(result==='complete') setOfflineNote('Sincronización de videos comprimidos disponibles terminada.');
        else if(result==='partial') setOfflineNote('Sincronización de videos parcial. Las copias guardadas se conservan.');
        else if(result==='paused') setOfflineNote('Sincronización pausada. Las copias guardadas se conservan.');
        else if(result==='pending') setOfflineNote('No se confirmó el final de la sincronización de videos.');
      },
    });
  }

  function queueOfflinePhotoSync(automatic = false, nativeVideoOnly = false) {
    if (offlineSyncActiveRef.current) return;
    const work = synchronizeOfflinePhotos(automatic,nativeVideoOnly);
    offlineSyncTaskRef.current = work;
    void work.finally(() => {
      if (offlineSyncTaskRef.current === work) offlineSyncTaskRef.current = null;
    }).catch(()=>undefined);
  }

  async function setOfflineEnabled(enabled: boolean) {
    if (!enabled) {
      if (!window.confirm('¿Desactivar la biblioteca offline y borrar sus copias locales? Las fotos de Google Drive no se modificarán.')) return;
      offlineAbortRef.current?.abort();
      try {
        await offlineSyncTaskRef.current?.catch(()=>undefined);
        await offlineCatalogSaveRef.current.catch(()=>undefined);
        await clearPhotoCopiesIncludingNative(clearAllOfflineData);
        invalidateOfflineOverview();
        setOfflinePrefs(await offlineSettings());
        setOfflineStats(null);
        setOfflineNote('Copias locales borradas; Google Drive no se modificó.');
      } catch {
        setOfflineNote('No se pudieron borrar todas las copias locales.');
      }
      return;
    }
    try {
      await changeOfflineSettings({enabled: true});
      // Preserve the original manual-enable request, but use the same
      // once-per-session path as an already-enabled app reopening later.
      requestOfflinePersistence();
      await loadPrivateData();
      await refreshOfflineOverview(mediaItems, true);
      setOfflineNote('Biblioteca offline activada. Pulsa Sincronizar para preparar tus fotos.');
    } catch {
      setOfflineNote('No fue posible habilitar el almacenamiento offline.');
    }
  }

  useEffect(() => {
    if (!auth?.authenticated) return;
    // Gallery-first startup: do not let a 6,000+ key physical Offline scan
    // compete with the first online album covers and video thumbnails.
    // Profile requests an immediate real scan; airplane mode retains the
    // existing local-first behavior. An unchanged catalog is checked idle.
    const check = () => { void refreshOfflineOverview(mediaItems); };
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
  }, [auth?.authenticated, showStorageInfo, mediaItems, catalogReadOnly, refreshOfflineOverview]);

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

  // Same canonical catalog, pushed invalidations with a conditional fallback.
  // No media transfer, Drive scans, new storage, or cache clearing here.
  useEffect(() => {
    if (!auth?.authenticated || awaitingOnlineSession || catalogReadOnly) return;
    const owner=catalogNotificationRef.current;
    let disposed=false, failures=0;
    let socket:WebSocket|null=null;
    let refreshTimer:number|null=null, reconnectTimer:number|null=null;
    const visible=()=>!disposed&&document.visibilityState==='visible'&&navigator.onLine;
    const blocked=()=>Date.now()<cloudQuotaUntilRef.current||mediaTrashPendingRef.current.size>0||
      driveSyncInFlightRef.current||offlineSyncActiveRef.current;
    // First idle notification stays fast. During a burst, native and remote
    // clients perform at most one automatic catalog read per 15 seconds.
    // Explicit writes, auth, recovery and manual reads retain their own path.
    const notificationDelay=()=>Math.max(0,15_000-(Date.now()-owner.lastAttempt));
    const refresh=()=>{
      refreshTimer=null;
      if(!visible()||owner.busy||!owner.pending)return;
      if(blocked()){refreshTimer=window.setTimeout(refresh,3000);return;}
      const remaining=notificationDelay();
      if(remaining>0){refreshTimer=window.setTimeout(refresh,remaining);return;}
      const fresh=owner.pendingFresh;
      owner.pending=false;owner.pendingFresh=false;owner.busy=true;owner.lastAttempt=Date.now();
      const before=liveCatalogRef.current?.etag;
      void (fresh ? loadPrivateData() : loadAutomaticPrivateData()).then(items=>{
        if(disposed||items===null)return;
        const after=liveCatalogRef.current?.etag;
        // If a remote change arrived while Trash was busy, a later
        // unchanged bootstrap must still reconcile its separate list.
        if(showStorageInfo&&showTrash&&!trashBusy&&trashCatalogRevisionRef.current!== (after??null))void loadTrashItems();
        if(showStorageInfo&&!showTrash&&before!==after)window.dispatchEvent(new Event('hn-drime-quota-refresh'));
      }).finally(()=>{
        owner.busy=false;
        // If the effect changed while this request was in flight, wake the
        // new owner instead of accidentally using the disposed timer.
        if(owner.pending)owner.request?.();
      });
    };
    const queueRefresh=()=>{
      owner.pending=true;
      if(!visible())return;
      if(!owner.busy&&refreshTimer===null)refreshTimer=window.setTimeout(refresh,Math.max(300,notificationDelay()));
    };
    owner.request=queueRefresh;
    if(owner.pending)queueRefresh();
    const disconnect=()=>{
      if(reconnectTimer!==null){window.clearTimeout(reconnectTimer);reconnectTimer=null;}
      const previous=socket;socket=null;previous?.close();
    };
    const connect=()=>{
      if(!visible()||socket||reconnectTimer!==null)return;
      try{
        const url=new URL('/api/catalog/events',window.location.href);
        url.protocol=url.protocol==='https:'?'wss:':'ws:';
        const ws=new WebSocket(url);socket=ws;
        ws.onopen=()=>{if(socket===ws){failures=0;queueRefresh();}};
        ws.onmessage=event=>{if(socket===ws&&event.data==='catalog-changed'){owner.pendingFresh=true;queueRefresh();}};
        ws.onerror=()=>{if(socket===ws)ws.close();};
        ws.onclose=()=>{
          if(socket!==ws)return;
          socket=null;
          if(!visible())return;
          failures+=1;
          reconnectTimer=window.setTimeout(()=>{reconnectTimer=null;connect();},Math.min(60000,2000*2**Math.min(failures,5)));
        };
      }catch{failures+=1;}
    };
    const onVisible=()=>{if(visible()){connect();queueRefresh();}else disconnect();};
    // Android can resume a suspended WebView with a stale socket object.
    const onNativeResume=()=>{disconnect();onVisible();};
    const fallback=window.setInterval(()=>{if(visible()){connect();queueRefresh();}},60_000);
    connect();
    window.addEventListener('focus',onVisible);
    window.addEventListener('pageshow',onVisible);
    window.addEventListener('hn-native-catalog-resume',onNativeResume);
    window.addEventListener('online',onVisible);
    window.addEventListener('offline',disconnect);
    document.addEventListener('visibilitychange',onVisible);
    return()=>{
      disposed=true;disconnect();window.clearInterval(fallback);
      if(owner.request===queueRefresh)owner.request=null;
      if(refreshTimer!==null)window.clearTimeout(refreshTimer);
      window.removeEventListener('focus',onVisible);
      window.removeEventListener('pageshow',onVisible);
      window.removeEventListener('hn-native-catalog-resume',onNativeResume);
      window.removeEventListener('online',onVisible);
      window.removeEventListener('offline',disconnect);
      document.removeEventListener('visibilitychange',onVisible);
    };
  },[auth?.authenticated,awaitingOnlineSession,catalogReadOnly,loadPrivateData,loadAutomaticPrivateData,showStorageInfo,showTrash,trashBusy,loadTrashItems]);

  useEffect(() => {
    if (!auth?.authenticated || awaitingOnlineSession || !catalogReadOnly) return;
    let disposed = false;
    let reconnectInProgress = false;
    let lastAttemptAt = 0;
    let failedAttempts = 0;
    let retryTimer: number | null = null;
    // The reconnect probe belongs to this effect lifecycle: abort it when
    // leaving Offline, logging out or unmounting, without touching photo sync.
    let activeReconnectController: AbortController | null = null;

    const reconnect = () => {
      if (disposed || reconnectInProgress || document.visibilityState === 'hidden') return;
      if (!navigator.onLine) return;
      // Even an exhausted SQL quota cannot suppress this session/network probe.
      // Android can fire "online" before Wi-Fi actually routes traffic. A failed
      // probe must not impose the old 90-second blackout on every later event.
      if (Date.now() - lastAttemptAt < 2_500) return;
      lastAttemptAt = Date.now();
      reconnectInProgress = true;
      let authReachable = false;
      let resolved = false;
      const controller = new AbortController();
      activeReconnectController = controller;
      const timeout = window.setTimeout(() => controller.abort(), 9_000);
      void fetch('/api/auth/status', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      }).then(async response => {
        if (disposed) return;
        authReachable = true;
        if (!response.ok && response.status!==401 && response.status!==403) {
          setOfflineConnectionInfo('Sesión: HTTP ' + response.status);
          return;
        }
        const status:AuthStatus = response.ok ? await response.json() as AuthStatus : {configured:true,authenticated:false};
        if (!status.authenticated) {
          setFileSessionConfirmed(false);
          setCatalogRecovery(false);
          clearStartupIndex();
          setOfflineConnectionInfo('Sesión no autenticada · recuperación de acceso necesaria');
          confirmedOnlineCatalogRef.current=false;
          setOnlineCatalogVerified(null);
          clearDrimeSessionThumbnails();
          clearThumbnailManifest();
          setAuth(status);
          setOfflineMode(false);
          resolved = true;
          return;
        }
        setFileSessionConfirmed(true);
        setOfflineMode(false);
        // Keep administrative operations guarded until a fresh catalog succeeds.
        setCatalogRecovery(true);
        if(Date.now()<cloudQuotaUntilRef.current){
          setOfflineConnectionInfo('Catálogo: límite diario de Cloudflare SQL · se conserva la última vista verificada.');
          resolved=true;
          return;
        }
        setOfflineConnectionInfo('Sesión confirmada · consultando catálogo…');
        // Only a verified 200/304 can reopen online mutations. Images remain
        // usable from their existing local cache during an interrupted probe.
        const items = window.HavanaNativeUploads?.isAvailable?.()
          ? await loadPrivateData(true) : await loadPrivateData();
        resolved = items !== null;
      }).catch((error: unknown) => {
        if (disposed) return;
        if(!authReachable){setOfflineMode(true);setFileSessionConfirmed(false);}
        const kind = controller.signal.aborted ? 'tiempo de espera agotado (9 s)' :
          error instanceof Error ? error.name : 'error de red';
        setOfflineConnectionInfo('Sesión: sin respuesta · ' + kind);
      }).finally(() => {
        window.clearTimeout(timeout);
        if (activeReconnectController === controller) activeReconnectController = null;
        reconnectInProgress = false;
        if (disposed || resolved) return;
        // Retry only while the offline screen is active. Auth probes are cheap;
        // once the server answers, slow down catalog retries to protect D.O.
        // free-tier reads when the backend is reachable but the catalog fails.
        failedAttempts += 1;
        const baseDelay = authReachable ? 45_000 : 4_000;
        const maxDelay = authReachable ? 180_000 : 30_000;
        const delay = Math.min(baseDelay * 2 ** Math.min(failedAttempts - 1, 3), maxDelay);
        if (retryTimer !== null) window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          reconnect();
        }, delay);
      });
    };
    // Resume and connectivity events wake the same recovery path; short
    // bounded retries also cover Android WebViews that emit no second event.
    const onVisible = () => {
      if (document.visibilityState === 'visible') reconnect();
    };
    const first = window.setTimeout(reconnect, 600);
    const interval = window.setInterval(reconnect, 15 * 60_000);
    window.addEventListener('online', reconnect);
    window.addEventListener('focus', reconnect);
    window.addEventListener('pageshow', reconnect);
    window.addEventListener('hn-native-catalog-resume', reconnect);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      activeReconnectController?.abort();
      activeReconnectController = null;
      window.clearTimeout(first);
      window.clearInterval(interval);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('focus', reconnect);
      window.removeEventListener('pageshow', reconnect);
      window.removeEventListener('hn-native-catalog-resume', reconnect);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [auth?.authenticated, awaitingOnlineSession, catalogReadOnly, loadPrivateData]);

  async function logout() {
    if (offlineMode) {
      setOfflineNote('Para cerrar sesión con seguridad, necesitas recuperar conexión.');
      return;
    }
    offlineAbortRef.current?.abort();
    privateDataReadVersionRef.current += 1;
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST', credentials: 'same-origin',
      });
      if (!response.ok) throw Error('logout_failed');
      confirmedOnlineCatalogRef.current=false;
      setOnlineCatalogVerified(null);
      clearDrimeSessionThumbnails();
    } catch {
      setOfflineNote('No se pudo cerrar sesión; comprueba tu conexión.');
      return;
    }

    try {
      window.localStorage.removeItem('hn_trusted_device_token');
    } catch {
      // Ignore local storage failures.
    }
    // Wait for in-flight photo/catalog writes before removing private copies.
    await offlineSyncTaskRef.current?.catch(()=>undefined);
    await offlineCatalogSaveRef.current.catch(()=>undefined);
    // No private offline images or catalog remain after explicit logout.
    await clearPhotoCopiesIncludingNative(clearAllOfflineData).catch(() => {
      setOfflineNote('No se pudieron borrar las copias offline locales. Revisa el almacenamiento del dispositivo.');
    });
    invalidateOfflineOverview();
    // Semantic embeddings are private to this WebView account; erase them on logout.
    setShowSemanticSearch(false);
    await clearSemanticSearchIndex().catch(() => {
      setOfflineNote('No se pudo limpiar el índice visual local.');
    });
    setOfflinePrefs(null);
    setOfflineStats(null);
    setOfflineMode(false);
    setCatalogRecovery(false);
    liveCatalogRef.current = null; catalogProofRef.current = null;
    confirmedOnlineCatalogRef.current=false;
    setOnlineCatalogVerified(null);
    clearDrimeSessionThumbnails();
    clearThumbnailManifest();

    onlineStartupIndexRef.current=false;
    onlineStartupSavedEtagRef.current=null;
    setFileSessionConfirmed(false);
    setAuth((current) => current ? { ...current, authenticated: false } : current);
    setGoogleAccounts([]);
    setDrimeQuota(null);
    trashCatalogRevisionRef.current=null;
    setGoogleStatus(null);
    setFolders([]);
    setMediaItems([]);
    setCurrentFolderKey(null);
  }

  async function openGalleryMedia(item: MediaRecord) {
    const isVideo = item.mimeType.startsWith('video/');

                  if (suppressMediaClickRef.current === item.key) {
                    suppressMediaClickRef.current = null;
                    return;
                  }

                  if (selectedMediaKeys.length > 0) {
                    toggleMediaSelection(item.key);
                    return;
                  }

                  setActionMedia(null);

                  // Android Media3 cannot open a browser-owned OPFS blob URL.
                  // Only an actually verified cached video takes the existing
                  // web gallery viewer while offline; all other native paths
                  // and online playback retain their existing behavior.
                  const directDrimeOnline = navigator.onLine !== false && originalMediaContentUrl(item).includes('?drimeId=');
                  const noConnectionForVideo = (offlineMode || navigator.onLine === false) && !directDrimeOnline;
                  if (isVideo && noConnectionForVideo && offlinePrefs?.enabled &&
                      window.HavanaNativeMedia?.isAvailable?.() && item.accountId && item.remoteId &&
                      item.uploadedAt && !item.trashedAt && !item.driveTrashed) {
                    const port=await import('../features/offline/native-photo-port');
                    const result=await port.openPreparedGalleryVideo({
                      kind:'video',accountId:item.accountId,key:item.key,remoteId:item.remoteId,
                      name:item.name,size:item.size,mimeType:item.mimeType,uploadedAt:item.uploadedAt,
                      driveModifiedAt:item.driveModifiedAt,sha256Checksum:item.sha256Checksum,
                    });
                    if(result==='opened') return;
                    if(result==='unconfirmed') {
                      setNativeVideoDiagnostic('No se confirmó la apertura del video sin conexión. Vuelve a tocarlo.');
                      return;
                    }
                  }
                  const useOpfsWebViewer = isVideo && noConnectionForVideo &&
                    Boolean(window.HavanaNativeMedia?.isAvailable?.()) &&
                    Boolean(await findPlayableOpfsVideo(item.key));

                  if (isVideo && window.HavanaNativeMedia?.isAvailable?.() &&
                      !useOpfsWebViewer && !shouldProbeWithExistingWebViewer(item, true)) {
                    const videos = visibleMedia.filter((entry) => entry.mimeType.startsWith('video/'));
                    const nativeIndex = videos.findIndex((entry) => entry.key === item.key);

                    // WebView can keep an incomplete Media3 cache entry after
                    // a video was attempted with no internet. Record that
                    // particular key and bypass ONLY its original URL cache
                    // entry on subsequent online opens. All other videos,
                    // photo caches and Google Drive originals are unchanged.
                    const noConnection = (offlineMode || navigator.onLine === false) && !directDrimeOnline;
                    const recoveryStorage = (() => {
                      try { return window.localStorage; } catch { return null; }
                    })();
                    if (noConnection) {
                      noteNativeVideoOpenedOffline(item.key, recoveryStorage);
                    }
                    const offlineOpenedKeys = readPreviouslyOpenedOfflineVideos(recoveryStorage);
                    recordDiagnosticAction('openVideoNative');
                    window.HavanaNativeMedia.openVideos(
                      JSON.stringify({
                        index: Math.max(0, nativeIndex),
                        items: videos.map((video) => ({
                          key: video.key,
                          name: video.name,
                          url: nativeVideoContentUrl(video, noConnection, offlineOpenedKeys),
                          posterUrl: mediaPosterUrl(video,navigator.onLine!==false),
                        })),
                      }),
                    );
                    return;
                  }

                  const index = visibleMedia.findIndex((entry) => entry.key === item.key);
                  if (index < 0) return;
                  if (isIncidentVideo(item) && window.HavanaNativeMedia?.isAvailable?.()) {
                    setVideoWebProbeResult({key: item.key, message: 'Prueba web: toca ▶ para comprobar si este visor reproduce el video.'});
                    recordDiagnosticAction('openVideoWeb');
                  }
                  viewerNeedsPositionRef.current = true;
                  viewerSettledIndexRef.current = index;
                  setViewerWindowAnchor(index);
                  setViewerIndex(index);
                  setViewerPlaying(false);
                  setViewerTime(0);
                  setViewerDuration(videoDurations[item.key] ?? 0);
                  setViewerControlsVisible(true);
                  setViewerPhotoZoom(1);

  }

  if (publicPage) return <Suspense fallback={null}><PublicInfoPage page={publicPage} /></Suspense>;

  if (!auth || !auth.configured || !auth.authenticated) {
    return (
      <PrivateAccessGate
        state={!auth ? 'loading' : !auth.configured ? 'not-configured' : 'login'}
        password={password}
        loginError={loginError}
        onPasswordChange={setPassword}
        onLogin={login}
      />
    );
  }

  return (
    <GalleryFileSession.Provider value={fileSessionConfirmed}>
    <main className={`shell cloudBrowser minimalCloud ${currentFolder ? 'galleryInsideAlbum' : 'galleryAlbumsRoot'} ${selectedMediaKeys.length ? 'selectionMode' : ''}`}>
      {nativeVideoDiagnostic && <Suspense fallback={null}><NativeVideoDiagnosticDialog
        report={nativeVideoDiagnostic}
        onCopy={() => void copyNativeVideoDiagnostic()}
        onDismiss={dismissNativeVideoDiagnostic}
      /></Suspense>}
      <NativeUploadBanner />
      <OfflineConnectionBanner offlineMode={offlineMode} catalogRecovery={catalogRecovery} info={offlineConnectionInfo} />

      {oauthMessage === 'connected' && (
        <CloudStatus variant="success">Google Drive conectado · preparando tus fotos y videos…</CloudStatus>
      )}
      {driveSyncing && !driveSyncAutomaticRef.current && (
        <CloudStatus variant="success">Sincronizando Google Drive · {driveSyncText || 'buscando fotos y videos…'}</CloudStatus>
      )}
      {oauthMessage === 'error' && (
        <CloudStatus variant="error">La conexión con Google Drive falló. Intenta de nuevo.</CloudStatus>
      )}

      <GalleryToolbar
        selectedCount={selectedMediaKeys.length}
        currentFolder={currentFolder}
        searchOpen={showGallerySearch}
        menuOpen={showGalleryMenu}
        search={gallerySearch}
        density={viewDensity}
        onCancelSelection={() => { setSelectedMediaKeys([]); setShowMoveMedia(false); }}
        onDownload={downloadSelectedMedia}
        onMove={() => setShowMoveMedia(true)}
        onDelete={() => requestDeleteMedia(selectedMediaKeys)}
        onBackFolder={() => {
          setGallerySearch('');
          setShowGallerySearch(false);
          setShowGalleryMenu(false);
          backFromFolder(currentFolder?.parentKey ?? null);
        }}
        onToggleSearch={() => {
          setShowGalleryMenu(false);
          if (showGallerySearch) closeHistoryLayer('hnSearch', () => setShowGallerySearch(false));
          else setShowGallerySearch(true);
        }}
        onToggleMenu={() => {
          setShowGallerySearch(false);
          if (showGalleryMenu) closeHistoryLayer('hnGalleryMenu', () => setShowGalleryMenu(false));
          else setShowGalleryMenu(true);
        }}
        onSearchChange={setGallerySearch}
        onSearchClear={() => setGallerySearch('')}
        onChangeDensity={(density) => {
          setViewDensity(density);
          closeHistoryLayer('hnGalleryMenu', () => setShowGalleryMenu(false));
        }}
        onCloseMenu={() => closeHistoryLayer('hnGalleryMenu', () => setShowGalleryMenu(false))}
        onBooks={() => {
          hidePlusMenuWithoutNavigation();
          setShowGalleryMenu(false);
          setShowGallerySearch(false);
          setBookRoute('library');
          setBookId(null);
          setShowBooks(true);
          window.history.pushState({
            ...(window.history.state ?? {}),
            hnBooks: true, hnBooksMode: 'library', hnBooksId: null, hnBooksDepth: 1,
          }, '', window.location.href);
        }}
      />

      <GalleryDragOverlays
        mediaDragVisual={mediaDragVisual}
        folderDragVisual={folderDragVisual}
        mediaItems={mediaItems}
        folders={folders}
        albumCoverIndex={albumCoverIndex}
        localMode={thumbnailLocalMode}
        authenticatedCatalog={onlineCatalogVerified}
        mediaGhostRef={mediaDragGhostRef}
        folderGhostRef={folderDragGhostRef}
        cloneFolderCover={cloneFolderDragCover}
      />

      <GalleryCollection
        grid={{
          gridRef: galleryGridRef, viewModeClass,
          insideAlbum: Boolean(currentFolder),
          hasAlbums: shownFolders.length > 0,
          isEmpty: !shownFolders.length && !shownMedia.length,
          hasSearch: Boolean(normalizedSearch),
          onTouchStart: handleGalleryTouchStart,
          onTouchMove: handleGalleryTouchMove,
          onTouchEnd: handleGalleryTouchEnd,
          onTouchCancel: handleGalleryTouchEnd,
        }}
        albums={{
          folders: shownFolders, covers: albumCoverIndex,
          draggingFolderKey: folderDragVisual?.key ?? null,
          groupingFolderKey: folderDragVisual?.groupTargetKey ?? null,
          mediaDropFolderKey: mediaDragVisual?.targetFolderKey ?? null,
          localMode: thumbnailLocalMode,
          authenticatedCatalog: onlineCatalogVerified,
          onPointerDown: beginFolderLongPress,
          onPointerMove: trackFolderLongPress,
          onPointerUp: finishFolderPointer,
          onPointerCancel: cancelFolderPointer,
          onPointerLeave: leaveFolderPointer,
        }}
        media={galleryRenderMedia}
        selectedKeys={selectedMediaKeys}
        draggingKeys={mediaDragVisual?.keys ?? []}
        mediaDropKey={mediaDragVisual?.targetMediaKey ?? null}
        localMode={thumbnailLocalMode}
        authenticatedCatalog={onlineCatalogVerified}
        videoDurations={videoDurations}
        virtualize={virtualizeGalleryGrid}
        topSpacer={galleryTopSpacer}
        bottomSpacer={galleryBottomSpacer}
        onFolderActions={(folder) => { if (!folderDragRef.current) openFolderAction(folder); }}
        onFolderOpen={(folder) => {
          if (suppressFolderClickRef.current === folder.key) {
            suppressFolderClickRef.current = null;
            return;
          }
          openFolderWithHistory(folder.key);
        }}
        onMediaPointerDown={beginMediaLongPress}
        onMediaPointerMove={trackMediaLongPress}
        onMediaPointerUp={finishMediaPointer}
        onMediaPointerCancel={cancelMediaPointer}
        onMediaPointerLeave={leaveMediaPointer}
        onMediaContextSelect={(key) => {
          if (!selectedMediaKeys.includes(key)) toggleMediaSelection(key);
        }}
        onMediaOpen={openGalleryMedia}
      />

      {deleteMediaKeys && deleteMediaKeys.length > 0 && (
        <DeleteMediaSheet
          selectedCount={deleteMediaKeys.length}
          deletingMedia={deletingMedia}
          onClose={cancelDeleteMedia}
          onConfirm={confirmDeleteMedia}
        />
      )}

      {showMoveMedia && selectedMediaKeys.length > 0 && (
        <MoveMediaSheet
          folders={folders}
          selectedCount={selectedMediaKeys.length}
          currentFolderKey={currentFolderKey}
          movingMedia={movingMedia}
          folderDisplayPath={folderDisplayPath}
          onMove={moveSelectedMedia}
          onClose={() => closeHistoryLayer('hnMoveMedia', () => setShowMoveMedia(false))}
        />
      )}

      {folderAction && (() => {
        const stats = getFolderStats(folderAction.key, folders, mediaItems);
        const blockedTargets = getFolderDescendantKeys(folderAction.key, folders);
        blockedTargets.add(folderAction.key);
        return (
          <FolderActionSheet
            folderAction={folderAction}
            folderActionMode={folderActionMode}
            folderBusy={false}
            folderRename={folderRename}
            folders={folders}
            stats={stats}
            blockedTargets={blockedTargets}
            folderDisplayPath={folderDisplayPath}
            setFolderRename={setFolderRename}
            setFolderActionMode={setFolderActionMode}
            renameFolderAction={renameFolderAction}
            moveFolderAction={moveFolderAction}
            deleteFolderAction={deleteFolderAction}
            onClose={() => closeHistoryLayer('hnFolderActionKey', () => setFolderAction(null))}
          />
        );
      })()}

      {uploadMessage && (
        <div className={`floatingStatus ${uploadMessage.includes('subido') ? 'success' : ''}`}>
          {uploadMessage}
          <Suspense fallback={null}><CloudExplanation message={uploadMessage}/></Suspense>
        </div>
      )}

      <input
        ref={uploadInputRef}
        className="hiddenUploadInput"
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.currentTarget.value = '';
          void uploadFiles(files);
        }}
      />

      {showPlusMenu && (
        <GalleryPlusMenu
          uploading={uploading}
          onClose={() => closeHistoryLayer('hnPlus', () => setShowPlusMenu(false))}
          onCreateFolder={() => {
            hidePlusMenuWithoutNavigation();
            setShowCreateFolder(true);
          }}
          onUpload={() => {
            hidePlusMenuWithoutNavigation();

            if (window.HavanaNativeUploads?.isAvailable?.()) {
              recordDiagnosticAction('uploadNativeSelected');
              window.HavanaNativeUploads.pickFiles(
                currentFolderKey ?? '',
                currentFolder?.name ?? 'RAÍZ',
              );
              return;
            }

            uploadInputRef.current?.click();
          }}
        />
      )}

      <CloudBottomDock
        plusOpen={showPlusMenu}
        onAudio={() => {
          hidePlusMenuWithoutNavigation();
          if (showAudioLibrary) return;
          setAudioFolderKey(null);
          setAudioMenuOpen(false);
          setAudioCreateOpen(false);
          setAudioFolderActionKey(null);
          setShowAudioLibrary(true);
        }}
        onProfile={() => {
          hidePlusMenuWithoutNavigation();
          if (showStorageInfo) {
            closeHistoryLayer('hnProfile', () => setShowStorageInfo(false));
          } else {
            setShowStorageInfo(true);
          }
        }}
        onPlus={() => {
          if (showPlusMenu) {
            closeHistoryLayer('hnPlus', () => setShowPlusMenu(false));
          } else {
            setShowPlusMenu(true);
          }
        }}
        onAi={() => {
          hidePlusMenuWithoutNavigation();
          if (showAiPanel) {
            closeHistoryLayer('hnAi', () => setShowAiPanel(false));
          } else {
            setShowAiPanel(true);
          }
        }}
      />

      {showBooks && (
        <Suspense fallback={<div role="status" className="hnBooksScreen">Cargando Books…</div>}>
          <BooksScreen
            route={bookRoute}
            bookId={bookId}
            mediaItems={mediaItems}
            localMode={thumbnailLocalMode}
            authenticatedCatalog={onlineCatalogVerified}
            onBack={() => {
              if (window.history.state?.hnBooks === true) window.history.back();
              else setShowBooks(false);
            }}
            onAlbums={() => {
              // One shared popstate owner restores the gallery in a single Back jump.
              const depth = Number(window.history.state?.hnBooksDepth);
              if (Number.isSafeInteger(depth) && depth > 0 && depth <= 20) {
                window.history.go(-depth);
              } else {
                setShowBooks(false);
                window.history.replaceState({ ...(window.history.state ?? {}), hnBooks: false }, '', window.location.href);
              }
            }}
            onNavigate={(mode, id = null, replace = false) => {
              setBookRoute(mode);
              setBookId(id);
              const state = {
                ...(window.history.state ?? {}),
                hnBooks: true, hnBooksMode: mode, hnBooksId: id,
                hnBooksDepth: Number(window.history.state?.hnBooksDepth || 1) + (replace ? 0 : 1),
              };
              if (replace) window.history.replaceState(state, '', window.location.href);
              else window.history.pushState(state, '', window.location.href);
            }}
          />
        </Suspense>
      )}

      {showAudioLibrary && (
        <Suspense fallback={<div className="hnAudioLibrary" role="status" style={{ position: 'fixed', inset: 0, zIndex: 150, background: '#f7f8fb', color: '#1f3144', padding: 'max(16px, env(safe-area-inset-top)) 20px' }}>Cargando AUDIO…</div>}>
          <AudioLibraryScreen
            nativeAudioBanner={<NativeUploadBanner audio />}
            nativeAudioRevision={nativeUploadStatus?.audio?.done ? `${nativeUploadStatus.audio.queueId}:${nativeUploadStatus.audio.done}` : ""}
            nativeAudioRemoteIds={nativeUploadStatus?.audio?.completedRemoteIds}
            currentFolderKey={audioFolderKey}
            menuOpen={audioMenuOpen}
            createOpen={audioCreateOpen}
            folderActionKey={audioFolderActionKey}
            galleryFolders={folders}
            galleryMedia={mediaItems}
            googleAccounts={googleAccounts}
            onFolderActions={(key) => {
              setAudioFolderActionKey(key);
              window.history.pushState({
                ...(window.history.state ?? {}),
                hnAudio: true,
                hnAudioFolderActionKey: key,
                hnAudioPlus: false,
                hnAudioCreate: false,
              }, '', window.location.href);
            }}
            onCloseFolderActions={() => closeHistoryLayer('hnAudioFolderActionKey', () => setAudioFolderActionKey(null))}
            onFolderDeleted={(deletedKeys, parentKey) => {
              deletedKeys.forEach(key => deletedAudioFolderFallbacksRef.current.set(key, parentKey));
              setAudioFolderActionKey(null);
              setAudioFolderKey(parentKey);
              window.history.replaceState({
                ...(window.history.state ?? {}),
                hnAudio: true,
                hnAudioFolderKey: parentKey,
                hnAudioFolderActionKey: null,
                hnAudioPlus: false,
                hnAudioCreate: false,
              }, '', window.location.href);
            }}
            onOpenFolder={(key) => {
              setAudioFolderKey(key);
              window.history.pushState({
                ...(window.history.state ?? {}),
                hnAudio: true,
                hnAudioFolderKey: key,
                hnAudioPlus: false,
                hnAudioCreate: false,
                hnAudioFolderActionKey: null,
              }, '', window.location.href);
            }}
            onBack={() => {
              if (audioFolderKey) {
                window.history.back();
              } else {
                closeHistoryLayer('hnAudio', () => setShowAudioLibrary(false));
              }
            }}
            onToggleMenu={() => {
              if (audioMenuOpen) {
                closeHistoryLayer('hnAudioPlus', () => setAudioMenuOpen(false));
              } else {
                setAudioMenuOpen(true);
              }
            }}
            onCreateRequested={() => {
              setAudioMenuOpen(false);
              if (window.history.state?.hnAudioPlus === true) {
                window.history.replaceState(
                  { ...window.history.state, hnAudioPlus: false },
                  '', window.location.href,
                );
              }
              setAudioCreateOpen(true);
            }}
            onCloseCreate={() => closeHistoryLayer('hnAudioCreate', () => setAudioCreateOpen(false))}
          />
        </Suspense>
      )}

      {showCreateFolder && (
        <CreateFolderSheet
          name={newFolderName}
          creating={creatingFolder}
          onChange={setNewFolderName}
          onSubmit={createFolder}
          onClose={() => {
            setNewFolderName('');
            closeHistoryLayer('hnCreateFolder', () => setShowCreateFolder(false));
          }}
        />
      )}

      {showInstallHelp && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Instalar aplicación">
          <div className="modal">
            <small>INSTALAR</small>
            <h2>Instalar HAVANA NICE CLOUD</h2>
            <p>
              Si no se abrió la ventana de instalación, abre esta página directamente en Chrome,
              toca el menú de tres puntos y elige “Añadir a pantalla de inicio” o “Instalar aplicación”.
            </p>
            <button className="secondary" onClick={() => closeHistoryLayer('hnInstallHelp', () => setShowInstallHelp(false))}>
              CERRAR
            </button>
          </div>
        </div>
      )}

      {viewerMedia && viewerIndex !== null && (
        <ViewerScreenFrame>
          <ViewerTopBar
            visible={viewerControlsVisible}
            name={viewerMedia.name}
            position={viewerIndex + 1}
            total={visibleMedia.length}
            onBack={() => {
              Object.values(viewerVideoRefs.current).forEach((video) => video?.pause());
              if (window.history.state?.hnViewer === true) {
                window.history.back();
              } else {
                setViewerIndex(null);
              }
            }}
          />

          <ViewerMediaCarousel
            prepareHistoricalDisplay={prepareHistoricalDrimeDisplay}
            carouselRef={viewerCarouselRef}
            zoom={viewerPhotoZoom}
            items={visibleMedia}
            index={viewerIndex}
            windowStart={viewerWindowStart}
            windowEnd={viewerWindowEnd}
            windowCenter={viewerWindowCenter}
            playing={viewerPlaying}
            localMode={thumbnailLocalMode}
            fileSessionConfirmed={auth.authenticated && fileSessionConfirmed}
            offlineMode={offlineMode}
            offlineVideo={offlineVideoPlayback}
            authenticatedCatalog={onlineCatalogVerified}
            probeMessage={videoWebProbeResult}
            onScroll={handleViewerCarouselScroll}
            onVideoRef={(key, node) => {
              if (node) viewerVideoRefs.current[key] = node;
              else delete viewerVideoRefs.current[key];
            }}
            onToggleVideo={(key) => {
              const video = viewerVideoRefs.current[key];
              if (!video) return;
              setViewerControlsVisible(true);
              if (video.paused) void video.play().catch(() => undefined);
              else video.pause();
            }}
            onVideoMetadata={(key, isActive, duration) => {
              if (!Number.isFinite(duration) || duration <= 0) return;
              setVideoDurations((current) => {
                if (current[key] === duration) return current;
                const next = { ...current, [key]: duration };
                const keys = Object.keys(next);
                if (keys.length > 256) delete next[keys[0]];
                return next;
              });
              if (isActive) setViewerDuration(duration);
            }}
            onVideoError={(item, video) => {
              recordDiagnosticAction('webVideoError');
              recordDiagnosticIssue('Video web', 'Error multimedia');
              if (isIncidentVideo(item) && window.HavanaNativeMedia?.isAvailable?.()) {
                setVideoWebProbeResult({key:item.key,
                  message: describeWebVideoError(video.error?.code, video.networkState, video.readyState)});
              }
            }}
            onVideoCanPlay={(video, isActive) => {
              if (isActive && viewerTime > 0 && Math.abs(video.currentTime - viewerTime) > 0.5) video.currentTime = viewerTime;
            }}
            onVideoTimeUpdate={(time) => setViewerTime(time)}
            onVideoPlay={() => setViewerPlaying(true)}
            onVideoPlaying={(item) => {
              if (isIncidentVideo(item) && window.HavanaNativeMedia?.isAvailable?.()) {
                setVideoWebProbeResult({key:item.key,
                  message:'Prueba web: reproduciendo correctamente con el visor existente.'});
              }
            }}
            onVideoPause={() => { setViewerPlaying(false); setViewerControlsVisible(true); }}
            onVideoEnded={() => setViewerPlaying(false)}
            showWebProbe={(item) => isIncidentVideo(item) && Boolean(window.HavanaNativeMedia?.isAvailable?.())}
            onPhotoZoomChange={setViewerPhotoZoom}
            onControlsVisible={setViewerControlsVisible}
          />

          <ViewerPlaybackActions
            isVideo={viewerMedia.mimeType.startsWith('video/')}
            visible={viewerControlsVisible}
            currentTime={viewerTime}
            duration={viewerDuration}
            onSeek={(value) => {
              setViewerTime(value);
              const video = viewerVideoRefs.current[viewerMedia.key];
              if (video) video.currentTime = value;
            }}
            onDetails={() => setSelectedMedia(viewerMedia)}
            onDownload={() => downloadMediaRecords([viewerMedia])}
            onDelete={() => requestDeleteMedia([viewerMedia.key])}
          />
        </ViewerScreenFrame>
      )}

      {selectedMedia && (
        <Suspense fallback={<div role="status" className="backdrop">Cargando detalles…</div>}><ViewerDetailsSheet
          selectedMedia={selectedMedia}
          googleAccounts={googleAccounts}
          folders={folders}
          onClose={() => closeHistoryLayer('hnMediaDetailsKey', () => setSelectedMedia(null))}
        /></Suspense>
      )}

      {showAiPanel && (() => {
        const analyzedCount = mediaItems.filter((item) => {
          const fingerprint = aiFingerprints[item.key];
          return fingerprint &&
            fingerprint.size === item.size &&
            fingerprint.mimeType === item.mimeType &&
            fingerprint.analysisVersion === 2;
        }).length;
        const analysisPercent = mediaItems.length
          ? Math.round((analyzedCount / mediaItems.length) * 100)
          : 0;
        const exactReclaimable = duplicateScan?.reclaimableBytes ??
          duplicateGroups.reduce((sum, group) => sum + group.reclaimableBytes, 0);
        const qualityItems = aiQualityItems;

        return (
          <section className="aiCenterScreen" role="dialog" aria-modal="true" aria-label="IA de HAVANA NICE CLOUD">
            <div className="aiCenterContent">
              <header className="aiCenterHeader">
                <button
                  className="galleryBack"
                  onClick={() => closeHistoryLayer('hnAi', () => setShowAiPanel(false))}
                  aria-label="Volver"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M15 4.5 7.5 12 15 19.5" />
                  </svg>
                </button>
                <div>
                  <h1>IA</h1>
                  <small>HAVANA NICE CLOUD</small>
                </div>
                <span className="aiZeroCost">0 PESOS</span>
              </header>

              <AiOverviewCard
                analyzedCount={analyzedCount}
                total={mediaItems.length}
                percent={analysisPercent}
                disabled={aiScanning || duplicateBusy || uploading || Boolean(nativeUploadStatus?.active)}
                analyzingAll={aiRunMode === 'all'}
                onAnalyze={() => void runAiFullAnalysis()}
              />

              <section className="aiModuleSection">
                <h2>Herramientas IA</h2>
                <Suspense fallback={<span role="status">Cargando herramientas…</span>}>
                <AiModulesPanel
                  aiExpandedModule={aiExpandedModule}
                  setAiExpandedModule={setAiExpandedModule}
                  closeAiExpandedModule={closeAiExpandedModule}
                  duplicateGroups={duplicateGroups}
                  duplicateBusy={duplicateBusy}
                  duplicateScan={duplicateScan}
                  exactReclaimable={exactReclaimable}
                  duplicateKeepKeys={duplicateKeepKeys}
                  setDuplicateKeepKeys={setDuplicateKeepKeys}
                  aiRunMode={aiRunMode}
                  uploading={uploading}
                  nativeUploadActive={Boolean(nativeUploadStatus?.active)}
                  aiSimilarGroups={aiSimilarGroups}
                  aiSimilarReviewHints={aiSimilarReviewHints}
                  aiModuleRunning={aiModuleRunning}
                  aiModuleMessages={aiModuleMessages}
                  aiScanMessage={aiScanMessage}
                  aiScanning={aiScanning}
                  qualityItems={qualityItems}
                  analyzedCount={analyzedCount}
                  onAnalyzeDuplicates={() => { void loadDuplicateGroups(true); }}
                  onAnalyzeSimilar={() => { void runAiVisualScan(null, 'similar'); }}
                  onAnalyzeQuality={() => { void runAiVisualScan(null, 'quality'); }}
                  onTrashCopies={(group) => { void trashExactDuplicateCopies(group); }}
                  openAiReviewDetail={openAiReviewDetail}
                  onOpenSemanticSearch={() => { setSemanticSessionMounted(true); setShowSemanticSearch(true); }}
                />
                </Suspense>
              </section>
            </div>
          </section>
        );
      })()}

      {semanticSessionMounted && (
        <SemanticSearch
          canAutoSyncOnWifi={canAutoSyncOnWifi}
          visible={showAiPanel && showSemanticSearch}
          onIndexingChange={(active) => { semanticIndexingRef.current = active; }}
          items={mediaItems}
          folders={folders}
          onClose={() => closeHistoryLayer('hnSemantic', () => setShowSemanticSearch(false))}
          onOpenFolder={(folderKey) => {
            // Leave the current search entry in history. The next native
            // Android Back restores it, without losing the reference,
            // description, feedback or ranked results.
            setShowSemanticSearch(false);
            setShowAiPanel(false);
            setAiExpandedModule(null);
            openFolderWithHistory(folderKey);
          }}
        />
      )}

      {aiReviewDetail && (() => {
        const {
          detailItems, reviewSuggestion, maxBytes, protectedKey,
          selectableItems, selectedSet, selectedBytes, allSelected,
          similarGroupFullySelected,
        } = buildAiReviewProjection({
          detail: aiReviewDetail,
          mediaItems,
          fingerprints: aiFingerprints,
          cachedHints: aiSimilarReviewHints,
          protectedKey: protectedAiDuplicateKey(),
          selectedKeys: aiReviewSelectedKeys,
        });

        return (
          <Suspense fallback={<span role="status">Cargando revisión…</span>}>
          <AiReviewScreen
            detail={aiReviewDetail}
            items={detailItems}
            rows={detailItems.map((item) => ({
              item, drive: buildDriveLocation(item, folders, googleAccounts),
              hnPath: buildFolderPath(item.folderKey, folders),
            }))}
            selectedKeys={aiReviewSelectedKeys}
            selectableCount={selectableItems.length}
            selectedSet={selectedSet}
            protectedKey={protectedKey}
            maxBytes={maxBytes}
            selectedBytes={selectedBytes}
            allSelected={allSelected}
            similarGroupFullySelected={similarGroupFullySelected}
            suggestion={reviewSuggestion}
            onBack={closeAiReviewDetail}
            onSelectAll={() => setAiReviewSelectedKeys(allSelected ? [] : selectableItems.map((item) => item.key))}
            onToggle={toggleAiReviewSelection}
            onDelete={() => requestDeleteMedia(aiReviewSelectedKeys)}
          />
          </Suspense>
        );
      })()}

      {showStorageInfo && (
        <ProfileScreenFrame>
            {showDuplicates ? (
              <DuplicatesScreen
                duplicateBusy={duplicateBusy}
                duplicateGroups={duplicateGroups}
                duplicateScan={duplicateScan}
                duplicateKeepKeys={duplicateKeepKeys}
                duplicateCleaningGroupId={null}
                folders={folders}
                onBack={() => closeHistoryLayer('hnDuplicates', () => setShowDuplicates(false))}
                onRefresh={() => loadDuplicateGroups(true)}
                onChooseKeep={(groupId, itemKey) => setDuplicateKeepKeys((current) => ({
                  ...current,
                  [groupId]: itemKey,
                }))}
                onMoveCopiesToTrash={trashExactDuplicateCopies}
              />
            ) : !showTrash ? (
              <Suspense fallback={<div className="galaxyProfileSection" role="status">Cargando Perfil…</div>}>
              <ProfileOverview
                onBack={() => closeHistoryLayer('hnProfile', () => setShowStorageInfo(false))}
                storage={{ usedBytes, connectedBytes, availableBytes }}
                drimeQuota={drimeQuota}
                onDrimeQuota={setDrimeQuota}
                offline={{
                  offlinePrefs, offlineStats, offlineSyncDetail, mediaItems, offlineNote,
                  onChangeMaxBytes: (maxBytes) => {
                    void changeOfflineSettings({maxBytes})
                      .then(() => refreshOfflineOverview(mediaItems))
                      .catch(() => setOfflineNote('No se pudo actualizar el límite.'));
                  },
                  onChangeAutoWifi: (autoWifi) => {
                    // Stop native repair before disabling Wi-Fi auto sync.
                    void (autoWifi ? Promise.resolve() : setPhotoRepairWifi(false))
                      .then(() => changeOfflineSettings({autoWifi}))
                      .then(async () => {
                        setOfflinePrefs(current => current ? {...current, autoWifi} : current);
                        if (autoWifi) await setPhotoRepairWifi(true);
                      })
                      .catch(() => setOfflineNote('No se pudo actualizar la sincronización Wi-Fi.'));
                  },
                  onSync: () => queueOfflinePhotoSync(),
                  onPause: () => offlineAbortRef.current?.abort(),
                  onClearCopies: () => {
                    if (!window.confirm('¿Liberar copias offline del teléfono? Los originales en Google Drive no se modificarán.')) return;
                    void clearPhotoCopiesIncludingNative(clearOfflinePhotoCopies)
                      .then(() => refreshOfflineOverview(mediaItems, true))
                      .catch(() => setOfflineNote('No se pudieron limpiar las copias locales.'));
                  },
                  onToggleEnabled: (enabled) => { void setOfflineEnabled(enabled); },
                }}
                admin={{
                  duplicateBusy, duplicateScan, duplicateGroups, googleAccounts,
                  onDuplicates: () => { setShowTrash(false); setShowDuplicates(true); },
                  onTrash: () => { setShowDuplicates(false); setShowTrash(true); },
                }}
                driveSync={{
                  googleAccounts, driveSyncing, driveSyncText,
                  onSync: () => void syncGoogleDrives(),
                }}
                drive={{
                  googleAccounts, driveSyncing,
                  configured: Boolean(googleStatus?.configured),
                  showAddDriveSetup, driveLinkConfirmed,
                  oauthError: oauthMessage === 'error',
                  linkInProgress: window.sessionStorage.getItem('hn_drive_link_in_progress') === '1',
                  onAuthorize: authorizeFullDrive,
                  onToggleSetup: toggleDriveSetup,
                  onStartOAuth: startDriveOAuth,
                  onFinishSetup: finishDriveSetup,
                }}
                onLogout={() => void logout()}
              />
              </Suspense>
            ) : (
              <TrashGalleryScreen
                Thumbnail={GalleryThumbnail}
                items={trashItems}
                selectedKeys={trashSelectedKeys}
                failure={trashFailure}
                bytes={trashBytes}
                header={{
                  selectedCount: trashSelectedKeys.length, itemCount: trashItems.length,
                  busy: trashBusy, menuOpen: showTrashViewMenu, viewDensity: trashViewDensity,
                  onCancelSelection: () => closeHistoryLayer('hnTrashSelection', () => setTrashSelectedKeys([])),
                  onSelectAll: () => setTrashSelectedKeys(trashItems.map(item => item.key)),
                  onRestore: () => void restoreTrashItems(trashSelectedKeys),
                  onDelete: () => setTrashDeleteKeys(trashSelectedKeys),
                  onBack: () => closeHistoryLayer('hnTrash', () => setShowTrash(false)),
                  onEmpty: () => setTrashDeleteKeys(trashItems.map(item => item.key)),
                  onToggleMenu: () => {
                    if (showTrashViewMenu) closeHistoryLayer('hnTrashViewMenu', () => setShowTrashViewMenu(false));
                    else setShowTrashViewMenu(true);
                  },
                  onCloseMenu: () => closeHistoryLayer('hnTrashViewMenu', () => setShowTrashViewMenu(false)),
                  onDensityChange: (density) => {
                    setTrashViewDensity(density);
                    closeHistoryLayer('hnTrashViewMenu', () => setShowTrashViewMenu(false));
                  },
                }}
                list={{
                  viewModeClass: trashViewModeClass, localMode: thumbnailLocalMode, authenticatedCatalog: onlineCatalogVerified,
                  onTouchStart: handleGalleryTouchStart, onTouchMove: handleGalleryTouchMove,
                  onTouchEnd: handleGalleryTouchEnd,
                  onPointerDown: beginTrashLongPress, onPointerMove: trackTrashLongPress, onPointerEnd: clearTrashLongPress,
                  onContextSelect: (key, selected) => { if (!selected) toggleTrashSelection(key); },
                  onOpenOrSelect: (key) => {
                    if (suppressTrashClickRef.current === key) {
                      suppressTrashClickRef.current = null;
                      return;
                    }
                    if (trashSelectedKeys.length > 0) { toggleTrashSelection(key); return; }
                    setTrashViewerKey(key);
                  },
                }}
              />
            )}
        </ProfileScreenFrame>
      )}

      {trashViewerItem && (
        <TrashViewer
          item={trashViewerItem}
          busy={trashBusy}
          onClose={() => closeHistoryLayer('hnTrashViewerKey', () => setTrashViewerKey(null))}
          onRestore={async () => {
            const restored = await restoreTrashItems([trashViewerItem.key]);
            if (restored) closeHistoryLayer('hnTrashViewerKey', () => setTrashViewerKey(null));
          }}
          onDelete={() => setTrashDeleteKeys([trashViewerItem.key])}
        />
      )}

      {trashDeleteKeys && trashDeleteKeys.length > 0 && (
        <TrashPermanentSheet
          count={trashDeleteKeys.length}
          reclaimableBytes={trashDeleteBytes}
          busy={trashBusy}
          onClose={() => closeHistoryLayer('hnTrashDelete', () => setTrashDeleteKeys(null))}
          onConfirm={() => permanentlyDeleteTrashItems(trashDeleteKeys)}
        />
      )}
    </main>
    </GalleryFileSession.Provider>
  );
}
