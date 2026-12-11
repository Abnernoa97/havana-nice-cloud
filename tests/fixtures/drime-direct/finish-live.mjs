// One-shot authorized synthetic-only completion lab. Never touches production
// catalog or unrelated entries. Do not log tokens, URLs or remote identifiers.
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {DrimeTransport} from '../../../integrations/drime/transport.mjs';
import {createDirectProvider} from '../../../integrations/drime/direct/provider.mjs';
import {requireValue,etag} from '../../../integrations/drime/transport-validation.mjs';
const folder=1323417044,scope='a3ff64fa6e2bfdb05afd870f73bbf7f47dc8928247cb30e71969edcd2146f150',partBytes=16*1024*1024,size=partBytes+64;
const log=(stage,data={})=>console.log(JSON.stringify({stage,...data}));
async function main(){
 const token=process.env.DRIME_LAB_API_TOKEN?.trim();requireValue(Boolean(token),'lab_token_missing');
 const t=new DrimeTransport(token),p=createDirectProvider(t,{enabled:'1',scope});
 const name='HAVANA-DRIME-FINISH-LAB-'+randomUUID()+'.bin';
 const first=new Uint8Array(partBytes).fill(1),last=randomBytes(64);
 const hash=createHash('sha256').update(first).update(last).digest('hex');
 let s=null,entry=null,proof=null,complete=false,verified=false,clean=false,blocked=false,stage='folder';
 try{
  const {fileEntry:e}=await t.request('/file-entries/'+folder+'/model?workspaceId=0');
  requireValue(e?.id===folder&&e.name==='HAVANA CLOUD LAB'&&e.type==='folder'&&e.workspace_id===0&&(e.public===false||e.public===0)&&e.deleted_at===null&&(e.is_deleted===false||e.is_deleted===0||e.is_deleted===undefined),'lab_folder_unverified');
  stage='create';s=await p.start({name,size,mime:'application/octet-stream',parentId:folder},partBytes);
  requireValue(s.file.parentId===folder,'wrong_lab_parent');
  stage='put';const grants=await p.sign(s,[1,2]),parts=[];
  for(const g of grants){
   const body=g.partNumber===1?first:last;
   const r=await fetch(g.url,{method:'PUT',body,headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(90000)});
   const tag=r.headers.get('etag');await r.body?.cancel().catch(()=>{});
   requireValue(r.ok&&etag(tag),'put_unverified');parts.push({PartNumber:g.partNumber,ETag:tag,Size:body.length});
  }
  parts.sort((a,b)=>a.PartNumber-b.PartNumber);
  stage='complete';const result=await p.complete(s,parts);requireValue(result.bytesComplete===true,'complete_unconfirmed');complete=true;log('completed',{bytes:size,parts:2});
  stage='post_complete';
  // List after completion is diagnostic only, not proof of completion.
  try{const remaining=await p.list(s);log('list_after_complete',{returned:true,count:remaining.length});}catch{log('list_after_complete',{returned:false});}
  const old=grants.find(g=>g.partNumber===2);
  const replay=await fetch(old.url,{method:'PUT',body:last,headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
  blocked=[403,404,410].includes(replay.status);await replay.body?.cancel().catch(()=>{});log('post_complete_replay',{status:replay.status,blocked});requireValue(blocked,'completed_replay_not_blocked');
  stage='register';entry=await t.register(s,hash);log('registered',{received:true});
  stage='proof';
  // Recovery lookup receives only the session and source hash, not the
  // registration response. Compare against the witnessed result afterwards.
  proof=await t.findRegisteredMultipart(s,hash);
  requireValue(proof?.privateEntry===true&&proof.remoteId===entry.remoteId&&proof.remoteHash===entry.remoteHash&&proof.size===size,'exact_proof_unverified');
  stage='download';
  const r=await t.download(proof.remoteHash);requireValue(r.ok&&r.body,'download_unverified');
  const digest=createHash('sha256');let total=0;const reader=r.body.getReader();
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;requireValue(total<=size,'unexpected_download_size');digest.update(value);}}finally{await reader.cancel().catch(()=>{});}
  verified=total===size&&digest.digest('hex')===hash;requireValue(verified,'download_digest_mismatch');
  log('verified',{privateEntry:true,exactObject:true,sha256:true,downloadSha256:true});
 }catch{log('probe_failed',{at:stage});}
 finally{
  // Do not abort if completion was attempted but outcome is unknown.
  if(s&&!complete&&['create','put'].includes(stage)){try{const a=await p.abort(s);log('abort',{confirmed:a?.aborted===true});}catch{log('abort_unconfirmed');}}
  if(s&&complete&&!entry&&stage==='register'){try{entry=await t.findRegisteredMultipart(s,hash);}catch{}}
  // Only delete our exact synthetic entry in the authorized lab folder.
  if(s&&entry){try{
   const {fileEntry:e}=await t.request('/file-entries/'+entry.remoteId+'/model?workspaceId=0');
   requireValue(e?.id===Number(entry.remoteId)&&e.hash===entry.remoteHash&&e.name===name&&e.file_name===s.key.split('/').pop()&&e.file_size===size&&e.workspace_id===0&&e.parent_id===folder,'cleanup_identity_unverified');
   clean=(await t.deleteVerifiedEntry(entry)).deleted===true;
  }catch{log('cleanup_unconfirmed');}}
  log('result',{complete,verified,blocked,clean,registered:Boolean(entry),recoveredRegistration:Boolean(proof)});
 }
 if(!complete||!verified||!blocked||!clean)process.exitCode=1;
}
main().catch(()=>{log('probe_not_started');process.exitCode=1;});
