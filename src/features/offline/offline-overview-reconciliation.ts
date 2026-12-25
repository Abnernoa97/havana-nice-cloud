import { recoverMissingOfflinePhotoReceipts, recoverNativeOfflineMetadata, type OfflineCopyInventory } from './engine';

type OverviewRecovery = {
  current:()=>boolean;
  recoveredNativeInventories:{current:WeakSet<OfflineCopyInventory>};
  receiptRecoveryAttempted:{current:boolean};
  reread:()=>Promise<OfflineCopyInventory>;
  note:(message:string)=>void;
};

/** Reconcile existing, verified local bodies after the physical read; never
 * fetch media, and keep the gallery startup free of metadata repair work. */
export async function reconcileOfflineOverview(inventory:OfflineCopyInventory,maxBytes:number,context:OverviewRecovery):Promise<OfflineCopyInventory>{
  if(!context.current())return inventory;
  const recovered=context.recoveredNativeInventories.current;
  if(inventory.native&&!recovered.has(inventory)){
    const restored=await recoverNativeOfflineMetadata(inventory,context.current,maxBytes).catch(()=>null);
    if(!context.current())return inventory;
    if(restored!==null)recovered.add(inventory);
    if(restored&&restored>0)context.note(restored+' copias Android reconocidas al recuperar el índice local.');
  }
  const attempted=context.receiptRecoveryAttempted;
  if(!attempted.current&&inventory.cachedUrls.size>inventory.all.length){
    attempted.current=true;
    const restored=await recoverMissingOfflinePhotoReceipts(context.current);
    if(!context.current()){attempted.current=false;return inventory;}
    if(restored>0){
      inventory=await context.reread();
      if(context.current())context.note(restored+' miniaturas reconocidas desde las copias existentes.');
    }
  }
  return inventory;
}
