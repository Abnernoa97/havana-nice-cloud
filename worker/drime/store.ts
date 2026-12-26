import { eligibleDriveUploadAccounts } from '../upload-request-projections';
import type { MediaRecord } from '../../src/services/media-types';
import { DRIME_CLEANUP_AGE_MS, DRIME_CLEANUP_LIMIT, isStaleIncompleteDrimeUpload } from '../../integrations/drime/cleanup';
import { DRIME_DIRECT_V2_PREFIX, checkLegacyDrimeRecovery, beginDirectV2, validQuota, PreparedDirectWindows, ReadOnlyQuotaFlight } from '../../integrations/drime/upload-admission';
import { directControl, type DirectCommand } from '../../integrations/drime/direct/control';
import { inspectDirectDiagnosticPage } from '../../integrations/drime/direct/diagnostics';
import { DISPLAY_JOURNAL_PREFIX, DRIME_DISPLAY_PILOT, finishDisplay, recoverDisplayReceipt, DisplayRecoveryAdmission, planDisplayDeletion, type DisplayJournal, type DisplayMutationPort, type DisplayRecoveryPort, type DisplayResult } from '../../integrations/drime/display-preview';
import { DRIME_DELETE_PREFIX, DRIME_UPLOAD_PREFIX, DRIME_RESERVATION_KEY, catalogDrimeIdentity, sameIdentity, validDrimeSpec, sameDrimeSpec, newDrimeJournal, claimDrimePart, ackDrimePart, completeDrimeParts, confirmedDrimeParts, safeDrimeRemote, projectDrimeMedia, chooseDrimeForUpload, publicDrimeJournal, inspectDrimeJournal, validDrimeThumbnailBytes, safeDrimeThumbnail, catalogDrimeThumbnail, DRIME_THUMB_MAX, type DrimeDeleteIntent, type DrimeUploadSpec, type DrimeUploadJournal } from '../../integrations/drime/coordinator';
import { writeTrackedCatalogRevision } from '../catalog-durable-history';
import { MEDIA_PREFIX, CATALOG_REVISION_KEY, FOLDER_PREFIX, remoteMediaIndexKey } from '../storage/keys';
import { DrimeReadStore } from './read-store';

export class DrimeStore extends DrimeReadStore {
// region drime-trash
  async getDrimeTrashReadableMedia(key:string):Promise<MediaRecord|null>{
    return this.ctx.storage.transaction(async tx=>{
      const record=await tx.get<MediaRecord>(MEDIA_PREFIX+key);
      if(!record?.trashedAt||record.driveTrashed||!catalogDrimeIdentity(record)||
         await tx.get(DRIME_DELETE_PREFIX+key))return null;
      return record;
    });
  }

  async restoreDrimeMedia(key:string):Promise<MediaRecord|null>{
    const endReadMutation=this.drimeReadCatalog.begin(key);
    try {
    const item=await this.ctx.storage.transaction(async tx=>{
      const record=await tx.get<MediaRecord>(MEDIA_PREFIX+key);
      if(!record||!catalogDrimeIdentity(record)||record.driveTrashed===true||await tx.get(DRIME_DELETE_PREFIX+key))return null;
      const folderExists=!record.folderKey||Boolean(await tx.get(FOLDER_PREFIX+record.folderKey));
      const restored:MediaRecord={...record,folderKey:folderExists?record.folderKey:null,trashedAt:null,driveTrashed:false};
      await tx.put(MEDIA_PREFIX+key,restored);
      await this.atomicMediaRevision(tx,[key]);
      return restored;
    });
    if(item){this.driveRunCache.clear();this.notifyCatalogChanged();}
    return item;
    } finally {endReadMutation();}
  }

