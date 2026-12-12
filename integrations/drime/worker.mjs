import { WorkerEntrypoint } from 'cloudflare:workers';
import { DrimeTransport, PART_BYTES, normalizeDrimeQuota } from './transport.mjs';
import { probeStoredThumbnail } from './thumbnail-probe.mjs';
import { runDisplayLiveProbe } from './display-probe.mjs';
import { createDirectProvider } from './direct/provider.mjs';
import { canonicalInlineMime } from './delivery.ts';

let displayDiagnosticBusy=false;

function diagnostic(reason, httpStatus) {
  // Fixed categories and status only: no body, URL, account identifiers or credentials.
  console.info('DRIME_QUOTA_RESULT', JSON.stringify({ reason, ...(Number.isInteger(httpStatus) ? { httpStatus } : {}) }));
  return { connected: false, error: reason };
}

// Read-only HTTP backpressure. Mutating transports do not use this wrapper.
function drimeReadTransport(token) {
  return new DrimeTransport(token, async (input, init) => {
    const response = await fetch(input, init);
    if (response.status !== 429) return response;
    const raw = response.headers.get('retry-after');
    const seconds = raw && /^\d+$/.test(raw) ? Number(raw) : raw ? Math.ceil((Date.parse(raw) - Date.now()) / 1000) : 60;
    if (response.body) await response.body.cancel().catch(() => {});
    const error = new Error('provider_http_429');
    error.retryAfter = Math.max(1, Math.min(3600, Number.isFinite(seconds) ? seconds : 60));
    throw error;
  });
}

// Read-path telemetry only. Never log private names, URLs, tokens, IDs or bytes.
async function observeDrimeRead(kind, operation) {
  const start = Date.now();
  let response, reason = 'response';
  try { response = await operation(); }
  catch (error) {
    const m = typeof error?.message === 'string' ? error.message : '';
    reason = /^provider_http_[1-5][0-9]{2}$/.test(m) || ['catalog_identity_mismatch','invalid_catalog_identity','invalid_thumbnail_identity','thumbnail_identity_mismatch','private_entry_unverified','provider_invalid_response','download_redirect_limit','download_redirect_missing','download_redirect_invalid','download_redirect_untrusted','invalid_signed_url','invalid_file_hash','invalid_range'].includes(m) ? m : error?.name === 'TimeoutError' ? 'timeout' : error?.name === 'AbortError' ? 'aborted' : 'read_exception';
    const upstream=/^provider_http_(401|403|404|408|500|502|503|504)$/.exec(m);
    response = m === 'provider_http_429' ? new Response(null, { status: 429, headers: { 'retry-after': String(error.retryAfter || 60) } })
      : new Response(null, { status: upstream?Number(upstream[1]):reason==='timeout'?504:502 });
  }
  console.info('DRIME_READ_RESULT', JSON.stringify({kind,status:response.status,reason,elapsedMs:Date.now()-start}));
  return response;
}

