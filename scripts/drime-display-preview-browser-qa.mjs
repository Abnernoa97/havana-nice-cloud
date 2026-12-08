// Isolated real Chromium preview-encoder pilot. Synthetic images only; no private data or network.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { runChromeDom } from './chrome-cdp.mjs';
const bundle=(await build({stdin:{contents:"export * from './src/features/drime/thumbnail'; export {prepareHistoricalDisplay} from './src/features/drime/historical-display';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser'})).outputFiles[0].text;
const html=String.raw`<!doctype html><html><body><script type="module">
import {createDrimeDisplayPreview,createDrimeThumbnail,drimeDisplayDimensions,DRIME_DISPLAY_MAX,prepareHistoricalDisplay} from '/codec.mjs';
const results=[];
function check(x,message){if(!x)throw Error(message);}
const digest=async(blob)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
async function fixture(width,height,type){
 const c=document.createElement('canvas');c.width=width;c.height=height;
 const x=c.getContext('2d');x.fillStyle='#e4be88';x.fillRect(0,0,width,height);
 for(let i=0;i<width;i+=17){x.fillStyle=i%2?'#253f44':'#f4efe1';x.fillRect(i,0,8,height);}
 const blob=await new Promise(r=>c.toBlob(r,type,.95));c.width=c.height=1;
 return new File([blob],'synthetic.'+(type==='image/png'?'png':'jpg'),{type});
}
// Real browser blob URL and encoder; network ports are synthetic and fail
// closed for any unexpected path. No real provider account is contacted.
async function historicalQA(){
 const file=await fixture(1200,800,'image/jpeg');
 const sha=await digest(file);
 const item={key:'drime:00000000-0000-4000-8000-000000000001',storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'original',size:file.size,mimeType:file.type,sha256Checksum:sha,uploadedAt:'v1'};
 const owned=URL.createObjectURL(file);
 const realFetch=window.fetch.bind(window);
 let enabled=false,caps=0,reads=0,writes=0,unexpected=0,uploaded=null;
 window.fetch=async(url,init)=>{
  if(url==='/api/drime/upload/capability'){caps++;return Response.json({displayEnabled:enabled});}
  if(url===owned){reads++;return realFetch(url,init);}
  if(url==='/api/drime/upload/display'){
   writes++;uploaded={method:init.method,headers:init.headers,blob:init.body};return Response.json({status:'attached'});
  }
  unexpected++;throw Error('unexpected network');
 };
 try{
  const invoke=(fn,photo=item,live=()=>photo,signal=new AbortController().signal)=>fn(photo,owned,live,()=>true,signal);
  await invoke(prepareHistoricalDisplay);
  check(caps===1&&reads===0&&writes===0,'disabled capability avoids blob and upload');
  const {prepareHistoricalDisplay:enabledPrepare}=await import('/codec.mjs?enabled');
  enabled=true;
  const cancelled=new AbortController();cancelled.abort();
  await invoke(enabledPrepare,item,()=>item,cancelled.signal);
  check(caps===1&&reads===0&&writes===0,'aborted source skips all work');
  await invoke(enabledPrepare);
  check(caps===2&&reads===1&&writes===1,'enabled historical reuses exactly one blob and writes one derivative');
  check(uploaded.method==='POST'&&uploaded.headers['x-drime-upload-id']===item.key.slice(6)&&uploaded.headers['x-drime-sha256']===sha,'original identity headers');
  check(uploaded.blob.type==='image/jpeg'&&uploaded.blob.size<=DRIME_DISPLAY_MAX,'bounded historical derivative');
  const bitmap=await createImageBitmap(uploaded.blob);check(bitmap.width===1200&&bitmap.height===800,'historical decoded dimensions');bitmap.close();
  await invoke(enabledPrepare,{...item,sha256Checksum:'0'.repeat(64)});
  check(writes===1,'wrong original digest never uploaded');
  await invoke(enabledPrepare,item,()=>({...item,trashedAt:'now'}));
  check(writes===1,'trashed original never uploaded');
  await invoke(enabledPrepare,{...item,storageProvider:'google-drive'});
  check(writes===1&&unexpected===0&&caps===2,'no Google request, no extra original HTTP, capability cached');
  // No trusted digest: no fetch of the blob or new provider mutation.
  const beforeLegacy=reads;
  await invoke(enabledPrepare,{...item,sha256Checksum:undefined});
  check(reads===beforeLegacy&&writes===1,'unverified legacy original not adopted');
  // Real browser encoder runs asynchronously. Revoke the live identity when
  // toBlob begins, then ensure that the final pre-upload check blocks it.
  let live=item,encoded=false;
  const toBlob=HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob=function(...args){
   encoded=true;live={...item,trashedAt:'now'};
   return toBlob.apply(this,args);
  };
  try{await invoke(enabledPrepare,item,()=>live);}finally{HTMLCanvasElement.prototype.toBlob=toBlob;}
  check(encoded&&writes===1&&unexpected===0,'trash during encoding cannot upload');
  check(await digest(file)===sha,'historical original immutable');
  results.push({historical:true,disabledCapabilitySkipsBytes:true,blobReads:reads,derivativeWrites:writes,unexpectedNetwork:unexpected,originalImmutable:true});
 }finally{window.fetch=realFetch;URL.revokeObjectURL(owned);}
}
// A valid little-endian EXIF orientation=6 (90 degrees clockwise).
async function orientationQA(){
 const source=await fixture(400,200,'image/jpeg');
 const raw=new Uint8Array(await source.arrayBuffer());
 const app1=Uint8Array.of(255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0);
 const file=new File([raw.slice(0,2),app1,raw.slice(2)],'oriented.jpg',{type:'image/jpeg'});
 const before=await digest(file);
 const hd=await createDrimeDisplayPreview(file);
 check(hd&&hd.width===200&&hd.height===400,'EXIF rotation preserved in HD');
 const bm=await createImageBitmap(hd.blob);
 check(bm.width===200&&bm.height===400,'decoded EXIF orientation');bm.close();
 check(await digest(file)===before,'EXIF original immutable');
 const c=document.createElement('canvas');c.width=64;c.height=64;
 const ctx=c.getContext('2d');ctx.fillStyle='#ff0000';ctx.fillRect(0,0,16,16);
 const png=await new Promise(r=>c.toBlob(r,'image/png'));
 const alpha=await createDrimeDisplayPreview(new File([png],'alpha.png',{type:'image/png'}));
 check(alpha&&alpha.width===64&&alpha.height===64,'transparent source dimensions');
 const bitmap=await createImageBitmap(alpha.blob);ctx.clearRect(0,0,64,64);ctx.drawImage(bitmap,0,0);bitmap.close();
 const corner=ctx.getImageData(60,60,1,1).data;
 check(corner[0]>245&&corner[1]>245&&corner[2]>245,'transparent pixels composite on white');
 c.width=c.height=1;
 results.push({exifOrientation:6,decodedWidth:200,decodedHeight:400,alphaWhite:true,originalImmutable:true});
}
async function run(){
 check(drimeDisplayDimensions(4000,3000).width===1600,'landscape');
 check(drimeDisplayDimensions(3000,4000).height===1600,'portrait');
 check(drimeDisplayDimensions(480,320).width===480,'no upscale');
 check(drimeDisplayDimensions(100000,100000)===null,'limit dimensions');
 for(const [width,height,type] of [[4000,3000,'image/jpeg'],[3000,4000,'image/png'],[320,240,'image/png']]){
  const file=await fixture(width,height,type);const before=await digest(file);
  const result=await createDrimeDisplayPreview(file);check(result,'preview encoded');
  const expected=drimeDisplayDimensions(width,height);
  check(result.width===expected.width&&result.height===expected.height,'exact dimensions');
  check(result.blob.size<=DRIME_DISPLAY_MAX&&result.blob.type==='image/jpeg','bounded independent JPEG');
  check(await digest(result.blob)===result.sha256,'independent digest');
  const bitmap=await createImageBitmap(result.blob);
  check(bitmap.width===result.width&&bitmap.height===result.height,'real decoded resolution');bitmap.close();
  const thumb=await createDrimeThumbnail(file);check(thumb&&atob(thumb).length<=128*1024,'existing thumbnail unaffected');
  check(await digest(file)===before,'original immutable');
  results.push({width,height,source:type,previewWidth:result.width,previewHeight:result.height,previewBytes:result.blob.size,thumbnailBytes:atob(thumb).length});
 }
 check(await createDrimeDisplayPreview(new File(['broken'],'bad.jpg',{type:'image/jpeg'}))===undefined,'invalid source rejected');
 check(await createDrimeDisplayPreview(new File(['broken'],'bad.mp4',{type:'video/mp4'}))===undefined,'video excluded');
 await orientationQA();
 await historicalQA();
}
run().then(()=>{const e=document.createElement('pre');e.id='result';e.textContent='PASS '+JSON.stringify(results);document.body.append(e);},err=>{const e=document.createElement('pre');e.id='result';e.textContent='FAIL '+String(err);document.body.append(e);});
</script></body></html>`;
const server=createServer((req,res)=>{
 if(req.url==='/codec.mjs'||req.url==='/codec.mjs?enabled'){res.writeHead(200,{'content-type':'text/javascript'});res.end(bundle);}
 else if(req.url==='/'){res.writeHead(200,{'content-type':'text/html'});res.end(html);}
 else{res.writeHead(404);res.end();}
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
try{
 const dom=await runChromeDom({url:'http://127.0.0.1:'+server.address().port+'/',selector:'#result',timeoutMs:45000});
 const match=dom.match(/<pre id="result">([\s\S]*?)<\/pre>/);assert.ok(match,'preview pilot result missing');
 assert.ok(match[1].startsWith('PASS '),match[1]);console.log('DRIME HD ENCODER PILOT, SYNTHETIC ONLY: '+match[1].slice(5).replace(/&quot;/g,'"'));
}finally{await new Promise(resolve=>server.close(resolve));}
