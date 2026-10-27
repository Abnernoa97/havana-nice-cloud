// Private HAVANA NICE APP assets have their own namespace, NOT media:/folder:/google:.
// No Google calls, uploads, deletes or permissions are implemented here.
export const HAVANA_APP_MEDIA_PREFIX='havana-app:v1:media:';
export type HavanaAppAsset={
 id:string;kind:'photo'|'video';mimeType:string;sizeBytes:number;
 driveAccountId:string;driveRemoteId:string;
 status:'ready'|'deleting';createdAt:string;
};
export function havanaAppAssetKey(id:string):string{
 if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('invalid_havana_app_asset_id');
 return HAVANA_APP_MEDIA_PREFIX+id;
}
export function summarizeHavanaAppAssets(records:Iterable<unknown>){
 let photoCount=0,videoCount=0,totalBytes=0;
 for(const raw of records){
  if(!raw||typeof raw!=='object')continue;
  const record=raw as Partial<HavanaAppAsset>;
  if(record.status!=='ready'||!Number.isSafeInteger(record.sizeBytes)||
   typeof record.sizeBytes!=='number'||record.sizeBytes<=0)continue;
  if(record.kind==='photo')photoCount++;
  else if(record.kind==='video')videoCount++;
  else continue;
  totalBytes+=record.sizeBytes;
  if(!Number.isSafeInteger(totalBytes))throw new Error('havana_app_usage_overflow');
 }
 return {space:'havana-nice-app' as const,photoCount,videoCount,totalBytes,
  state:'reserved' as const,uploadEnabled:false as const};
}
export function validateHavanaAppAsset(x:unknown):x is HavanaAppAsset{
 if(!x||typeof x!=='object')return false;
 const v=x as Partial<HavanaAppAsset>;
 return typeof v.id==='string'&&/^[a-f0-9-]{36}$/.test(v.id)&&
  (v.kind==='photo'||v.kind==='video')&&
  typeof v.driveAccountId==='string'&&!!v.driveAccountId&&
  typeof v.driveRemoteId==='string'&&!!v.driveRemoteId&&
  typeof v.mimeType==='string'&&
  (v.kind==='photo'?v.mimeType.startsWith('image/'):v.mimeType.startsWith('video/'))&&
  typeof v.sizeBytes==='number'&&Number.isSafeInteger(v.sizeBytes)&&v.sizeBytes>0&&
  (v.status==='ready'||v.status==='deleting')&&typeof v.createdAt==='string'&&!!v.createdAt;
}
