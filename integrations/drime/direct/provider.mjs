// Private RPC adapter. No public fetch route or active admission.
import {metadata,session,integer,etag,requireValue} from '../transport-validation.mjs';
import {directGeometry,verifyDirectSignedGrant,directSigner} from './authorization.mjs';
import {measuredParts,directRemoteList} from './reconciliation.mjs';
const HASH=/^[a-f0-9]{64}$/;
export function createDirectProvider(transport,{enabled,scope,clock=()=>Date.now()}){
 requireValue(enabled==='1'&&HASH.test(scope||''),'direct_provider_disabled');
 requireValue(typeof transport?.request==='function'&&typeof transport?.abort==='function','direct_invalid_transport');
 const sign=directSigner(transport),list=directRemoteList(transport);
 function validate(s){
  requireValue(s?.version===2&&s.approvedScope===scope,'direct_session_scope_changed');
  const g=directGeometry(s.file?.size,s.partBytes);
  const m=metadata({name:s.file?.filename,size:s.file?.size,mime:s.file?.mime,parentId:s.file?.parentId});
  requireValue(s.file.workspaceId===0&&s.file.extension===m.extension,'direct_file_identity');
  return {remote:session(s,true),geometry:g,approvedScope:scope};
 }
 async function grants(s,numbers){
  const j=validate(s);
  requireValue(Array.isArray(numbers)&&numbers.length>=1&&numbers.length<=2&&new Set(numbers).size===numbers.length&&numbers.every(n=>integer(n)&&n<=j.geometry.count),'direct_invalid_window');
  const raw=await sign(j.remote,numbers);
  requireValue(Array.isArray(raw)&&raw.length===numbers.length&&new Set(raw.map(x=>x.partNumber)).size===numbers.length&&raw.every(x=>numbers.includes(x.partNumber)),'direct_invalid_signed_batch');
  return Promise.all(raw.map(x=>verifyDirectSignedGrant(j,x,clock())));
 }
 return {
  async start(file,partBytes,prepareFirstWindow=false){
   const m=metadata(file);
   directGeometry(m.size,partBytes);
   // Creating is not automatically retried on an ambiguous provider response.
   const d=await transport.request('/s3/multipart/create',{...m,parentId:m.parentId??0,relativePath:m.filename});
   const remote=session(d,true);
   const s={version:2,...remote,kind:'multipart',file:m,partBytes,approvedScope:scope,checkedCompletion:'v1'};
   try{
    requireValue(d.acl===null||d.acl==='private','direct_acl_unverified');
    // Opt-in private RPC: the same signing call also prepares the first
    // normal window. No grant goes to the client from the begin route.
    const prepared=await grants(s,prepareFirstWindow===true&&Math.ceil(m.size/partBytes)>1?[1,2]:[1]);
    return prepareFirstWindow===true?{...s,preparedFirstWindow:prepared}:s;
   }catch{
    try{await transport.abort(remote);}catch{throw Error('direct_abort_unconfirmed');}
    throw Error('direct_private_session_rejected');
   }
  },
  sign:grants,
  async list(s){const j=validate(s);return measuredParts(j.geometry,await list(j.remote));},
  async complete(s,parts,mode){
   const j=validate(s);
   requireValue(Array.isArray(parts)&&parts.length===j.geometry.count&&parts.every((p,i)=>p.PartNumber===i+1&&etag(p.ETag)),'direct_incomplete');
   if(mode==='checked-v1'&&s.checkedCompletion==='v1'){
    requireValue(parts.every(p=>p.Size===Math.min(j.geometry.partBytes,j.geometry.size-(p.PartNumber-1)*j.geometry.partBytes)),'direct_completion_size');
    // Only this pre-mutation section can return notStarted. Never catch
    // the complete POST below or classify a lost response as not started.
    let raw;
    try{raw=await list(j.remote);}catch{return {bytesComplete:false,notStarted:'list_unavailable'};}
    if(!Array.isArray(raw))return {bytesComplete:false,notStarted:'list_incomplete'};
    let actual;
    try{actual=measuredParts(j.geometry,raw);}catch{return {bytesComplete:false,notStarted:'list_unavailable'};}
    const exact=actual.length===parts.length&&actual.every((p,i)=>p.PartNumber===parts[i].PartNumber&&p.ETag===parts[i].ETag&&p.Size===parts[i].Size);
    if(!exact)return {bytesComplete:false,notStarted:actual.length<parts.length&&actual.every(p=>parts.some(q=>q.PartNumber===p.PartNumber&&q.ETag===p.ETag&&q.Size===p.Size))?'list_incomplete':'conflict'};
    await transport.request('/s3/multipart/complete',{...j.remote,parts:parts.map(({PartNumber,ETag})=>({PartNumber,ETag}))});
    return {bytesComplete:true,contentVerified:false};
   }
   const actual=measuredParts(j.geometry,await list(j.remote));
   requireValue(actual.length===parts.length&&actual.every((p,i)=>p.PartNumber===parts[i].PartNumber&&p.ETag===parts[i].ETag),'direct_completion_conflict');
   await transport.request('/s3/multipart/complete',{...j.remote,parts:parts.map(({PartNumber,ETag})=>({PartNumber,ETag}))});
   return {bytesComplete:true,contentVerified:false};
  },
  async abort(s){const j=validate(s);return transport.abort(j.remote);}
 };
}
