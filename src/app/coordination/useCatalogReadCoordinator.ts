import { useCallback } from 'react';
import { recordCloudActivity } from '../../services/cloud-activity';
import { catalogVersionRequestHeaders, hasReadableCatalogShape, hasVerifiedBootstrapCatalog, describeBootstrapFailure, nextCloudQuotaProbeUtc, type BootstrapFailureDetail } from '../../services/catalog-conditional-version';
import { clearThumbnailManifest, publishThumbnailManifest } from '../../features/offline/thumbnails';
import type useOfflineRuntimeState from '../../features/offline/useOfflineRuntimeState';
import type { FolderRecord } from '../../services/folder-types';
import { clearDrimeSessionThumbnails } from '../../services/drime-thumbnail-memory';
import { type GoogleStatus } from '../../services/auth-types';
import type { GoogleAccount } from '../../services/drive-types';
import type { MediaRecord } from '../../services/media-types';
import { retainUnchangedCatalogRecords } from '../../features/gallery/catalog';
import { loadOfflineCatalog, loadOfflineCatalogVersion, saveOfflineCatalog, type OfflineSnapshot } from '../../features/offline/engine';
import type { UseCatalogReadStateValues } from './useCatalogState';
import type { UseCloudLibraryStateValues } from './useCatalogState';
import type { UseSessionStateValues } from './useSessionState';

type UseCatalogReadCoordinatorContext =
  Pick<UseCatalogReadStateValues, 'automaticCatalogReadRef' | 'privateDataReadVersionRef'> &
  Pick<UseSessionStateValues, 'catalogProofRef' | 'cloudQuotaUntilRef' | 'confirmedOnlineCatalogRef' | 'onlineStartupIndexRef' | 'onlineStartupSavedEtagRef' | 'setAuth' | 'setCatalogRecovery' | 'setFileSessionConfirmed' | 'setOfflineConnectionInfo' | 'setOfflineMode' | 'setOnlineCatalogVerified'> &
  { clearStartupIndex: () => void } &
  Pick<ReturnType<typeof useOfflineRuntimeState <FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>, 'liveCatalogRef' | 'offlineCatalogSaveRef'> &
  { mediaTrashPendingRef: { current: Set<string> } } &
  { persistStartupIndex: (data: OfflineSnapshot, etag: string | null, proof?: string) => Promise<void> } &
  Pick<UseCloudLibraryStateValues, 'setFolders' | 'setGoogleAccounts' | 'setGoogleStatus' | 'setMediaItems'>;

type UseCatalogReadCoordinatorContextArgs = [
  automaticCatalogReadRef: UseCatalogReadCoordinatorContext['automaticCatalogReadRef'],
  catalogProofRef: UseCatalogReadCoordinatorContext['catalogProofRef'],
  clearStartupIndex: UseCatalogReadCoordinatorContext['clearStartupIndex'],
  cloudQuotaUntilRef: UseCatalogReadCoordinatorContext['cloudQuotaUntilRef'],
  confirmedOnlineCatalogRef: UseCatalogReadCoordinatorContext['confirmedOnlineCatalogRef'],
  liveCatalogRef: UseCatalogReadCoordinatorContext['liveCatalogRef'],
  mediaTrashPendingRef: UseCatalogReadCoordinatorContext['mediaTrashPendingRef'],
  offlineCatalogSaveRef: UseCatalogReadCoordinatorContext['offlineCatalogSaveRef'],
  onlineStartupIndexRef: UseCatalogReadCoordinatorContext['onlineStartupIndexRef'],
  onlineStartupSavedEtagRef: UseCatalogReadCoordinatorContext['onlineStartupSavedEtagRef'],
  persistStartupIndex: UseCatalogReadCoordinatorContext['persistStartupIndex'],
  privateDataReadVersionRef: UseCatalogReadCoordinatorContext['privateDataReadVersionRef'],
  setAuth: UseCatalogReadCoordinatorContext['setAuth'],
  setCatalogRecovery: UseCatalogReadCoordinatorContext['setCatalogRecovery'],
  setFileSessionConfirmed: UseCatalogReadCoordinatorContext['setFileSessionConfirmed'],
  setFolders: UseCatalogReadCoordinatorContext['setFolders'],
  setGoogleAccounts: UseCatalogReadCoordinatorContext['setGoogleAccounts'],
  setGoogleStatus: UseCatalogReadCoordinatorContext['setGoogleStatus'],
  setMediaItems: UseCatalogReadCoordinatorContext['setMediaItems'],
  setOfflineConnectionInfo: UseCatalogReadCoordinatorContext['setOfflineConnectionInfo'],
  setOfflineMode: UseCatalogReadCoordinatorContext['setOfflineMode'],
  setOnlineCatalogVerified: UseCatalogReadCoordinatorContext['setOnlineCatalogVerified'],
];

