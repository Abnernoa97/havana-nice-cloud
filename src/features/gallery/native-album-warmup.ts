import type {LocalPhotoAccess,NativePhotoReadOptions} from '../offline/receipt-policy';
import type {MediaRecord,LocalThumbnailPermission} from '../../services/media-types';

/** Only the initial viewport of one explicitly targeted album. No disk owner,
 * network source, timer loop, preview or original. */
export const NATIVE_ALBUM_WARM_LIMIT=24;
export function albumWarmLimit(density:number,width:number,height:number):number{
  const columns=density===0?1:density===1?3:density===2?(width>600?6:4):(width>600?8:5);
  const stride=density===0?80:Math.max(40,width/columns);
  return Math.min(NATIVE_ALBUM_WARM_LIMIT,Math.max(1,columns*(Math.ceil(height/stride)+1)));
}
export function albumWarmAccess(item:MediaRecord,mode:LocalThumbnailPermission,live:Map<string,MediaRecord>|null):LocalPhotoAccess|null{
  if(item.trashedAt||item.driveTrashed||!/^(image|video)\//.test(item.mimeType))return null;
  if(mode==='offline')return {mode:'offline',offlineOptIn:true};
  const exact=live?.get(item.key);
  if(mode!=='online'||!exact||exact.trashedAt||exact.driveTrashed||exact.accountId!==item.accountId||
      exact.mimeType!==item.mimeType||exact.uploadedAt!==item.uploadedAt||exact.driveModifiedAt!==item.driveModifiedAt)return null;
  return {mode:'authenticated',sessionConfirmed:true,catalogItem:exact};
}
type Ports={
  eligible:(item:MediaRecord,access:LocalPhotoAccess)=>boolean;
  warm:(item:MediaRecord)=>boolean;
  read:(item:MediaRecord,access:LocalPhotoAccess,options:NativePhotoReadOptions)=>Promise<boolean>;
  decode:(item:MediaRecord,access:LocalPhotoAccess,signal:AbortSignal)=>Promise<void>;
};
export async function warmNativeAlbumWindow(records:readonly MediaRecord[],mode:LocalThumbnailPermission,
    live:Map<string,MediaRecord>|null,limit:number,signal:AbortSignal,ports:Ports):Promise<void>{
  // Slice before selection: never scan the rest of a large album to find work.
  for(const item of records.slice(0,Math.max(0,Math.min(NATIVE_ALBUM_WARM_LIMIT,limit)))){
    if(signal.aborted)return;
    const access=albumWarmAccess(item,mode,live);
    if(!access||!ports.eligible(item,access)||ports.warm(item))continue;
    try{
      if(await ports.read(item,access,{signal,priority:()=>0,speculative:true})&&!signal.aborted)
        await ports.decode(item,access,signal);
    }catch{/* a hint never changes the real album read result */}
  }
}