// Only generated non-sensitive bytes may use the experimental multipart path.
async function testSyntheticMultipart(transport, smallVideo, name, digest) {
  const bytes=new Uint8Array(PART_BYTES+64);
  bytes.set(smallVideo);
  const box=new DataView(bytes.buffer,smallVideo.length,8);
  box.setUint32(0,bytes.length-smallVideo.length);
  bytes.set([102,114,101,101],smallVideo.length+4); // valid MP4 free box
  const result={ok:false,stage:'create',cleaned:false,acl:'unknown',privateEntry:false,unsignedBlocked:false,rangeVerified:false};
  let session=null,entry=null,completed=false,completionAttempted=false,privateScope=null;
  try {
    session=await transport.beginSyntheticMultipart({name,size:bytes.length,mime:'video/mp4'});
    result.acl=session.acl;
    result.stage='sign';
    const signed=(await transport.signParts(session,[1,2])).sort((x,y)=>x.partNumber-y.partNumber);
    result.stage='parts';
    const parts=[];
    for(const p of signed)parts.push(await transport.putSyntheticPart(session,p,bytes.subarray((p.partNumber-1)*PART_BYTES,p.partNumber*PART_BYTES)));
    result.stage='complete';
    completionAttempted=true;
    await transport.complete(session,parts);
    completed=true;
    result.stage='register';
    entry=await transport.registerSyntheticMultipart(session);
    result.privateEntry=entry.privateEntry;
    result.stage='privacy';
    const anonymous=await transport.checkAnonymousSyntheticEntry(entry,name);
    result.anonymousBlocked=anonymous.blocked;
    result.anonymousStatus=anonymous.status;
    // Verify integrity independently of the privacy result. Never return personal data.
    result.stage='download';
    let downloadTarget;
    const response=await transport.download(entry.remoteHash,undefined,url=>{downloadTarget=url;});
    const reader=response.body?.getReader();
    if(!reader)throw Error('empty_download');
    const downloaded=new Uint8Array(bytes.length);
    let offset=0;
    try {
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        if(offset+value.length>downloaded.length)throw Error('oversized_download');
        downloaded.set(value,offset);offset+=value.length;
      }
    } finally {await reader.cancel().catch(()=>{});}
    if(offset!==bytes.length||await digest(downloaded)!==await digest(bytes))throw Error('integrity_failed');
    result.stage='range';
    const start=PART_BYTES;
    const partial=await transport.download(entry.remoteHash,'bytes='+start+'-'+(bytes.length-1));
    if(partial.status!==206||partial.headers.get('Content-Range')!=='bytes '+start+'-'+(bytes.length-1)+'/'+bytes.length){
      if(partial.body)await partial.body.cancel().catch(()=>{});
      throw Error('range_not_supported');
    }
    const rr=partial.body?.getReader();
    if(!rr)throw Error('empty_download');
    const tail=new Uint8Array(64);let off=0;
    try{for(;;){const {done,value}=await rr.read();if(done)break;if(off+value.length>64)throw Error('oversized_download');tail.set(value,off);off+=value.length;}}
    finally{await rr.cancel().catch(()=>{});}
    if(off!==64||await digest(tail)!==await digest(bytes.subarray(start)))throw Error('integrity_failed');
    result.rangeVerified=true;
    result.stage='privacy';
    // Compare against the exact R2 GET target that just returned verified bytes.
    // No signed URL leaves this local invocation.
    if(downloadTarget){
      const unsigned=await transport.checkUnsignedSyntheticObject(session,{url:downloadTarget});
      result.unsignedBlocked=unsigned.blocked;
      result.unsignedStatus=unsigned.status;
      result.unsignedErrorKind=unsigned.errorKind;
      // A generic 400 is not a stand-alone authentication proof. A rejected
      // altered signature supplies an independent negative control against
      // the very same GET that returned hash-verified content.
      if(!unsigned.blocked&&unsigned.status===400){
        const invalid=await transport.checkInvalidSyntheticSignature(session,{url:downloadTarget});
        result.invalidSignatureBlocked=invalid.blocked;
        result.invalidSignatureStatus=invalid.status;
      }
    }else result.unsignedErrorKind='no_signed_r2_download_observed';
    const directAccessDenied=result.unsignedBlocked||(result.unsignedStatus===400&&result.invalidSignatureBlocked===true);
    if(!result.privateEntry||!directAccessDenied||!result.anonymousBlocked)throw Error('privacy_not_verified');
    result.ok=true;result.stage='verified';
    // A successful synthetic transfer may certify only the exact R2 endpoint
    // used for both signed upload parts and the hash-verified download.
    if(session.acl==='null'&&downloadTarget){
      try{
        const model=await transport.verifyCatalogEntry({...entry,size:bytes.length});
        const scopes=await Promise.all(signed.map(p=>transport.r2PartScope(session,p)));
        const downloadScope=await transport.r2DownloadScope(session,downloadTarget);
        if((model.public===false||model.public===0)&&model.name===name&&model.mime==='video/mp4'&&scopes.every(v=>v===downloadScope))privateScope=downloadScope;
      }catch{}
    }
  }catch(error){
    const code=error?.message;
    result.failureCode=typeof code==='string'&&/^(provider_http_[1-5][0-9]{2}|provider_invalid_response|invalid_key|invalid_signed_url|invalid_upload_id|invalid_signed_parts|unexpected_part|invalid_part_etag|invalid_registered_entry|invalid_test_fixture|privacy_not_verified|integrity_failed|range_not_supported|empty_download|oversized_download|download_redirect_[a-z]+)$/.test(code)?code:'runtime_or_network';
  }finally{
    if(entry&&entry.name===name&&/^[1-9][0-9]*$/.test(entry.remoteId)&&Number.isSafeInteger(Number(entry.remoteId))){
      try{result.cleaned=(await transport.deleteVerifiedEntry({...entry,size:bytes.length})).deleted===true;}catch{}
    }else if(session&&!completionAttempted){
      try{await transport.abort(session);result.cleaned=true;}catch{}
    }
    // Completed/ambiguous unregistered object: never delete an unknown ID or retry completion.
    result.completed=completed;
  }
  if(result.ok&&result.cleaned&&privateScope)result.privateScope=privateScope;
  console.info('DRIME_MULTIPART_TEST',JSON.stringify(result));
  return result;
}