  async deleteDrimeMedia(key:string):Promise<{deleted:boolean;error?:string}>{
    const endReadMutation=this.drimeReadCatalog.begin(key);
    try {
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||!service)return {deleted:false,error:'drime_permanent_delete_not_ready'};
    const claim=await this.ctx.storage.transaction(async tx=>{
      const record=await tx.get<MediaRecord>(MEDIA_PREFIX+key);
      const identity=record?catalogDrimeIdentity(record):null;
      if(!record?.trashedAt||!identity||record.driveTrashed===true)return null;
      const old=await tx.get<DrimeDeleteIntent>(DRIME_DELETE_PREFIX+key);
      if(old)return sameIdentity(old.identity,identity)?{intent:old,first:false}:null;
      const direct=await tx.get<{directThumbnail?:{attached?:true}}>(DRIME_DIRECT_V2_PREFIX+key.slice(6));
      if(direct?.directThumbnail&&!direct.directThumbnail.attached)return null;
      const thumbnail=catalogDrimeThumbnail(record);
      if(record.drimeThumbnail&&!thumbnail)return null;
      const displayJournal=await tx.get<DisplayJournal>(DISPLAY_JOURNAL_PREFIX+key);
      const display=planDisplayDeletion(record,displayJournal);
      if((displayJournal||record.drimeDisplayPreview)&&(!display||!service.deleteDisplayEntry))return null;
      const intent:DrimeDeleteIntent={identity,key,startedAt:Date.now(),...(thumbnail?{thumbnail,originalStarted:false}:{}),...(display?{display:display.identity,displayReleaseBytes:display.releaseBytes,displayDone:false,originalStarted:false}:{})};
      await tx.put(DRIME_DELETE_PREFIX+key,intent);
      return {intent,first:true};
    });
    if(!claim)return {deleted:false,error:'drime_delete_identity_unverified'};
    try{
      // Never retry an ambiguous permanent mutation. A subsequent request may
      // only check absence, even after a Durable Object restart.
      let firstOriginal=claim.first;
      let firstThumbnail=claim.first;
      if(claim.intent.display){
        firstOriginal=false;firstThumbnail=false;
        if(!claim.intent.displayDone){
          const preview=claim.intent.display;
          const removed=claim.first&&service.deleteDisplayEntry?await service.deleteDisplayEntry(claim.intent.identity,preview):await service.confirmCatalogAbsence(preview);
          if(!removed.deleted)return {deleted:false,error:'drime_display_delete_unconfirmed'};
          const advanced=await this.ctx.storage.transaction(async tx=>{
            const current=await tx.get<DrimeDeleteIntent>(DRIME_DELETE_PREFIX+key);
            if(!current||current.displayDone||!sameIdentity(current.identity,claim.intent.identity)||!sameIdentity(current.display,preview))return false;
            await tx.put(DRIME_DELETE_PREFIX+key,{...current,displayDone:true,originalStarted:!current.thumbnail});return true;
          });
          if(!advanced)return {deleted:false,error:'drime_delete_catalog_pending'};
          firstOriginal=!claim.intent.thumbnail;
          firstThumbnail=Boolean(claim.intent.thumbnail);
        }
      }
      if(claim.intent.thumbnail&&!claim.intent.originalStarted){
        const thumb=claim.intent.thumbnail;
        const removed=firstThumbnail?await service.deleteCatalogEntry(thumb):await service.confirmCatalogAbsence(thumb);
        if(!removed.deleted)return {deleted:false,error:'drime_thumbnail_delete_unconfirmed'};
        firstOriginal=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeDeleteIntent>(DRIME_DELETE_PREFIX+key);
          if(!current||current.originalStarted||!sameIdentity(current.identity,claim.intent.identity)||!sameIdentity(current.thumbnail,thumb))return false;
          await tx.put(DRIME_DELETE_PREFIX+key,{...current,originalStarted:true});return true;
        });
      }
      const result=firstOriginal?await service.deleteCatalogEntry(claim.intent.identity):await service.confirmCatalogAbsence(claim.intent.identity);
      if(!result.deleted)return {deleted:false,error:'drime_delete_unconfirmed'};
      const done=await this.ctx.storage.transaction(async tx=>{
        const current=await tx.get<MediaRecord>(MEDIA_PREFIX+key);
        const pending=await tx.get<DrimeDeleteIntent>(DRIME_DELETE_PREFIX+key);
        if(!current?.trashedAt||!pending||!sameIdentity(pending.identity,claim.intent.identity)||!sameIdentity(catalogDrimeIdentity(current),pending.identity))return false;
        const index=remoteMediaIndexKey(current.accountId,current.remoteId);
        if(await tx.get<string>(index)!==key)return false;
        if(pending.display){
          if(!pending.displayDone||!pending.originalStarted)return false;
          const journal=await tx.get<DisplayJournal>(DISPLAY_JOURNAL_PREFIX+key);
          const plan=planDisplayDeletion(current,journal);
          if(!plan||!sameIdentity(plan.identity,pending.display)||plan.releaseBytes!==pending.displayReleaseBytes)return false;
          const release=plan.releaseBytes;
          if(release){const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;if(reserved<release)return false;await tx.put(DRIME_RESERVATION_KEY,reserved-release);}
          await tx.delete(DISPLAY_JOURNAL_PREFIX+key);
        }
        await tx.delete([MEDIA_PREFIX+key,index,DRIME_DELETE_PREFIX+key]);
        await this.atomicMediaRevision(tx,null);
        return true;
      });
      if(done){this.driveRunCache.clear();this.notifyCatalogChanged();}
      return done?{deleted:true}:{deleted:false,error:'drime_delete_catalog_pending'};
    }catch{return {deleted:false,error:'drime_delete_unconfirmed'};}
    } finally {endReadMutation();}
  }

