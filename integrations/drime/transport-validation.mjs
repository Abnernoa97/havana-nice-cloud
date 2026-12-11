export const PART_BYTES = 5 * 1024 * 1024;
export const API = 'https://app.drime.cloud/api/v1';
const UUID = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const KEY = new RegExp('^uploads/' + UUID + '/' + UUID + '$', 'i');
export const integer = n => Number.isSafeInteger(n) && n > 0;
export function requireValue(ok, code) { if (!ok) throw new Error(code); }
// Search and exact model may project different fields. Only explicit
// active markers are evidence. Never coerce an unknown deletion value.
export function deletionEvidence(entry) {
 const timestamp=entry.deleted_at===null?'live':entry.deleted_at===undefined?'missing':'unsafe';
 const flag=entry.is_deleted===0||entry.is_deleted===false?'live':entry.is_deleted===undefined?'missing':'unsafe';
 return {timestamp,flag};
}
export function deletionConflict(e){return e.timestamp==='unsafe'||e.flag==='unsafe';}
export function confirmedLive(a,b){
 return !deletionConflict(a)&&!deletionConflict(b)&&
  (a.timestamp==='live'||b.timestamp==='live')&&(a.flag==='live'||b.flag==='live');
}
export function metadata(file) {
  requireValue(typeof file?.name === 'string' && file.name.length > 0 && file.name.length <= 255 && !/[\\/\x00-\x1f]/.test(file.name), 'invalid_name');
  requireValue(integer(file.size), 'invalid_size');
  requireValue(typeof file.mime === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(file.mime), 'invalid_mime');
  const extension = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
  requireValue(/^[a-z0-9]{1,16}$/.test(extension), 'invalid_extension');
  requireValue(file.parentId == null || integer(file.parentId), 'invalid_parent');
  return { filename:file.name, size:file.size, mime:file.mime, extension, workspaceId:0, ...(file.parentId == null ? {} : {parentId:file.parentId}) };
}
export function session(s, multipart = false) {
  requireValue(typeof s?.key === 'string' && KEY.test(s.key), 'invalid_key');
  if (multipart) requireValue(typeof s.uploadId === 'string' && s.uploadId.length > 0 && s.uploadId.length <= 2048, 'invalid_upload_id');
  return multipart ? {key:s.key,uploadId:s.uploadId} : {key:s.key};
}
export function signedUrl(value) {
  const u = new URL(value);
  requireValue(u.protocol === 'https:' && !u.username && !u.password && !u.port &&
    u.hostname.endsWith('.r2.cloudflarestorage.com') && u.searchParams.has('X-Amz-Signature'), 'invalid_signed_url');
  return value;
}
// A non-secret fingerprint of the exact R2 bucket endpoint, not of a signed URL.
// Require the actual object key and reject alternate authorization parameters.
export async function r2Scope(raw,key,part,uploadId) {
  requireValue(KEY.test(key),'invalid_key');
  const u=new URL(signedUrl(raw));
  const q=u.searchParams;
  const single=(k)=>q.getAll(k).length===1;
  requireValue(!u.hash&&single('X-Amz-Algorithm')&&q.get('X-Amz-Algorithm')==='AWS4-HMAC-SHA256'&&
    single('X-Amz-Signature')&&/^[a-f0-9]{64}$/i.test(q.get('X-Amz-Signature')||'')&&
    ![...q.keys()].some(k=>k.toLowerCase()==='x-amz-acl')&&
    !(q.get('X-Amz-SignedHeaders')||'').split(';').includes('x-amz-acl'),'invalid_r2_scope');
  if(part!==undefined){
    requireValue(single('partNumber')&&q.get('partNumber')===String(part)&&single('uploadId')&&q.get('uploadId')===uploadId,'invalid_r2_scope');
  }else requireValue(!q.has('partNumber')&&!q.has('uploadId'),'invalid_r2_scope');
  const path=decodeURIComponent(u.pathname),suffix='/'+key;
  requireValue(path.endsWith(suffix),'invalid_r2_scope');
  const prefix=path.slice(0,-suffix.length);
  requireValue(prefix===''||/^\/[a-z0-9][a-z0-9.-]{1,62}$/.test(prefix),'invalid_r2_scope');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(u.origin+prefix));
  return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
export function partsFor(size) {
  const count = Math.ceil(size / PART_BYTES);
  requireValue(integer(size) && count <= 10000, 'invalid_part_count');
  return count;
}
export function etag(v) { return typeof v === 'string' && /^"[^"\r\n]{1,128}"$/.test(v); }