// Internal RPC only. No public request can access the provider or its token.
export default class DrimeStorage extends WorkerEntrypoint {
  fetch() { return new Response('Not found', { status: 404 }); }

  // Private service binding only; the parent resolves the hash from its authorized catalog.
  async readMedia(remoteHash, range) {
    const token = this.env.DRIME_API_TOKEN?.trim();
    return observeDrimeRead('media', () => token ? drimeReadTransport(token).download(remoteHash, range, undefined, true) : new Response(null, { status: 503 }));
  }

  async resolveOriginal(identity,mode) {
    const token=this.env.DRIME_API_TOKEN?.trim();
    if(mode==='thumbnail')return observeDrimeRead('direct-thumbnail',async()=>{
      if(!token)return new Response(null,{status:503});
      const r=await drimeReadTransport(token).readDirectThumbnail(identity,canonicalInlineMime);
      if(r.status!==200)return r;
      const headers=new Headers(r.headers);headers.set('x-hn-drime-direct-thumbnail','1');
      return new Response(r.body,{status:r.status,headers});
    });
    return observeDrimeRead('original-identity',async()=>token?Response.json(await drimeReadTransport(token).resolveOriginal(identity)):new Response(null,{status:503}));
  }

  async readThumbnail(identity) {
    const token = this.env.DRIME_API_TOKEN?.trim();
    return observeDrimeRead('thumbnail', () => token ? drimeReadTransport(token).readThumbnail(identity) : new Response(null, { status: 503 }));
  }

  // Internal read capability, not routed from the public app until the
  // durable sidecar lifecycle is implemented.
  async readStoredThumbnail(original,thumbnail) {
    const token = this.env.DRIME_API_TOKEN?.trim();
    return observeDrimeRead('stored-thumbnail', () => token ? drimeReadTransport(token).readStoredThumbnail(original,thumbnail,undefined,(stage,status)=>console.info('DRIME_THUMB_STAGE',JSON.stringify({stage,status}))) : new Response(null, { status: 503 }));
  }

