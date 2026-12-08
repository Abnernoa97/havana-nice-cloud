import type { MediaRecord } from '../../src/services/media-types';

export const DRIME_PART_BYTES = 5 * 1024 * 1024;
export const DRIME_DELETE_PREFIX = 'drime-delete:';
export const DRIME_UPLOAD_PREFIX = 'drime-upload:';
export const DRIME_RESERVATION_KEY = 'drime-meta:reserved-bytes';
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const HASH = /^[a-f0-9]{64}$/;
export type DrimeIdentity = {remoteId:string;remoteHash:string;size:number};
export type DrimeRemoteEntry = DrimeIdentity & {name:string;mimeType:string;privateEntry?:boolean};
export type DrimeMultipart = {key:string;uploadId:string;kind:'multipart';partBytes:number;r2Scope?:string;file:{filename:string;size:number;mime:string;extension:string;workspaceId:0;parentId?:number}};
export type DrimePart = {PartNumber:number;ETag:string;Size:number};
export interface DrimeMutationService {
  deleteCatalogEntry(identity:DrimeIdentity):Promise<{deleted:boolean}>;
  confirmCatalogAbsence(identity:DrimeIdentity):Promise<{deleted:boolean}>;
  startMultipart(file:{name:string;size:number;mime:string}):Promise<DrimeMultipart|{rejected:true}>;
  sendPart(session:DrimeMultipart,part:number,bytes:ArrayBuffer):Promise<{PartNumber:number;ETag:string}>;
  getParts(session:DrimeMultipart):Promise<DrimePart[]>;
  finishMultipart(session:DrimeMultipart,parts:DrimePart[]):Promise<{bytesComplete:boolean}>;
  registerMultipart(session:DrimeMultipart,sha256:string):Promise<DrimeRemoteEntry>;
  findRegisteredMultipart?(session:DrimeMultipart,sha256:string):Promise<DrimeRemoteEntry|null>;
  storeSmall(file:{name:string;size:number;mime:string},bytes:ArrayBuffer):Promise<DrimeRemoteEntry>;
  verifyStored(identity:DrimeRemoteEntry,sha256:string):Promise<{verified:boolean}>;
  abortMultipart(session:DrimeMultipart):Promise<{aborted:boolean}>;
}
export type DrimeThumbnail = NonNullable<MediaRecord['drimeThumbnail']>;
export type DrimeThumbnailJournal = {stage:'creating'|'saved'|'verified';size:number;sha256:string;remote?:DrimeRemoteEntry};
export type DrimeDeleteIntent = {identity:DrimeIdentity;key:string;startedAt:number;thumbnail?:DrimeThumbnail;originalStarted?:boolean;display?:NonNullable<MediaRecord['drimeDisplayPreview']>;displayReleaseBytes?:number;displayDone?:boolean};
export type DrimeUploadSpec = {id:string;name:string;size:number;mime:string;sha256:string;folderKey:string|null;eventName:string};
export type DrimeUploadStage = 'creating'|'parts'|'small'|'small_pending'|'completing'|'bytes_complete'|'registering'|'remote_saved'|'verified'|'catalogued'|'aborting'|'aborted';
export interface DrimeUploadJournal {
  spec:DrimeUploadSpec;
  stage:DrimeUploadStage;
  session?:DrimeMultipart;
  nextPart:number;
  pending?:{part:number;sha256:string;attempt:string;until:number};
  lastPart?:{part:number;sha256:string;etag:string};
  acknowledgedParts?:DrimePart[];
  registrationRecovery?:{attempts:number;lastAt:number};
  remote?:DrimeRemoteEntry;
  thumbnail?:DrimeThumbnailJournal;
  updatedAt:number;
  item?:MediaRecord;
}
export function catalogDrimeIdentity(record:MediaRecord):DrimeIdentity|null {
  if(record.storageProvider!=='drime'||record.accountId!=='drime:primary'||!record.key.startsWith('drime:')||
    !/^[1-9][0-9]*$/.test(record.remoteId)||!Number.isSafeInteger(Number(record.remoteId))||
    typeof record.remoteHash!=='string'||!/^[A-Za-z0-9_-]{1,512}$/.test(record.remoteHash)||
    !Number.isSafeInteger(record.size)||record.size<=0)return null;
  return {remoteId:record.remoteId,remoteHash:record.remoteHash,size:record.size};
}
export function sameIdentity(a:DrimeIdentity|null|undefined,b:DrimeIdentity|null|undefined):boolean{
  return Boolean(a&&b&&a.remoteId===b.remoteId&&a.remoteHash===b.remoteHash&&a.size===b.size);
}
export function validDrimeSpec(s:DrimeUploadSpec):boolean{
  return Boolean(s&&UUID.test(s.id)&&typeof s.name==='string'&&s.name.length<=255&&s.name.length>0&&!/[\\/\x00-\x1f]/.test(s.name)&&
    /\.[a-z0-9]{1,16}$/i.test(s.name)&&Number.isSafeInteger(s.size)&&s.size>0&&s.size<=20_000_000_000&&
    typeof s.mime==='string'&&/^(image|video)\/[\w.+-]+$/.test(s.mime)&&HASH.test(s.sha256)&&
    (s.folderKey===null||typeof s.folderKey==='string'&&s.folderKey.length<=256)&&
    typeof s.eventName==='string'&&s.eventName.length>0&&s.eventName.length<=256);
}
export function sameDrimeSpec(a:DrimeUploadSpec,b:DrimeUploadSpec):boolean{
  return a.id===b.id&&a.name===b.name&&a.size===b.size&&a.mime===b.mime&&a.sha256===b.sha256&&a.folderKey===b.folderKey&&a.eventName===b.eventName;
}
export function newDrimeJournal(spec:DrimeUploadSpec,now:number):DrimeUploadJournal{
  if(!validDrimeSpec(spec))throw Error('invalid_drime_upload');
  return {spec,stage:spec.size<DRIME_PART_BYTES?'small':'creating',nextPart:1,acknowledgedParts:[],updatedAt:now};
}
export function expectedDrimePartSize(j:DrimeUploadJournal,part:number):number{
  return Number.isSafeInteger(part)&&part>=1&&part<=Math.ceil(j.spec.size/DRIME_PART_BYTES)?Math.min(DRIME_PART_BYTES,j.spec.size-(part-1)*DRIME_PART_BYTES):0;
}
export function claimDrimePart(j:DrimeUploadJournal,part:number,size:number,sha256:string,attempt:string,now:number):{kind:'send'|'already'|'busy'|'reject';journal:DrimeUploadJournal}{
  if(j.stage!=='parts'||!j.session||!HASH.test(sha256)||size!==expectedDrimePartSize(j,part)||!size||!UUID.test(attempt))return {kind:'reject',journal:j};
  if(part===j.nextPart-1&&j.lastPart?.part===part&&j.lastPart.sha256===sha256)return {kind:'already',journal:j};
  if(part!==j.nextPart)return {kind:'reject',journal:j};
  if(j.pending){
    if(j.pending.part!==part||j.pending.sha256!==sha256)return {kind:'reject',journal:j};
    if(j.pending.until>now)return {kind:'busy',journal:j};
  }
  return {kind:'send',journal:{...j,pending:{part,sha256,attempt,until:now+90_000},updatedAt:now}};
}
export function ackDrimePart(j:DrimeUploadJournal,attempt:string,part:number,etag:string,now:number):DrimeUploadJournal|null{
  if(j.stage!=='parts'||!j.pending||j.pending.attempt!==attempt||j.pending.part!==part||
    typeof etag!=='string'||!/^"[^"\r\n]{1,128}"$/.test(etag))return null;
  // Only a complete ledger beginning with part 1 can be used to finish.
  // Legacy sessions lacking earlier ETags remain on remote-list reconciliation.
  const ledger=j.acknowledgedParts??(part===1?[]:undefined);
  if(ledger&&ledger.length!==part-1)return null;
  return {...j,nextPart:part+1,lastPart:{part,sha256:j.pending.sha256,etag},
    ...(ledger?{acknowledgedParts:[...ledger,{PartNumber:part,ETag:etag,Size:expectedDrimePartSize(j,part)}]}:{}),
    pending:undefined,updatedAt:now};
}
export function completeDrimeParts(j:DrimeUploadJournal,parts:DrimePart[]):boolean{
  const count=Math.ceil(j.spec.size/DRIME_PART_BYTES);
  return j.stage==='parts'&&!j.pending&&j.nextPart===count+1&&Array.isArray(parts)&&parts.length===count&&
    [...parts].sort((a,b)=>a.PartNumber-b.PartNumber).every((p,i)=>p.PartNumber===i+1&&p.Size===expectedDrimePartSize(j,i+1)&&/^"[^"\r\n]{1,128}"$/.test(p.ETag)&&
      (p.PartNumber!==j.lastPart?.part||p.ETag===j.lastPart.etag));
}
/** Exactly the ETags returned by successful R2 PUTs, never guessed or derived. */
export function confirmedDrimeParts(j:DrimeUploadJournal):DrimePart[]|null{
  const parts=j.acknowledgedParts;
  return parts&&completeDrimeParts(j,parts)?parts:null;
}
export function safeDrimeRemote(j:DrimeUploadJournal,e:DrimeRemoteEntry):boolean{
  return Boolean(e&&e.name===j.spec.name&&e.mimeType===j.spec.mime&&e.size===j.spec.size&&
    /^[1-9][0-9]*$/.test(e.remoteId)&&Number.isSafeInteger(Number(e.remoteId))&&/^[A-Za-z0-9_-]{1,512}$/.test(e.remoteHash));
}
export function projectDrimeMedia(j:DrimeUploadJournal,folderExists:boolean,now:string):MediaRecord{
  if(j.stage!=='verified'||!j.remote||j.remote.privateEntry!==true||!safeDrimeRemote(j,j.remote))throw Error('drime_not_verified');
  const folderMissing=Boolean(j.spec.folderKey&&!folderExists);
  return {key:'drime:'+j.spec.id,storageProvider:'drime',accountId:'drime:primary',accountEmail:'Drime Cloud',
    remoteId:j.remote.remoteId,remoteHash:j.remote.remoteHash,name:j.spec.name,size:j.spec.size,mimeType:j.spec.mime,
    folderKey:folderMissing?null:j.spec.folderKey,eventName:j.spec.eventName,uploadedAt:now,source:'app',sha256Checksum:j.spec.sha256,
    ...(j.thumbnail?.stage==='verified'?{drimeThumbnail:verifiedDrimeThumbnail(j)}:{}),
    ...(folderMissing?{trashedAt:now,driveTrashed:false}:{})};
}
/** No reservation, mutation or provider selection if the capability has not
 * been explicitly enabled. Existing Google ranking stays untouched. */