export function useCatalogReadCoordinator([
    automaticCatalogReadRef, catalogProofRef, clearStartupIndex, cloudQuotaUntilRef, confirmedOnlineCatalogRef,
    liveCatalogRef, mediaTrashPendingRef, offlineCatalogSaveRef, onlineStartupIndexRef, onlineStartupSavedEtagRef,
    persistStartupIndex, privateDataReadVersionRef, setAuth, setCatalogRecovery, setFileSessionConfirmed,
    setFolders, setGoogleAccounts, setGoogleStatus, setMediaItems, setOfflineConnectionInfo,
    setOfflineMode, setOnlineCatalogVerified,
  ]: UseCatalogReadCoordinatorContextArgs) {
// region useCatalogReadCoordinator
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
    // A newer read or logout may have superseded the local disk wait.
    if (!isLatestRead()) return null;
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
      if (!isLatestRead() || controller.signal.aborted || Date.now() >= deadline) return null;
      window.clearTimeout(timeout);
      // Keep the original fast header deadline. A successful response can
      // finish transferring its body on a congested connection, within the
      // same absolute budget (including the existing single delta fallback).
      timeout = window.setTimeout(() => controller.abort(), Math.min(9000, deadline - Date.now()));
      recordCloudActivity('bootstrapRequests');
      const headers = incremental ? {
        ...catalogVersionRequestHeaders(verifiedLocalCatalog?.etag),
        'X-HN-Catalog-Delta': '1',
        'X-HN-Catalog-Folders': '1',
        'X-HN-Catalog-Large': '1',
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
    const { negotiateCatalogBootstrap } = await import('../../services/catalog-delta-merge');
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
      const admitNativeStartup = onlineStartupIndexRef.current && window.HavanaNativeUploads?.supportsNativeCatalogAuthority?.()===true;
      confirmedOnlineCatalogRef.current=true;
      onlineStartupIndexRef.current=false;
      if(verifiedLocalCatalog.etag && onlineStartupSavedEtagRef.current!==verifiedLocalCatalog.etag){
        offlineCatalogSaveRef.current=offlineCatalogSaveRef.current.catch(()=>undefined)
          .then(()=>persistStartupIndex(verifiedLocalCatalog.data,verifiedLocalCatalog.etag,baseProof??undefined)).catch(()=>undefined);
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
      liveCatalogRef.current = verifiedLocalCatalog;
      if (admitNativeStartup || window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()===true) void import('../../features/offline/native-catalog-admission').then(owner =>
        owner.admitNativeCatalogAfterOnlineStartup({liveCatalogRef,offlineCatalogSaveRef},verifiedLocalCatalog.data.items,
          ()=>isLatestRead()&&liveCatalogRef.current===verifiedLocalCatalog)).catch(()=>{});
      if (recoverNativeView) {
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
        if(window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()===true)
          await (await import('../../features/offline/native-offline-access')).revokeNativeOfflineAccess().catch(()=>undefined);
      }
      return null;
    }
    if (bootstrapResponse && !bootstrapResponse.ok && isLatestRead()) {
      const detail = await bootstrapResponse.clone().json().catch(() => null) as
        BootstrapFailureDetail | null;
      if (!isLatestRead()) return null;
      setOfflineConnectionInfo(describeBootstrapFailure(bootstrapResponse.status, detail));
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
      liveCatalogRef.current = { data, etag: responseEtag };
      catalogProofRef.current = negotiated.snapshotProof && responseEtag
        ? { data, etag: responseEtag, proof: negotiated.snapshotProof } : null;
      setGoogleStatus(data.google);
      setGoogleAccounts(data.accounts);
      setFolders((current) => retainUnchangedCatalogRecords(current, data.folders));
      setMediaItems((current) => retainUnchangedCatalogRecords(current, visibleRecords(data.items)));
      offlineCatalogSaveRef.current = offlineCatalogSaveRef.current
        .catch(() => undefined)
        .then(()=>persistStartupIndex(data,responseEtag,negotiated.snapshotProof??undefined).catch(()=>undefined))
        .then(() => saveOfflineCatalog(
          data, bootstrapResponse.headers.get('etag') ?? undefined,
          () => {
            if(isLatestRead()&&confirmedOnlineCatalogRef.current&&liveCatalogRef.current?.data===data)
              publishThumbnailManifest({ data, etag: responseEtag ?? undefined });
            else clearThumbnailManifest();
          },
        ))
        .then(async()=>{
          if(window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()!==true)return;
          const current=()=>isLatestRead()&&confirmedOnlineCatalogRef.current&&liveCatalogRef.current?.data===data;
          if(!current())return;
          const revision=(data as typeof data & {catalogIntegrity?:{revision?:string}}).catalogIntegrity?.revision??'';
          await (await import('../../features/offline/native-offline-access')).authorizeNativeOfflineAccess(revision,current);
        })
        .catch(error => {
          if (error instanceof Error && error.message === 'native_catalog_unconfirmed')
            setOfflineConnectionInfo('El catálogo sin conexión de Android quedó pendiente. Reintenta Sincronizar.');
        });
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

// endregion useCatalogReadCoordinator
  return [ loadPrivateData, loadAutomaticPrivateData ] as const;
}
