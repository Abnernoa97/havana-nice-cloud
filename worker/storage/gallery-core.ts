import { DriveRunSnapshotCache } from '../drive-run-cache';
import type { MediaRecord } from '../../src/services/media-types';
import { DrimeReadCatalogMemory } from '../../integrations/drime/read-catalog-memory';
import { LegacyMediaAbsenceCache } from '../legacy-media-lookup';
import { CatalogRevisionJournal } from '../catalog-revision-journal';
import { writeTrackedCatalogRevision, writeFolderStructure, writeAtomicMediaRevision } from '../catalog-durable-history';
import type { FolderRecord } from '../contracts/records';
import { SESSION_COOKIE, readCookie, isAuthenticated } from '../auth/session';
import { CATALOG_REVISION_KEY } from './keys';
import { StorageOwner } from './owner';

export class GalleryCore extends StorageOwner {
// region gallery-cache
  protected readonly driveRunCache = new DriveRunSnapshotCache<FolderRecord, MediaRecord>();
  protected readonly legacyMediaAbsence = new LegacyMediaAbsenceCache();
// endregion gallery-cache
// region gallery-journal
  protected readonly catalogRevisionJournal = new CatalogRevisionJournal();
  protected readonly drimeReadCatalog = new DrimeReadCatalogMemory();
// endregion gallery-journal
// region legacy-mutation
  protected async withLegacyMediaMutation<T>(write: () => Promise<T>): Promise<T> {
    const end = this.legacyMediaAbsence.beginUnindexedWrite();
    try { return await write(); } finally { end(); }
  }

// endregion legacy-mutation
// region revision-events
  async getCatalogRevision(): Promise<string> {
    this.auditPoint('shared','catalog-revision','readKeys');
    return await this.ctx.storage.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
  }
  protected notifyCatalogChanged(): void {
    for(const ws of this.ctx.getWebSockets('catalog')){
      try{
        const expires=ws.deserializeAttachment() as number;
        if(!Number.isFinite(expires)||expires<=Date.now()){ws.close(1008,'Session expired');continue;}
        ws.send('catalog-changed');
      }catch{try{ws.close(1011,'Reconnect');}catch{}}
    }
  }
  async fetch(request:Request):Promise<Response>{
    const url=new URL(request.url);
    if(url.pathname!=='/api/catalog/events'||request.method!=='GET'||
      request.headers.get('upgrade')?.toLowerCase()!=='websocket'||
      request.headers.get('origin')!==url.origin||!await isAuthenticated(request,this.env)){
      return new Response(null,{status:403});
    }
    if(this.ctx.getWebSockets('catalog').length>=32)return new Response(null,{status:429});
    const expires=Number(readCookie(request,SESSION_COOKIE)?.split('.')[1])*1000;
    if(!Number.isFinite(expires)||expires<=Date.now())return new Response(null,{status:401});
    const pair=new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1],['catalog']);
    pair[1].serializeAttachment(expires);
    return new Response(null,{status:101,webSocket:pair[0]});
  }
  async webSocketMessage(ws:WebSocket,_message:string|ArrayBuffer):Promise<void>{
    // This channel is server-to-client only.
    ws.close(1008,'Read-only channel');
  }
  async webSocketClose(ws:WebSocket):Promise<void>{
    try{ws.close();}catch{}
  }
  async webSocketError(ws:WebSocket):Promise<void>{
    try{ws.close(1011,'Reconnect');}catch{}
  }
  protected async catalogChanged(): Promise<void> {
    await this.ctx.storage.put(CATALOG_REVISION_KEY, crypto.randomUUID());
    this.auditPoint('shared','catalog-revision','writeKeys');
    this.notifyCatalogChanged();
  }

// endregion revision-events
// region folder-writer
  protected async writeFolderCatalog(writes:Record<string,unknown>|string[]){
    await writeFolderStructure(this.ctx.storage,CATALOG_REVISION_KEY,writes,this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1');
    this.auditPoint('shared','catalog-revision','writeKeys');this.notifyCatalogChanged();
  }
// endregion folder-writer
// region revision-writers
  protected atomicMediaRevision(tx:DurableObjectTransaction,keys:string[]|null){return writeAtomicMediaRevision(tx,CATALOG_REVISION_KEY,this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1',keys);}
  protected historyEnabled(){return this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1';}
  protected durableMediaRevisionWriter(){return this.historyEnabled()?(tx:import('../catalog-durable-history').CatalogHistoryTransaction,from:string,to:string,key:string)=>writeTrackedCatalogRevision(tx,CATALOG_REVISION_KEY,from,to,{media:[key],accounts:[]}):undefined;}
// endregion revision-writers
}
