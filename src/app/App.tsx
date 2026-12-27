import { FormEvent, PointerEvent as ReactPointerEvent, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearSemanticSearchIndex } from '../features/ai/semantic-search-session';
import useAiState from '../features/ai/useAiState';
import AiOverviewCard from '../features/ai/AiOverviewCard';
import type { DrimeQuota } from '../services/drime-types';
import { createFolderActions } from '../features/gallery/folder-actions';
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
import { type DriveBaselineEntry } from '../features/drive/schedule';
import useDriveSetupState from '../features/drive/useDriveSetupState';
import { runDriveSync } from '../features/drive/runDriveSync';
import { runRefreshStorageQuotas } from '../features/drive/refreshStorageQuotas';
import { clearThumbnailManifest, clearPhotoCopiesIncludingNative, setPhotoRepairWifi } from '../features/offline/thumbnails';
import useOfflineRuntimeState from '../features/offline/useOfflineRuntimeState';
import { runPhotoSync } from '../features/offline/runPhotoSync';
import GalleryThumbnail, { GalleryFileSession } from '../features/gallery/GalleryThumbnail';
import GalleryCollection from '../features/gallery/GalleryCollection';
import CloudBottomDock from '../components/navigation/CloudBottomDock';
import CloudStatus from '../components/common/CloudStatus';
import GalleryPlusMenu from '../features/gallery/GalleryPlusMenu';
import CreateFolderSheet from '../features/gallery/CreateFolderSheet';
import DeleteMediaSheet from '../features/gallery/DeleteMediaSheet';
import type { FolderRecord } from '../services/folder-types';
import GalleryToolbar from '../features/gallery/GalleryToolbar';
import ViewerMediaCarousel from '../features/viewer/ViewerMediaCarousel';
import { ViewerTopBar } from '../features/viewer/ViewerControls';
import ViewerPlaybackActions from '../features/viewer/ViewerPlaybackActions';
import ViewerScreenFrame from '../features/viewer/ViewerScreenFrame';
import useViewerState from '../features/viewer/useViewerState';
import useGalleryVirtualWindow from '../features/gallery/useGalleryVirtualWindow';
import useGalleryPinchDensity from '../features/gallery/useGalleryPinchDensity';
import useGalleryViewPreferences from '../features/gallery/useGalleryViewPreferences';
import useGalleryCatalogView from '../features/gallery/useGalleryCatalogView';
import useAlbumSeparators from '../features/gallery/useAlbumSeparators';
import usePauseHiddenViewerVideo from '../features/viewer/usePauseHiddenViewerVideo';
import TrashGalleryScreen from '../features/trash/TrashGalleryScreen';
import TrashViewer from '../features/trash/TrashViewer';
import TrashPermanentSheet from '../features/trash/TrashPermanentSheet';
import useTrashState from '../features/trash/useTrashState';
import { prependMissingTrashItems } from '../features/trash/prependMissingTrashItems';
import { describeTrashFailure } from '../features/trash/describeTrashFailure';
import { runQueuedMediaTrashWrites, runTrashRestoreWrites, runConfirmedTrashDeleteWrites } from '../features/trash/runTrashMutations';
import ProfileScreenFrame from '../features/profile/ProfileScreenFrame';
import useInstallHelp from '../features/profile/useInstallHelp';
import useOnlineSessionVerification from '../features/profile/useOnlineSessionVerification';
import { clearDrimeSessionThumbnails } from '../services/drime-thumbnail-memory';
import { runLogin } from '../features/profile/runLogin';
import PrivateAccessGate from '../features/profile/PrivateAccessGate';
import { thumbnailReadPermission, type GoogleStatus } from '../services/auth-types';
import type { GoogleAccount } from '../services/drive-types';
import useDuplicatesState from '../features/duplicates/useDuplicatesState';
import { projectScannedDuplicateGroups, keepDuplicateGroupSelections, protectedDuplicateReviewKey, excludeQueuedDuplicateItems, disposableExactDuplicateKeys } from '../features/duplicates/scan-projections';
import type { DuplicateGroup, DuplicateScanResponse } from '../services/duplicate-types';
import type { MediaRecord, LocalThumbnailPermission } from '../services/media-types';
import { nextFolderDragOrder, shouldPreviewFolderDrag } from '../features/gallery/drag-order';
import { captureDragPointer, releaseDragPointer, dragPointerStart, dragStartFields, dragVisualOrigin, renderFolderDragFrame, renderMediaDragFrame, pointerMovedBeyond, copyFolderCoverToGhost } from '../features/gallery/drag-runtime';
import GalleryDragOverlays from '../features/gallery/GalleryDragOverlays';
import useDragTouchGuard from '../features/gallery/useDragTouchGuard';
import { retainUnchangedCatalogRecords, replaceFolderByKey, getFolderDescendantKeys, getFolderStats, updateFolderSortOrder, buildOptimisticFolderMove } from '../features/gallery/catalog';
import { buildFolderPath, buildDriveLocation, formatFolderDisplayPath } from '../features/gallery/paths';
import { buildAiQualityItems, suggestSimilarReviewPhoto, selectPendingVisualScan, wouldRemoveAllSimilarReviewItems } from '../features/ai/review-pure';
import { buildAiReviewProjection, type AiReviewDetailState } from '../features/ai/review-projection';
import { createSharedVisualFingerprint, buildAiSimilarGroupsInBackground, yieldAiWorkToInterface } from '../features/ai/visual-analysis';
import { saveAiVisualCache, type AiVisualFingerprint } from '../features/ai/fingerprint-cache';
import { nativeVideoContentUrl, originalMediaContentUrl, noteNativeVideoOpenedOffline, readPreviouslyOpenedOfflineVideos } from '../features/media/native-video-cache-recovery';
import { mediaPosterUrl } from '../services/mediaPosterUrl';
import { findPlayableOpfsVideo } from '../features/offline/opfs-video-local';
import { videoSourceProof } from '../services/video-source-identity';
import useOpfsGalleryPlayback from '../features/offline/useOpfsGalleryPlayback';
import { isIncidentVideo, shouldProbeWithExistingWebViewer, describeWebVideoError } from '../features/media/video-web-probe';
import { observeGalleryMediaResources } from '../services/gallery-resource-telemetry';
import { installCloudDiagnostics, recordDiagnosticAction, recordDiagnosticIssue } from '../services/cloud-diagnostics';
import { canAutoSyncOnWifi, changeOfflineSettings, clearAllOfflineData, clearOfflinePhotoCopies, removeConfirmedDeletedOfflineCopies, offlineSettings, saveOnlineStartupCatalog, clearOnlineStartupCatalog, type OfflineSnapshot } from '../features/offline/engine';
import { useGalleryActionState, useGallerySearchState, useLibraryNavigationState, useMediaSelectionState, useNavigationHistoryState } from './navigation/useNavigationState';
import { useSessionState } from './coordination/useSessionState';
import { useCatalogNotificationState, useCatalogReadState, useCloudLibraryState } from './coordination/useCatalogState';
import { useCloudHistory, useGalleryLayerHistory, usePrimaryPanelHistory, useReviewHistory, useViewerHistory } from './navigation/useCloudHistory';
import { useNavigationCleanup } from './navigation/useNavigationCleanup';
import { createCloudNavigationActions } from './navigation/cloudNavigationActions';
import { useCatalogReadCoordinator } from './coordination/useCatalogReadCoordinator';
import { useInitialCatalogSession } from './coordination/useInitialCatalogSession';
import { useViewerCoordinator } from './coordination/useViewerCoordinator';
import { useDriveForegroundCoordinator } from './coordination/useDriveForegroundCoordinator';
import { useOfflineBackgroundCoordinator } from './coordination/useOfflineBackgroundCoordinator';
import { useCatalogNotifications } from './coordination/useCatalogNotifications';
import { useOfflineReconnect } from './coordination/useOfflineReconnect';
import { createLibraryNavigationActions } from './navigation/libraryNavigationActions';


