// Authorized synthetic-only throughput comparison, same size and runner.
// No production catalog or data. Never log tokens, signed URLs or IDs.
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {DrimeTransport} from '../../../integrations/drime/transport.mjs';
import {createDirectProvider} from '../../../integrations/drime/direct/provider.mjs';
import {requireValue,etag} from '../../../integrations/drime/transport-validation.mjs';
const MiB=1024*1024,size=128*MiB,folder=1323417044,scope='a3ff64fa6e2bfdb05afd870f73bbf7f47dc8928247cb30e71969edcd2146f150';
const log=(stage,data={})=>console.log(JSON.stringify({stage,...data}));
async function run(t,p,partBytes,parallel){
 const label=partBytes/MiB+'MiB-x'+parallel;
 const name='HAVANA-DRIME-SPEED-LAB-'+randomUUID()+'.bin';
 const bytes=Buffer.alloc(size,7);randomBytes(64).copy(bytes,0);
 const hash=createHash('sha256').update(bytes).digest('hex');
 const count=Math.ceil(size/partBytes),parts=[],t0=performance.now();
 let s=null,entry=null,complete=false,verified=false,clean=false,stage='create',putMs=0,transferMs=0;
 try{
  s=await p.start({name,size,mime:'application/octet-stream',parentId:folder},partBytes);
  requireValue(s.file.parentId===folder,'wrong_lab_parent');
  stage='put';const start=performance.now();
  for(let n=1;n<=count;n+=parallel){
   const nums=Array.from({length:Math.min(parallel,count-n+1)},(_,i)=>n+i);
   const grants=await p.sign(s,nums);
   const startPut=performance.now();
   const settled=await Promise.allSettled(grants.map(async g=>{
    const body=bytes.subarray((g.partNumber-1)*partBytes,Math.min(g.partNumber*partBytes,size));
    const r=await fetch(g.url,{method:'PUT',body,headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(180000)});
    const tag=r.headers.get('etag');await r.body?.cancel().catch(()=>{});
    requireValue(r.ok&&etag(tag),'put_unverified');
    return {PartNumber:g.partNumber,ETag:tag,Size:body.length};
   }));
   putMs+=performance.now()-startPut;
   requireValue(settled.every(r=>r.status==='fulfilled'),'put_unconfirmed');
   parts.push(...settled.map(r=>r.value));parts.sort((a,b)=>a.PartNumber-b.PartNumber);
   const actual=await p.list(s);
   requireValue(actual.length===parts.length&&actual.every((v,i)=>v.PartNumber===parts[i].PartNumber&&v.ETag===parts[i].ETag&&v.Size===parts[i].Size),'ledger_unverified');
  }
  transferMs=performance.now()-start;
  log('transfer',{label,bytes:size,parts:count,parallel,putMs:Math.round(putMs),transferMs:Math.round(transferMs),putMbps:Number((size*8/putMs/1000).toFixed(2)),effectiveMbps:Number((size*8/transferMs/1000).toFixed(2))});
  stage='complete';requireValue((await p.complete(s,parts)).bytesComplete===true,'complete_unconfirmed');complete=true;
  stage='register';entry=await t.register(s,hash);
  stage='proof';const proof=await t.findRegisteredMultipart(s,hash);
  requireValue(proof?.privateEntry===true&&proof.remoteId===entry.remoteId&&proof.remoteHash===entry.remoteHash&&proof.size===size,'exact_proof_unverified');
  stage='download';const r=await t.download(proof.remoteHash);requireValue(r.ok&&r.body,'download_unverified');
  const digest=createHash('sha256');let total=0;const reader=r.body.getReader();
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;requireValue(total<=size,'unexpected_download_size');digest.update(value);}}finally{await reader.cancel().catch(()=>{});}
  verified=total===size&&digest.digest('hex')===hash;requireValue(verified,'download_digest_mismatch');
  log('verified',{label,bytes:total,sha256:true,elapsedMs:Math.round(performance.now()-t0)});
 }catch{log('probe_failed',{label,at:stage});}
 finally{
  if(s&&!complete&&['create','put'].includes(stage)){try{const a=await p.abort(s);log('abort',{label,confirmed:a?.aborted===true});}catch{log('abort_unconfirmed',{label});}}
  if(s&&complete&&!entry&&stage==='register'){try{entry=await t.findRegisteredMultipart(s,hash);}catch{}}
  if(s&&entry){try{
   const {fileEntry:e}=await t.request('/file-entries/'+entry.remoteId+'/model?workspaceId=0');
   requireValue(e?.id===Number(entry.remoteId)&&e.hash===entry.remoteHash&&e.name===name&&e.file_name===s.key.split('/').pop()&&e.file_size===size&&e.workspace_id===0&&e.parent_id===folder,'cleanup_identity_unverified');
   clean=(await t.deleteVerifiedEntry(entry)).deleted===true;
  }catch{log('cleanup_unconfirmed',{label});}}
  log('result',{label,complete,verified,clean});
 }
 requireValue(complete&&verified&&clean,'benchmark_incomplete');
 return {label,transferMs,putMs};
}
async function main(){
 const token=process.env.DRIME_LAB_API_TOKEN?.trim();requireValue(Boolean(token),'lab_token_missing');
 const t=new DrimeTransport(token),p=createDirectProvider(t,{enabled:'1',scope});
 const {fileEntry:e}=await t.request('/file-entries/'+folder+'/model?workspaceId=0');
 requireValue(e?.id===folder&&e.name==='HAVANA CLOUD LAB'&&e.type==='folder'&&e.workspace_id===0&&(e.public===false||e.public===0)&&e.deleted_at===null&&(e.is_deleted===false||e.is_deleted===0||e.is_deleted===undefined),'lab_folder_unverified');
 const baseline=await run(t,p,5*MiB,1);
 const optimized=await run(t,p,64*MiB,2);
 log('comparison',{size,baselineMs:Math.round(baseline.transferMs),optimizedMs:Math.round(optimized.transferMs),ratio:Number((baseline.transferMs/optimized.transferMs).toFixed(3)),environment:'same CI runner; not Android handset or legacy Worker baseline'});
}
main().catch(()=>{log('benchmark_not_approved');process.exitCode=1;});
