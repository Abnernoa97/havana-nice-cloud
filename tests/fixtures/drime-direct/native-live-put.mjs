// Explicitly authorized native-style one-shot lab. Never imported by app runtime.
// Test-only bearer URL policy: provider issues 24h URLs, use only fresh ones
// immediately in memory. Abort exact disposable session; no finalize/register.
import { randomUUID } from 'node:crypto';
import { DrimeTransport, PART_BYTES } from '../../../integrations/drime/transport.mjs';
import { metadata, session, r2Scope, requireValue, etag } from '../../../integrations/drime/transport-validation.mjs';
import { geometry, partLength, confirmRemotePart, missingParts } from './contract.mjs';
const folderId=1323417044;
const scope='a3ff64fa6e2bfdb05afd870f73bbf7f47dc8928247cb30e71969edcd2146f150';
const log=(stage,fields={})=>console.log(JSON.stringify({stage,...fields}));
async function main(){
 const token=process.env.DRIME_LAB_API_TOKEN?.trim();
 requireValue(Boolean(token),'lab_token_missing');
 const t=new DrimeTransport(token);
 let s=null,stage='folder',passed=false,aborted=false,revoked=false,grants=[];
 try{
  const {fileEntry:e}=await t.request('/file-entries/'+folderId+'/model?workspaceId=0');
  requireValue(e?.id===folderId&&e.name==='HAVANA CLOUD LAB'&&e.type==='folder'&&e.workspace_id===0&&(e.public===false||e.public===0)&&e.deleted_at===null&&(e.is_deleted===false||e.is_deleted===0||e.is_deleted===undefined),'folder_unverified');
  stage='create';
  const m=metadata({name:'HAVANA-DRIME-DIRECT-LAB-'+randomUUID()+'.mp4',size:PART_BYTES+64,mime:'video/mp4',parentId:folderId});
  const d=await t.request('/s3/multipart/create',{...m,relativePath:m.filename});
  s={...session(d,true),kind:'multipart',partBytes:PART_BYTES,file:m};
  requireValue(d.acl===null||d.acl==='private','acl_unverified');
  stage='sign';
  grants=await t.signParts(s,[1,2]);
  const g=geometry(m.size,PART_BYTES);
  for(const grant of grants){
   requireValue(await r2Scope(grant.url,s.key,grant.partNumber,s.uploadId)===scope,'scope_mismatch');
   const q=new URL(grant.url).searchParams;
   for(const k of ['X-Amz-Date','X-Amz-Expires','X-Amz-SignedHeaders'])requireValue(q.getAll(k).length===1,'signature_field');
   const date=q.get('X-Amz-Date'),expiry=q.get('X-Amz-Expires'),headers=q.get('X-Amz-SignedHeaders');
   requireValue(/^\d{8}T\d{6}Z$/.test(date)&&expiry==='86400'&&(headers==='host'||headers==='content-type;host'),'unsupported_grant');
   const ts=Date.parse(date.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,'$1-$2-$3T$4:$5:$6Z'));
   requireValue(Number.isFinite(ts)&&Date.now()-ts<120000&&ts-Date.now()<60000,'stale_grant');
  }
  stage='put';
  const receipts=[];
  for(const grant of grants){
   const bytes=new Uint8Array(partLength(g,grant.partNumber)).fill(grant.partNumber);
   const start=performance.now();
   const r=await fetch(grant.url,{method:'PUT',body:bytes,headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(60000)});
   const tag=r.headers.get('etag');
   await r.body?.cancel().catch(()=>{});
   log('put',{part:grant.partNumber,bytes:bytes.length,status:r.status,elapsedMs:Math.round(performance.now()-start),etagPresent:etag(tag)});
   requireValue(r.ok&&etag(tag),'put_unverified');
   receipts.push({PartNumber:grant.partNumber,ETag:tag,Size:bytes.length});
  }
  stage='list';
  const raw=await t.request('/s3/multipart/get-uploaded-parts',{key:s.key,uploadId:s.uploadId});
  requireValue(Array.isArray(raw.parts)&&raw.parts.length===2,'part_count');
  const parts=raw.parts.map(p=>({PartNumber:Number(p.PartNumber),ETag:/^[a-f0-9]{32}$/i.test(p.ETag||'')?'"'+p.ETag+'"':p.ETag,...(p.Size===undefined?{}:{Size:Number(p.Size)})}));
  requireValue(new Set(parts.map(p=>p.PartNumber)).size===2,'duplicate_parts');
  const confirmed=receipts.map(p=>confirmRemotePart(g,p,parts.find(x=>x.PartNumber===p.PartNumber)));
  requireValue(missingParts(g,confirmed).length===0,'incomplete');
  log('provider_receipts',{count:confirmed.length,measuredSizes:confirmed.filter(p=>p.sizeMeasured).length});
  passed=true;
 }catch{log('probe_failed',{at:stage});}
 finally{
  if(s){try{await t.abort(s);aborted=true;}catch{log('abort_unconfirmed');}}
  // Replay only a 64-byte synthetic part on the EXACT aborted lab session.
  // No new session or new object is created. A success is a security failure.
  if(aborted&&grants.some(g=>g.partNumber===2)){
   try{
    const grant=grants.find(g=>g.partNumber===2);
    const r=await fetch(grant.url,{method:'PUT',body:new Uint8Array(64).fill(2),headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
    revoked=[403,404,410].includes(r.status);
    log('post_abort_replay',{status:r.status,blocked:revoked});
    await r.body?.cancel().catch(()=>{});
   }catch{log('post_abort_replay_unconfirmed');}
  }
  log('result',{directTransferConfirmed:passed,abortAcknowledged:aborted,replayBlocked:revoked,registered:false});
 }
 if(!passed||!aborted||!revoked)process.exitCode=1;
}
main().catch(()=>{log('probe_not_started_or_unconfirmed');process.exitCode=1;});