const AiFeatureEntry=lazy(()=>import('../features/ai/AiFeatureEntry'));
const AiReviewScreen=lazy(()=>import('../features/ai/AiReviewScreen'));

const MoveMediaSheet = lazy(() => import('../features/gallery/MoveMediaSheet'));
const FolderActionSheet = lazy(() => import('../features/gallery/FolderActionSheet'));

// Load the complete profile only when opened, not in the gallery entry bundle.
const CloudExplanation=lazy(()=>import('../components/common/CloudExplanation'));
const ProfileOverview = lazy(() => import('./ProfileOverview'));
const PublicInfoPage = lazy(() => import('../features/public/PublicInfoPage'));
const NativeVideoDiagnosticDialog=lazy(()=>import('../features/media/NativeVideoDiagnosticDialog'));
const ViewerDetailsSheet=lazy(()=>import('../features/viewer/ViewerDetailsSheet'));

// Duplicate review is entered from Profile, not needed for the first gallery paint.
const DuplicatesScreen = lazy(() => import('../features/duplicates/DuplicatesScreen'));

import './coordination/native-bridges';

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

  const [
    auth, setAuth, offlineMode, setOfflineMode, catalogRecovery,
    setCatalogRecovery, catalogReadOnly, onlineCatalogVerified, setOnlineCatalogVerified, confirmedOnlineCatalogRef,
    awaitingOnlineSession, setAwaitingOnlineSession, fileSessionConfirmed, setFileSessionConfirmed, onlineStartupIndexRef,
    onlineStartupSavedEtagRef, offlineConnectionInfo, setOfflineConnectionInfo, cloudQuotaUntilRef, catalogProofRef,
  ] = useSessionState();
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
  async function persistStartupIndex(data:OfflineSnapshot,etag:string|null,proof?:string){
    await saveOnlineStartupCatalog(data,etag,proof);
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
  const [
    privateDataReadVersionRef, automaticCatalogReadRef,
  ] = useCatalogReadState();
  const [
    showGallerySearch, setShowGallerySearch, showGalleryMenu, setShowGalleryMenu, gallerySearch,
    setGallerySearch,
  ] = useGallerySearchState();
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
  const [
    actionMedia, setActionMedia, selectedMediaKeys, setSelectedMediaKeys, showMoveMedia,
    setShowMoveMedia, movingMedia, setMovingMedia,
  ] = useMediaSelectionState();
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
  const [
    deleteMediaKeys, setDeleteMediaKeys, deletingMedia, setDeletingMedia, folderAction,
    setFolderAction, folderActionMode, setFolderActionMode, folderRename, setFolderRename,
  ] = useGalleryActionState();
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
  const [
    googleStatus, setGoogleStatus, googleAccounts, setGoogleAccounts, drimeQuota,
    setDrimeQuota, driveSyncing, setDriveSyncing, driveSyncText, setDriveSyncText,
    folders, setFolders, mediaItems, setMediaItems,
  ] = useCloudLibraryState();
  const [
    currentFolderKey, setCurrentFolderKey, showPlusMenu, setShowPlusMenu, showAudioLibrary,
    setShowAudioLibrary, showBooks, setShowBooks, bookRoute, setBookRoute,
    bookId, setBookId, audioFolderKey, setAudioFolderKey, audioMenuOpen,
    setAudioMenuOpen, audioCreateOpen, setAudioCreateOpen, audioFolderActionKey, setAudioFolderActionKey,
    deletedAudioFolderFallbacksRef, showCreateFolder, setShowCreateFolder,
  ] = useLibraryNavigationState();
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
  const [
    navigationHistoryReadyRef,
  ] = useNavigationHistoryState();
  const oauthAutoSyncStartedRef = useRef(false);
  const foregroundSyncBaselineRef = useRef<DriveBaselineEntry|null>(null);
  const foregroundSyncLastAttemptRef = useRef(0);
  const lastUserInteractionRef = useRef(Date.now());
  const driveSyncInFlightRef = useRef(false);
  const driveSyncAutomaticRef = useRef(false);
  const quotaRefreshInFlightRef = useRef(false);
  const quotaLastRefreshRef = useRef(0);
  const nativeUploadProgressRef = useRef<{ current: number; completed: boolean } | null>(null);
  const [
    catalogNotificationRef, requestUploadCatalogRefresh,
  ] = useCatalogNotificationState();

  // Preserve the one document-level drag scroll guard in its gallery owner.
  useDragTouchGuard(folderDragRef, mediaDragRef, folderLongPressStartRef, {
    finish: (event) => {
      const drag = folderDragRef.current;
      if (drag) finishFolderPointer(drag.folder, event);
    },
    move: trackFolderLongPress,
    cancel: cancelFolderPointer,
  });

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
    if (semanticIndexingRef.current || duplicateScanInFlightRef.current) return false;
    const controller = duplicateScanInFlightRef.current = new AbortController();
    setDuplicateBusy(true);

    try {
      let latest: DuplicateScanResponse | null = null;
      const maxPasses = fullScan ? 120 : 1;
      let lastRemaining: number | null = null;
      let stalledPasses = 0;

      for (let pass = 0; pass < maxPasses; pass += 1) {
        // A scan started just before indexing must stop before its next full catalog read.
        if (semanticIndexingRef.current || controller.signal.aborted) break;
        recordCloudActivity('duplicateRequests');
        const response = await fetch('/api/media/duplicates', {
          credentials: 'same-origin', signal: controller.signal,
        }).catch(() => null);

        if (!response?.ok) break;

        latest = await response.json().catch(() => null) as DuplicateScanResponse|null;
        if (!latest || controller.signal.aborted) break;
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
      duplicateScanInFlightRef.current = null;
      setDuplicateBusy(false);
    }
    return !controller.signal.aborted && !semanticIndexingRef.current;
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
      if (!await loadDuplicateGroups(true)) return;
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

  const [
    loadPrivateData, loadAutomaticPrivateData,
  ] = useCatalogReadCoordinator([
    automaticCatalogReadRef, catalogProofRef, clearStartupIndex, cloudQuotaUntilRef, confirmedOnlineCatalogRef,
    liveCatalogRef, mediaTrashPendingRef, offlineCatalogSaveRef, onlineStartupIndexRef, onlineStartupSavedEtagRef,
    persistStartupIndex, privateDataReadVersionRef, setAuth, setCatalogRecovery, setFileSessionConfirmed,
    setFolders, setGoogleAccounts, setGoogleStatus, setMediaItems, setOfflineConnectionInfo,
    setOfflineMode, setOnlineCatalogVerified,
  ]);
  useCloudHistory([
    actionMedia, aiExpandedModule, aiReviewDetail, audioCreateOpen, audioFolderActionKey,
    audioFolderKey, audioMenuOpen, auth, currentFolderKey, deleteMediaKeys,
    deletedAudioFolderFallbacksRef, folderAction, folders, mediaItems, navigationHistoryReadyRef,
    selectedMedia, selectedMediaKeys, setActionMedia, setAiExpandedModule, setAiReviewDetail,
    setAiReviewSelectedKeys, setAudioCreateOpen, setAudioFolderActionKey, setAudioFolderKey, setAudioMenuOpen,
    setBookId, setBookRoute, setCurrentFolderKey, setDeleteMediaKeys, setFolderAction,
    setFolderActionMode, setGallerySearch, setSelectedMedia, setSelectedMediaKeys, setShowAiPanel,
    setShowAudioLibrary, setShowBooks, setShowCreateFolder, setShowDuplicates, setShowGalleryMenu,
    setShowGallerySearch, setShowInstallHelp, setShowMoveMedia, setShowPlusMenu, setShowSemanticSearch,
    setShowStorageInfo, setShowTrash, setShowTrashViewMenu, setTrashDeleteKeys, setTrashSelectedKeys,
    setTrashViewerKey, setViewerControlsVisible, setViewerDuration, setViewerIndex, setViewerPhotoZoom,
    setViewerPlaying, setViewerTime, showAiPanel, showAudioLibrary, showBooks,
    showCreateFolder, showDuplicates, showGalleryMenu, showGallerySearch, showInstallHelp,
    showMoveMedia, showPlusMenu, showSemanticSearch, showStorageInfo, showTrash,
    showTrashViewMenu, trashDeleteKeys, trashSelectedKeys, trashViewerKey, viewerIndex,
    viewerScrollTimerRef, viewerSettledIndexRef, viewerVideoRefs,
  ]);

  usePrimaryPanelHistory([
    audioCreateOpen, audioMenuOpen, showAudioLibrary, showDuplicates, showStorageInfo,
    showTrash,
  ]);

  // Explicit analysis only; leaving either review surface aborts pending requests.
  useEffect(() => () => duplicateScanInFlightRef.current?.abort(), [showDuplicates, showAiPanel]);

  useReviewHistory([
    aiExpandedModule, aiReviewDetail, showAiPanel, showSemanticSearch, showTrashViewMenu,
    trashDeleteKeys, trashSelectedKeys, trashViewerKey,
  ]);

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

  useGalleryLayerHistory([
    deleteMediaKeys, folderAction, selectedMedia, selectedMediaKeys, showCreateFolder,
    showGalleryMenu, showGallerySearch, showInstallHelp, showMoveMedia, showPlusMenu,
  ]);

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

  useInitialCatalogSession([
    auth, catalogProofRef, clearStartupIndex, confirmedOnlineCatalogRef, liveCatalogRef,
    loadPrivateData, onlineStartupIndexRef, onlineStartupSavedEtagRef, setAuth, setAwaitingOnlineSession,
    setCatalogRecovery, setFileSessionConfirmed, setFolders, setGoogleAccounts, setGoogleStatus,
    setMediaItems, setOfflineMode, setOfflinePrefs, setOnlineCatalogVerified,
  ]);

  useNavigationCleanup([
    auth, cancelFolderPointer, clearFolderLongPress, clearMediaLongPress, currentFolderKey,
    folderDragRef, folderLongPressStartRef, folders, resetFolderDrag, setActionMedia,
    setCurrentFolderKey, setFolderAction, setFolderActionMode, setSelectedMediaKeys, setShowMoveMedia,
    showAiPanel, showAudioLibrary, showBooks, showDuplicates, showStorageInfo,
    suppressFolderClickRef, suppressMediaClickRef, viewerIndex,
  ]);

  useEffect(() => {
    // Opening the profile/SQL monitor must never scan the media catalog.
    // Only entering Trash explicitly requests its authoritative contents.
    if (!showStorageInfo || !showTrash) return;
    void loadTrashItems();
  }, [showStorageInfo, showTrash, loadTrashItems]);

  useEffect(() => {
    if (!auth?.authenticated || !fileSessionConfirmed || awaitingOnlineSession || catalogReadOnly || !googleAccounts.length) return;

    void refreshStorageQuotas();

    const handleQuotaVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshStorageQuotas();
      }
    };

    document.addEventListener('visibilitychange', handleQuotaVisibility);
    return () => document.removeEventListener('visibilitychange', handleQuotaVisibility);
  }, [auth?.authenticated, fileSessionConfirmed, awaitingOnlineSession, catalogReadOnly, googleAccounts.length, refreshStorageQuotas]);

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
  const albumSeparators = useAlbumSeparators(currentFolderKey, childFolders.length);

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
    viewerMedia?.mimeType.startsWith('video/') ? viewerMedia : null,
    (offlineMode || navigator.onLine === false) && !(viewerMedia && navigator.onLine !== false && originalMediaContentUrl(viewerMedia).includes('?drimeId=')),
  );
  // Counts actual viewer transitions, independent of which tile opened it.
  const [
    viewerWindowCenter, viewerWindowStart, viewerWindowEnd, handleViewerCarouselScroll,
  ] = useViewerCoordinator([
    setViewerControlsVisible, setViewerDuration, setViewerIndex, setViewerPhotoZoom, setViewerPlaying,
    setViewerTime, setViewerWindowAnchor, videoDurations, viewerCarouselRef, viewerIndex,
    viewerMedia, viewerNeedsPositionRef, viewerPlaying, viewerScrollTimerRef, viewerSettledIndexRef,
    viewerVideoRefs, viewerWindowAnchor, visibleMedia,
  ]);

  useViewerHistory([
    viewerMedia,
  ]);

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

  // Media grouping retains the existing rename UI; folder moves never create a wrapper.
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

  function resetFolderDrag() {
    clearFolderLongPress();
    clearFolderGroupHover();

    const drag = folderDragRef.current;
    folderDragRef.current = null;
    if (drag) releaseDragPointer(drag);

    if (folderDragFrameRef.current !== null) {
      window.cancelAnimationFrame(folderDragFrameRef.current);
      folderDragFrameRef.current = null;
    }
    folderDragPendingPointRef.current = null;
    folderDragOrderRef.current = null;
    folderDragLastReorderPreviewAtRef.current = null;
    setFolderDragVisual(null);
    setFolderDragOrder(null);
    document.body.classList.remove('hnFolderDragging');
  }

  function openFolderAction(folder: FolderRecord) {
    presentFolderAction(folder, 'details');
  }

  function beginFolderLongPress(folder: FolderRecord, event: ReactPointerEvent<HTMLButtonElement>) {
    if (selectedMediaKeys.length > 0 || !event.isPrimary || event.button !== 0) return;
    suppressFolderClickRef.current = null;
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

  function trackFolderLongPress(event: Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'preventDefault'>) {
    const drag = folderDragRef.current;

    if (!drag) {
      const start = folderLongPressStartRef.current;
      if (!start || start.pointerId !== event.pointerId) return;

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
    const original = folders.find((folder) => folder.key === sourceKey);
    const target = folders.find((folder) => folder.key === targetKey);
    if (!original || !target || sourceKey === targetKey ||
        original.parentKey === targetKey || getFolderDescendantKeys(sourceKey, folders).has(targetKey)) {
      flashGalleryMessage('Elige otra carpeta de destino.');
      return;
    }

    // A deliberate center drop always moves inside the target, even if empty.
    // Edge drops still use the existing sibling reorder path.
    const optimistic = buildOptimisticFolderMove(original, targetKey, folders);
    privateDataReadVersionRef.current += 1;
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
      if (!response.ok || !data.folder) throw new Error(data.error || 'folder_move_failed');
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
  }

  function finishFolderPointer(folder: FolderRecord, event: Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'preventDefault'>) {
    const drag = folderDragRef.current;
    if (!drag || drag.key !== folder.key || drag.pointerId !== event.pointerId) {
      if (folderLongPressStartRef.current?.pointerId === event.pointerId) clearFolderLongPress();
      return;
    }
    event.preventDefault();
    const moved = drag.moved || pointerMovedBeyond({ x: drag.startX, y: drag.startY }, event, 6);
    const hit = moved ? document.elementFromPoint(event.clientX, event.clientY) : null;
    const tile = hit?.closest?.('[data-folder-key]') as HTMLElement | null;
    const targetKey = tile?.dataset.folderKey;
    const cover = tile?.querySelector<HTMLElement>('.albumCover')?.getBoundingClientRect();
    const centerDrop = cover && event.clientX > cover.left + cover.width * 0.22 &&
      event.clientX < cover.right - cover.width * 0.22 &&
      event.clientY > cover.top + cover.height * 0.18 &&
      event.clientY < cover.bottom - cover.height * 0.18;
    const groupTargetKey = centerDrop && targetKey === drag.groupTargetKey ? drag.groupTargetKey : null;

    // Final drop must be exact even if the most recent preview was throttled.
    const edgeDrop = moved && !groupTargetKey && !centerDrop && targetKey &&
      targetKey !== drag.key && folderDragOrderRef.current?.includes(targetKey);
    if (edgeDrop) reorderFolderDragAround(targetKey, event.clientX, event.clientY, true);
    const orderedKeys = edgeDrop ? folderDragOrderRef.current : null;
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

  function cancelFolderPointer(event?: { pointerId: number }) {
    const active = folderDragRef.current ?? folderLongPressStartRef.current;
    if (event && active?.pointerId !== event.pointerId) return;
    if (folderDragRef.current) {
      suppressFolderClickRef.current = folderDragRef.current.key;
      resetFolderDrag();
    } else clearFolderLongPress();
  }

  function leaveFolderPointer() {
    if (!folderDragRef.current) clearFolderLongPress();
  }

  const [
    openFolderWithHistory, backFromFolder, closeHistoryLayer, closeAiExpandedModule, hidePlusMenuWithoutNavigation,
    clearCurrentHistoryFlag, leaveHistoryLayersImmediately, closeFolderActionAfterSuccess,
  ] = createCloudNavigationActions([
    currentFolderKey, navigationHistoryReadyRef, setAiExpandedModule, setCurrentFolderKey, setFolderAction,
    setFolderActionMode, setGallerySearch, setShowGalleryMenu, setShowGallerySearch, setShowPlusMenu,
  ]);
  const [
    openBooks, backBooks, closeBooksToAlbums, navigateBooks, openAudioFolderActions,
    audioFolderDeleted, openAudioFolder, backAudio, toggleAudioMenu, requestAudioCreate,
    backViewer,
  ] = createLibraryNavigationActions([
    audioFolderKey, audioMenuOpen, closeHistoryLayer, deletedAudioFolderFallbacksRef, hidePlusMenuWithoutNavigation,
    setAudioCreateOpen, setAudioFolderActionKey, setAudioFolderKey, setAudioMenuOpen, setBookId,
    setBookRoute, setShowAudioLibrary, setShowBooks, setShowGalleryMenu, setShowGallerySearch,
    setViewerIndex, viewerVideoRefs,
  ]);
  const { renameFolderAction, moveFolderAction, deleteFolderAction } = createFolderActions({
    denyOfflineWrite, folderAction, folderRename, folders, mediaItems, currentFolderKey, privateDataReadVersionRef, setFolders, setMediaItems, setCurrentFolderKey, closeFolderActionAfterSuccess, flashGalleryMessage, loadPrivateData, loadTrashItems,
  });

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

  useDriveForegroundCoordinator([
    aiPanelOpenRef, aiScanning, auth, awaitingOnlineSession, catalogReadOnly,
    driveSyncInFlightRef, driveSyncing, duplicateBusy, fileSessionConfirmed, foregroundSyncBaselineRef,
    foregroundSyncLastAttemptRef, googleAccounts, lastUserInteractionRef, nativeUploadStatus, oauthAccountId,
    oauthAutoSyncStartedRef, oauthMessage, offlineSyncActiveRef, semanticIndexingRef, setDriveSyncText,
    syncGoogleDrives, uploading,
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
      loadPrivateData: automatic ? loadAutomaticPrivateData : loadPrivateData,
      liveCatalogRef, offlineCatalogSaveRef, refreshOfflineOverview, nativeVideoOnly,
      syncVideoCopies: async signal => {
        if(!offlinePrefs?.enabled || !window.HavanaNativeMedia?.isAvailable?.() || signal.aborted) return;
        await (await import('../features/offline/native-video-sync-progress')).syncNativeVideoProgress(signal,setOfflineSyncDetail,setOfflineNote);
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

  useOfflineBackgroundCoordinator([
    aiPanelOpenRef, aiScanning, auth, catalogReadOnly, confirmedOnlineCatalogRef,
    driveSyncInFlightRef, driveSyncing, duplicateBusy, mediaItems, nativeUploadStatus,
    offlineAutoLastRef, offlinePrefs, offlineSyncActiveRef, onlineCatalogVerified, queueOfflinePhotoSync,
    refreshOfflineOverview, semanticIndexingRef, showStorageInfo, uploading,
  ]);
  useCatalogNotifications([
    auth, awaitingOnlineSession, catalogNotificationRef, catalogReadOnly, cloudQuotaUntilRef,
    driveSyncInFlightRef, liveCatalogRef, loadAutomaticPrivateData, loadPrivateData, loadTrashItems,
    mediaTrashPendingRef, offlineSyncActiveRef, showStorageInfo, showTrash, trashBusy,
    trashCatalogRevisionRef,
  ]);

  useOfflineReconnect([
    auth, awaitingOnlineSession, catalogReadOnly, clearStartupIndex, cloudQuotaUntilRef,
    confirmedOnlineCatalogRef, loadPrivateData, setAuth, setCatalogRecovery, setFileSessionConfirmed,
    setOfflineConnectionInfo, setOfflineMode, setOnlineCatalogVerified,
  ]);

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
    if (folderDragRef.current) cancelFolderPointer();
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
                    Boolean(await findPlayableOpfsVideo(item.key,item.key.startsWith('drime:')?videoSourceProof(item):undefined));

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
        onAddSeparator={!normalizedSearch && albumSeparators.canAdd ? () => {
          albumSeparators.add();
          closeHistoryLayer('hnGalleryMenu', () => setShowGalleryMenu(false));
        } : undefined}
        onBooks={openBooks}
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
          separators: normalizedSearch || !shownFolders.length ? [] : albumSeparators.separators,
          onMoveSeparator: albumSeparators.move, onRemoveSeparator: albumSeparators.remove,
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
          if (folderDragRef.current) return;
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
        <Suspense fallback={null}><MoveMediaSheet
          folders={folders}
          selectedCount={selectedMediaKeys.length}
          currentFolderKey={currentFolderKey}
          movingMedia={movingMedia}
          onMove={moveSelectedMedia}
          onClose={() => closeHistoryLayer('hnMoveMedia', () => setShowMoveMedia(false))}
        /></Suspense>
      )}

      {folderAction && (() => {
        const stats = getFolderStats(folderAction.key, folders, mediaItems);
        const blockedTargets = getFolderDescendantKeys(folderAction.key, folders);
        blockedTargets.add(folderAction.key);
        return (
          <Suspense fallback={null}><FolderActionSheet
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
          /></Suspense>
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
            onBack={backBooks}
            onAlbums={closeBooksToAlbums}
            onNavigate={navigateBooks}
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
            onFolderActions={openAudioFolderActions}
            onCloseFolderActions={() => closeHistoryLayer('hnAudioFolderActionKey', () => setAudioFolderActionKey(null))}
            onFolderDeleted={audioFolderDeleted}
            onOpenFolder={openAudioFolder}
            onBack={backAudio}
            onToggleMenu={toggleAudioMenu}
            onCreateRequested={requestAudioCreate}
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
            onBack={backViewer}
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
                <AiFeatureEntry screen="modules"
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
        <Suspense fallback={null}>
        <AiFeatureEntry screen="semantic"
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
        </Suspense>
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
              <Suspense fallback={<div className="galaxyProfileSection" role="status"><button className="galleryBack" onClick={() => closeHistoryLayer('hnDuplicates', () => setShowDuplicates(false))} aria-label="Volver a Perfil">‹</button> Cargando Duplicados…</div>}>
              <DuplicatesScreen
                duplicateBusy={duplicateBusy}
                duplicateGroups={duplicateGroups}
                duplicateScan={duplicateScan}
                duplicateKeepKeys={duplicateKeepKeys}
                duplicateCleaningGroupId={null}
                folders={folders}
                onBack={() => closeHistoryLayer('hnDuplicates', () => setShowDuplicates(false))}
                onRefresh={() => { void loadDuplicateGroups(true); }}
                onChooseKeep={(groupId, itemKey) => setDuplicateKeepKeys((current) => ({
                  ...current,
                  [groupId]: itemKey,
                }))}
                onMoveCopiesToTrash={trashExactDuplicateCopies}
              />
              </Suspense>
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
