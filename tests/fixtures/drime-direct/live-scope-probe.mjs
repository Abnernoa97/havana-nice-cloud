// Authorized one-shot probe: same account, exact private lab folder, no PUT.
import { randomUUID } from 'node:crypto';
import { DrimeTransport, PART_BYTES } from '../../../integrations/drime/transport.mjs';
import { metadata, session, r2Scope, requireValue } from '../../../integrations/drime/transport-validation.mjs';
import { geometry, validateBatch } from './contract.mjs';
const folderId=1323417044;
const scope='a3ff64fa6e2bfdb05afd870f73bbf7f47dc8928247cb30e71969edcd2146f150';
const origin='https://havana-nice-cloud.soloaplicaciones97.workers.dev';
const log=(stage,fields={})=>console.log(JSON.stringify({stage,...fields}));
async function main(){
 const token=process.env.DRIME_LAB_API_TOKEN?.trim();
 requireValue(Boolean(token),'lab_token_missing');
 const t=new DrimeTransport(token);
 let s=null,stage='folder',ok=false,aborted=false;
 try{
  const {fileEntry:e}=await t.request('/file-entries/'+folderId+'/model?workspaceId=0');
  requireValue(e?.id===folderId&&e.name==='HAVANA CLOUD LAB'&&e.type==='folder'&&e.workspace_id===0&&(e.public===false||e.public===0)&&e.deleted_at===null&&(e.is_deleted===false||e.is_deleted===0||e.is_deleted===undefined),'folder_unverified');
  stage='create';
  const m=metadata({name:'HAVANA-DRIME-DIRECT-LAB-'+randomUUID()+'.mp4',size:PART_BYTES+64,mime:'video/mp4',parentId:folderId});
  const d=await t.request('/s3/multipart/create',{...m,relativePath:m.filename});
  s={...session(d,true),kind:'multipart',partBytes:PART_BYTES,file:m};
  requireValue(d.acl===null||d.acl==='private','acl_unverified');
  stage='sign';
  const grants=await t.signParts(s,[1,2]);
  const matches=await Promise.all(grants.map(g=>r2Scope(g.url,s.key,g.partNumber,s.uploadId)));
  requireValue(matches.every(x=>x===scope),'scope_mismatch');
  log('scope_verified',{count:matches.length,acl:d.acl===null?'null':'private'});
  const expiry=grants.map(g=>Number(new URL(g.url).searchParams.get('X-Amz-Expires')));
  const headers=grants.map(g=>new URL(g.url).searchParams.get('X-Amz-SignedHeaders'));
  log('grant_properties',{expirySeconds:expiry.map(x=>Number.isFinite(x)?x:null),signedHeadersSupported:headers.every(h=>h==='host'||h==='content-type;host')});
  let policyPass=false;
  try{await validateBatch({...s,geometry:geometry(m.size,PART_BYTES)},[1,2],grants,scope,Date.now());policyPass=true;}catch{}
  log('grant_policy',{pass:policyPass});
  stage='cors';
  const r=await fetch(grants[0].url,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'PUT','Access-Control-Request-Headers':'content-type'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
  const a=r.headers.get('access-control-allow-origin'),methods=(r.headers.get('access-control-allow-methods')||'').toUpperCase().split(',').map(x=>x.trim()),h=(r.headers.get('access-control-allow-headers')||'').toLowerCase().split(',').map(x=>x.trim());
  log('cors',{status:r.status,preflightAllowed:r.ok&&(a===origin||a==='*')&&(methods.includes('PUT')||methods.includes('*'))&&(h.includes('content-type')||h.includes('*'))});
  await r.body?.cancel().catch(()=>{});
  ok=true;
 }catch{log('probe_failed',{at:stage});}
 finally{
  if(s){try{await t.abort(s);aborted=true;}catch{log('abort_unconfirmed');}}
  log('result',{scopeProbeCompleted:ok,abortAcknowledged:aborted,put:false,registered:false});
 }
 if(!ok||!aborted)process.exitCode=1;
}
main().catch(()=>{log('probe_not_started_or_unconfirmed');process.exitCode=1;});
