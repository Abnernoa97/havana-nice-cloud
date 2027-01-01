import {useEffect,useRef} from 'react';
import type {MediaRecord,LocalThumbnailPermission} from '../../services/media-types';
import {acquireAuthorizedWarmNativeThumbnail,canSpeculativelyReadNativeThumbnail,hasWarmNativeThumbnail,nativePhotoReadEpoch} from '../offline/native-photo-reader-state';
import {albumWarmLimit,warmNativeAlbumWindow} from './native-album-warmup';
import type {LocalPhotoAccess} from '../offline/receipt-policy';

type Run={folder:string;origin:string|null;entered:boolean;controller:AbortController;timer:number;x?:number;y?:number};
/** Decode a small authorized warm body, using the same URL owner as the tile.
 * Limit background decode to one image and a short, abortable opportunity. */
async function decodeWarm(item:MediaRecord,access:LocalPhotoAccess,signal:AbortSignal):Promise<void>{
  if(signal.aborted||typeof Image==='undefined')return;
  const lease=acquireAuthorizedWarmNativeThumbnail(item,access);
  if(!lease)return;
  const image=new Image();
  let timer:number|undefined;
  let abort:()=>void=()=>{};
  try{
    image.decoding='async';image.src=lease.url;
    if(typeof image.decode!=='function')return;
    await Promise.race([
      image.decode().catch(()=>{}),
      new Promise<void>(resolve=>{abort=resolve;timer=window.setTimeout(resolve,80);signal.addEventListener('abort',abort,{once:true});if(signal.aborted)resolve();})
    ]);
  }finally{
    window.clearTimeout(timer);signal.removeEventListener('abort',abort);
    if(!image.complete||signal.aborted)image.src='';
    lease.release();
  }
}
/** A pointer intent, not a new navigation owner. No delay to onOpen; only
 * one bounded, speculative read at a time, and cancel other-folder gestures. */
export function useNativeAlbumWarmup({folder,mode,live,mediaByFolder,density,enabled}:{
  folder:string|null;mode:LocalThumbnailPermission;live:Map<string,MediaRecord>|null;
  mediaByFolder:Map<string|null,MediaRecord[]>;density:number;enabled:boolean;
}){
  const active=useRef<Run|null>(null);
  const cancel=()=>{
    const run=active.current;active.current=null;
    if(run){window.clearTimeout(run.timer);run.controller.abort();}
  };
  useEffect(()=>()=>cancel(),[mode,live,enabled]);
  useEffect(()=>{
    const run=active.current;
    if(!run)return;
    if(folder===run.folder)run.entered=true;
    else if(run.entered||folder!==run.origin)cancel();
  },[folder]);
  const start=(target:string,x?:number,y?:number)=>{
    if(!enabled||!['online','offline'].includes(mode??'')||
      window.HavanaNativeUploads?.supportsNativePhotoQueue?.()!==true||
      (window.HavanaNativeUploads as {supportsFastNativePhotoRead?:()=>boolean}|undefined)?.supportsFastNativePhotoRead?.()!==true)return;
    if(active.current?.folder===target)return;
    cancel();
    const records=mediaByFolder.get(target);
    if(!records?.length)return;
    const controller=new AbortController(),ticket=nativePhotoReadEpoch();
    const run:Run={folder:target,origin:folder,entered:false,controller,timer:0,x,y};
    active.current=run;
    run.timer=window.setTimeout(()=>{if(active.current===run)controller.abort();},900);
    void import('../offline/native-photo-port').then(port=>warmNativeAlbumWindow(records,mode,live,
      albumWarmLimit(density,window.innerWidth,window.innerHeight),controller.signal,{
        eligible:(item,access)=>ticket===nativePhotoReadEpoch()&&canSpeculativelyReadNativeThumbnail(item,access),
        warm:hasWarmNativeThumbnail,
        read:async(item,access,options)=>ticket===nativePhotoReadEpoch()&&(await port.readNativePhotoBlob(item,'thumbnail',access,options)).status==='hit',
        decode:decodeWarm,
      })).catch(()=>{}).finally(()=>window.clearTimeout(run.timer));
  };
  return {
    press:(target:string,x:number,y:number)=>start(target,x,y),
    open:(target:string)=>{start(target);const run=active.current;if(run?.folder===target){run.x=undefined;run.y=undefined;}},
    move:(x:number,y:number)=>{const run=active.current;if(run?.x!==undefined&&run.y!==undefined&&Math.hypot(x-run.x,y-run.y)>12)cancel();},
    cancel,
  };
}
