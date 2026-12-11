// Isolated laboratory contract. Never imported by production or given real tokens.
// All network operations are injected; no default fetch, no account mutations.
import { r2Scope, session, requireValue, integer, etag } from '../../../integrations/drime/transport-validation.mjs';
export const MiB=1024*1024;
export const LAB_MAX=20_000_000_000;
const SIZES=new Set([5,16,32,64].map(n=>n*MiB));
const HASH=/^[a-f0-9]{64}$/;
export function geometry(size,partBytes){
  requireValue(integer(size)&&size>=5*MiB&&size<=LAB_MAX&&SIZES.has(partBytes),'invalid_geometry');
  const count=Math.ceil(size/partBytes);
  requireValue(count<=10000,'invalid_geometry');
  return Object.freeze({size,partBytes,count});
}
export function partLength(g,n){
  requireValue(integer(n)&&n<=g.count,'invalid_part');
  return Math.min(g.partBytes,g.size-(n-1)*g.partBytes);
}
export function choosePartBytes(size){
  return (size<100*MiB?5:size<1024*MiB?16:size<=4096*MiB?32:64)*MiB;
}
// Server-side policy: only preapproved exact bucket scope, object, session and part.
// URL is a bearer capability, not proof of successful upload.
export async function validateGrant(s,grant,approvedScope,now=Date.now()){
  session(s,true);
  requireValue(HASH.test(approvedScope||'')&&grant&&integer(grant.partNumber),'invalid_grant');
  const expectedBytes=partLength(s.geometry,grant.partNumber);
  requireValue(await r2Scope(grant.url,s.key,grant.partNumber,s.uploadId)===approvedScope,'wrong_scope');
  const q=new URL(grant.url).searchParams;
  const get=k=>{requireValue(q.getAll(k).length===1,'invalid_signature_field');return q.get(k);};
  const date=get('X-Amz-Date'),expiry=get('X-Amz-Expires'),headers=get('X-Amz-SignedHeaders');
  requireValue(/^\d{8}T\d{6}Z$/.test(date)&&/^\d{1,6}$/.test(expiry),'invalid_expiry');
  const ts=Date.parse(date.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,'$1-$2-$3T$4:$5:$6Z'));
  requireValue(Number.isFinite(ts)&&Number.isFinite(now)&&new Date(ts).toISOString().replace(/[-:]/g,'').replace('.000','')===date&&ts<=now+60_000&&Number(expiry)>0&&Number(expiry)<=900&&ts+Number(expiry)*1000>now+30_000,'invalid_expiry');
  requireValue(headers==='host'||headers==='content-type;host','unsupported_signed_headers');
  return Object.freeze({partNumber:grant.partNumber,url:grant.url,expectedBytes,expiresAt:ts+Number(expiry)*1000});
}
export async function validateBatch(s,requested,grants,scope,now){
  requireValue(Array.isArray(requested)&&requested.length>=1&&requested.length<=8&&new Set(requested).size===requested.length&&Array.isArray(grants)&&grants.length===requested.length,'invalid_batch');
  requireValue(new Set(grants.map(g=>g.partNumber)).size===grants.length&&grants.every(g=>requested.includes(g.partNumber)),'invalid_batch');
  return Promise.all(grants.map(g=>validateGrant(s,g,scope,now)));
}
// Client side: isolated network adapter receives only exact signed URL and file slice.
// ETag is provisional until independently confirmed through the server/provider.
export async function directPut(grant,bytes,send,now=Date.now()){
  requireValue(typeof send==='function'&&bytes instanceof Uint8Array&&bytes.length===grant.expectedBytes&&grant.expiresAt>now,'invalid_client_request');
  const response=await send(grant.url,{method:'PUT',body:bytes,headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
  requireValue(response.ok&&!response.redirected,'unconfirmed_put');
  const tag=response.headers.get('etag');
  requireValue(etag(tag),'unconfirmed_put');
  return {PartNumber:grant.partNumber,ETag:tag,Size:bytes.length};
}
// Never advance from client-supplied ETags alone. Provider listing is authoritative
// for matching ETags, not a measured size when Size is absent. No catalog success
// until independently verified final byte count, private identity and full digest.
export function confirmRemotePart(g,client,remote){
  requireValue(client&&remote&&client.PartNumber===remote.PartNumber&&etag(client.ETag)&&client.ETag===remote.ETag,'unconfirmed_part');
  const size=partLength(g,client.PartNumber);
  requireValue(client.Size===size&&(remote.Size===undefined||remote.Size===size),'invalid_part_size');
  return {PartNumber:client.PartNumber,ETag:client.ETag,Size:size,sizeMeasured:remote.Size!==undefined};
}
export function missingParts(g,confirmed){
  requireValue(Array.isArray(confirmed)&&new Set(confirmed.map(p=>p.PartNumber)).size===confirmed.length,'invalid_ledger');
  for(const p of confirmed)requireValue(etag(p.ETag)&&p.Size===partLength(g,p.PartNumber),'invalid_ledger');
  const seen=new Set(confirmed.map(p=>p.PartNumber));
  return Array.from({length:g.count},(_,i)=>i+1).filter(n=>!seen.has(n));
}
export function finalVerified(g,expectedHash,remote){
  return HASH.test(expectedHash||'')&&remote?.privateEntry===true&&remote.size===g.size&&remote.verified===true&&remote.sha256===expectedHash;
}