  async readStoredDisplay(original,preview) {
    const token=this.env.DRIME_API_TOKEN?.trim();
    return observeDrimeRead('stored-display',()=>token?drimeReadTransport(token).readStoredDisplay(original,preview,preview.sha256):new Response(null,{status:503}));
  }
  // Internal RPC only; the catalog resolves identity from its durable claim.
  // The parent route is gated OFF in production; no automatic recovery.
  async findThumbnailReceipt(original,intent) {
    return new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()).findThumbnailReceipt(original,intent);
  }
  async findDisplayReceipt(original,intent) {
    return new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()).findDisplayReceipt(original,intent);
  }
  async verifyDisplayReceipt(original,remote,sha256) {
    return new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()).verifyDisplayReceipt(original,remote,sha256);
  }
  async deleteDisplayEntry(original,preview) {
    return new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()).deleteDisplayEntry(original,preview);
  }
  async deleteCatalogEntry(identity) {
    const transport=new DrimeTransport(this.env.DRIME_API_TOKEN?.trim());
    return transport.deleteVerifiedEntry(identity);
  }
  async confirmCatalogAbsence(identity) {
    const transport=new DrimeTransport(this.env.DRIME_API_TOKEN?.trim());
    return transport.confirmEntryAbsent(identity);
  }
  // Direct-v2 private service binding only; separate feature flag defaults off.
  // Never expose bearer URLs through fetch() or invoke from a legacy journal.
  async directV2Start(file,partBytes,prepareFirstWindow=false) {
    return createDirectProvider(new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()),{enabled:this.env.DRIME_DIRECT_V2_ENABLED,scope:this.env.DRIME_R2_PRIVATE_SCOPE}).start(file,partBytes,prepareFirstWindow);
  }
  async directV2Sign(session,numbers) {
    return createDirectProvider(new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()),{enabled:this.env.DRIME_DIRECT_V2_ENABLED,scope:this.env.DRIME_R2_PRIVATE_SCOPE}).sign(session,numbers);
  }
  async directV2List(session) {
    return createDirectProvider(new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()),{enabled:this.env.DRIME_DIRECT_V2_ENABLED,scope:this.env.DRIME_R2_PRIVATE_SCOPE}).list(session);
  }
  async directV2Complete(session,parts,mode) {
    return createDirectProvider(new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()),{enabled:this.env.DRIME_DIRECT_V2_ENABLED,scope:this.env.DRIME_R2_PRIVATE_SCOPE}).complete(session,parts,mode);
  }
  async directV2Abort(session) {
    return createDirectProvider(new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()),{enabled:this.env.DRIME_DIRECT_V2_ENABLED,scope:this.env.DRIME_R2_PRIVATE_SCOPE}).abort(session);
  }
  async startMultipart(file) {
    const transport=new DrimeTransport(this.env.DRIME_API_TOKEN?.trim());
    try{return await transport.beginPrivateMultipart(file,this.env.DRIME_R2_PRIVATE_SCOPE);}
    catch(error){if(error?.message==='non_private_upload_aborted')return {rejected:true};throw error;}
  }
  async sendPart(session,part,buffer) {
    const transport=new DrimeTransport(this.env.DRIME_API_TOKEN?.trim());
    return transport.putPrivatePart(session,part,new Uint8Array(buffer),this.env.DRIME_R2_PRIVATE_SCOPE);
  }
  async getParts(session) {
    try{return await new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()).uploadedParts(session);}
    catch(error){
      const message=error?.message;
      const reason=typeof message==='string'&&/^(provider_http_[1-5][0-9]{2}|provider_invalid_response|invalid_uploaded_parts|invalid_uploaded_part|invalid_key|invalid_upload_id|invalid_size)$/.test(message)?message:'runtime_or_network';
      console.info('DRIME_PART_LIST_RESULT',JSON.stringify({ok:false,reason}));
      throw Error(reason);
    }
  }
  async finishMultipart(session,parts) {
    return new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()).complete(session,parts);
  }
  async registerMultipart(session,sha256) {
    const transport=new DrimeTransport(this.env.DRIME_API_TOKEN?.trim());
    return transport.register(session,sha256);
  }
  async findRegisteredMultipart(session,sha256,known) {
    return new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()).findRegisteredMultipart(session,sha256,known);
  }
  async storeSmall(file,buffer) {
    const transport=new DrimeTransport(this.env.DRIME_API_TOKEN?.trim());
    return transport.uploadSmall(file,new Uint8Array(buffer));
  }
  async verifyStored(identity,sha256) {
    const transport=new DrimeTransport(this.env.DRIME_API_TOKEN?.trim());
    await transport.verifyPrivateEntry(identity);
    return transport.verifyContent(identity,sha256);
  }
  async abortMultipart(session) {
    return new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()).abort(session);
  }

  // No caller bytes, remote IDs, or URLs. Separate from personal file admission.
  async testReadiness() {
    const token=this.env.DRIME_API_TOKEN?.trim();
    if(!token)return {ok:false,reason:'not_configured'};
    const transport=new DrimeTransport(token);
    const name='HAVANA-DRIME-TEST-'+crypto.randomUUID()+'.jpg';
    const bytes=Uint8Array.from(atob('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCACAAIADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAME/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8ArgGZYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//9k='),c=>c.charCodeAt(0));
    const result={ok:false,photoUploaded:false,identity:false,privateEntry:false,integrity:false,thumbnail:false,cleaned:false,acl:'unverified',multipartAborted:false};
    const failure=(e)=>typeof e?.message==='string'&&/^(provider_http_[1-5][0-9]{2}|catalog_identity_mismatch|invalid_catalog_identity|invalid_signed_url|private_entry_unverified|provider_invalid_response|drime_delete_unconfirmed|invalid_registered_entry|invalid_size|invalid_name|invalid_mime)$/.test(e.message)?e.message:'runtime_or_network';
    let entry=null;
    try {
      entry=await transport.uploadSmall({name,size:bytes.length,mime:'image/jpeg'},bytes);
      result.photoUploaded=true;
      const model=await transport.verifyCatalogEntry(entry);
      result.identity=true;
      result.privateEntry=model.public===false||model.public===0;
      result.mimeMatches=model.mime==='image/jpeg';
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
      try{result.integrity=(await transport.verifyContent(entry,hash)).verified===true;}catch(e){result.integrity=false;result.integrityError=failure(e);}
      try{
        const thumbnail=await transport.readThumbnail(entry);
        result.thumbnailStatus=thumbnail.status;
        result.thumbnail=thumbnail.status===200&&Number(thumbnail.headers.get('content-length'))>0;
        if(thumbnail.body)await thumbnail.body.cancel().catch(()=>{});
      }catch(e){result.thumbnail=false;result.thumbnailError=failure(e);}
      if(!result.thumbnail&&result.privateEntry&&result.integrity){
        result.storedThumbnail=await probeStoredThumbnail(transport,entry,bytes);
      }
    }catch(e){result.reason='photo_verification_failed';result.photoError=failure(e);}
    finally{
      if(entry?.name===name){
        try{result.cleaned=(await transport.deleteVerifiedEntry(entry)).deleted===true;}catch(e){result.cleaned=false;result.cleanupError=failure(e);}
      }
    }
    // Check the documented ACL without transferring any bytes to the new session.
    try{
      const probe=await transport.probeMultipart({name:'HAVANA-DRIME-TEST-'+crypto.randomUUID()+'.mp4',size:PART_BYTES+64,mime:'video/mp4'},this.env.DRIME_R2_PRIVATE_SCOPE);
      result.acl=probe.acl;
      result.multipartPolicyReady=probe.ready===true;
      result.multipartAborted=probe.aborted;
    }catch(e){result.reason='multipart_probe_failed';result.multipartError=failure(e);}
    result.thumbnailReady=result.thumbnail===true||(result.storedThumbnail?.verified===true&&result.storedThumbnail.cleaned===true);
    result.ok=result.photoUploaded&&result.identity&&result.privateEntry&&result.mimeMatches&&result.integrity&&result.thumbnailReady&&result.cleaned&&result.multipartPolicyReady===true&&result.multipartAborted;
    console.info('DRIME_READINESS_TEST',JSON.stringify(result));
    return result;
  }

  // Explicit, private smoke test: never takes caller-supplied bytes or entry IDs.
  async testStorage() {
    // Existing authenticated app button now runs the final readiness check.
    // Do not repeat the already-approved 5 MiB transfer on every tap.
    // Manual authenticated smoke only; no background or personal upload.
    if(displayDiagnosticBusy)return {ok:false,stage:'transfer',cleaned:false};
    displayDiagnosticBusy=true;
    try{
      const result=await this.testReadiness();
      const readyCleaned=result.cleaned===true&&result.multipartAborted===true&&result.storedThumbnail?.cleaned!==false;
      if(!result.ok||!readyCleaned){
        const outcome={ok:false,stage:result.reason==='not_configured'?'configuration':result.integrity?'transfer':'integrity',cleaned:readyCleaned};
        console.info('DRIME_STORAGE_TEST',JSON.stringify(outcome));return outcome;
      }
      const hd=await runDisplayLiveProbe(new DrimeTransport(this.env.DRIME_API_TOKEN?.trim()));
      console.info('DRIME_C13_LIVE_QA',JSON.stringify(hd));
      const outcome={ok:hd.ok===true,stage:hd.ok?'verified':'integrity',cleaned:readyCleaned&&hd.cleaned===true};
      console.info('DRIME_STORAGE_TEST',JSON.stringify(outcome));return outcome;
    }finally{displayDiagnosticBusy=false;}
  }

  // Retain the isolated synthetic transfer regression for private RPC diagnostics.
  async testTransfer() {
    const token = this.env.DRIME_API_TOKEN?.trim();
    if (!token) return { ok: false, stage: 'configuration', cleaned: false };
    const transport = new DrimeTransport(token);
    const bytes = Uint8Array.from(atob('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMVbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAkB0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAACAAAAAgAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAAAAABAAAAAAG4bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAQABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABY21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAASNzdGJsAAAAv3N0c2QAAAAAAAAAAQAAAK9hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAACAAIABIAAAASAAAAAAAAAABFUxhdmM2MS4xOS4xMDEgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANWF2Y0MBZAAK/+EAGGdkAAqs2UlsBEAAAAMAQAAAAwCDxIllgAEABmjr48siwP34+AAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAAWUAAAAMgAAAAYc3R0cwAAAAAAAAABAAAAAQAAQAAAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAEAAAABAAAAFHN0c3oAAAAAAAAAGQAAAAEAAAAUc3RjbwAAAAAAAAABAAADRQAAAGF1ZHRhAAAAWW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALGlsc3QAAAAkqXRvbwAAABxkYXRhAAAAAQAAAABMYXZmNjEuNy4xMDMAAAAIZnJlZQAAACFtZGF0AAAAFWWIhAAV//73ye/Apuvb3rW/YAEA+Q=='), c => c.charCodeAt(0));
    const digest = async data => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), b => b.toString(16).padStart(2,'0')).join('');
    const name = 'HAVANA-DRIME-TEST-' + crypto.randomUUID() + '.mp4';
    let stage = 'presign', entry = null, cleaned = false, ok = false, failureCode = null, rangeVerified = false;
    try {
      const hash = await digest(bytes);
      // The presign response failed the private-ACL requirement. Keep that guard.
      // Test the independently documented small-file endpoint with synthetic bytes only.
      stage = 'transfer';
      entry = await transport.uploadSmall({ name, size: bytes.length, mime: 'video/mp4', parentId: null }, bytes);
      stage = 'download';
      const response = await transport.download(entry.remoteHash);
      // Read a bounded amount; a malformed response cannot consume unbounded memory.
      const reader = response.body?.getReader();
      if (!reader) throw Error('empty_download');
      let offset = 0;
      const downloaded = new Uint8Array(bytes.length);
      try {
        for (;;) {
          const {done,value} = await reader.read();
          if (done) break;
          if (offset + value.length > bytes.length) throw Error('oversized_download');
          downloaded.set(value, offset); offset += value.length;
        }
      } finally { await reader.cancel().catch(() => {}); }
      stage = 'integrity';
      if (offset !== bytes.length || await digest(downloaded) !== hash) throw Error('integrity_failed');
      // A complete download alone does not establish video seeking support.
      stage = 'range';
      const start = bytes.length - 64;
      const partial = await transport.download(entry.remoteHash, 'bytes=' + start + '-' + (bytes.length - 1));
      if (partial.status !== 206 || partial.headers.get('Content-Range') !== 'bytes ' + start + '-' + (bytes.length - 1) + '/' + bytes.length) {
        if (partial.body) await partial.body.cancel().catch(() => {});
        throw Error('range_not_supported');
      }
      const partialReader = partial.body?.getReader();
      if (!partialReader) throw Error('empty_download');
      const tail = new Uint8Array(64);
      let tailOffset = 0;
      try {
        for (;;) {
          const {done,value} = await partialReader.read();
          if (done) break;
          if (tailOffset + value.length > tail.length) throw Error('oversized_download');
          tail.set(value, tailOffset); tailOffset += value.length;
        }
      } finally { await partialReader.cancel().catch(() => {}); }
      if (tailOffset !== tail.length || await digest(tail) !== await digest(bytes.slice(start))) throw Error('integrity_failed');
      rangeVerified = true;
      ok = true;
      stage = 'verified';
    } catch (error) {
      // Only fixed internal categories or HTTP status, never a provider message or URL.
      const code = error?.message;
      failureCode = error?.name === 'TypeError' && /illegal invocation|incorrect .this. reference/i.test(code || '') ? 'invalid_fetch_receiver' : typeof code === 'string' && /^(provider_http_[1-5][0-9]{2}|provider_invalid_response|not_configured|invalid_name|invalid_size|invalid_mime|invalid_extension|invalid_parent|invalid_key|non_private_upload|invalid_signed_url|invalid_workspace|invalid_file_hash|invalid_registered_entry|download_redirect_limit|download_redirect_missing|download_redirect_invalid|download_redirect_untrusted|range_not_supported|empty_download|oversized_download|integrity_failed)$/.test(code) ? code : error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network_or_runtime_error';
      // No automatic repeat of presign, upload or registration after ambiguous failure.
    } finally {
      // Only the ID returned by registering this invocation's own synthetic file.
      if (entry && entry.name === name && /^[1-9][0-9]*$/.test(entry.remoteId) && Number.isSafeInteger(Number(entry.remoteId))) {
        try {
          await transport.request('/file-entries/delete', { entryIds: [Number(entry.remoteId)], deleteForever: true });
          cleaned = true;
        } catch {}
      }
    }
    const result = { ok, stage, cleaned };
    // The small-file workflow stays independent; attempt multipart only after its cleanup.
    const multipart=ok&&cleaned?await testSyntheticMultipart(transport,bytes,name.replace('.mp4','-multipart.mp4'),digest):null;
    console.info('DRIME_VIDEO_TEST', JSON.stringify({ ...result, rangeVerified, ...(failureCode ? { failureCode } : {}), multipart }));
    const overall=multipart?{ok:multipart.ok&&multipart.cleaned,stage:multipart.ok&&multipart.cleaned?'verified':'transfer',cleaned:multipart.cleaned,...(multipart.privateScope?{privateScope:multipart.privateScope}:{})}:result;
    console.info('DRIME_STORAGE_TEST', JSON.stringify({ ...overall, ...(failureCode ? { failureCode } : {}) }));
    return overall;
  }

  async getQuota() {
    const token = typeof this.env.DRIME_API_TOKEN === 'string' ? this.env.DRIME_API_TOKEN.trim() : '';
    if (!token) return diagnostic('not_configured');
    let response;
    try {
      response = await fetch('https://app.drime.cloud/api/v1/user/space-usage?workspaceId=0', {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        redirect: 'manual', signal: AbortSignal.timeout(12000),
      });
    } catch (error) {
      return diagnostic(error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network_error');
    }
    if (!response.ok) return diagnostic('provider_http_error', response.status);
    let data;
    try {
      data = await response.json();
    } catch {
      return diagnostic('invalid_json', response.status);
    }
    if (data?.status !== 'success') return diagnostic('unexpected_api_status', response.status);
    const quota=normalizeDrimeQuota(data);
    if (!quota) return diagnostic('invalid_quota', response.status);
    console.info('DRIME_QUOTA_RESULT', JSON.stringify({ reason: 'connected', httpStatus: response.status }));
    return quota;
  }
}
