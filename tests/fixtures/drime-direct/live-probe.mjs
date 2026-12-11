// Manual isolated probe; never called from production or CI regression.
import { randomUUID } from 'node:crypto';
import { DrimeTransport, PART_BYTES } from '../../../integrations/drime/transport.mjs';
import { r2Scope, requireValue } from '../../../integrations/drime/transport-validation.mjs';
import { geometry, validateBatch, directPut, confirmRemotePart, missingParts } from './contract.mjs';
const tag=/^[a-f0-9]{64}$/;
const safeLog=(stage,detail={})=>console.log(JSON.stringify({stage,...detail}));
async function main(){
  requireValue(process.env.DRIME_LAB_CONFIRM==='isolated-test-only','confirmation_required');
  const token=process.env.DRIME_LAB_API_TOKEN?.trim();
  const scope=process.env.DRIME_LAB_R2_SCOPE?.trim();
  const parentId=Number(process.env.DRIME_LAB_FOLDER_ID);
  requireValue(Boolean(token)&&tag.test(scope||'')&&Number.isSafeInteger(parentId)&&parentId>0,'lab_configuration_missing');
  // Dedicated folder in a dedicated test account. No real account credentials.
  const origin='https://havana-nice-cloud.soloaplicaciones97.workers.dev';
  const file={name:'HAVANA-DRIME-DIRECT-LAB-'+randomUUID()+'.mp4',size:PART_BYTES+64,mime:'video/mp4',parentId};
  const g=geometry(file.size,PART_BYTES);
  const transport=new DrimeTransport(token);
  let s=null,passed=false,cleaned=false,stage='create';
  try{
    s=await transport.beginPrivateMultipart(file,scope);
    const lab={...s,geometry:g};
    stage='sign';
    const grantsRaw=await transport.signParts(s,[1,2]);
    const expiry=grantsRaw.map(x=>Number(new URL(x.url).searchParams.get('X-Amz-Expires')));
    safeLog('provider_grants',{count:grantsRaw.length,expirationSeconds:expiry.map(n=>Number.isFinite(n)?n:null)});
    const grants=await validateBatch(lab,[1,2],grantsRaw,scope,Date.now());
    stage='cors';
    const cors=await fetch(grants[0].url,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'PUT','Access-Control-Request-Headers':'content-type'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
    const allowedOrigin=cors.headers.get('access-control-allow-origin');
    const allowedMethods=(cors.headers.get('access-control-allow-methods')||'').toUpperCase().split(',').map(v=>v.trim());
    const allowedHeaders=(cors.headers.get('access-control-allow-headers')||'').toLowerCase().split(',').map(v=>v.trim());
    const corsReady=cors.ok&&(allowedOrigin===origin||allowedOrigin==='*')&&(allowedMethods.includes('PUT')||allowedMethods.includes('*'))&&(allowedHeaders.includes('content-type')||allowedHeaders.includes('*'));
    if(cors.body)await cors.body.cancel().catch(()=>{});
    safeLog('cors_preflight',{status:cors.status,allowed:corsReady});
    stage='put';
    const receipts=[];
    for(const grant of grants){
      const data=new Uint8Array(grant.expectedBytes).fill(grant.partNumber);
      const receipt=await directPut(grant,data,async(url,options)=>{
        const r=await fetch(url,{...options,headers:{...options.headers,Origin:origin},signal:AbortSignal.timeout(60000)});
        const exposed=(r.headers.get('access-control-expose-headers')||'').toLowerCase().split(',').map(v=>v.trim());
        const allow=r.headers.get('access-control-allow-origin');
        safeLog('put_response',{part:grant.partNumber,status:r.status,etagPresent:r.headers.has('etag'),browserCanReadEtag:(allow===origin||allow==='*')&&(exposed.includes('etag')||exposed.includes('*'))});
        if(r.body)await r.body.cancel().catch(()=>{});
        return r;
      });
      receipts.push(receipt);
    }
    stage='remote_list';
    const remote=await transport.request('/s3/multipart/get-uploaded-parts',{key:s.key,uploadId:s.uploadId});
    requireValue(Array.isArray(remote.parts)&&remote.parts.length===2,'unexpected_remote_parts');
    const normalized=remote.parts.map(p=>({PartNumber:Number(p.PartNumber),ETag:/^[a-f0-9]{32}$/i.test(p.ETag||'')?'"'+p.ETag+'"':p.ETag,...(p.Size===undefined?{}:{Size:Number(p.Size)})}));
    requireValue(new Set(normalized.map(p=>p.PartNumber)).size===2,'unexpected_remote_parts');
    const confirmed=receipts.map(p=>confirmRemotePart(g,p,normalized.find(r=>r.PartNumber===p.PartNumber)));
    requireValue(missingParts(g,confirmed).length===0,'missing_parts');
    safeLog('direct_receipts_confirmed',{count:confirmed.length,measuredSizes:confirmed.filter(p=>p.sizeMeasured).length});
    passed=true;
  }catch{
    // Provider responses and URL-bearing exceptions are intentionally not logged.
    safeLog('probe_failed',{at:stage});
  }finally{
    if(s){
      try{await transport.abort(s);cleaned=true;}catch{safeLog('abort_unconfirmed');}
    }
    safeLog('result',{directTransferConfirmed:passed,abortAcknowledged:cleaned,registered:false});
  }
  if(!passed||!cleaned)process.exitCode=1;
}
main().catch(()=>{safeLog('probe_not_started_or_unconfirmed');process.exitCode=1;});
