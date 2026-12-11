import type { DirectJournal } from './authorization.mjs';
import type { DrimeUploadSpec } from '../coordinator';

const prefix='drime-direct-v2:';
const stages=new Set(['creating','parts','completing','bytes_complete','registering','remote_saved','verified','catalogued','conflict','aborted']);
type Row=Partial<DirectJournal>&{spec:DrimeUploadSpec;updatedAt:number;registered?:unknown;item?:unknown;directThumbnail?:{stage?:string;size?:number}};
/** Local ledger evidence only: never infer remote completion or release. */
export function inspectDirectJournal(j:Row){
 const size=j.spec?.size;
 if(j.version!==2||!Number.isSafeInteger(size)||size<=0||!stages.has(j.stage??''))throw Error('invalid_direct_diagnostic');
 const geometry=j.geometry;
 const partBytes=geometry?.partBytes;
 const totalParts=geometry?.count??0;
 let confirmedBytes=0,confirmedParts=0;
 if(geometry){
  if(geometry.size!==size||!Number.isSafeInteger(partBytes)||partBytes!<=0||totalParts!==Math.ceil(size/partBytes!)||!Number.isSafeInteger(totalParts))throw Error('invalid_direct_geometry');
  for(const [key,part] of Object.entries(j.parts??{})){
   const n=Number(key);
   if(!Number.isSafeInteger(n)||String(n)!==key||n<1||n>totalParts)throw Error('invalid_direct_part');
   if(part.phase==='confirmed'){
    const expected=Math.min(partBytes!,size-(n-1)*partBytes!);
    if(part.size!==expected||!/^"[^"\r\n]{1,128}"$/.test(part.etag??''))throw Error('invalid_direct_receipt');
    confirmedBytes+=expected;confirmedParts++;
   }
  }
 }
 const stage=j.stage!;
 const thumb=j.directThumbnail;
 const pendingThumbnail=thumb?.stage==='creating'||thumb?.stage==='saved';
 if(pendingThumbnail&&(!Number.isSafeInteger(thumb?.size)||thumb!.size!<4||thumb!.size!>128*1024))throw Error('invalid_direct_thumbnail_reservation');
 return {stage:stage==='catalogued'&&!j.item?'conflict':stage,size,type:j.spec.mime.split('/')[0],updatedAt:j.updatedAt,
 totalParts,confirmedParts,confirmedBytes,pendingPart:null,receipt:Boolean(j.registered),thumbnailStage:pendingThumbnail?thumb!.stage as 'creating'|'saved':null,thumbnailPendingBytes:pendingThumbnail?thumb!.size!:0,catalogued:stage==='catalogued'&&Boolean(j.item)};
}
export async function inspectDirectDiagnosticPage(storage:Pick<DurableObjectStorage,'list'|'get'>,cursor:string,reservationKey:string,audit:(rows:Map<string,unknown>)=>void){
 if(cursor!=='direct'&&!/^drime-direct-v2:[a-f0-9-]{36}$/i.test(cursor))throw Error('invalid_drime_diagnostic_cursor');
 const [journals,reserved]=await Promise.all([storage.list<Row>({prefix,limit:51,...(cursor==='direct'?{}:{startAfter:cursor})}),storage.get<number>(reservationKey)]);
 audit(journals);
 const page=Array.from(journals.entries()).slice(0,50),rows=page.map(([,j])=>inspectDirectJournal(j));
 return {pageCount:rows.length,reservedBytes:reserved??0,localChecks:rows.filter(r=>r.stage==='parts').map(r=>({valid:r.totalParts>0&&r.confirmedParts===r.totalParts&&r.confirmedBytes===r.size})),cleanupEligible:0,
 nextCursor:journals.size>50?page[page.length-1][0]:null,stages:rows.reduce<Record<string,number>>((counts,row)=>{counts[row.stage]=(counts[row.stage]??0)+1;return counts;},{}),rows};
}
