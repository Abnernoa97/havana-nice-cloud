// Plan 92 A2. Synthetic-only, isolated private lab. Runtime source untouched.
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const folder=1323417044,scope='a3ff64fa6e2bfdb05afd870f73bbf7f47dc8928247cb30e71969edcd2146f150',MiB=1024*1024,partBytes=5*MiB;
const log=(stage,data={})=>console.log(JSON.stringify({stage,...data}));
const requireValue=(ok,code)=>{if(!ok)throw Error(code)};
const safe=e=>/^(provider_http_[1-5][0-9]{2}|[a-z][a-z0-9_]{2,100})$/.test(e?.message??'')?e.message:'network_or_runtime';
async function main(){
 requireValue(process.env.DRIME_SMALL_LAB_CONFIRM==='isolated-small-only','lab_not_authorized');
 const token=process.env.DRIME_LAB_API_TOKEN?.trim();requireValue(token,'lab_token_missing');
 const temp=await mkdtemp(join(tmpdir(),'hn-drime-small-'));
 try{
  await cp('integrations/drime',temp,{recursive:true});
  const path=join(temp,'direct/authorization.mjs');
  const original=await readFile(path,'utf8'),needle='size>=5*MiB&&size<=20_000_000_000';
  requireValue(original.split(needle).length===2,'geometry_source_changed');
  await writeFile(path,original.replace(needle,'size>=1&&size<=20_000_000_000'));
  const {DrimeTransport}=await import(pathToFileURL(join(temp,'transport.mjs')).href);
  const {createDirectProvider}=await import(pathToFileURL(join(temp,'direct/provider.mjs')).href);
  const {etag}=await import(pathToFileURL(join(temp,'transport-validation.mjs')).href);
  const t=new DrimeTransport(token),p=createDirectProvider(t,{enabled:'1',scope});
  const {fileEntry:f}=await t.request('/file-entries/'+folder+'/model?workspaceId=0');
  requireValue(f?.id===folder&&f.name==='HAVANA CLOUD LAB'&&f.type==='folder'&&f.workspace_id===0&&(f.public===false||f.public===0)&&f.deleted_at===null&&(f.is_deleted===false||f.is_deleted===0||f.is_deleted===undefined),'lab_folder_unverified');
  // Exact-size synthetic binary fixtures prove transport, not photo decoding.
  for(const size of [100*1024,MiB,Math.floor(4.7*MiB)]){
   const name='HAVANA-DRIME-SMALL-LAB-'+randomUUID()+'.bin',bytes=randomBytes(size),hash=createHash('sha256').update(bytes).digest('hex');
   let s=null,entry=null,proof=null,complete=false,verified=false,clean=false,stage='create';
   const started=Date.now();
   try{
    s=await p.start({name,size,mime:'application/octet-stream',parentId:folder},partBytes);
    requireValue(s.file.parentId===folder,'wrong_lab_parent');
    stage='put';const [g]=await p.sign(s,[1]);
    requireValue(g.partNumber===1&&g.expectedBytes===size,'wrong_grant_size');
    const r=await fetch(g.url,{method:'PUT',body:bytes,headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(90000)});
    const tag=r.headers.get('etag');await r.body?.cancel().catch(()=>{});
    requireValue(r.ok&&etag(tag),'put_unverified');
    stage='list';const parts=await p.list(s);
    requireValue(parts.length===1&&parts[0].PartNumber===1&&parts[0].Size===size&&parts[0].ETag===tag,'measured_part_mismatch');
    stage='complete';requireValue((await p.complete(s,parts)).bytesComplete===true,'completion_unconfirmed');complete=true;
    stage='register';entry=await t.register(s,hash);
    stage='proof';proof=await t.findRegisteredMultipart(s,hash);
    requireValue(proof?.privateEntry===true&&proof.remoteId===entry.remoteId&&proof.remoteHash===entry.remoteHash&&proof.size===size,'exact_proof_unverified');
    stage='download';const response=await t.download(proof.remoteHash);requireValue(response.ok&&response.body,'download_unverified');
    const digest=createHash('sha256');let total=0;const reader=response.body.getReader();
    try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;requireValue(total<=size,'unexpected_download_size');digest.update(value);}}finally{await reader.cancel().catch(()=>{});}
    verified=total===size&&digest.digest('hex')===hash;requireValue(verified,'download_digest_mismatch');
   }catch(e){log('small_failed',{bytes:size,at:stage,reason:safe(e)});}
   finally{
    if(s&&!complete&&['put','list'].includes(stage)){try{log('fixture_abort',{bytes:size,confirmed:(await p.abort(s)).aborted===true});}catch{log('fixture_abort_unconfirmed',{bytes:size});}}
    if(s&&complete&&!entry&&stage==='register'){try{entry=await t.findRegisteredMultipart(s,hash);}catch{}}
    if(s&&entry){try{
     const {fileEntry:e}=await t.request('/file-entries/'+entry.remoteId+'/model?workspaceId=0');
     requireValue(e?.id===Number(entry.remoteId)&&e.hash===entry.remoteHash&&e.name===name&&e.file_name===s.key.split('/').pop()&&e.file_size===size&&e.workspace_id===0&&e.parent_id===folder,'cleanup_identity_unverified');
     clean=(await t.deleteVerifiedEntry(entry)).deleted===true;
    }catch{log('fixture_cleanup_unconfirmed',{bytes:size});}}
    log('small_result',{bytes:size,onePart:true,complete,registered:Boolean(entry),privateExactProof:Boolean(proof),downloadSha256:verified,clean,elapsedMs:Date.now()-started});
   }
   // Stop on ambiguous outcome; do not repeat or create more sessions.
   if(!complete||!verified||!proof||!clean){process.exitCode=1;return;}
  }
  log('lab_result',{pass:true,cases:3,geometry:'single_final_part',runtimeChanged:false});
 }finally{await rm(temp,{recursive:true,force:true});}
}
main().catch(e=>{log('lab_not_started_or_failed',{reason:safe(e)});process.exitCode=1;});
