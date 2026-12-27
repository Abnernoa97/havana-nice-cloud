import { useEffect } from 'react';
import type useDriveSetupState from '../../features/drive/useDriveSetupState';
import type useOfflineRuntimeState from '../../features/offline/useOfflineRuntimeState';
import type { FolderRecord } from '../../services/folder-types';
import type useTrashState from '../../features/trash/useTrashState';
import { type GoogleStatus } from '../../services/auth-types';
import type { GoogleAccount } from '../../services/drive-types';
import type { MediaRecord } from '../../services/media-types';
import type { UseCatalogNotificationStateValues } from './useCatalogState';
import type { UseSessionStateValues } from './useSessionState';

type UseCatalogNotificationsContext =
  Pick<UseSessionStateValues, 'auth' | 'awaitingOnlineSession' | 'cloudQuotaUntilRef'> &
  Pick<UseCatalogNotificationStateValues, 'catalogNotificationRef'> &
  { catalogReadOnly: boolean } &
  { driveSyncInFlightRef: { current: boolean } } &
  Pick<ReturnType<typeof useOfflineRuntimeState <FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>, 'liveCatalogRef' | 'offlineSyncActiveRef'> &
  { loadAutomaticPrivateData: () => Promise<MediaRecord[] | null | undefined> } &
  { loadPrivateData: (recoverNativeView?: boolean) => Promise<MediaRecord[] | null | undefined> } &
  { loadTrashItems: () => Promise<void> } &
  { mediaTrashPendingRef: { current: Set<string> } } &
  Pick<ReturnType<typeof useDriveSetupState>, 'showStorageInfo'> &
  Pick<ReturnType<typeof useTrashState>, 'showTrash' | 'trashBusy'> &
  { trashCatalogRevisionRef: { current: string | null } };

type UseCatalogNotificationsContextArgs = [
  auth: UseCatalogNotificationsContext['auth'],
  awaitingOnlineSession: UseCatalogNotificationsContext['awaitingOnlineSession'],
  catalogNotificationRef: UseCatalogNotificationsContext['catalogNotificationRef'],
  catalogReadOnly: UseCatalogNotificationsContext['catalogReadOnly'],
  cloudQuotaUntilRef: UseCatalogNotificationsContext['cloudQuotaUntilRef'],
  driveSyncInFlightRef: UseCatalogNotificationsContext['driveSyncInFlightRef'],
  liveCatalogRef: UseCatalogNotificationsContext['liveCatalogRef'],
  loadAutomaticPrivateData: UseCatalogNotificationsContext['loadAutomaticPrivateData'],
  loadPrivateData: UseCatalogNotificationsContext['loadPrivateData'],
  loadTrashItems: UseCatalogNotificationsContext['loadTrashItems'],
  mediaTrashPendingRef: UseCatalogNotificationsContext['mediaTrashPendingRef'],
  offlineSyncActiveRef: UseCatalogNotificationsContext['offlineSyncActiveRef'],
  showStorageInfo: UseCatalogNotificationsContext['showStorageInfo'],
  showTrash: UseCatalogNotificationsContext['showTrash'],
  trashBusy: UseCatalogNotificationsContext['trashBusy'],
  trashCatalogRevisionRef: UseCatalogNotificationsContext['trashCatalogRevisionRef'],
];

export function useCatalogNotifications([
    auth, awaitingOnlineSession, catalogNotificationRef, catalogReadOnly, cloudQuotaUntilRef,
    driveSyncInFlightRef, liveCatalogRef, loadAutomaticPrivateData, loadPrivateData, loadTrashItems,
    mediaTrashPendingRef, offlineSyncActiveRef, showStorageInfo, showTrash, trashBusy,
    trashCatalogRevisionRef,
  ]: UseCatalogNotificationsContextArgs) {
// region useCatalogNotifications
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
        if(items===null){owner.pendingFresh ||= fresh;return;}
        if(disposed)return;
        const after=liveCatalogRef.current?.etag;
        // If a remote change arrived while Trash was busy, a later
        // unchanged bootstrap must still reconcile its separate list.
        if(showStorageInfo&&showTrash&&!trashBusy&&trashCatalogRevisionRef.current!== (after??null))void loadTrashItems();
        if(showStorageInfo&&!showTrash&&before!==after)window.dispatchEvent(new Event('hn-drime-quota-refresh'));
      }).catch(()=>{owner.pendingFresh ||= fresh;}).finally(()=>{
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
// endregion useCatalogNotifications
}
