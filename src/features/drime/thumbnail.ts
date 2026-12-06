// Only used for a selected Drime upload. No network, storage or startup work.
const LIMIT=128*1024;
function waitFor(target:HTMLImageElement|HTMLVideoElement,event:string):Promise<void>{
 return new Promise((resolve,reject)=>{
   const clean=()=>{clearTimeout(timer);target.removeEventListener(event,ok);target.removeEventListener('error',fail);};
   const ok=()=>{clean();resolve();};const fail=()=>{clean();reject(Error('thumbnail_decode_failed'));};
   const timer=setTimeout(fail,8000);
   target.addEventListener(event,ok,{once:true});target.addEventListener('error',fail,{once:true});
 });
}
export async function createDrimeThumbnail(file:File):Promise<string|undefined>{
 const url=URL.createObjectURL(file);
 const video=file.type.startsWith('video/');
 const media=video?document.createElement('video'):new Image();
 try{
   if(media instanceof HTMLVideoElement){media.muted=true;media.playsInline=true;media.preload='auto';}
   const ready=waitFor(media,video?'loadeddata':'load');media.src=url;await ready;
   const width=media instanceof HTMLVideoElement?media.videoWidth:media.naturalWidth;
   const height=media instanceof HTMLVideoElement?media.videoHeight:media.naturalHeight;
   if(!width||!height)return;
   const canvas=document.createElement('canvas');
   try{
     for(const max of [480,320,160]){
       const scale=Math.min(1,max/Math.max(width,height));
       canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
       const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)return;
       ctx.drawImage(media,0,0,canvas.width,canvas.height);
       const data=canvas.toDataURL('image/jpeg',0.72);
       const prefix='data:image/jpeg;base64,';
       if(data.startsWith(prefix)){const encoded=data.slice(prefix.length);if(atob(encoded).length<=LIMIT)return encoded;}
     }
   }finally{canvas.width=canvas.height=1;}
 }catch{return undefined;}finally{
   if(media instanceof HTMLVideoElement){media.pause();media.removeAttribute('src');media.load();}
   else media.removeAttribute('src');
   URL.revokeObjectURL(url);
 }
}

/** Candidate screen derivative, deliberately not wired into uploads or the
 * viewer until the separately journalled private-storage lifecycle is tested.
 * Reuses the selected source, never a thumbnail; no network or writes. */
export const DRIME_DISPLAY_MAX=1024*1024;
export type DrimeDisplayPreview={blob:Blob;width:number;height:number;sha256:string};
export function drimeDisplayDimensions(width:number,height:number):{width:number;height:number}|null{
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<=0||height<=0||width*height>64_000_000)return null;
 const scale=Math.min(1,1600/Math.max(width,height));
 return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
export async function createDrimeDisplayPreview(file:File):Promise<DrimeDisplayPreview|undefined>{
 // This pilot rejects extreme sources; native/large-source decoding is a
 // separate acceptance gate. The browser may allocate during initial decode.
 if(!/^image\/(jpeg|png|webp|avif|heic|heif|bmp)$/i.test(file.type)||!file.size||file.size>64*1024*1024)return;
 const url=URL.createObjectURL(file);
 const image=new Image();
 try{
  const ready=waitFor(image,'load');image.src=url;await ready;
  const dimensions=drimeDisplayDimensions(image.naturalWidth,image.naturalHeight);if(!dimensions)return;
  const canvas=document.createElement('canvas');
  try{
   canvas.width=dimensions.width;canvas.height=dimensions.height;
   const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)return;
   // JPEG does not support transparency; composite deliberately on white.
   // Preserve the source's native dimensions/aspect ratio and decoder orientation.
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of [.90,.84,.78]){
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
    if(!blob||blob.type!=='image/jpeg'||blob.size<4||blob.size>DRIME_DISPLAY_MAX)continue;
    const bytes=await blob.arrayBuffer();
    const raw=new Uint8Array(bytes);
    if(raw[0]!==255||raw[1]!==216||raw[raw.length-2]!==255||raw[raw.length-1]!==217)continue;
    const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    return {blob,...dimensions,sha256};
   }
   // Do not upscale low-res files or silently shrink 1600px to a thumbnail.
   // An unsupported preview is optional; the original remains untouched.
  }finally{canvas.width=canvas.height=1;}
 }catch{return undefined;}finally{image.removeAttribute('src');URL.revokeObjectURL(url);}
}
