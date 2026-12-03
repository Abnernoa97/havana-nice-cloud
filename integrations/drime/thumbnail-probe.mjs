// Synthetic-only proof of the independent thumbnail lifecycle. No caller file,
// catalog mutation, personal upload admission, Google cache or retry.
export async function probeStoredThumbnail(transport,original,jpeg) {
  const result={attempted:false,verified:false,cleaned:true};
  let thumb=null;
  let name='';
  try {
    if(!/^HAVANA-DRIME-TEST-[a-f0-9-]{36}\.jpg$/i.test(original?.name||'')||
       !/^[1-9][0-9]*$/.test(original.remoteId)||!(jpeg instanceof Uint8Array)||
       jpeg.length<4||jpeg.length>128*1024-6||jpeg[0]!==255||jpeg[1]!==216||
       jpeg[jpeg.length-2]!==255||jpeg[jpeg.length-1]!==217)return result;
    const parent=await transport.verifyCatalogEntry(original);
    if(parent.name!==original.name||(parent.public!==false&&parent.public!==0))return result;
    // A valid JPEG comment makes the derived test file distinct from the parent.
    const bytes=new Uint8Array(jpeg.length+6);
    bytes.set(jpeg.subarray(0,2));
    bytes.set([255,254,0,4,72,78],2);
    bytes.set(jpeg.subarray(2),8);
    const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
    name='HAVANA-DRIME-THUMB-'+original.remoteId+'.jpg';
    result.attempted=true;result.cleaned=false;
    thumb=await transport.uploadSmall({name,size:bytes.length,mime:'image/jpeg'},bytes);
    if(thumb.remoteId===original.remoteId||thumb.remoteHash===original.remoteHash||thumb.name!==name)return result;
    const response=await transport.readStoredThumbnail(original,{...thumb,sha256});
    try{result.verified=response.status===200&&Number(response.headers.get('content-length'))===bytes.length;}
    finally{if(response.body)await response.body.cancel().catch(()=>{});}
  }catch{}finally{
    // Never retry an ambiguous write or delete the parent, foreign ID or
    // unverified receipt. An uncertain cleanup must be visible in the result.
    if(thumb&&name&&thumb.name===name&&thumb.remoteId!==original.remoteId&&thumb.remoteHash!==original.remoteHash){
      try{
        const entry=await transport.verifyCatalogEntry(thumb);
        if(entry.name===name)result.cleaned=(await transport.deleteVerifiedEntry(thumb)).deleted===true;
      }catch{}
    }
  }
  return result;
}
