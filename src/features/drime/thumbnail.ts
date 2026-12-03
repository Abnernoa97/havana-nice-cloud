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
