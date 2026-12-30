import { nativeSyncRunMessage } from './native-photo-port';
type Final = 'paused'|'partial'|'complete'|'superseded';

export async function startNativePhotoSyncRun(revision:string):Promise<{id:string;resumed:boolean}>{
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(revision))throw Error('native_sync_revision_unconfirmed');
  const etag='"hn-catalog-'+revision+'"';
  const reply=await nativeSyncRunMessage({op:'sync-run-start',etag});
  if(reply.etag!==etag||reply.state!=='running'||typeof reply.resumed!=='boolean'||
    !/^[a-f0-9-]{36}$/.test(reply.runId??'')||!/^[a-f0-9]{64}$/.test(reply.sha??''))
    throw Error('native_sync_run_invalid');
  return {id:reply.runId!,resumed:reply.resumed};
}
export async function finishNativePhotoSyncRun(id:string,state:Final):Promise<void>{
  const reply=await nativeSyncRunMessage({op:'sync-run-finish',runId:id,state});
  if(reply.runId!==id||!(reply.state===state||reply.state==='superseded'))
    throw Error('native_sync_run_unconfirmed');
  if(state==='complete'&&reply.state!=='complete')throw Error('native_sync_catalog_superseded');
}
