import { API, PART_BYTES, integer, requireValue, metadata, session, signedUrl, etag } from './transport-validation.mjs';
// Explicit synthetic-only diagnostics; the production API class remains the sole transport owner.
export async function beginSyntheticMultipart(file) {
    const m=metadata(file);
    requireValue(/^HAVANA-DRIME-TEST-[a-f0-9-]{36}-multipart\.mp4$/i.test(m.filename)&&m.size===PART_BYTES+64&&m.mime==='video/mp4'&&m.parentId===undefined,'invalid_test_fixture');
    const d=await this.request('/s3/multipart/create',{...m,parentId:0,relativePath:m.filename});
    const ids=session(d,true);
    const acl=['private','public','public-read','public-read-write','authenticated-read','bucket-owner-full-control'].includes(d.acl)?d.acl:d.acl===undefined?'missing':d.acl===null?'null':d.acl===''?'empty':'other';
    return {kind:'multipart',...ids,partBytes:PART_BYTES,file:m,acl};
  }
export async function putSyntheticPart(s, signed, bytes) {
    requireValue(/^HAVANA-DRIME-TEST-[a-f0-9-]{36}-multipart\.mp4$/i.test(s.file?.filename||'')&&s.file.size===PART_BYTES+64,'invalid_test_fixture');
    const n=signed.partNumber;
    requireValue((n===1||n===2)&&bytes instanceof Uint8Array&&bytes.length===(n===1?PART_BYTES:64),'invalid_test_fixture');
    const r=await this.fetcher(signedUrl(signed.url),{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:bytes,redirect:'manual',signal:AbortSignal.timeout(25000)});
    requireValue(r.ok,'provider_http_'+r.status);
    const tag=r.headers.get('ETag');
    if(r.body) await r.body.cancel().catch(()=>{});
    requireValue(etag(tag),'invalid_part_etag');
    return {PartNumber:n,ETag:tag};
  }
export async function registerSyntheticMultipart(s) {
    const {key}=session(s,true),m=s.file;
    requireValue(/^HAVANA-DRIME-TEST-[a-f0-9-]{36}-multipart\.mp4$/i.test(m?.filename||'')&&m.size===PART_BYTES+64,'invalid_test_fixture');
    const d=await this.request('/s3/entries',{filename:key.split('/').pop(),size:m.size,clientName:m.filename,clientMime:m.mime,clientExtension:m.extension,workspaceId:0,parentId:0,relativePath:m.filename});
    const e=d.fileEntry;
    requireValue(integer(e?.id)&&e.name===m.filename&&typeof e.hash==='string'&&/^[A-Za-z0-9_-]{1,512}$/.test(e.hash)&&Number(e.file_size)===m.size,'invalid_registered_entry');
    return {remoteId:String(e.id),remoteHash:e.hash,name:e.name,privateEntry:e.public===false||e.public===0};
  }