export function chooseDrimeForUpload(enabled:boolean,size:number,available:number,reserved:number,bestGoogleFree:number):boolean{
  return enabled&&Number.isSafeInteger(size)&&size>0&&Number.isSafeInteger(available)&&available>=0&&
    Number.isSafeInteger(reserved)&&reserved>=0&&available-reserved>=size&&available-reserved>bestGoogleFree;
}
export function publicDrimeJournal(j:DrimeUploadJournal){
  return {id:j.spec.id,stage:j.stage,nextPart:j.nextPart,chunkSize:DRIME_PART_BYTES,
    ...(j.stage==='catalogued'&&j.item?{item:j.item}:{})};
}

export const DRIME_THUMB_MAX=128*1024;
export function validDrimeThumbnailBytes(bytes:Uint8Array):boolean{
 return bytes.length>=4&&bytes.length<=DRIME_THUMB_MAX&&bytes[0]===255&&bytes[1]===216&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
}
export function safeDrimeThumbnail(j:DrimeUploadJournal,e:DrimeRemoteEntry):boolean{
 return Boolean(j.remote&&j.thumbnail&&e&&e.remoteId!==j.remote.remoteId&&e.remoteHash!==j.remote.remoteHash&&
 /^[1-9][0-9]*$/.test(e.remoteId)&&Number.isSafeInteger(Number(e.remoteId))&&/^[A-Za-z0-9_-]{1,512}$/.test(e.remoteHash)&&
 e.name==='HAVANA-DRIME-THUMB-'+j.remote.remoteId+'.jpg'&&e.mimeType==='image/jpeg'&&e.size===j.thumbnail.size&&
 Number.isSafeInteger(e.size)&&e.size>=4&&e.size<=DRIME_THUMB_MAX&&HASH.test(j.thumbnail.sha256));
}
export function verifiedDrimeThumbnail(j:DrimeUploadJournal):DrimeThumbnail{
 const e=j.thumbnail?.remote;
 if(j.thumbnail?.stage!=='verified'||!e||!safeDrimeThumbnail(j,e))throw Error('drime_thumbnail_not_verified');
 return {remoteId:e.remoteId,remoteHash:e.remoteHash,size:e.size,sha256:j.thumbnail.sha256};
}
export function catalogDrimeThumbnail(record:MediaRecord):DrimeThumbnail|null{
 const original=catalogDrimeIdentity(record),t=record.drimeThumbnail;
 return original&&t&&t.remoteId!==original.remoteId&&t.remoteHash!==original.remoteHash&&
 /^[1-9][0-9]*$/.test(t.remoteId)&&Number.isSafeInteger(Number(t.remoteId))&&/^[A-Za-z0-9_-]{1,512}$/.test(t.remoteHash)&&
 Number.isSafeInteger(t.size)&&t.size>=4&&t.size<=DRIME_THUMB_MAX&&HASH.test(t.sha256)?t:null;
}

/** Internal read-only diagnostic. Never expose file names, IDs, keys, hashes,
 * signed URLs or bytes. A receipt is not the same as a verified catalog entry. */
export function inspectDrimeJournal(j:DrimeUploadJournal){
  const totalParts=Math.ceil(j.spec.size/DRIME_PART_BYTES);
  const allBytes=['bytes_complete','registering','remote_saved','verified','catalogued'].includes(j.stage);
  const confirmedParts=allBytes?totalParts:Math.max(0,Math.min(totalParts,j.nextPart-1));
  return {stage:j.stage,size:j.spec.size,type:j.spec.mime.split('/')[0],updatedAt:j.updatedAt,
    totalParts,confirmedParts,confirmedBytes:Math.min(j.spec.size,confirmedParts*DRIME_PART_BYTES),
    pendingPart:j.pending?.part??null,receipt:Boolean(j.remote),thumbnailStage:j.thumbnail?.stage??null,
    catalogued:j.stage==='catalogued'&&Boolean(j.item)};
}
