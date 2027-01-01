import { nativePhotoActualErrors } from './native-photo-causes';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { MediaRecord } from '../../services/media-types';
import type { OfflineProgress, OfflineSyncProgress, OfflineSnapshot } from './engine';
import { canAutoSyncOnWifi, offlineSettings, readOfflineCopyInventory,
  offlineProgressFromInventory, pruneOfflineFiles, runOfflinePhotoSync, type OfflinePhotoSource } from './engine';
import { canSkipPreparedAutoPhotoSync } from './guard';
import { recordDiagnosticAction } from '../../services/cloud-diagnostics';
import { mediaSourceUrl } from '../../services/original-media-url';
import { drimeCachedSnapshotHint } from '../../../integrations/drime/edge-thumbnail';

/** One Offline photo preparation coordinator. The existing offline engine
 * remains the only writer/pruner; no second cache, database or Drive sync.
 * Caller passes its existing verified-catalog reader and cancellation refs.
 */
export interface OfflinePhotoSyncContext {
  semanticIndexingRef: RefObject<boolean>;
  aiPanelOpenRef: RefObject<boolean>;
  driveSyncInFlightRef: RefObject<boolean>;
  offlineSyncActiveRef: RefObject<boolean>;
  offlineAbortRef: RefObject<AbortController | null>;
  privateDataReadVersionRef: RefObject<number>;
  driveSyncing: boolean;
  aiScanning: boolean;
  duplicateBusy: boolean;
  authenticated: boolean;
  uploading: boolean;
  nativeUploadActive?: boolean;
  offlineMode: boolean;
  mediaItems: MediaRecord[];
  offlineStats: OfflineProgress | null;
  setOfflineNote: Dispatch<SetStateAction<string>>;
  setOfflineSyncDetail: Dispatch<SetStateAction<OfflineSyncProgress | null>>;
  loadPrivateData: () => Promise<MediaRecord[] | null | undefined>;
  refreshOfflineOverview: (items: MediaRecord[], forcePhysicalRead?: boolean) => Promise<void>;
  liveCatalogRef: RefObject<{data:OfflineSnapshot<unknown,MediaRecord>;etag:string|null}|null>;
  offlineCatalogSaveRef: RefObject<Promise<void>>;
  syncVideoCopies?: (signal:AbortSignal, photoNote?:string) => Promise<void>;
  nativeVideoOnly?: boolean;
  reloadNativeCatalog?: (signal:AbortSignal)=>Promise<MediaRecord[]|null>;
}

// Only the network source changes; the stable offline URL remains /preview
// or /thumbnail. The resolver uses the authenticated current catalog.
export function resolveOfflinePhotoSource(media:MediaRecord,kind:'thumbnail'|'preview',canonical:string):OfflinePhotoSource {
  if(media.storageProvider!=='drime')return {url:canonical};
  const hint=drimeCachedSnapshotHint(media);
  const direct=mediaSourceUrl(media,kind);
  const small:OfflinePhotoSource=hint&&direct.includes('?drimeId=')&&media.drimeThumbnail
    ? {url:direct,hint,expected:{size:media.drimeThumbnail.size,sha256:media.drimeThumbnail.sha256}}
    : {url:direct.includes('?drimeId=')?direct:canonical};
  if(kind==='preview'&&media.drimeDisplayPreview){
    const hdHint=drimeCachedSnapshotHint(media,true),hd=mediaSourceUrl(media,'display');
    if(hdHint&&hd.includes('?drimeId='))return {url:hd,hint:hdHint,preferDisplay:true,
      expected:{size:media.drimeDisplayPreview.size,sha256:media.drimeDisplayPreview.sha256},fallback:small};
  }
  return small;
}