export async function checkUnsignedSyntheticObject(s, signed) {
    requireValue(/^HAVANA-DRIME-TEST-[a-f0-9-]{36}-multipart\.mp4$/i.test(s.file?.filename||'')&&s.file.size===PART_BYTES+64,'invalid_test_fixture');
    const u=new URL(signedUrl(signed.url));
    // The input must be a GET object URL, never a multipart UploadPart URL.
    requireValue(!u.searchParams.has('uploadId')&&!u.searchParams.has('partNumber'),'invalid_signed_url');
    u.search='';
    const r=await this.fetcher(u.href,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000)});
    // An arbitrary HTTP 400 is not evidence of denied authorization.
    let authError=false, errorKind='none';
    if(r.status===400 && r.body){
      const reader=r.body.getReader();
      let length=0, xml='';
      const decoder=new TextDecoder();
      try{
        for(;;){
          const {done,value}=await reader.read();
          if(done){xml+=decoder.decode();break;}
          length+=value.length;
          if(length>8192){xml='';break;}
          xml+=decoder.decode(value,{stream:true});
        }
      }finally{await reader.cancel().catch(()=>{});}
      const code=xml.match(/<Code>([A-Za-z0-9]+)<\/Code>/)?.[1];
      const message=xml.match(/<Message>([^<]{0,1000})<\/Message>/)?.[1]||'';
      authError=['Unauthorized','AccessDenied','MissingAuthenticationToken','MissingAuthorizationCredential','MissingSecurityHeader','SignatureDoesNotMatch','AuthorizationHeaderMalformed','NotAllV4QueryParametersProvided'].includes(code)||
        (code==='InvalidArgument'&&/^(?:invalid argument:\s*authorization|authorization (?:header )?(?:is )?(?:missing|required)|missing (?:authorization|authentication)(?: header| credentials)?|(?:authorization|authentication) (?:is )?required|(?:the )?(?:request|specified request) (?:must|requires?) (?:be )?(?:authenticated|authentication|authorization)|(?:the )?authorization header (?:must be|was not) (?:provided|specified|present))[.!]?$/i.test(message.trim()));
      // Only known field names are retained; never log XML or values.
      const argument=xml.match(/<ArgumentName>([A-Za-z0-9-]{1,64})<\/ArgumentName>/)?.[1];
      const authArgument=['Authorization','authorization','X-Amz-Algorithm','X-Amz-Credential','X-Amz-Signature','X-Amz-Date','X-Amz-SignedHeaders'].includes(argument);
      if(code==='InvalidArgument'&&authArgument)authError=true;
      errorKind=authError?'authentication_required':code==='InvalidArgument'?'invalid_argument_other':code?'other_xml_error':'unclassified_400';
    }else if(r.body) await r.body.cancel().catch(()=>{});
    return {blocked:r.status===401||r.status===403||r.status===404||authError,status:r.status,errorKind};
  }
  // Negative control: preserve all signed GET parameters except a single
  // hex digit of the signature. No provider token, redirect or object data is logged.
export async function checkInvalidSyntheticSignature(s, signed) {
    requireValue(/^HAVANA-DRIME-TEST-[a-f0-9-]{36}-multipart\.mp4$/i.test(s.file?.filename||'')&&s.file.size===PART_BYTES+64,'invalid_test_fixture');
    const u=new URL(signedUrl(signed.url));
    requireValue(!u.searchParams.has('uploadId')&&!u.searchParams.has('partNumber'),'invalid_signed_url');
    const sig=u.searchParams.get('X-Amz-Signature');
    requireValue(typeof sig==='string'&&/^[0-9a-f]{64}$/i.test(sig),'invalid_signed_url');
    // Keep the rest of the URL byte-for-byte, including encoded query values.
    const target=u.href.replace(/([?&]X-Amz-Signature=)([0-9a-f]{64})(?=&|$)/i,(_,prefix,value)=>prefix+(value[0]==='0'?'1':'0')+value.slice(1));
    requireValue(target!==u.href,'invalid_signed_url');
    const r=await this.fetcher(target,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000)});
    if(r.body)await r.body.cancel().catch(()=>{});
    return {blocked:r.status===401||r.status===403,status:r.status};
  }
export async function checkAnonymousSyntheticEntry(entry,name) {
    requireValue(/^HAVANA-DRIME-TEST-[a-f0-9-]{36}-multipart\.mp4$/i.test(name)&&entry.name===name&&/^[A-Za-z0-9_-]{1,512}$/.test(entry.remoteHash),'invalid_test_fixture');
    const r=await this.fetcher(API+'/file-entries/download/'+encodeURIComponent(entry.remoteHash),{method:'GET',headers:{Accept:'application/json',Range:'bytes=0-0'},redirect:'manual',signal:AbortSignal.timeout(12000)});
    if(r.body)await r.body.cancel().catch(()=>{});
    let login=false;
    if([301,302,303,307,308].includes(r.status)){
      try{const u=new URL(r.headers.get('Location'),API);login=u.origin==='https://app.drime.cloud'&&['/login','/auth/login'].includes(u.pathname);}catch{}
    }
    return {blocked:[401,403,404].includes(r.status)||login,status:r.status};
  }