// endregion drime-trash
// region drime-mutations
  async finishDrimeDisplayPreview(key:string,sourceSha256:string,buffer:ArrayBuffer):Promise<DisplayResult>{
    const endReadMutation=this.drimeReadCatalog.begin(key);
    try {
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||this.env.DRIME_DISPLAY_PREVIEW_ENABLED!=='1'||!service?.verifyDisplayReceipt||!/^drime:[a-f0-9-]{36}$/i.test(key))return {status:'rejected'};
    const result=await finishDisplay(this.ctx.storage,{
      media:MEDIA_PREFIX+key,journal:DISPLAY_JOURNAL_PREFIX+key,deletion:DRIME_DELETE_PREFIX+key,reservation:DRIME_RESERVATION_KEY,revision:CATALOG_REVISION_KEY,writeRevision:this.durableMediaRevisionWriter()
    },sourceSha256,buffer,service as DisplayMutationPort,DRIME_DISPLAY_PILOT);
    if(result.transition){
      this.driveRunCache.clearForAccount('drime:primary');
      this.catalogRevisionJournal.record(result.transition.from,result.transition.to,{media:[key],accounts:[]});
      this.notifyCatalogChanged();
    }
    return {status:result.status};
    } finally {endReadMutation();}
  }

  private readonly drimeDisplayRecoveryAdmission=new DisplayRecoveryAdmission();
  private readonly drimePreparedWindows=new PreparedDirectWindows();
  private readonly drimeAdmissionQuotaFlight=new ReadOnlyQuotaFlight();
  async recoverDrimeDisplayPreview(id:string,sourceSha256:string):Promise<DisplayResult>{
    const endReadMutation=this.drimeReadCatalog.begin('drime:'+id);
    try {
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||this.env.DRIME_DISPLAY_PREVIEW_ENABLED!=='1'||!service?.findDisplayReceipt||!service.verifyDisplayReceipt||!/^[a-f0-9-]{36}$/i.test(id)||!/^[a-f0-9]{64}$/.test(sourceSha256))return {status:'rejected'};
    return this.drimeDisplayRecoveryAdmission.run(async()=>{
      const key='drime:'+id;
      const upload=await this.ctx.storage.get<DrimeUploadJournal>(DRIME_UPLOAD_PREFIX+id);
      const confirmed=upload?publicDrimeJournal(upload):null;
      if(confirmed?.stage!=='catalogued'||confirmed.item?.key!==key||confirmed.item.sha256Checksum!==sourceSha256)return {status:'rejected'};
      const result=await recoverDisplayReceipt(this.ctx.storage,{
        media:MEDIA_PREFIX+key,journal:DISPLAY_JOURNAL_PREFIX+key,deletion:DRIME_DELETE_PREFIX+key,reservation:DRIME_RESERVATION_KEY,revision:CATALOG_REVISION_KEY,writeRevision:this.durableMediaRevisionWriter()
      },sourceSha256,service as DisplayRecoveryPort);
      if(result.transition){
        this.driveRunCache.clearForAccount('drime:primary');
        this.catalogRevisionJournal.record(result.transition.from,result.transition.to,{media:[key],accounts:[]});
        this.notifyCatalogChanged();
      }
      return {status:result.status};
    });
    } finally {endReadMutation();}
  }

  // Read-only remote reconciliation; never resubmit registration or bytes.
  private async recoverDrimeRegistration(key:string,previous:DrimeUploadJournal):Promise<DrimeUploadJournal>{
    const service=this.env.DRIME_STORAGE;
    if(!service)return previous;
    // Same durable journal and shared budget for both resume and explicit finish.
      if(previous.stage==='registering'&&previous.session&&service.findRegisteredMultipart&&
        Date.now()-previous.updatedAt>=300000&&(previous.registrationRecovery?.attempts??0)<2&&
        Date.now()-(previous.registrationRecovery?.lastAt??0)>=900000){
        const claimed=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(!current||current.stage!=='registering'||!current.session||current.updatedAt!==previous.updatedAt||
            (current.registrationRecovery?.attempts??0)!==(previous.registrationRecovery?.attempts??0)||
            Date.now()-current.updatedAt<300000||Date.now()-(current.registrationRecovery?.lastAt??0)<900000||
            (current.registrationRecovery?.attempts??0)>=2)return null;
          const next={...current,registrationRecovery:{attempts:(current.registrationRecovery?.attempts??0)+1,lastAt:Date.now()}};
          await tx.put(key,next);return next;
        });
        if(claimed){
          try{
            const found=await service.findRegisteredMultipart(claimed.session!,claimed.spec.sha256);
            if(found?.privateEntry===true&&safeDrimeRemote(claimed,found)){
              const recovered=await this.ctx.storage.transaction(async tx=>{
                const current=await tx.get<DrimeUploadJournal>(key);
                if(!current||current.stage!=='registering'||current.updatedAt!==claimed.updatedAt||
                  current.registrationRecovery?.lastAt!==claimed.registrationRecovery?.lastAt||
                  current.session?.key!==claimed.session?.key||!sameDrimeSpec(current.spec,claimed.spec))return null;
                const next:DrimeUploadJournal={...current,stage:'verified',remote:found,updatedAt:Date.now()};
                await tx.put(key,next);return next;
              });
              if(recovered)return recovered;
            }
          }catch{/* Ambiguous remote evidence remains protected. */}
        }
        const latest=await this.ctx.storage.get<DrimeUploadJournal>(key);
        if(latest&&sameDrimeSpec(latest.spec,previous.spec))return latest;
      }
    return previous;
  }

  async beginDrimeUpload(spec:DrimeUploadSpec,preferDrime=false,resumeOnly=false):Promise<{selected:boolean;journal?:ReturnType<typeof publicDrimeJournal>;error?:string}>{
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||!service)return {selected:false};
    if(!validDrimeSpec(spec))return {selected:false,error:'invalid_drime_upload'};
    const key=DRIME_UPLOAD_PREFIX+spec.id;
    const previous=await this.ctx.storage.get<DrimeUploadJournal>(key);
    if(previous){
      if(!sameDrimeSpec(previous.spec,spec))return {selected:true,error:'drime_upload_identity_mismatch'};
      const resumed=await this.recoverDrimeRegistration(key,previous);
      return {selected:true,journal:publicDrimeJournal(resumed)};
    }
    if(resumeOnly)return {selected:true,error:'legacy_session_missing'};
    const quota=await service.getQuota().catch(()=>null);
    if(!validQuota(quota))return {selected:false};
    const accounts=preferDrime?[]:await this.listStoredGoogleAccounts();
    const bestGoogleFree=eligibleDriveUploadAccounts(accounts,spec.size)[0]?.freeBytes??-1;
    const claim=await this.ctx.storage.transaction(async tx=>{
      const existing=await tx.get<DrimeUploadJournal>(key);
      if(existing)return {journal:existing,first:false};
      if(await tx.get(DRIME_DIRECT_V2_PREFIX+spec.id))return {conflict:true} as const;
      if(spec.folderKey&&!await tx.get(FOLDER_PREFIX+spec.folderKey))return null;
      const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
      if(!chooseDrimeForUpload(true,spec.size,quota.availableBytes!,reserved,bestGoogleFree))return null;
      const journal=newDrimeJournal(spec,Date.now());
      await tx.put(key,journal);
      await tx.put(DRIME_RESERVATION_KEY,reserved+spec.size);
      return {journal,first:true};
    });
    if(!claim)return {selected:false};
    if('conflict' in claim)return {selected:true,error:'direct_v2_upload_exists'};
    if(!sameDrimeSpec(claim.journal.spec,spec))return {selected:true,error:'drime_upload_identity_mismatch'};
    if(!claim.first||claim.journal.stage==='small')return {selected:true,journal:publicDrimeJournal(claim.journal)};
    try{
      const session=await service.startMultipart({name:spec.name,size:spec.size,mime:spec.mime});
      if('rejected' in session){
        await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
          if(current?.stage==='creating'&&reserved>=current.spec.size){
            await tx.put(key,{...current,stage:'aborted',updatedAt:Date.now()});
            await tx.put(DRIME_RESERVATION_KEY,reserved-current.spec.size);
          }
        });
        return {selected:true,error:'drime_private_acl_unconfirmed'};
      }
      const updated:DrimeUploadJournal={...claim.journal,session,stage:'parts',updatedAt:Date.now()};
      await this.ctx.storage.put(key,updated);
      return {selected:true,journal:publicDrimeJournal(updated)};
    }catch{return {selected:true,error:'drime_initialization_unconfirmed'};}
  }

  /** Internal-only, bounded read-only diagnostic. Cursor is a journal key,
   * not a public token. Page totals must not be mistaken for global counts. */
  async inspectDrimeUploads(cursor:string|null=null){
    if(cursor==='direct'||cursor?.startsWith(DRIME_DIRECT_V2_PREFIX))return inspectDirectDiagnosticPage(this.ctx.storage,cursor,DRIME_RESERVATION_KEY,rows=>this.auditScan('drime','upload-diagnostics',rows,true));
    if(cursor!==null&&!/^drime-upload:[a-f0-9-]{36}$/i.test(cursor))throw Error('invalid_drime_diagnostic_cursor');
    const [journals,reserved]=await Promise.all([
      this.ctx.storage.list<DrimeUploadJournal>({prefix:DRIME_UPLOAD_PREFIX,limit:51,...(cursor===null?{}:{startAfter:cursor})}),
      this.ctx.storage.get<number>(DRIME_RESERVATION_KEY),
    ]);
    const page=Array.from(journals.entries()).slice(0,50);
    this.auditScan('drime','upload-diagnostics',journals,true);
    const rows=page.map(([,j])=>inspectDrimeJournal(j));
    const localChecks=page.map(([,j])=>j).filter(j=>j.stage==='parts'&&j.session&&!j.pending&&j.nextPart===Math.ceil(j.spec.size/(5*1024*1024))+1).map(j=>{
      const local=confirmedDrimeParts(j);
      return {size:j.spec.size,ledger:Boolean(local),parts:local?.length??0,valid:local!==null};
    });
    const cutoff=Date.now()-DRIME_CLEANUP_AGE_MS;
    const cleanupEligible=page.filter(([,j])=>isStaleIncompleteDrimeUpload(j,cutoff)).length;
    return {pageCount:rows.length,reservedBytes:reserved??0,localChecks,cleanupEligible,
      nextCursor:journals.size>50?page[page.length-1][0]:null,
      stages:rows.reduce<Record<string,number>>((counts,row)=>{counts[row.stage]=(counts[row.stage]??0)+1;return counts;},{}),
      rows};
  }

  async checkDrimeRecovery(spec:DrimeUploadSpec,compareGoogle=false){
    const free=compareGoogle?eligibleDriveUploadAccounts(await this.listStoredGoogleAccounts(),spec.size)[0]?.freeBytes??-1:-1;
    return checkLegacyDrimeRecovery(this.ctx.storage,this.env.DRIME_STORAGE,this.env.DRIME_WRITE_ENABLED,spec,FOLDER_PREFIX,free,this.drimeAdmissionQuotaFlight);
  }
  async reserveDrimeDirectV2(spec:DrimeUploadSpec,owner:string,partBytes:number){
    return beginDirectV2(this.ctx.storage,this.env.DRIME_STORAGE,this.env.DRIME_WRITE_ENABLED==='1'&&this.env.DRIME_DIRECT_V2_ENABLED==='1',spec,owner,partBytes,FOLDER_PREFIX,MEDIA_PREFIX,Date.now(),this.drimePreparedWindows);
  }

  async controlDrimeDirectV2(id:string,owner:string,command:DirectCommand){
    return directControl(this.ctx.storage,this.env.DRIME_STORAGE,this.env.DRIME_WRITE_ENABLED==='1'&&this.env.DRIME_DIRECT_V2_ENABLED==='1',id,owner,command,undefined,{recoveryGate:this.drimeDisplayRecoveryAdmission,displayEnabled:this.env.DRIME_DISPLAY_PREVIEW_ENABLED==='1',folderPrefix:FOLDER_PREFIX,mediaPrefix:MEDIA_PREFIX,revisionKey:CATALOG_REVISION_KEY,writeRevision:this.durableMediaRevisionWriter(),remoteIndex:remoteMediaIndexKey,changed:(from,to,key)=>{this.drimeReadCatalog.begin(key)();this.driveRunCache.clearForAccount('drime:primary');this.catalogRevisionJournal.record(from,to,{media:[key],accounts:[]});this.notifyCatalogChanged();}},this.drimePreparedWindows);
  }
  async getDrimeUpload(id:string){
    if(!/^[a-f0-9-]{36}$/i.test(id))return null;
    const j=await this.ctx.storage.get<DrimeUploadJournal>(DRIME_UPLOAD_PREFIX+id);
    this.auditPoint('drime','upload-journal-by-id','readKeys');
    return j?publicDrimeJournal(j):null;
  }

  async putDrimeUploadPart(id:string,part:number,bytes:ArrayBuffer,sha256:string):Promise<{journal?:ReturnType<typeof publicDrimeJournal>;error?:string}>{
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||!service||!/^[a-f0-9-]{36}$/i.test(id)||bytes.byteLength>5*1024*1024||bytes.byteLength<1)return {error:'drime_upload_unavailable'};
    const computed=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
    if(computed!==sha256)return {error:'drime_part_checksum_mismatch'};
    const key=DRIME_UPLOAD_PREFIX+id, attempt=crypto.randomUUID();
    const claim=await this.ctx.storage.transaction(async tx=>{
      const j=await tx.get<DrimeUploadJournal>(key);
      if(!j)return null;
      if(j.stage==='small'){
        if(part!==1||bytes.byteLength!==j.spec.size||computed!==j.spec.sha256)return {kind:'reject' as const,journal:j};
        const updated:DrimeUploadJournal={...j,stage:'small_pending',updatedAt:Date.now()};
        await tx.put(key,updated);return {kind:'small' as const,journal:updated};
      }
      const result=claimDrimePart(j,part,bytes.byteLength,computed,attempt,Date.now());
      if(result.kind==='send')await tx.put(key,result.journal);
      return result;
    });
    if(!claim)return {error:'drime_upload_not_found'};
    if(claim.kind==='already')return {journal:publicDrimeJournal(claim.journal)};
    if(claim.kind==='busy')return {error:'drime_part_busy'};
    if(claim.kind==='reject')return {error:'drime_upload_state_conflict'};
    try{
      if(claim.kind==='small'){
        const remote=await service.storeSmall({name:claim.journal.spec.name,size:claim.journal.spec.size,mime:claim.journal.spec.mime},bytes);
        if(!safeDrimeRemote(claim.journal,remote))return {error:'drime_remote_identity_unverified'};
        const updated:DrimeUploadJournal={...claim.journal,stage:'remote_saved',remote,updatedAt:Date.now()};
        await this.ctx.storage.put(key,updated);
        return {journal:publicDrimeJournal(updated)};
      }
      const result=await service.sendPart(claim.journal.session!,part,bytes);
      const updated=await this.ctx.storage.transaction(async tx=>{
        const current=await tx.get<DrimeUploadJournal>(key);
        const next=current&&result.PartNumber===part?ackDrimePart(current,attempt,part,result.ETag,Date.now()):null;
        if(next)await tx.put(key,next);
        return next;
      });
      return updated?{journal:publicDrimeJournal(updated)}:{error:'drime_part_confirmation_pending'};
    }catch{return {error:'drime_transfer_unconfirmed'};}
  }

  async finishDrimeUpload(id:string,thumbnailBase64?:string):Promise<{journal?:ReturnType<typeof publicDrimeJournal>;error?:string}>{
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||!service||!/^[a-f0-9-]{36}$/i.test(id))return {error:'drime_upload_unavailable'};
    const key=DRIME_UPLOAD_PREFIX+id;
    let j=await this.ctx.storage.get<DrimeUploadJournal>(key);
    if(!j)return {error:'drime_upload_not_found'};
    if(j.stage==='catalogued')return {journal:publicDrimeJournal(j)};
    try{
      if(j.stage==='registering')j=await this.recoverDrimeRegistration(key,j);
      if(j.stage==='parts'&&j.session){
        const parts=confirmedDrimeParts(j)??await service.getParts(j.session);
        const claimed=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(!current||!completeDrimeParts(current,parts))return null;
          const next:DrimeUploadJournal={...current,stage:'completing',updatedAt:Date.now()};
          await tx.put(key,next);return next;
        });
        if(!claimed)return {error:'drime_upload_incomplete'};
        const result=await service.finishMultipart(claimed.session!,parts);
        if(!result.bytesComplete)return {error:'drime_completion_unconfirmed'};
        j={...claimed,stage:'bytes_complete',updatedAt:Date.now()};
        await this.ctx.storage.put(key,j);
      }
      if(j.stage==='bytes_complete'){
        const claimed=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(current?.stage!=='bytes_complete')return null;
          const next:DrimeUploadJournal={...current,stage:'registering',updatedAt:Date.now()};
          await tx.put(key,next);return next;
        });
        if(!claimed)return {error:'drime_registration_pending'};
        const remote=await service.registerMultipart(claimed.session!,claimed.spec.sha256);
        if(!safeDrimeRemote(claimed,remote))return {error:'drime_remote_identity_unverified'};
        j={...claimed,stage:'remote_saved',remote,updatedAt:Date.now()};
        await this.ctx.storage.put(key,j);
      }
      if(j.stage==='remote_saved'&&j.remote){
        // Read-only verification is safe to repeat. Do not re-upload/register.
        const result=await service.verifyStored(j.remote,j.spec.sha256);
        if(!result.verified)return {error:'drime_integrity_unconfirmed'};
        const verified=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(!current||current.stage!=='remote_saved'||!sameIdentity(current.remote,j!.remote))return current??null;
          const next:DrimeUploadJournal={...current,stage:'verified',remote:{...current.remote!,privateEntry:true},updatedAt:Date.now()};
          await tx.put(key,next);return next;
        });
        if(!verified)return {error:'drime_upload_not_found'};
        j=verified;
      }
      if(j.stage==='catalogued')return {journal:publicDrimeJournal(j)};
      if(j.stage!=='verified')return {error:'drime_upload_reconciliation_required'};
      // Persist derivative intent before mutation; never replay a lost receipt.
      if(!j.thumbnail&&thumbnailBase64!==undefined){
        if(typeof thumbnailBase64!=='string'||thumbnailBase64.length>Math.ceil(DRIME_THUMB_MAX/3)*4||!/^[-+A-Za-z0-9/]*={0,2}$/.test(thumbnailBase64))return {error:'drime_thumbnail_invalid'};
        const bytes=Uint8Array.from(atob(thumbnailBase64),v=>v.charCodeAt(0));
        if(!validDrimeThumbnailBytes(bytes))return {error:'drime_thumbnail_invalid'};
        const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
        const quota=await service.getQuota().catch(()=>null) as {connected?:boolean;availableBytes?:number}|null;
        const claim=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(!current||current.stage!=='verified'||!current.remote)return null;
          if(current.thumbnail)return {journal:current,first:false};
          const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
          // Unknown or insufficient quota must not block the verified master.
          if(!quota?.connected||!Number.isSafeInteger(quota.availableBytes)||quota.availableBytes!-reserved<bytes.length)return {journal:current,first:false};
          const next:DrimeUploadJournal={...current,thumbnail:{stage:'creating',size:bytes.length,sha256},updatedAt:Date.now()};
          await tx.put(key,next);await tx.put(DRIME_RESERVATION_KEY,reserved+bytes.length);
          return {journal:next,first:true};
        });
        if(!claim)return {error:'drime_thumbnail_capacity_pending'};
        j=claim.journal;
        if(claim.first){
          const thumb=await service.storeSmall({name:'HAVANA-DRIME-THUMB-'+j.remote!.remoteId+'.jpg',size:bytes.length,mime:'image/jpeg'},bytes.buffer);
          if(!safeDrimeThumbnail(j,thumb))return {error:'drime_thumbnail_identity_unverified'};
          j={...j,thumbnail:{...j.thumbnail!,stage:'saved',remote:thumb},updatedAt:Date.now()};
          await this.ctx.storage.put(key,j);
        }
      }
      if(j.thumbnail?.stage==='creating')return {error:'drime_thumbnail_reconciliation_required'};
      if(j.thumbnail?.stage==='saved'){
        const thumb=j.thumbnail.remote;
        if(!thumb||!safeDrimeThumbnail(j,thumb)||!service.readStoredThumbnail)return {error:'drime_thumbnail_identity_unverified'};
        const response=await service.readStoredThumbnail(j.remote!,{remoteId:thumb.remoteId,remoteHash:thumb.remoteHash,size:thumb.size,sha256:j.thumbnail.sha256});
        const verified=response.status===200&&Number(response.headers.get('content-length'))===thumb.size;
        if(response.body)await response.body.cancel().catch(()=>{});
        if(!verified)return {error:'drime_thumbnail_integrity_unconfirmed'};
        const next=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(!current||current.stage!=='verified'||current.thumbnail?.stage!=='saved'||!sameIdentity(current.thumbnail.remote,thumb))return current??null;
          const updated:DrimeUploadJournal={...current,thumbnail:{...current.thumbnail,stage:'verified'},updatedAt:Date.now()};
          await tx.put(key,updated);return updated;
        });
        if(!next)return {error:'drime_thumbnail_reconciliation_required'};
        j=next;
      }
      if(j.stage==='catalogued')return {journal:publicDrimeJournal(j)};
      const commit=await this.ctx.storage.transaction(async tx=>{
        const current=await tx.get<DrimeUploadJournal>(key);
        if(current?.stage==='catalogued')return {kind:'existing' as const,journal:current};
        if(current?.stage!=='verified'||(current.thumbnail&&current.thumbnail.stage!=='verified'))return null;
        const folderExists=!current.spec.folderKey||Boolean(await tx.get(FOLDER_PREFIX+current.spec.folderKey));
        const record=projectDrimeMedia(current,folderExists,new Date().toISOString());
        const remoteIndex=remoteMediaIndexKey(record.accountId,record.remoteId);
        const existingKey=await tx.get<string>(remoteIndex);
        const existing=await tx.get<MediaRecord>(MEDIA_PREFIX+record.key);
        if(existingKey||existing)return null; // Never adopt or overwrite an unrelated entry.
        const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
        const thumbnailSize=current.thumbnail?.size??0;
        if(reserved<record.size+thumbnailSize)return null;
        const from=await tx.get<string>(CATALOG_REVISION_KEY)??'legacy';
        const to=crypto.randomUUID();
        const next:DrimeUploadJournal={...current,stage:'catalogued',item:record,updatedAt:Date.now()};
        await tx.put(MEDIA_PREFIX+record.key,record);
        await tx.put(remoteIndex,record.key);
        await tx.put(key,next);
        await tx.put(DRIME_RESERVATION_KEY,reserved-record.size-thumbnailSize);
        if(this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1')await writeTrackedCatalogRevision(tx,CATALOG_REVISION_KEY,from,to,{media:[record.key],accounts:[]});
        else await tx.put(CATALOG_REVISION_KEY,to);
        return {kind:'committed' as const,journal:next,from,to,mediaKey:record.key};
      });
      if(!commit)return {error:'drime_catalog_registration_pending'};
      if(commit.kind==='committed'){
        this.driveRunCache.clearForAccount('drime:primary');
        this.catalogRevisionJournal.record(commit.from,commit.to,{media:[commit.mediaKey],accounts:[]});
        this.notifyCatalogChanged();
      }
      return {journal:publicDrimeJournal(commit.journal)};
    }catch{return {error:'drime_upload_reconciliation_required'};}
  }

  async abortDrimeUpload(id:string,guard?:{updatedAt:number;cutoff:number}):Promise<{aborted:boolean}>{
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||!service||!/^[a-f0-9-]{36}$/i.test(id))return {aborted:false};
    const key=DRIME_UPLOAD_PREFIX+id;
    const claim=await this.ctx.storage.transaction(async tx=>{
      const j=await tx.get<DrimeUploadJournal>(key);
      if(!j)return null;
      if(guard){
        if(j.updatedAt!==guard.updatedAt||!isStaleIncompleteDrimeUpload(j,guard.cutoff))return null;
      }else if(!['small','parts'].includes(j.stage)||j.pending)return null;
      const next:DrimeUploadJournal={...j,stage:'aborting',updatedAt:Date.now()};
      await tx.put(key,next);return next;
    });
    if(!claim)return {aborted:false};
    try{
      if(claim.session&&!(await service.abortMultipart(claim.session)).aborted)return {aborted:false};
      return await this.ctx.storage.transaction(async tx=>{
        const j=await tx.get<DrimeUploadJournal>(key);
        const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
        if(j?.stage!=='aborting'||reserved<j.spec.size)return {aborted:false};
        await tx.put(key,{...j,stage:'aborted',pending:undefined,updatedAt:Date.now()});
        await tx.put(DRIME_RESERVATION_KEY,reserved-j.spec.size);
        return {aborted:true};
      });
    }catch{return {aborted:false};}
  }

  /** Explicit owner action only; no scheduled cleanup or catalog deletion. */
  async cleanupStaleDrimeUploads(){
    const cutoff=Date.now()-DRIME_CLEANUP_AGE_MS;
    const journals=await this.ctx.storage.list<DrimeUploadJournal>({prefix:DRIME_UPLOAD_PREFIX,limit:51});
    this.auditScan('drime','upload-cleanup',journals,true);
    if(journals.size>50)return {cancelled:0,releasedBytes:0,requiresReview:true};
    const candidates=Array.from(journals.values()).filter(j=>isStaleIncompleteDrimeUpload(j,cutoff));
    if(candidates.length>DRIME_CLEANUP_LIMIT)return {cancelled:0,releasedBytes:0,requiresReview:true};
    let cancelled=0,releasedBytes=0;
    for(const j of candidates){
      const result=await this.abortDrimeUpload(j.spec.id,{updatedAt:j.updatedAt,cutoff});
      if(result.aborted){cancelled++;releasedBytes+=j.spec.size;}
    }
    const protectedCount=Array.from(journals.values()).filter(j=>j.stage!=='aborted'&&j.stage!=='catalogued').length-cancelled;
    return {cancelled,releasedBytes,requiresReview:protectedCount>0};
  }

// endregion drime-mutations
}
