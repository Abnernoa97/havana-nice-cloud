// One-shot authorized lab only: 20 decimal GB of synthetic data, bounded
// memory, no production catalog, no signed URL or token in logs/checkpoint.
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DrimeTransport,normalizeDrimeQuota} from '../../../integrations/drime/transport.mjs';
import {createDirectProvider} from '../../../integrations/drime/direct/provider.mjs';
import {requireValue,etag,integer,confirmedLive,deletionEvidence} from '../../../integrations/drime/transport-validation.mjs';
const MiB=1024*1024,size=20_000_000_000,partBytes=64*MiB,count=Math.ceil(size/partBytes),folder=1323417044;
const scope='a3ff64fa6e2bfdb05afd870f73bbf7f47dc8928247cb30e71969edcd2146f150';
const log=(stage,data={})=>console.log(JSON.stringify({stage,...data}));
const exact=(a,b)=>a.length===b.length&&a.every((v,i)=>v.PartNumber===b[i].PartNumber&&v.ETag===b[i].ETag&&v.Size===b[i].Size);
async function main(){
 const token=process.env.DRIME_LAB_API_TOKEN?.trim();requireValue(Boolean(token),'lab_token_missing');
 const t=new DrimeTransport(token);let p=createDirectProvider(t,{enabled:'1',scope});
 const {fileEntry:e}=await t.request('/file-entries/'+folder+'/model?workspaceId=0');
 requireValue(e?.id===folder&&e.name==='HAVANA CLOUD LAB'&&e.type==='folder'&&e.workspace_id===0&&(e.public===false||e.public===0)&&e.deleted_at===null&&(e.is_deleted===false||e.is_deleted===0||e.is_deleted===undefined),'lab_folder_unverified');
 const q=normalizeDrimeQuota(await t.request('/user/space-usage?workspaceId=0'));
 requireValue(q?.connected===true&&Number.isSafeInteger(q.availableBytes)&&q.availableBytes>=size+2_000_000_000,'lab_quota_unverified_or_insufficient');
 log('preflight',{size,parts:count,quotaSufficient:true,partBytes});
 const name='HAVANA-DRIME-20GB-LAB-'+randomUUID()+'.bin',nonce=randomBytes(32);
 const dir=mkdtempSync(join(tmpdir(),'hnc-direct-lab-')),checkpoint=join(dir,'receipt.json');
 let s=null,entry=null,parts=[],complete=false,verified=false,clean=false,resumed=false,providerVerified=false,stage='create',hash='';
 const source=createHash('sha256'),start=performance.now();
 function body(n){
  const bytes=Buffer.alloc(Math.min(partBytes,size-(n-1)*partBytes),7);
  nonce.copy(bytes,0);bytes.writeUInt32BE(n,32);return bytes;
 }
 try{
  s=await p.start({name,size,mime:'application/octet-stream',parentId:folder},partBytes);
  requireValue(s.file.parentId===folder,'wrong_lab_parent');
  stage='put';
  for(let n=1;n<=count;n+=2){
   const nums=Array.from({length:Math.min(2,count-n+1)},(_,i)=>n+i);
   const bodies=nums.map(body);for(const bytes of bodies)source.update(bytes);
   const grants=await p.sign(s,nums);
   const settled=await Promise.allSettled(grants.map(async g=>{
    const bytes=bodies[nums.indexOf(g.partNumber)];
    const r=await fetch(g.url,{method:'PUT',body:bytes,headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(180000)});
    const tag=r.headers.get('etag');await r.body?.cancel().catch(()=>{});
    requireValue(r.ok&&etag(tag),'put_unverified');
    return {PartNumber:g.partNumber,ETag:tag,Size:bytes.length};
   }));
   requireValue(settled.every(v=>v.status==='fulfilled'),'put_unconfirmed');
   parts.push(...settled.map(v=>v.value));parts.sort((a,b)=>a.PartNumber-b.PartNumber);
   requireValue(exact(await p.list(s),parts),'ledger_unverified');
   if(parts.length===100){
    // Drop all in-memory session/receipt references and restore only the
    // durable identity and measured ledger. No second create or old URL.
    writeFileSync(checkpoint,JSON.stringify({session:s,parts}),{mode:0o600});
    s=null;parts=[];p=createDirectProvider(new DrimeTransport(token),{enabled:'1',scope});
    const saved=JSON.parse(readFileSync(checkpoint,'utf8'));s=saved.session;parts=saved.parts;
    requireValue(s.file.parentId===folder&&exact(await p.list(s),parts),'resume_unverified');
    resumed=true;log('resume',{confirmedParts:parts.length,confirmedBytes:parts.reduce((n,v)=>n+v.Size,0),sameSession:true});
   }
   if(parts.length%20===0||parts.length===count)log('progress',{confirmedParts:parts.length,bytes:parts.reduce((n,v)=>n+v.Size,0),elapsedMs:Math.round(performance.now()-start)});
  }
  hash=source.digest('hex');requireValue(resumed&&parts.length===count,'resume_not_verified');
  log('transfer',{bytes:size,parts:count,elapsedMs:Math.round(performance.now()-start),effectiveMbps:Number((size*8/(performance.now()-start)/1000).toFixed(2))});
  stage='complete';requireValue((await p.complete(s,parts)).bytesComplete===true,'complete_unconfirmed');complete=true;log('complete',{confirmed:true});
  stage='register';entry=await t.register(s,hash);log('registered',{confirmed:true});
  // Establish exact private identity independently of the slow integrity
  // endpoint. Same checks as findRegisteredMultipart, plus lab parent.
  stage='identity';
  const lookup=await t.request('/file-entries/hash/check',{fileHash:hash,workspaceId:0});
  const hit=lookup.entry;
  requireValue(lookup.exists===true&&integer(hit?.id)&&hit.id===Number(entry.remoteId)&&hit.file_hash===hash&&hit.workspace_id===0&&hit.file_size===size&&hit.name===name,'hash_lookup_unverified');
  const model=(await t.request('/file-entries/'+hit.id+'/model?workspaceId=0')).fileEntry;
  requireValue(model&&model.id===hit.id&&model.file_name===s.key.split('/').pop()&&model.workspace_id===0&&model.parent_id===folder&&model.name===name&&model.file_size===size&&model.mime===s.file.mime&&(model.public===false||model.public===0)&&confirmedLive(deletionEvidence(hit),deletionEvidence(model))&&model.hash===entry.remoteHash&&/^[A-Za-z0-9_-]{1,512}$/.test(model.hash),'exact_identity_unverified');
  const proof={remoteHash:model.hash};
  log('identity_verified',{privateEntry:true,exactObject:true});
  stage='provider_integrity';
  const verifyStart=performance.now();
  try{
   const result=await t.request('/file-entries/'+model.id+'/verify-integrity',{sha256:hash},600000);
   providerVerified=result.verified===true&&typeof result.serverHash==='string'&&result.serverHash.toLowerCase()===hash;
   log('provider_integrity',{verified:providerVerified,elapsedMs:Math.round(performance.now()-verifyStart),reason:providerVerified?'matched':'not_confirmed'});
  }catch(error){
   const reason=/^provider_http_[1-5][0-9]{2}$/.test(error?.message||'')?error.message:error?.name==='TimeoutError'||error?.name==='AbortError'?'deadline':'unconfirmed';
   log('provider_integrity',{verified:false,elapsedMs:Math.round(performance.now()-verifyStart),reason});
  }
  // Independent full-content SHA remains mandatory even if the provider
  // endpoint times out. This lab never grants production acceptance.
  // Bounded reads use the existing provider redirect validation and 12s
  // fetch deadline; each response must be exactly the requested range.
  stage='download';const digest=createHash('sha256');let total=0;
  for(let offset=0;offset<size;offset+=partBytes){
   const end=Math.min(size,offset+partBytes)-1;
   const r=await t.download(proof.remoteHash,'bytes='+offset+'-'+end);
   requireValue(r.status===206&&r.headers.get('content-range')==='bytes '+offset+'-'+end+'/'+size&&r.body,'range_unverified');
   let received=0;const reader=r.body.getReader();
   try{for(;;){const {done,value}=await reader.read();if(done)break;received+=value.length;requireValue(received<=end-offset+1,'unexpected_download_size');digest.update(value);}}finally{await reader.cancel().catch(()=>{});}
   requireValue(received===end-offset+1,'range_incomplete');total+=received;
   if(total===size||total%(20*partBytes)===0)log('download_progress',{bytes:total});
  }
  verified=total===size&&digest.digest('hex')===hash;requireValue(verified,'download_digest_mismatch');
  log('verified',{bytes:total,sha256:true,resumed});
 }catch{log('probe_failed',{at:stage});}
 finally{
  if(s&&!complete&&['create','put'].includes(stage)){try{const a=await p.abort(s);log('abort',{confirmed:a?.aborted===true});}catch{log('abort_unconfirmed');}}
  if(s&&complete&&!entry&&stage==='register'){try{entry=await t.findRegisteredMultipart(s,hash);}catch{}}
  if(s&&entry){try{
   const {fileEntry:e}=await t.request('/file-entries/'+entry.remoteId+'/model?workspaceId=0');
   requireValue(e?.id===Number(entry.remoteId)&&e.hash===entry.remoteHash&&e.name===name&&e.file_name===s.key.split('/').pop()&&e.file_size===size&&e.workspace_id===0&&e.parent_id===folder,'cleanup_identity_unverified');
   clean=(await t.deleteVerifiedEntry(entry)).deleted===true;
  }catch{log('cleanup_unconfirmed');}}
  rmSync(dir,{recursive:true,force:true});
  log('result',{complete,verified,providerVerified,clean,resumed,confirmedParts:parts.length,elapsedMs:Math.round(performance.now()-start)});
 }
 requireValue(complete&&verified&&providerVerified&&clean&&resumed,'large_lab_incomplete');
}
main().catch(()=>{log('large_lab_not_approved');process.exitCode=1;});
