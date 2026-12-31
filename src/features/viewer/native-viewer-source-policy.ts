/** Installed Cloud reads the two exact native receipts before any automatic
 * network request. The PWA keeps the existing online behavior. Undefined
 * means still pending (not a confirmed miss). A local hit is never a reason
 * to fetch automatically. Explicit HD is allowed only with a live session. */
export function nativeViewerSourcePolicy(input:{
  installedNative:boolean;localFirst:boolean;online:boolean;offline:boolean;sessionConfirmed:boolean;
  preview:string|null|undefined;thumbnail:string|null|undefined;
}){
  if(!input.installedNative)return {source:undefined,allowAutomaticRemote:true,allowExplicitOriginal:true};
  const currentRemote=input.online&&(!input.offline||input.sessionConfirmed);
  if(!input.localFirst)return {source:undefined,allowAutomaticRemote:currentRemote,allowExplicitOriginal:currentRemote};
  const source=input.preview||input.thumbnail||undefined;
  const complete=input.preview!==undefined&&input.thumbnail!==undefined;
  return {source,allowAutomaticRemote:currentRemote&&input.sessionConfirmed&&complete&&!source,
    allowExplicitOriginal:currentRemote&&input.sessionConfirmed&&complete};
}
