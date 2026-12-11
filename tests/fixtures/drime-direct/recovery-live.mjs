// Authorized synthetic-only test in HAVANA CLOUD LAB. No registration or completion.
// Test the provider, not an assertion of production security. No bearer URL logged.
import {randomUUID} from 'node:crypto';
import {DrimeTransport} from '../../../integrations/drime/transport.mjs';
import {metadata,session,requireValue,etag} from '../../../integrations/drime/transport-validation.mjs';
import {directGeometry,verifyDirectSignedGrant,directSigner} from '../../../integrations/drime/direct/authorization.mjs';
import {measuredParts,directRemoteList} from '../../../integrations/drime/direct/reconciliation.mjs';
const folder=1323417044,scope='a3ff64fa6e2bfdb05afd870f73bbf7f47dc8928247cb30e71969edcd2146f150',partBytes=16*1024*1024,size=partBytes+64;
const log=(stage,data={})=>console.log(JSON.stringify({stage,...data}));
async function main(){
 const token=process.env.DRIME_LAB_API_TOKEN?.trim();requireValue(Boolean(token),'lab_token_missing');
 const t=new DrimeTransport(token),sign=directSigner(t),list=directRemoteList(t);
 let remote=null,old=null,passed=false,aborted=false,blocked=false,stage='folder';
 try{
  const {fileEntry:e}=await t.request('/file-entries/'+folder+'/model?workspaceId=0');
  requireValue(e?.id===folder&&e.name==='HAVANA CLOUD LAB'&&e.type==='folder'&&e.workspace_id===0&&(e.public===false||e.public===0)&&e.deleted_at===null&&(e.is_deleted===false||e.is_deleted===0||e.is_deleted===undefined),'lab_folder_unverified');
  stage='create';
  const m=metadata({name:'HAVANA-DRIME-RECOVERY-LAB-'+randomUUID()+'.mp4',size,mime:'video/mp4',parentId:folder});
  const d=await t.request('/s3/multipart/create',{...m,parentId:folder,relativePath:m.filename});
  remote=session(d,true);requireValue(d.acl===null||d.acl==='private','acl_unverified');
  const j={remote,geometry:directGeometry(size,partBytes),approvedScope:scope};
  async function grants(numbers){
   const raw=await sign(remote,numbers);
   requireValue(Array.isArray(raw)&&raw.length===numbers.length&&new Set(raw.map(x=>x.partNumber)).size===numbers.length&&raw.every(x=>numbers.includes(x.partNumber)),'bad_grants');
   return Promise.all(raw.map(x=>verifyDirectSignedGrant(j,x,Date.now())));
  }
  async function put(g,bytes){
   const r=await fetch(g.url,{method:'PUT',body:bytes,headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(90000)});
   const tag=r.headers.get('etag');await r.body?.cancel().catch(()=>{});
   requireValue(r.ok&&etag(tag),'put_unverified');return tag;
  }
  async function measured(){return measuredParts(j.geometry,await list(remote));}
  stage='initial';
  const firstGrants=await grants([1,2]),first=firstGrants.find(x=>x.partNumber===1);old=firstGrants.find(x=>x.partNumber===2);
  const t0=performance.now(),firstTag=await put(first,new Uint8Array(partBytes).fill(1));
  const before=await measured();requireValue(before.length===1&&before[0].PartNumber===1&&before[0].ETag===firstTag,'missing_part_not_proven');
  log('missing_part',{firstBytes:before[0].Size,firstPutMs:Math.round(performance.now()-t0),missing:2,oldGrantSeconds:Math.round((old.providerExpiresAt-Date.now())/1000)});
  stage='renew';
  const [renewed]=await grants([2]);
  const secondTag=await put(renewed,new Uint8Array(64).fill(2));
  const after=await measured();
  requireValue(after.length===2&&after[0].ETag===firstTag&&after[1].ETag===secondTag,'renewed_part_unverified');
  log('renewal',{confirmed:2,preservedFirst:true,distinctUrl:old.url!==renewed.url});
  stage='active_replay';
  // Only overwrite the 64-byte synthetic part in our exact disposable session.
  // Demonstrates that issuing a fresh grant does NOT revoke the prior bearer.
  const replayTag=await put(old,new Uint8Array(64).fill(3));
  const replay=await measured();
  requireValue(replay.length===2&&replay[0].ETag===firstTag&&replay[1].ETag===replayTag&&replayTag!==secondTag,'replay_not_observed');
  log('active_replay',{oldGrantStillWorks:true,changedSyntheticPart:true,preservedFirst:true});
  stage='restore';
  const restored=await put(renewed,new Uint8Array(64).fill(2));
  const final=await measured();requireValue(final.length===2&&final[0].ETag===firstTag&&final[1].ETag===restored,'restore_unverified');
  log('restored',{confirmed:2,firstUnchanged:true,secondRestored:restored===secondTag});
  passed=true;
 }catch{log('probe_failed',{at:stage});}
 finally{
  if(remote){try{const a=await t.abort(remote);aborted=a?.aborted===true;}catch{log('abort_unconfirmed');}}
  if(aborted&&old){try{
   const r=await fetch(old.url,{method:'PUT',body:new Uint8Array(64).fill(2),headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
   blocked=[403,404,410].includes(r.status);await r.body?.cancel().catch(()=>{});
   log('post_abort',{status:r.status,blocked});
  }catch{log('post_abort_unconfirmed');}}
  log('result',{passed,aborted,blocked,registered:false});
 }
 if(!passed||!aborted||!blocked)process.exitCode=1;
}
main().catch(()=>{log('probe_not_started');process.exitCode=1;});
