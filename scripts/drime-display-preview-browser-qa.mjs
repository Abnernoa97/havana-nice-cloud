// Isolated real Chromium preview-encoder pilot. Synthetic images only; no private data or network.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { runChromeDom } from './chrome-cdp.mjs';
const bundle=(await build({entryPoints:['src/features/drime/thumbnail.ts'],bundle:true,write:false,format:'esm',platform:'browser'})).outputFiles[0].text;
const html=String.raw`<!doctype html><html><body><script type="module">
import {createDrimeDisplayPreview,createDrimeThumbnail,drimeDisplayDimensions,DRIME_DISPLAY_MAX} from '/codec.mjs';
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
}
run().then(()=>{const e=document.createElement('pre');e.id='result';e.textContent='PASS '+JSON.stringify(results);document.body.append(e);},err=>{const e=document.createElement('pre');e.id='result';e.textContent='FAIL '+String(err);document.body.append(e);});
</script></body></html>`;
const server=createServer((req,res)=>{
 if(req.url==='/codec.mjs'){res.writeHead(200,{'content-type':'text/javascript'});res.end(bundle);}
 else if(req.url==='/'){res.writeHead(200,{'content-type':'text/html'});res.end(html);}
 else{res.writeHead(404);res.end();}
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
try{
 const dom=await runChromeDom({url:'http://127.0.0.1:'+server.address().port+'/',selector:'#result',timeoutMs:45000});
 const match=dom.match(/<pre id="result">([\s\S]*?)<\/pre>/);assert.ok(match,'preview pilot result missing');
 assert.ok(match[1].startsWith('PASS '),match[1]);console.log('DRIME HD ENCODER PILOT, SYNTHETIC ONLY: '+match[1].slice(5).replace(/&quot;/g,'"'));
}finally{await new Promise(resolve=>server.close(resolve));}
