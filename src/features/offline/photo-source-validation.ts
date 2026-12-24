export async function verifyPhotoSource(blob:Blob,expected:{size:number;sha256:string}|undefined):Promise<boolean>{
  if(!expected)return true;
  if(blob.type!=='image/jpeg'||blob.size!==expected.size||!Number.isSafeInteger(expected.size)||
     expected.size<4||expected.size>1024*1024||!/^[a-f0-9]{64}$/.test(expected.sha256))return false;
  const body=new Uint8Array(await blob.arrayBuffer());
  if(body[0]!==255||body[1]!==216||body.at(-2)!==255||body.at(-1)!==217)return false;
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',body)),b=>b.toString(16).padStart(2,'0')).join('');
  return digest===expected.sha256;
}
export async function readBoundedImageBlob(response: Response, maxSize: number): Promise<Blob> {
  const type = response.headers.get('content-type') || '';
  if (!type.toLowerCase().startsWith('image/')) throw Error('offline_not_image');
  if (Number(response.headers.get('content-length') || 0) > maxSize) throw Error('offline_too_large');
  if (!response.body) throw Error('offline_no_body');
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxSize) throw Error('offline_media_too_large');
      parts.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(()=>undefined);
    throw error;
  } finally {reader.releaseLock();}
  // A 200 image/* response can still contain an empty body. Never replace a
  // verified thumbnail with an empty blob and count it as a prepared copy.
  if (total === 0) throw Error('offline_empty_image');
  // Content-Length refers to wire bytes for encoded responses; a decoded
  // body cannot be compared to it safely. For unencoded responses, reject a
  // quietly truncated 200 image before Cache Storage/IndexedDB are modified.
  const declared = Number(response.headers.get('content-length') || 0);
  const encoded = response.headers.get('content-encoding');
  if (!encoded && Number.isSafeInteger(declared) && declared > 0 && total !== declared) {
    throw Error('offline_image_length_mismatch');
  }
  return new Blob(parts as BlobPart[], {type});
}



/** A verified local receipt is reusable only after its body matches the
 * recorded size and, where available, the exact provider digest. */
export async function verifiedPreparedPhotoResponse(response:Response|undefined,bytes:number,
    expected:{size:number;sha256:string}|undefined):Promise<Response|undefined> {
  if(!response?.ok||!Number.isSafeInteger(bytes)||bytes<1||bytes>15*1024*1024)return;
  try{
    const blob=await readBoundedImageBlob(response,bytes);
    if(blob.size!==bytes||!await verifyPhotoSource(blob,expected))return;
    return new Response(blob,{headers:{'content-type':blob.type,'content-length':String(blob.size)}});
  }catch{return;}
}
