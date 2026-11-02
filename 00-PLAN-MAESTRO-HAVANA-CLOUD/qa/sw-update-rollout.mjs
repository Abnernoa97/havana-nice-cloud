// Simulates old CSS -> optimized CSS -> old CSS using the REAL compiled PWA,
// the REAL public/sw.js and an isolated localhost HTTP server and fake private cache.
// Does NOT test a production Worker rollback, Android OS WebView, or real user data.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { chromium } from 'playwright';

const root=resolve('dist/client');
const html=await readFile(resolve(root,'index.html'),'utf8');
const oldCss=execFileSync('git',['show','origin/main:src/style.css'],{encoding:'utf8'});
const compiledCss=(html.match(/href="(\/assets\/[^"]+\.css)"/)||[])[1];
assert.ok(compiledCss,'Compiled CSS asset required');
const qaOldCss='/assets/qa-old-main.css';
const fakePhoto='<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"><rect width="18" height="18" fill="#9bc5b1"/></svg>';
const photoKey='/api/media/qa-photo-1/thumbnail';
let release='old';
const calls=[];
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.wasm':'application/wasm','.webmanifest':'application/manifest+json'};
const pageHtml=()=>{
  const template=release==='old'?html.replace(compiledCss,qaOldCss):html;
  return template.replace('</head>','<meta name="hn-qa-version" content="'+release+'"></head>');
};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1');
    calls.push({method:req.method,path:url.pathname});
    if(req.method!=='GET'){
      res.writeHead(405,{'content-type':'application/json'});res.end('{"error":"writes_blocked"}');return;
    }
    if(url.pathname.startsWith('/api/')){
      if(url.pathname==='/api/auth/status'){
        res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
        res.end('{"configured":true,"authenticated":true}');return;
      }
      if(url.pathname==='/api/bootstrap'){
        res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
        res.end('{"google":{"configured":false,"callback":"","scope":""},"accounts":[],"folders":[],"items":[]}');return;
      }
      if(url.pathname===photoKey){
        res.writeHead(200,{'content-type':'image/svg+xml','cache-control':'no-store'});
        res.end(fakePhoto);return;
      }
      res.writeHead(404,{'content-type':'application/json'});res.end('{"error":"synthetic_api_unknown"}');return;
    }
    if(url.pathname==='/'){
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
      res.end(pageHtml());return;
    }
    if(url.pathname===qaOldCss){
      res.writeHead(200,{'content-type':'text/css; charset=utf-8','cache-control':'no-store'});
      res.end(oldCss);return;
    }
    const filename=resolve(root,'.'+decodeURIComponent(url.pathname));
    if(!(filename===root||filename.startsWith(root+sep))){res.writeHead(403);res.end('outside_root');return;}
    const buffer=await readFile(filename).catch(()=>null);
    if(!buffer){res.writeHead(404);res.end('asset_missing');return;}
    res.writeHead(200,{'content-type':mime[extname(filename)]||'application/octet-stream','cache-control':'no-store'});
    res.end(buffer);
  }catch(err){res.writeHead(500);res.end('qa_server_error');}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort('blockedbyclient'));
const page=await context.newPage();
const evidence='oneui-visual-evidence';
await mkdir(evidence,{recursive:true});
const cases=[];
const check=async(name,fn)=>{
  try{const data=await fn();cases.push({name,result:'PASS',details:data??null});}
  catch(error){cases.push({name,result:'FAIL',error:String(error?.stack||error)});}
};
const readState=()=>page.evaluate(async()=>{
  const photoCache=await caches.open('hn-cloud-private-photos-v1');
  const shell=await caches.open('hn-cloud-shell-v1');
  const privateEntry=await photoCache.match('/api/media/qa-photo-1/thumbnail');
  const cachedShell=await shell.match('/');
  const privateContent=privateEntry?await privateEntry.text():null;
  const shellContent=cachedShell?await cachedShell.text():null;
  return {
    privateContent,
    shellVersion:shellContent?.match(/<meta name="hn-qa-version" content="([^"]+)"/)?.[1]||null,
    currentVersion:document.querySelector('meta[name=hn-qa-version]')?.getAttribute('content')||null,
    controlling:!!navigator.serviceWorker?.controller,
    caches:await caches.keys(),
  };
});
try {
  await check('Old React PWA becomes controlled by real Service Worker',async()=>{
    await page.goto(base+'/',{waitUntil:'load'});
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await page.reload({waitUntil:'load'});
    const state=await readState();
    assert.equal(state.currentVersion,'old');
    assert.equal(state.controlling,true);
    return state;
  });
  await check('A synthetic private thumbnail is stored before update',async()=>{
    await page.evaluate(async ({key,content})=>{
      const cache=await caches.open('hn-cloud-private-photos-v1');
      await cache.put(key,new Response(content,{headers:{'content-type':'image/svg+xml'}}));
    },{key:photoKey,content:fakePhoto});
    const state=await readState();
    assert.equal(state.privateContent,fakePhoto);
    return {privateBytes:state.privateContent.length};
  });
  await check('Online forward update serves optimized CSS and refreshes offline shell',async()=>{
    release='new';
    await page.reload({waitUntil:'load'});
    const state=await readState();
    assert.equal(state.currentVersion,'new');
    assert.equal(state.shellVersion,'new');
    assert.equal(state.privateContent,fakePhoto);
    return {version:state.currentVersion,shell:state.shellVersion,privateBytes:state.privateContent.length};
  });
  await check('New optimized shell still opens offline with same private thumbnail',async()=>{
    await context.setOffline(true);
    await page.reload({waitUntil:'domcontentloaded'});
    const state=await readState();
    assert.equal(state.currentVersion,'new');
    assert.equal(state.privateContent,fakePhoto);
    return {version:state.currentVersion,privateBytes:state.privateContent.length};
  });
  await check('Synthetic online rollback returns old CSS shell without clearing private cache',async()=>{
    await context.setOffline(false);
    release='old';
    await page.reload({waitUntil:'load'});
    const state=await readState();
    assert.equal(state.currentVersion,'old');
    assert.equal(state.shellVersion,'old');
    assert.equal(state.privateContent,fakePhoto);
    return {version:state.currentVersion,shell:state.shellVersion,privateBytes:state.privateContent.length};
  });
  await check('Rollback shell remains available offline, preserving private cache',async()=>{
    await context.setOffline(true);
    await page.reload({waitUntil:'domcontentloaded'});
    const state=await readState();
    assert.equal(state.currentVersion,'old');
    assert.equal(state.privateContent,fakePhoto);
    return {version:state.currentVersion,privateBytes:state.privateContent.length};
  });
  await check('No mutation calls escaped the local QA server',async()=>{
    assert.equal(calls.filter(x=>x.method!=='GET').length,0);
    return {requests:calls.length,networkOrigin:base};
  });
}finally{
  await writeFile(evidence+'/real-sw-rollout.json',JSON.stringify({scenario:'real SW/real React PWA, synthetic old CSS/optimized CSS and local-only cache',oldCSSSource:'git origin/main:src/style.css',newCSS:compiledCss,results:cases,realUserData:false,realWorkerDeployment:false},null,2));
  await context.close();
  await browser.close();
  await new Promise(ok=>server.close(ok));
}
console.log(JSON.stringify({total:cases.length,passed:cases.filter(x=>x.result==='PASS').length,failed:cases.filter(x=>x.result==='FAIL')},null,2));
assert.equal(cases.every(x=>x.result==='PASS'),true,'Local PWA forward-update / rollback regression failed');
