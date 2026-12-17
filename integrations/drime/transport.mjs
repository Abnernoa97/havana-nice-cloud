import { observeDrimePart } from './performance.mjs';
import { beginSyntheticMultipart, putSyntheticPart, registerSyntheticMultipart, checkUnsignedSyntheticObject, checkInvalidSyntheticSignature, checkAnonymousSyntheticEntry } from './transport-synthetic-probes.mjs';
// Drime API transport. No automatic retries of mutating operations.
// A future catalog/queue coordinator must persist session and finalization state.
import { normalizeDrimeQuota } from './quota.mjs';
export { normalizeDrimeQuota } from './quota.mjs';
import { PART_BYTES, API, integer, requireValue, deletionEvidence, deletionConflict, confirmedLive, metadata, session, signedUrl, r2Scope, partsFor, etag } from './transport-validation.mjs';
export { PART_BYTES } from './transport-validation.mjs';
export class DrimeTransport {
  constructor(token, fetcher = (input, init) => globalThis.fetch(input, init)) {
    this.token = token;
    this.fetcher = (input, init) => fetcher(input, init);
  }
  async request(path, payload, timeoutMs = 12000) {
    requireValue(typeof this.token === 'string' && this.token.length > 0, 'not_configured');
    const r = await this.fetcher(API+path, {
      method:payload === undefined ? 'GET' : 'POST',
      headers:{Authorization:'Bearer '+this.token,Accept:'application/json',...(payload===undefined?{}:{'Content-Type':'application/json'})},
      ...(payload===undefined?{}:{body:JSON.stringify(payload)}),
      redirect:'manual',signal:AbortSignal.timeout(timeoutMs),
    });
    requireValue(r.ok, 'provider_http_'+r.status);
    const data=await r.json();
    requireValue(data?.status === 'success', 'provider_invalid_response');
    return data;
  }
  // The locator hash is an entry identity, not a content checksum.
  // Never perform a destructive operation using only a caller-supplied numeric ID.
  async verifyCatalogEntry(identity) {
    const {remoteId,remoteHash,size}=identity || {};
    requireValue(typeof remoteId==='string'&&/^[1-9][0-9]*$/.test(remoteId)&&integer(Number(remoteId))&&typeof remoteHash==='string'&&/^[A-Za-z0-9_-]{1,512}$/.test(remoteHash)&&integer(size),'invalid_catalog_identity');
    const d=await this.request('/file-entries/'+remoteId+'/model?workspaceId=0');
    const e=d.fileEntry;
    requireValue(e&&e.id===Number(remoteId)&&e.hash===remoteHash&&e.file_size===size&&e.workspace_id===0&&['image','video','audio','file'].includes(e.type),'catalog_identity_mismatch');
    return e;
  }
  // Direct read of an original in the authenticated private provider workspace.
  // The provider, not browser metadata, establishes the exact live identity.
  async verifyPrivateOriginal(identity) {
    const e=await this.verifyCatalogEntry(identity);
    requireValue((e.public===false||e.public===0)&&!deletionConflict(deletionEvidence(e)),'private_entry_unverified');
    const name=e.name;
    requireValue(typeof name==='string'&&name.length>0&&name.length<=255&&!/^HAVANA-DRIME-(?:THUMB|PREVIEW|TEST)-/i.test(name)&&['image','video','audio'].includes(e.type)&&typeof e.mime==='string'&&e.mime.startsWith(e.type+'/'),'private_entry_unverified');
    return e;
  }
  async resolveOriginal(identity) {
    const e=await this.verifyPrivateOriginal(identity);
    return {name:e.name,mimeType:e.mime};
  }
  // One live provider model, no identity cache and no second model lookup.
  // The internal bridge supplies the same MIME policy as ordinary delivery.
  async readDirectThumbnail(identity,acceptsMime) {
    const e=await this.verifyPrivateOriginal(identity);
    if(!acceptsMime(e.mime))return new Response(null,{status:415});
    return this.thumbnailFromEntry(e);
  }
  // Prepared for the future durable deletion coordinator. Not exposed via RPC.
  // A failure after mutation is ambiguous: no automatic repeat or catalog removal.
  async deleteVerifiedEntry(identity) {
    await this.verifyCatalogEntry(identity);
    await this.request('/file-entries/delete',{entryIds:[Number(identity.remoteId)],deleteForever:true});
    try {
      await this.request('/file-entries/'+identity.remoteId+'/model?workspaceId=0');
    } catch(error) {
      if(error?.message==='provider_http_404') return {deleted:true};
      throw Error('drime_delete_unconfirmed');
    }
    throw Error('drime_delete_unconfirmed');
  }
  // Only provider-generated, signed thumbnail URLs. Never download the original
  // as a fallback; never forward the account token to the storage host.
  async readThumbnail(identity) {
    const e=await this.verifyCatalogEntry(identity);
    return this.thumbnailFromEntry(e);
  }
  async thumbnailFromEntry(e) {
    if(!e.thumbnail_url)return new Response(null,{status:404});
    const url=signedUrl(e.thumbnail_url);
    const target=new URL(url);
    requireValue(!target.searchParams.has('uploadId')&&!target.searchParams.has('partNumber'),'invalid_signed_url');
    const r=await this.fetcher(url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000)});
    return this.readBoundedThumbnailResponse(r,1024*1024);
  }
  async readBoundedThumbnailResponse(r,limit,expectedSize,expectedHash) {
    const mime=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
    const length=r.headers.get('content-length');
    // A verified sidecar may be served as a binary attachment. Accept only
    // with exact expected size, JPEG markers and digest; never for vendor thumbnails.
    const binaryJpeg=expectedHash!==undefined&&expectedSize!==undefined&&mime==='application/octet-stream';
    if(r.status!==200||!r.body||(!binaryJpeg&&!/^image\/(?:jpeg|png|webp|avif|gif)$/.test(mime))||
      (length!==null&&(!/^\d+$/.test(length)||Number(length)>limit||Number(length)===0))){
      if(r.body)await r.body.cancel().catch(()=>{});
      // Preserve the actual read failure without leaking signed URLs or bodies.
      const status=[401,403,404,408,429,500,502,503,504].includes(r.status)?r.status:502;
      const raw=r.headers.get('retry-after');
      const seconds=raw&&/^\d+$/.test(raw)?Number(raw):raw?Math.ceil((Date.parse(raw)-Date.now())/1000):60;
      return new Response(null,{status,headers:status===429?{'retry-after':String(Math.max(1,Math.min(3600,Number.isFinite(seconds)?seconds:60)))}:undefined});
    }
    const reader=r.body.getReader(), chunks=[];
    let total=0;
    try{
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        total+=value.length;
        if(total>limit)return new Response(null,{status:502});
        chunks.push(value);
      }
    }finally{await reader.cancel().catch(()=>{});}
    if(!total||(length!==null&&Number(length)!==total)||(expectedSize!==undefined&&expectedSize!==total))return new Response(null,{status:502});
    const bytes=new Uint8Array(total);let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    if(expectedHash!==undefined){
      if((mime!=='image/jpeg'&&!binaryJpeg)||bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return new Response(null,{status:502});
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
      if(digest!==expectedHash)return new Response(null,{status:502});
    }
    return new Response(bytes,{headers:{'content-type':binaryJpeg?'image/jpeg':mime,'content-length':String(total)}});
  }
  // A self-generated JPEG thumbnail may be stored as a distinct private Drime
  // entry, linked by the original's immutable remote ID. This is read-only;
  // admission and deletion must be coordinated durably before enabling writes.
  async readStoredThumbnail(original,thumbnail,recovery,report=()=>{}) {
    requireValue(original&&typeof original.remoteId==='string'&&/^[1-9][0-9]*$/.test(original.remoteId)&&Number.isSafeInteger(Number(original.remoteId)),'invalid_catalog_identity');
    requireValue(thumbnail&&thumbnail.remoteId!==original.remoteId&&thumbnail.remoteHash!==original.remoteHash&&integer(thumbnail.size)&&thumbnail.size<=128*1024&&typeof thumbnail.sha256==='string'&&/^[a-f0-9]{64}$/.test(thumbnail.sha256),'invalid_thumbnail_identity');
    // Report fixed failure stages only, without another provider request or identifiers.
    const notify=(stage,status)=>{try{report(stage,status);}catch{/* telemetry is optional */}};
    const lookup=async(identity,stage)=>{
      try{return await this.verifyCatalogEntry(identity);}
      catch(error){const status=/^provider_http_([1-5][0-9]{2})$/.exec(error?.message||'');notify(stage,status?Number(status[1]):502);throw error;}
    };
    const parent=await lookup(original,'parent-model');
    requireValue((parent.public===false||parent.public===0)&&!deletionConflict(deletionEvidence(parent)),'private_entry_unverified');
    const entry=await lookup(thumbnail,'thumbnail-model');
    requireValue((entry.public===false||entry.public===0)&&!deletionConflict(deletionEvidence(entry))&&entry.name==='HAVANA-DRIME-THUMB-'+original.remoteId+'.jpg'&&entry.mime==='image/jpeg'&&entry.type==='image','thumbnail_identity_mismatch');
    if(recovery){
      const exact=deletionEvidence(entry);
      if(!confirmedLive(recovery.listing,exact)||entry.parent_id!==undefined&&entry.parent_id!==null)return new Response(null,{status:409});
    }
    try{
      const response=await this.readBoundedThumbnailResponse(await this.download(thumbnail.remoteHash),128*1024,thumbnail.size,thumbnail.sha256);
      if(response.status!==200)notify('thumbnail-download',response.status);
      return response;
    }catch(error){const status=/^provider_http_([1-5][0-9]{2})$/.exec(error?.message||'');notify('thumbnail-download',status?Number(status[1]):502);throw error;}
  }
  // Private HD receipt: verify exact parent and distinct derived object.
  // No original bytes are downloaded. Same bounded digest reader as thumbnails.
  async readStoredDisplay(original,remote,sha256,recovery) {
    requireValue(original&&remote&&original.remoteId!==remote.remoteId&&original.remoteHash!==remote.remoteHash&&integer(remote.size)&&remote.size<=1024*1024&&/^[a-f0-9]{64}$/.test(sha256),'invalid_thumbnail_identity');
    const parent=await this.verifyCatalogEntry(original);
    requireValue((parent.public===false||parent.public===0)&&parent.type==='image','private_entry_unverified');
    const entry=await this.verifyCatalogEntry(remote);
    requireValue((entry.public===false||entry.public===0)&&entry.name==='HAVANA-DRIME-PREVIEW-'+original.remoteId+'.jpg'&&entry.mime==='image/jpeg'&&entry.type==='image','thumbnail_identity_mismatch');
    if(recovery){
      // Reuse the exact model request that the existing digest proof already
      // makes. No extra scan or model lookup; conflicting evidence wins.
      const exact=deletionEvidence(entry);
      if(deletionConflict(exact)) {recovery.report('model_deletion_state');return new Response(null,{status:409});}
      if(!confirmedLive(recovery.listing,exact)) {recovery.report('deletion_evidence_missing');return new Response(null,{status:409});}
      if(entry.parent_id!==undefined&&entry.parent_id!==null){recovery.report('model_parent');return new Response(null,{status:409});}
      if(deletionConflict(deletionEvidence(parent))){recovery.report('parent_deletion_state');return new Response(null,{status:409});}
    }
    requireValue(!deletionConflict(deletionEvidence(parent))&&!deletionConflict(deletionEvidence(entry)),'thumbnail_identity_mismatch');
    return this.readBoundedThumbnailResponse(await this.download(remote.remoteHash),1024*1024,remote.size,sha256);
  }
  // Explicit recovery probe, not a gallery or startup operation. The
  // Drime search operators (2026-11-24) specify name: and quoted phrases.
  // Explicit search page, name-only constraint; exact root identity and digest are checked
  // independently. No recursive scan or mutation on absence/ambiguity.
  async findDisplayReceipt(original,intent,report=()=>{}) {
    return this.findDerivativeReceipt(original,intent,report,false);
  }
  async findThumbnailReceipt(original,intent) {
    return this.findDerivativeReceipt(original,intent,()=>{},true);
  }
  async findDerivativeReceipt(original,intent,report,thumbnail) {
    // Fixed categorical diagnostics only; never emit provider rows, names,
    // IDs, hashes, URLs or response bodies. No additional request.
    const reject=reason=>{report(reason);return null;};
    requireValue(original&&/^[1-9][0-9]*$/.test(original.remoteId)&&integer(Number(original.remoteId))&&integer(intent?.size)&&intent.size>=4&&intent.size<=(thumbnail?128*1024:1024*1024)&&/^[a-f0-9]{64}$/.test(intent.sha256),'invalid_thumbnail_identity');
    requireValue(typeof this.token==='string'&&this.token.length>0,'not_configured');
    const name=(thumbnail?'HAVANA-DRIME-THUMB-':'HAVANA-DRIME-PREVIEW-')+original.remoteId+'.jpg';
    const matches=[];const seen=new Set();let last;
    for(let page=1;page<=2;page++){
      const r=await this.fetcher(API+'/drive/file-entries?workspaceId=0&pageId=search&perPage=50&page='+page+'&query='+encodeURIComponent('name:"'+name+'"'),{
        method:'GET',headers:{Authorization:'Bearer '+this.token,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(12000)
      });
      if(!r.ok||!r.body){await r.body?.cancel().catch(()=>{});return reject(!r.ok?'http_'+r.status:'missing_body');}
      const reader=r.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let text='',size=0;
      try{
        for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512*1024)return reject('body_limit');text+=decoder.decode(value,{stream:true});}
        text+=decoder.decode();
      }finally{await reader.cancel().catch(()=>{});}
      let data;try{data=JSON.parse(text);}catch{return reject('invalid_json');}
      if(!data||data.current_page!==page||!Number.isSafeInteger(data.last_page)||data.last_page<page||(last!==undefined&&last!==data.last_page)||!Array.isArray(data.data)||data.data.length>50)return reject('pagination_shape');
      if(data.last_page>2)return reject('page_limit');
      last=data.last_page;
      for(const e of data.data){
        if(!e||!integer(e.id)||typeof e.name!=='string')return reject('entry_shape');
        if(seen.has(e.id))return reject('duplicate_id');
        seen.add(e.id);
        // A nonmatching substring indicates a broadened/ignored query; fail closed.
        if(!e.name.toLowerCase().includes(name.toLowerCase()))return reject('query_broadened');
        if(e.name!==name){
          // Case variants and longer names are not exact identity matches.
          continue;
        }
        // Any exact-name ambiguity, even if one copy looks valid, is held.
        matches.push(e);
        if(matches.length>1)return reject('ambiguous_name');
      }
      if(page===last)break;
    }
    const e=matches[0];
    if(matches.length!==1||!e)return reject('name_not_found');
    if(e.workspace_id!==0)return reject('workspace');
    if(!(e.public===false||e.public===0))return reject('privacy');
    const listing=deletionEvidence(e);
    if(deletionConflict(listing))return reject('deletion_state');
    if(e.parent_id!==null)return reject(e.parent_id===0?'root_zero':'parent');
    if(e.type!=='image'||e.mime!=='image/jpeg')return reject('media_type');
    if(e.file_size!==intent.size)return reject('size');
    if(typeof e.hash!=='string'||!/^[A-Za-z0-9_-]{1,512}$/.test(e.hash)||String(e.id)===original.remoteId||e.hash===original.remoteHash)return reject('identity');
    const remote={remoteId:String(e.id),remoteHash:e.hash,size:e.file_size,name,mimeType:'image/jpeg'};
    // Metadata listing is not proof. Independently recheck private parent,
    // exact remote identity, and downloaded derivative SHA256.
    let modelReason;
    if(thumbnail){
      const response=await this.readStoredThumbnail(original,{...remote,sha256:intent.sha256},{listing});
      const ok=response.status===200&&Number(response.headers.get('content-length'))===intent.size;
      await response.body?.cancel().catch(()=>{});
      if(!ok)return reject('digest');
    }else if(!(await this.verifyDisplayReceipt(original,remote,intent.sha256,{listing,report:reason=>{modelReason=reason;}})).verified)return reject(modelReason||'digest');
    report('verified');return remote;
  }
  async verifyDisplayReceipt(original,remote,sha256,recovery) {
    const response=await this.readStoredDisplay(original,remote,sha256,recovery);
    const verified=response.status===200&&Number(response.headers.get('content-length'))===remote.size;
    await response.body?.cancel().catch(()=>{});
    return {verified};
  }
  // Called only for a durable HD deletion intent. Verify both private
  // entries and exact derived name before the one irreversible mutation.
  async deleteDisplayEntry(original,preview) {
    requireValue(original&&preview&&original.remoteId!==preview.remoteId&&original.remoteHash!==preview.remoteHash&&integer(preview.size)&&preview.size<=1024*1024,'invalid_thumbnail_identity');
    const parent=await this.verifyCatalogEntry(original);
    requireValue((parent.public===false||parent.public===0)&&parent.type==='image','private_entry_unverified');
    const entry=await this.verifyCatalogEntry(preview);
    requireValue((entry.public===false||entry.public===0)&&entry.name==='HAVANA-DRIME-PREVIEW-'+original.remoteId+'.jpg'&&entry.mime==='image/jpeg'&&entry.type==='image','thumbnail_identity_mismatch');
    return this.deleteVerifiedEntry(preview);
  }
  async confirmEntryAbsent(identity) {
    try{await this.verifyCatalogEntry(identity);return {deleted:false};}
    catch(error){if(error?.message==='provider_http_404')return {deleted:true};throw error;}
  }
  async verifyPrivateEntry(remote) {
    const entry=await this.verifyCatalogEntry(remote);
    requireValue((entry.public===false||entry.public===0)&&entry.name===remote.name&&entry.mime===remote.mimeType,'private_entry_unverified');
    return {...remote,privateEntry:true};
  }
  async verifyContent(identity,sha256) {
    requireValue(typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256),'invalid_file_hash');
    const entry=await this.verifyCatalogEntry(identity);
    requireValue(entry.public===false||entry.public===0,'private_entry_unverified');
    const d=await this.request('/file-entries/'+identity.remoteId+'/verify-integrity',{sha256},120000);
    return {verified:d.verified===true&&typeof d.serverHash==='string'&&d.serverHash.toLowerCase()===sha256};
  }
  async r2PartScope(s,signed) {
    return r2Scope(signed.url,session(s,true).key,signed.partNumber,s.uploadId);
  }
  async r2DownloadScope(s,url) {
    return r2Scope(url,session(s,true).key);
  }
  // R2 has no object ACL. Accept explicit null ONLY for a separately verified
  // bucket scope and a signed first part bound to this exact session/key.
  // Missing, public and other ACLs remain rejected; no personal bytes are sent here.
  async beginPrivateMultipart(file,verifiedR2Scope) {
    const m=metadata(file);
    requireValue(m.size>=PART_BYTES,'invalid_size');partsFor(m.size);
    const d=await this.request('/s3/multipart/create',{...m,parentId:m.parentId??0,relativePath:m.filename});
    const ids=session(d,true);
    const upload={kind:'multipart',...ids,partBytes:PART_BYTES,file:m};
    if(d.acl==='private')return upload;
    if(d.acl===null&&typeof verifiedR2Scope==='string'&&/^[a-f0-9]{64}$/.test(verifiedR2Scope)){
      try{
        const [signed]=await this.signParts(upload,[1]);
        if(await this.r2PartScope(upload,signed)===verifiedR2Scope)return {...upload,r2Scope:verifiedR2Scope};
      }catch{}
    }
    try{await this.abort(ids);}catch{throw Error('non_private_upload');}
    throw Error('non_private_upload_aborted');
  }
  async putPrivatePart(s,part,bytes,verifiedR2Scope) {
    const count=partsFor(s.file?.size);
    requireValue(integer(part)&&part<=count&&bytes instanceof Uint8Array&&bytes.length===Math.min(PART_BYTES,s.file.size-(part-1)*PART_BYTES),'invalid_part_size');
    if(s.r2Scope!==undefined)requireValue(typeof verifiedR2Scope==='string'&&s.r2Scope===verifiedR2Scope&&/^[a-f0-9]{64}$/.test(verifiedR2Scope),'private_r2_policy_changed');
    return observeDrimePart(part,count,bytes.length,async timing=>{
      const [signed]=await this.signParts(s,[part]);
      if(s.r2Scope!==undefined)requireValue(await this.r2PartScope(s,signed)===s.r2Scope,'private_r2_scope_changed');
      timing.signed();
      const r=await this.fetcher(signed.url,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:bytes,redirect:'manual',signal:AbortSignal.timeout(25000)});
      requireValue(r.ok,'provider_http_'+r.status);
      const tag=r.headers.get('ETag');if(r.body)await r.body.cancel().catch(()=>{});
      requireValue(etag(tag),'invalid_part_etag');
      return {PartNumber:part,ETag:tag};
    });
  }
  async quota() {
    const d=await this.request('/user/space-usage?workspaceId=0');
    const quota=normalizeDrimeQuota(d);
    requireValue(quota!==null,'invalid_quota');
    return quota;
  }
  // Official direct upload for small files. Never falls back or retries a mutation.
  async uploadSmall(file, bytes) {
    const m=metadata(file);
    requireValue(m.size<PART_BYTES && bytes instanceof Uint8Array && bytes.byteLength===m.size,'invalid_size');
    requireValue(typeof this.token==='string' && this.token.length>0,'not_configured');
    const form=new FormData();
    form.append('file',new Blob([bytes],{type:m.mime}),m.filename);
    form.append('workspaceId','0');
    form.append('parentId',m.parentId==null?'':String(m.parentId));
    const r=await this.fetcher(API+'/uploads',{
      method:'POST',headers:{Authorization:'Bearer '+this.token,Accept:'application/json'},
      body:form,redirect:'manual',signal:AbortSignal.timeout(12000),
    });
    requireValue(r.ok,'provider_http_'+r.status);
    const d=await r.json();
    requireValue(d?.status==='success','provider_invalid_response');
    const e=d.fileEntry;
    requireValue(integer(e?.id)&&e.name===m.filename&&typeof e.hash==='string'&&/^[A-Za-z0-9_-]{1,512}$/.test(e.hash)&&Number(e.file_size)===m.size,'invalid_registered_entry');
    return {provider:'drime',remoteId:String(e.id),remoteHash:e.hash,name:m.filename,size:m.size,mimeType:m.mime};
  }
  // Authorization probe only: no parts uploaded, no file registered.
  async probeMultipart(file,verifiedR2Scope) {
    const m=metadata(file);
    requireValue(m.size>=PART_BYTES,'invalid_size');
    partsFor(m.size);
    const d=await this.request('/s3/multipart/create',{...m,parentId:m.parentId??0,relativePath:m.filename});
    const ids=session(d,true);
    const acl=['private','public','public-read','public-read-write','authenticated-read','bucket-owner-full-control'].includes(d.acl)?d.acl:d.acl===undefined?'missing':d.acl===null?'null':d.acl===''?'empty':'other';
    let policyReady=acl==='private';
    if(acl==='null'&&typeof verifiedR2Scope==='string'&&/^[a-f0-9]{64}$/.test(verifiedR2Scope)){
      try{
        const upload={kind:'multipart',...ids,partBytes:PART_BYTES,file:m};
        const [signed]=await this.signParts(upload,[1]);
        policyReady=await this.r2PartScope(upload,signed)===verifiedR2Scope;
      }catch{policyReady=false;}
    }
    let aborted=false;
    try {
      await this.abort(ids);
      aborted=true;
    } catch {}
    return {ready:policyReady&&aborted,aborted,acl};
  }
  // Isolated synthetic fixture only; the real upload admission guard remains unchanged.
  async beginSyntheticMultipart(file) { return beginSyntheticMultipart.call(this, file); }
  async putSyntheticPart(s, signed, bytes) { return putSyntheticPart.call(this, s, signed, bytes); }
  async registerSyntheticMultipart(s) { return registerSyntheticMultipart.call(this, s); }
  async checkUnsignedSyntheticObject(s, signed) { return checkUnsignedSyntheticObject.call(this, s, signed); }
  async checkInvalidSyntheticSignature(s, signed) { return checkInvalidSyntheticSignature.call(this, s, signed); }
  async checkAnonymousSyntheticEntry(entry,name) { return checkAnonymousSyntheticEntry.call(this, entry,name); }
  async begin(file) {
    const m=metadata(file);
    if(m.size<PART_BYTES) {
      const d=await this.request('/s3/simple/presign',m);
      requireValue(d.acl==='private','non_private_upload');
      return {kind:'simple',...session(d),url:signedUrl(d.url),file:m};
    }
    partsFor(m.size);
    const d=await this.request('/s3/multipart/create',m);
    requireValue(d.acl==='private','non_private_upload');
    return {kind:'multipart',...session(d,true),partBytes:PART_BYTES,file:m};
  }
  async signParts(s, numbers) {
    const ids=session(s,true), count=partsFor(s.file?.size);
    requireValue(Array.isArray(numbers)&&numbers.length>=1&&numbers.length<=8&&new Set(numbers).size===numbers.length&&numbers.every(n=>integer(n)&&n<=count),'invalid_part_numbers');
    const d=await this.request('/s3/multipart/batch-sign-part-urls',{...ids,partNumbers:numbers});
    requireValue(Array.isArray(d.urls)&&d.urls.length===numbers.length&&new Set(d.urls.map(x=>x.partNumber)).size===numbers.length,'invalid_signed_parts');
    return d.urls.map(x=>{requireValue(numbers.includes(x.partNumber),'unexpected_part');return {partNumber:x.partNumber,url:signedUrl(x.url)};});
  }
  async uploadedParts(s) {
    const ids=session(s,true),count=partsFor(s.file?.size);
    const d=await this.request('/s3/multipart/get-uploaded-parts',ids);
    requireValue(Array.isArray(d.parts)&&d.parts.length<=count,'invalid_uploaded_parts');
    // The provider can list completion receipts without a Size field. The
    // expected size is derived from the session geometry, NOT claimed as a
    // measured remote size. The coordinator still requires every locally
    // acknowledged part, exact last ETag and final SHA-256 verification.
    const number=v=>typeof v==='string'&&/^[1-9][0-9]{0,15}$/.test(v)?Number(v):v;
    const result=d.parts.map(p=>{
      const part=number(p?.PartNumber);
      const tag=etag(p?.ETag)?p.ETag:typeof p?.ETag==='string'&&/^[a-f0-9]{32}$/i.test(p.ETag)?'"'+p.ETag+'"':null;
      const size=integer(part)&&part<=count?Math.min(PART_BYTES,s.file.size-(part-1)*PART_BYTES):0;
      const suppliedSize=p?.Size===undefined?undefined:number(p.Size);
      const valid=size>0&&tag!==null&&(suppliedSize===undefined||suppliedSize===size);
      if(!valid)console.info('DRIME_PART_LIST_SHAPE',JSON.stringify({partValid:size>0,tagValid:tag!==null,sizeField:p?.Size===undefined?'missing':typeof p.Size,sizeMatches:suppliedSize===size}));
      requireValue(valid,'invalid_uploaded_part');
      return {PartNumber:part,ETag:tag,Size:size};
    }).sort((a,b)=>a.PartNumber-b.PartNumber);
    requireValue(new Set(result.map(x=>x.PartNumber)).size===result.length,'invalid_uploaded_parts');
    return result;
  }
  async complete(s,parts) {
    const ids=session(s,true),count=partsFor(s.file?.size);
    requireValue(Array.isArray(parts)&&parts.length===count,'incomplete_upload');
    const sorted=[...parts].sort((a,b)=>a.PartNumber-b.PartNumber);
    requireValue(sorted.every((p,i)=>p.PartNumber===i+1&&etag(p.ETag)),'invalid_completion_parts');
    await this.request('/s3/multipart/complete',{...ids,parts:sorted.map(({PartNumber,ETag})=>({PartNumber,ETag}))});
    return {bytesComplete:true};
  }
  // The direct V2 client has a 175s read / 180s call deadline. Allow the
  // registration mutation to finish before treating its receipt as ambiguous.
  // Preserve the 12s deadline for all other calls and older upload modes.
  async observeRegistration(kind,s,operation) {
    if(s?.version!==2)return operation(()=>{});
    const start=Date.now();
    let reason='response';
    try {
      return await operation(value=>{reason=value;});
    } catch(error) {
      const message=typeof error?.message==='string'?error.message:'';
      reason=error?.name==='TimeoutError'||error?.name==='AbortError'?'timeout':
        /^provider_http_[1-5][0-9]{2}$/.test(message)?message:
        ['provider_invalid_response','invalid_registered_entry'].includes(message)?message:'provider_error';
      throw error;
    } finally {
      // All reasons are fixed categories. Never print file names, IDs, hashes,
      // URLs, credentials, provider response bodies, or raw exceptions.
      console.info('DRIME_REGISTRATION_RESULT',JSON.stringify({kind,reason,elapsedMs:Date.now()-start}));
    }
  }
  async register(s, fileHash) {
    return this.observeRegistration('register',s,async report=>{
      const {key}=session(s);
      const m=s.file;
      requireValue(m?.workspaceId===0,'invalid_workspace');
      metadata({name:m.filename,size:m.size,mime:m.mime,parentId:m.parentId});
      requireValue(typeof fileHash==='string'&&/^[a-f0-9]{64}$/.test(fileHash),'invalid_file_hash');
      const d=await this.request('/s3/entries',{filename:key.split('/').pop(),size:m.size,clientName:m.filename,clientMime:m.mime,clientExtension:m.extension,workspaceId:0,parentId:m.parentId??0,relativePath:m.filename,fileHash},s?.version===2?45000:12000);
      const e=d.fileEntry;
      requireValue(integer(e?.id)&&typeof e.hash==='string'&&/^[A-Za-z0-9_-]{1,512}$/.test(e.hash)&&e.file_size===m.size,'invalid_registered_entry');
      report('receipt');
      return {provider:'drime',remoteId:String(e.id),remoteHash:e.hash,name:m.filename,size:m.size,mimeType:m.mime};
    });
  }
  // Recovery only after Drime reports that a content hash is absent.
  // The search can find a registered object whose hash was not indexed.
  // It can never prove that registration is safe to repeat.
  async findRegistrationByExactObject(m,filename,sha256,report) {
    const reject=reason=>{report(reason);return null;};
    // Do not send an ambiguous search expression or expand into a folder scan.
    if(typeof m.filename!=='string'||m.filename.length>255||/["\\\x00-\x1f]/.test(m.filename))
      return reject('name_search_unsupported');
    const r=await this.fetcher(API+'/drive/file-entries?workspaceId=0&pageId=search&perPage=50&page=1&query='+encodeURIComponent('name:"'+m.filename+'"'),{
      method:'GET',headers:{Authorization:'Bearer '+this.token,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8000)
    });
    if(!r.ok||!r.body){await r.body?.cancel().catch(()=>{});return reject('name_search_unavailable');}
    const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let text='',size=0;
    try{
      for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512*1024)return reject('name_search_limit');text+=decoder.decode(value,{stream:true});}
      text+=decoder.decode();
    }finally{await reader.cancel().catch(()=>{});}
    let page;try{page=JSON.parse(text);}catch{return reject('name_search_shape');}
    if(page?.current_page!==1||page.last_page!==1||!Array.isArray(page.data)||page.data.length>50)
      return reject('name_search_limit');
    const seen=new Set(),candidates=[];
    for(const row of page.data){
      if(!row||!integer(row.id)||typeof row.name!=='string'||seen.has(row.id)||
        !row.name.toLowerCase().includes(m.filename.toLowerCase()))return reject('name_search_shape');
      seen.add(row.id);
      if(row.name!==m.filename||row.file_size!==m.size||row.workspace_id!==0||
        (row.file_name!==undefined&&row.file_name!==filename))continue;
      // Exclude explicit conflicts but allow a partial listing: the model has
      // to supply exact private identity and live evidence.
      if((row.public!==undefined&&row.public!==false&&row.public!==0)||
        deletionConflict(deletionEvidence(row))||
        (row.file_hash!=null&&row.file_hash!==sha256))continue;
      candidates.push(row);
    }
    if(!candidates.length)return reject('name_search_not_found');
    if(candidates.length>3)return reject('name_search_ambiguous');
    const matches=(await Promise.all(candidates.map(async hit=>{
      const model=(await this.request('/file-entries/'+hit.id+'/model?workspaceId=0',undefined,8000)).fileEntry;
      if(!model||model.id!==hit.id||model.file_name!==filename||model.workspace_id!==0||
        model.name!==m.filename||model.file_size!==m.size||model.mime!==m.mime||
        !(model.public===false||model.public===0)||!confirmedLive(deletionEvidence(hit),deletionEvidence(model))||
        (model.file_hash!=null&&model.file_hash!==sha256)||
        typeof model.hash!=='string'||!/^[A-Za-z0-9_-]{1,512}$/.test(model.hash)||
        (hit.hash!==undefined&&hit.hash!==model.hash))return null;
      return {hit,model};
    }))).filter(Boolean);
    if(matches.length!==1)return reject(matches.length?'name_search_ambiguous':'object_not_found');
    return matches[0];
  }
  // Recover a lost registration reply, not a missing registration.
  // The hash lookup is read-only; its result alone is NOT identity proof.
  async findRegisteredMultipart(s,sha256,known) {
    return this.observeRegistration('proof',s,async report=>{
      const reject=reason=>{report(reason);return null;};
      const {key}=session(s,true),m=s.file;
      requireValue(m?.workspaceId===0&&/^[a-f0-9]{64}$/.test(sha256),'invalid_file_hash');
      const filename=key.split('/').pop();
      // A durable registration reply already pins the exact object. Prefer its
      // model, not the possibly non-unique content-hash search. Require explicit
      // live markers; incomplete models retain the existing two-source proof.
      let model,hit;
      if(known!==undefined){
        if(typeof known?.remoteId!=='string'||! /^[1-9][0-9]*$/.test(known.remoteId)||!integer(Number(known.remoteId))||
          typeof known.remoteHash!=='string'||! /^[A-Za-z0-9_-]{1,512}$/.test(known.remoteHash)||
          known.size!==m.size||known.name!==m.filename||known.mimeType!==m.mime)return reject('receipt_shape');
        model=(await this.request('/file-entries/'+known.remoteId+'/model?workspaceId=0')).fileEntry;
        if(!model||model.id!==Number(known.remoteId)||model.hash!==known.remoteHash||model.file_name!==filename||
          model.workspace_id!==0||model.name!==m.filename||model.file_size!==m.size||model.mime!==m.mime||
          !(model.public===false||model.public===0)||deletionConflict(deletionEvidence(model))||
          (model.file_hash!==undefined&&model.file_hash!==sha256))return reject('receipt_model_mismatch');
        if(confirmedLive(deletionEvidence(model),deletionEvidence(model)))
          hit=model;
      }
      if(!hit){
        const lookup=await this.request('/file-entries/hash/check',{fileHash:sha256,workspaceId:0});
        hit=lookup.entry;
        if(lookup.exists===false&&known===undefined&&s.version===2){
          const found=await this.findRegistrationByExactObject(m,filename,sha256,report);
          if(!found)return null;
          ({hit,model}=found);
        }else{
          if(lookup.exists===false)return reject('hash_not_found');
          if(lookup.exists!==true||!integer(hit?.id)||hit.file_hash!==sha256||hit.workspace_id!==0||hit.file_size!==m.size||hit.name!==m.filename||
            (known!==undefined&&String(hit.id)!==known.remoteId))return reject('hash_entry_mismatch');
          if(!model)model=(await this.request('/file-entries/'+hit.id+'/model?workspaceId=0')).fileEntry;
        }
      }
      if(!model||model.id!==hit.id||model.file_name!==filename||model.workspace_id!==0||
        model.name!==m.filename||model.file_size!==m.size||model.mime!==m.mime||
        !(model.public===false||model.public===0)||!confirmedLive(deletionEvidence(hit),deletionEvidence(model))||
        typeof model.hash!=='string'||!/^[A-Za-z0-9_-]{1,512}$/.test(model.hash))return reject('object_model_mismatch');
      // Exact object UUID plus content proof. A matching name/hash belonging
      // to another upload is never adopted. Never repeat POST /s3/entries.
      const result=await this.request('/file-entries/'+model.id+'/verify-integrity',{sha256},120000);
      if(result.verified!==true||typeof result.serverHash!=='string'||result.serverHash.toLowerCase()!==sha256)return reject('integrity_unconfirmed');
      report('verified');
      return {provider:'drime',remoteId:String(model.id),remoteHash:model.hash,name:m.filename,size:m.size,mimeType:m.mime,privateEntry:true};
    });
  }
  async abort(s) {
    await this.request('/s3/multipart/abort',session(s,true));
    return {aborted:true};
  }
  async download(hash,range,onSignedDownload,streaming=false) {
    requireValue(typeof this.token==='string'&&this.token.length>0,'not_configured');
    requireValue(typeof hash==='string'&&/^[A-Za-z0-9_-]{1,512}$/.test(hash),'invalid_file_hash');
    requireValue(range===undefined||typeof range==='string'&&/^bytes=(?:\d+-\d*|-\d+)$/.test(range),'invalid_range');
    let target=API+'/file-entries/download/'+encodeURIComponent(hash);
    for(let hop=0;hop<=3;hop++){
      // Only the original authenticated API request receives the long-lived token.
      const headers={...(hop===0?{Authorization:'Bearer '+this.token}:{}),...(range?{Range:range}:{})};
      // Original delivery is a stream, just like the Google proxy. Bound only
      // time to response headers; do not abort the body at a fixed 12 seconds.
      // Other callers (verification and bounded derivatives) retain their deadline.
      const controller=streaming?new AbortController():null;
      const timeout=controller?setTimeout(()=>controller.abort(),12000):null;
      let r;
      try{r=await this.fetcher(target,{method:'GET',headers,redirect:'manual',signal:controller?.signal??AbortSignal.timeout(12000)});}
      finally{if(timeout!==null)clearTimeout(timeout);}
      if(![301,302,303,307,308].includes(r.status)){
        requireValue(r.ok,'provider_http_'+r.status);
        if(typeof onSignedDownload==='function'&&hop>0){
          const u=new URL(target);
          if(u.hostname.endsWith('.r2.cloudflarestorage.com')&&u.searchParams.has('X-Amz-Signature')&&!u.searchParams.has('uploadId')&&!u.searchParams.has('partNumber'))onSignedDownload(target);
        }
        return r;
      }
      const location=r.headers?.get('Location');
      if(r.body) await r.body.cancel().catch(()=>{});
      requireValue(hop<3,'download_redirect_limit');
      requireValue(typeof location==='string'&&location.length>0&&location.length<=16384,'download_redirect_missing');
      let next;
      try{next=new URL(location,target);}catch{throw Error('download_redirect_invalid');}
      const host=next.hostname;
      const drime=host==='drime.cloud'||host.endsWith('.drime.cloud');
      const r2=host.endsWith('.r2.cloudflarestorage.com')&&next.searchParams.has('X-Amz-Signature');
      requireValue(next.protocol==='https:'&&!next.username&&!next.password&&!next.port&&!next.hash&&(drime||r2),'download_redirect_untrusted');
      target=next.href;
    }
    throw Error('download_redirect_limit');
  }
}
