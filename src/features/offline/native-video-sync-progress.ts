import type { Dispatch, SetStateAction } from 'react';
import type { OfflineSyncProgress } from './engine';
import * as port from './native-photo-port';

/** Existing compressed-video sync presentation, loaded only for a video sync. */
export async function syncNativeVideoProgress(signal:AbortSignal,setOfflineSyncDetail:Dispatch<SetStateAction<OfflineSyncProgress|null>>,setOfflineNote:(message:string)=>void):Promise<void>{
  const bundledAndroid=document.documentElement.dataset.hnAndroidShell==='1';
  const result=await port.syncNativeCompressedVideos(signal,status=>{
    // Existing progress area, no new panel or photo counters.
    const ready=status.ready??0,total=status.total??0;
    const kind=status.state==='ENQUEUED'||status.state==='BLOCKED'
      ? 'Videos: esperando conexión o reintento'
      : 'Videos: '+ready+' de '+total+' copias preparadas';
    setOfflineSyncDetail(previous=>previous?{...previous,kind,done:0,total:0,errorCount:0}:previous);
  },bundledAndroid);
  if(result==='complete') setOfflineNote('Sincronización de videos comprimidos disponibles terminada.');
  else if(result==='partial') setOfflineNote('Sincronización de videos parcial. Las copias guardadas se conservan.');
  else if(result==='paused') setOfflineNote('Sincronización pausada. Las copias guardadas se conservan.');
  else if(result==='pending') setOfflineNote('No se confirmó el final de la sincronización de videos.');
}