export async function runPhotoSync(
  automatic: boolean,
  context: OfflinePhotoSyncContext,
): Promise<void> {
  const {
    semanticIndexingRef,
    aiPanelOpenRef,
    driveSyncInFlightRef,
    driveSyncing,
    aiScanning,
    duplicateBusy,
    authenticated,
    offlineSyncActiveRef,
    uploading,
    nativeUploadActive,
    offlineMode,
    offlineAbortRef,
    mediaItems,
    setOfflineNote,
    setOfflineSyncDetail,
    offlineStats,
    loadPrivateData,
    privateDataReadVersionRef,
    refreshOfflineOverview,
  } = context;
    if (offlineSyncActiveRef.current) return;
    if (!authenticated || uploading || nativeUploadActive) {
      if (!automatic) setOfflineNote(!authenticated
        ? 'Comprueba tu sesión de HAVANA CLOUD antes de sincronizar. Tus copias se conservan.'
        : 'Espera a que termine la subida o recuperación activa. Tus copias se conservan.');
      return;
    }
    if (automatic && (
      semanticIndexingRef.current || aiPanelOpenRef.current ||
      driveSyncInFlightRef.current || driveSyncing || aiScanning || duplicateBusy
    )) return;
    // Automatic downloads still require confirmed Wi-Fi. Manual downloads may
    // recover from stale Android connectivity indicators after checking the server.
    if (automatic && (offlineMode || (!canAutoSyncOnWifi() && !context.nativeVideoOnly))) return;
    recordDiagnosticAction('offlineSyncStart');
    offlineSyncActiveRef.current = true;
    const controller = new AbortController();
    offlineAbortRef.current = controller;
    let catalogForSync = mediaItems;
    let failureNote: string | null = null;
    let phase = 'acceso a HAVANA CLOUD';
    let nativeRun:{id:string;resumed:boolean}|null=null;
    let nativeRunResult:'paused'|'partial'|'complete'|'superseded'='partial';
    setOfflineNote('');
    setOfflineSyncDetail({done:0,total:0,kind:'Verificando acceso a HAVANA CLOUD',errorCount:0,
      photoCount:offlineStats?.photoCount ?? mediaItems.filter(x=>x.mimeType.startsWith('image/')).length,
      thumbnailsReady:offlineStats?.thumbnailsReady ?? 0,
      previewsReady:offlineStats?.previewsReady ?? 0,
      storedBytes:offlineStats?.storedBytes ?? 0});
    try {
      // The installed app sends one local control request. Android owns
      // authentication, conditional catalog refresh, proof and downloads.
      // No browser bootstrap, legacy writer, or browser storage fallback.
      const deviceLocal=document.documentElement.dataset.hnAndroidShell==='1'&&
        window.HavanaNativeUploads?.supportsNativePhotoQueue?.()===true;
      if(deviceLocal){
        phase='preparación Android';
        const settings=await offlineSettings();
        if(!settings.enabled)throw Error('Activa primero la biblioteca sin conexión');
        if(controller.signal.aborted)return;
        if(context.nativeVideoOnly){
          await context.syncVideoCopies?.(controller.signal);
          if(!controller.signal.aborted)catalogForSync=await context.reloadNativeCatalog?.(controller.signal)??catalogForSync;
          return;
        }
        await (await import('./native-photo-port')).alignNativePhotoQuota(settings.maxBytes);
        if(controller.signal.aborted)return;
        phase='cola nativa Android';
        const result=await (await import('./native-photo-queue-port')).runNativePhotoQueue(
          '',automatic,controller.signal,()=>!controller.signal.aborted,p=>{
            setOfflineSyncDetail(previous=>previous?{...previous,kind:p.quality?.active?'Mejorando calidad Android':'Preparando copias Android',
              done:p.quality?.active?p.quality.attempted:p.attempted,total:p.quality?.active?p.quality.total:p.total,
              errorCount:nativePhotoActualErrors(p.causes,p.missing+p.unverified),nativePhotoCauses:p.causes,...(p.overview?{...p.overview,nativeOverviewConfirmed:true}:{} )}:previous);
          },undefined,undefined,true);
        if(controller.signal.aborted)return;
        const exhausted=result.state==='partial'&&result.attempted===result.total&&
          (result.reason==='pending'||result.reason==='empty_catalog'&&result.total===0);
        const photoNote=result.state==='complete'?'Biblioteca local verificada.':
          exhausted&&result.reason==='empty_catalog'?'No hay fotografías en el catálogo.':
          exhausted?'Fotos: quedan copias pendientes de verificación. Las preparadas se conservan.':
          result.reason==='capacity'?'Se alcanzó el límite offline configurado.':
          result.reason==='source_hold'?'Algunas fuentes no respondieron o no se pudieron verificar. Reanuda para continuar con los demás archivos. Las copias se conservan.':
          result.reason==='limited'?'El proveedor limitó temporalmente la descarga. Reintenta más tarde; tus copias se conservan.':
          result.reason==='unauthorized'?'No se pudo verificar el acceso al proveedor. Las copias se conservan.':
          'Sincronización Android parcial o pausada ('+(result.reason??'sin motivo confirmado')+'). Las copias preparadas se conservan.';
        setOfflineNote(photoNote);
        catalogForSync=await context.reloadNativeCatalog?.(controller.signal)??catalogForSync;
        if(!controller.signal.aborted&&(result.state==='complete'||exhausted)){
          phase='videos Android';
          if(catalogForSync.some(item=>item.mimeType.startsWith('video/')))
            await context.syncVideoCopies?.(controller.signal,photoNote);
          if(!controller.signal.aborted)catalogForSync=await context.reloadNativeCatalog?.(controller.signal)??catalogForSync;
        }
        return;
      }
      // Never synchronize or prune using a stale offline catalog. The API
      // response proves access to this private gallery on this device.
      const liveItems = await loadPrivateData();
      if (controller.signal.aborted) return;
      if (!liveItems) {
        throw Error('No se pudo comprobar la conexión con HAVANA CLOUD. Tus fotos guardadas siguen disponibles.');
      }
      catalogForSync = liveItems;
      // Later catalog reads or edits invalidate this precise authorization.
      // A long-running download must not prune against a superseded snapshot.
      const syncCatalogVersion = privateDataReadVersionRef.current;
      const isCurrentSyncCatalog = () =>
        !controller.signal.aborted && privateDataReadVersionRef.current === syncCatalogVersion;
      // No native inventory request when this verified catalog has no video.
      const syncVideoCopies = context.nativeVideoOnly || liveItems.some(item=>item.mimeType.startsWith('video/'))
        ? context.syncVideoCopies : undefined;
      // An automatic Drive scan may begin during the awaited authenticated
      // catalog read. Never start bulk local preparation against that moving
      // catalog. The next idle foreground attempt will try again.
      if (automatic && driveSyncInFlightRef.current) return;
      // Native Wi-Fi detection may be available when WebView reports unknown.
      // In that case only videos run; leave the established photo gate intact.
      if(context.nativeVideoOnly) {
        if(!controller.signal.aborted && privateDataReadVersionRef.current===syncCatalogVersion)
          await syncVideoCopies?.(controller.signal);
        return;
      }
      // Confirm local catalog identity before counting or preparing Android copies.
      phase = 'catálogo Android';
      if('HavanaNativePhotos' in window&&!await (await import('./native-catalog-admission')).confirmNativeCatalog(context,liveItems,isCurrentSyncCatalog)) {
        if (!controller.signal.aborted) throw Error('El catálogo cambió antes de sincronizar. Tus fotos preparadas se conservan.');
        return;
      }
      if(!isCurrentSyncCatalog()) {
        if (!controller.signal.aborted) throw Error('El catálogo cambió antes de sincronizar. Tus fotos preparadas se conservan.');
        return;
      }
      if(window.HavanaNativeUploads?.supportsNativePhotoQueue?.()===true){
        phase='cola Android';
        const snapshot=context.liveCatalogRef.current?.data as (OfflineSnapshot & {catalogIntegrity?:{revision?:string}})|undefined;
        if(!snapshot||snapshot.items!==liveItems||!isCurrentSyncCatalog())throw Error('native_queue_revision_unconfirmed');
        const settings=await offlineSettings();
        if(!settings.enabled)throw Error('Activa primero la biblioteca sin conexión');
        await (await import('./native-photo-port')).alignNativePhotoQuota(settings.maxBytes);
        if(!isCurrentSyncCatalog())return;
        // An HTTP 304 can publish its native grant asynchronously; releasing
        // copies explicitly revoked that grant. Require a fresh local ACK
        // before handing ownership to Android, even after a catalog hit.
        const revision=snapshot.catalogIntegrity?.revision??'';
        phase='autorización local Android';
        if(window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()!==true||
          !await (await import('./native-offline-access')).authorizeNativeOfflineAccess(revision,isCurrentSyncCatalog)) {
          if(!isCurrentSyncCatalog())return;
          throw Error('No se confirmó el acceso local Android. Las copias se conservan.');
        }
        if(!isCurrentSyncCatalog())return;
        phase='cola Android';
        const result=await (await import('./native-photo-queue-port')).runNativePhotoQueue(
          revision,automatic,controller.signal,isCurrentSyncCatalog,p=>{
            setOfflineSyncDetail(previous=>previous?{...previous,kind:p.quality?.active?'Mejorando calidad Android':'Preparando copias Android',
              done:p.quality?.active?p.quality.attempted:p.attempted,total:p.quality?.active?p.quality.total:p.total,
              errorCount:nativePhotoActualErrors(p.causes,p.missing+p.unverified),nativePhotoCauses:p.causes,
              ...(p.overview&&isCurrentSyncCatalog()?{...p.overview,nativeOverviewConfirmed:true}:{} )}:previous);
          });
        // An exhausted photo plan may have legacy derivatives without proof.
        // Its independent video queue must not be starved by those photos.
        // Never proceed after cancellation, capacity, authorization or source hold.
        const exhausted=result.state==='partial'&&result.attempted===result.total&&
          (result.reason==='pending'||result.reason==='empty_catalog'&&result.total===0);
        const photoNote=result.state==='complete'?'Biblioteca local verificada.':
          exhausted&&result.reason==='empty_catalog'?'No hay fotografías en el catálogo.':
          exhausted?'Fotos: quedan copias pendientes de verificación. Las preparadas se conservan.':
          result.reason==='capacity'?'Se alcanzó el límite offline configurado.':
          result.reason==='source_hold'?'Algunas fuentes no respondieron o no se pudieron verificar. Reanuda para continuar con los demás archivos. Las copias se conservan.':
          result.reason==='limited'?'El proveedor limitó temporalmente la descarga. Reintenta más tarde; tus copias se conservan.':
          result.reason==='unauthorized'?'No se pudo verificar el acceso al proveedor. Las copias se conservan.':
          'Sincronización Android parcial o pausada ('+(result.reason??'sin motivo confirmado')+'). Las copias preparadas se conservan.';
        setOfflineNote(photoNote);
        if(isCurrentSyncCatalog()&&syncVideoCopies&&(result.state==='complete'||exhausted)){
          phase='videos Android';
          await syncVideoCopies(controller.signal,photoNote);
        }
        return; // No fallback to the legacy writer or WebView pruning.
      }
      phase = 'inventario y preparación local';
      let verifiedPreflight: {
        settings: Awaited<ReturnType<typeof offlineSettings>>;
        inventory: Awaited<ReturnType<typeof readOfflineCopyInventory>>;
      } | undefined;
      if (automatic) {
        // One canonical physical receipt/cache scan for BOTH the auto-skip
        // decision and the actual writer. The identity/version/byte validator
        // remains offlineProgressFromInventory, never a stored display count.
        // On read failure, the writer attempts one independent real scan.
        try {
          const [settings, inventory] = await Promise.all([
            offlineSettings(), readOfflineCopyInventory(),
          ]);
          verifiedPreflight = {settings, inventory};
          if (canSkipPreparedAutoPhotoSync(offlineProgressFromInventory(liveItems, settings, inventory))) {
            recordDiagnosticAction('offlineAutoSyncSkippedReady');
            if(!controller.signal.aborted && privateDataReadVersionRef.current===syncCatalogVersion)
              await syncVideoCopies?.(controller.signal);
            return;
          }
        } catch { verifiedPreflight = undefined; }
        if (controller.signal.aborted) return;
      }
      if (!isCurrentSyncCatalog()) {
        setOfflineNote('El catálogo cambió antes de sincronizar. Tus fotos preparadas se conservan.');
        return;
      }
      if(window.HavanaNativeUploads?.supportsNativePhotoSyncJournal?.()===true){
        phase='registro de sincronización Android';
        if(!(verifiedPreflight?.settings??await offlineSettings()).enabled)throw Error('Activa primero la biblioteca sin conexión');
        const snapshot=context.liveCatalogRef.current?.data as (OfflineSnapshot & {catalogIntegrity?:{revision?:string}})|undefined;
        if(!snapshot||snapshot.items!==liveItems||!isCurrentSyncCatalog())throw Error('native_sync_revision_unconfirmed');
        nativeRun=await (await import('./native-photo-sync-journal')).startNativePhotoSyncRun(snapshot.catalogIntegrity?.revision??'');
        if(!isCurrentSyncCatalog()){nativeRunResult=controller.signal.aborted?'paused':'superseded';return;}
        if(nativeRun.resumed)setOfflineNote('Reanudando con las copias Android verificadas.');
        phase='inventario y preparación local';
      }
      const result = await runOfflinePhotoSync(liveItems, setOfflineSyncDetail, controller.signal, verifiedPreflight,
        (item,kind,canonical) => resolveOfflinePhotoSource(item as MediaRecord,kind,canonical));
      // Only a fully downloaded and still-current catalog may complete the
      // existing cleanup. Its successful end writes the sync timestamp once.
      const finalized = result.completed && result.errors === 0 && isCurrentSyncCatalog()
        ? await pruneOfflineFiles(liveItems, isCurrentSyncCatalog)
        : false;
      nativeRunResult=controller.signal.aborted?'paused':!isCurrentSyncCatalog()?'superseded':finalized?'complete':'partial';
      if(nativeRun){
        await (await import('./native-photo-sync-journal')).finishNativePhotoSyncRun(nativeRun.id,nativeRunResult);
        nativeRun=null;
      }
      if (controller.signal.aborted) {
        setOfflineNote('Sincronización pausada. Se conservan las fotos preparadas.');
      } else if (result.completed && result.errors === 0 && !finalized) {
        setOfflineNote('El catálogo cambió durante la sincronización. Tus fotos preparadas se conservan; vuelve a sincronizar.');
      } else {
        setOfflineNote(result.outOfSpace
          ? 'Se alcanzó el límite offline configurado o el espacio disponible del teléfono. Amplía el límite o libera copias.'
          : finalized
            ? 'Biblioteca local actualizada.'
            : 'Sincronización parcial. Puedes continuar más tarde.');
      }
      if (isCurrentSyncCatalog()) await syncVideoCopies?.(controller.signal);
    } catch (error) {
      failureNote = `No se pudo sincronizar · ${phase}: ${error instanceof Error ? error.message : 'error no confirmado'}`;
      setOfflineNote(failureNote);
    } finally {
      if(nativeRun){
        const state=controller.signal.aborted?'paused':nativeRunResult;
        await (await import('./native-photo-sync-journal')).finishNativePhotoSyncRun(nativeRun.id,state).catch(()=>undefined);
      }
      // Retain ownership until the final physical inventory is published.
      // A second sync must not start and have its progress cleared by this one.
      try {
        await refreshOfflineOverview(catalogForSync, true);
      } finally {
        offlineAbortRef.current = null;
        offlineSyncActiveRef.current = false;
        setOfflineSyncDetail(null);
        // The overview has its own inventory status. It must not replace the
        // actual sync failure or make a deliberately paused run look lost.
        if (controller.signal.aborted) setOfflineNote('Sincronización pausada. Se conservan las fotos preparadas.');
        else if (failureNote) setOfflineNote(failureNote);
      }
    }
  }
