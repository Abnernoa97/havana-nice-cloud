// HAVANA CLOUD / React 51-55 — real compiled PWA in headless Chrome.
// No production host, no customer account, no external API, no private data.
// This is supplemental browser evidence, NOT physical Samsung/iPhone QA.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const root=resolve(import.meta.dirname,'..');
const dir=join(root,'dist/client');
assert.ok(existsSync(join(dir,'index.html')),'PWA build must exist before smoke QA');
const probe=spawnSync('bash',['-lc','command -v google-chrome || command -v chromium || command -v chromium-browser'],{encoding:'utf8'});
const chrome=process.env.CHROME_BIN || probe.stdout.trim().split('\n')[0];
assert.ok(chrome,'Chromium required, never skip browser QA');
const mime={
  '.html':'text/html; charset=utf-8',
  '.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8',
  '.svg':'image/svg+xml',
  '.webmanifest':'application/manifest+json',
  '.wasm':'application/wasm',
};
const requestErrors=[];
const server=createServer((req,res)=>{
  try {
    const pathname=new URL(req.url||'/', 'http://127.0.0.1').pathname;
    if(pathname==='/api/auth/status') {
      // Match the production Worker exactly: anonymous sessions return HTTP 200
      // and authenticated:false, not HTTP 401. No test session is created.
      res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
      res.end(JSON.stringify({configured:true,authenticated:false}));
      return;
    }
    if(pathname.startsWith('/api/')) {
      // All other APIs remain denied: tests must never access private media.
      res.writeHead(401,{'content-type':'application/json','cache-control':'no-store'});
      res.end(JSON.stringify({error:'unauthorized'}));
      return;
    }
    if(pathname==='/about'||pathname==='/privacy'||pathname==='/terms'||pathname==='/') {
      let html=readFileSync(join(dir,'index.html'),'utf8');
      if(pathname==='/') {
        // Chromium's virtual-time clock may advance before localhost fetch
        // resolves. Mock the actual 200/anonymous Worker contract synchronously
        // inside the isolated browser; no app code or production files change.
        const authShim = `<script>
          (() => {
            const originalFetch=window.fetch.bind(window);
            window.fetch=(input,init)=>{
              const url=new URL(typeof input==='string'?input:input.url,location.href);
              if(url.pathname==='/api/auth/status'){
                return Promise.resolve(new Response(JSON.stringify({configured:true,authenticated:false}),
                  {status:200,headers:{'content-type':'application/json','cache-control':'no-store'}}));
              }
              return originalFetch(input,init);
            };
          })();
        </script>`;
        html=html.replace('</head>',authShim+'</head>');
      }
      res.writeHead(200,{'content-type':'text/html; charset=utf-8'});
      res.end(html);
      return;
    }
    const decoded=decodeURIComponent(pathname);
    const target=resolve(dir,'.'+decoded);
    if(!target.startsWith(dir+sep) || !existsSync(target) || !statSync(target).isFile()) {
      requestErrors.push(pathname);
      res.writeHead(404);res.end('NOT FOUND');return;
    }
    res.writeHead(200,{'content-type':mime[extname(target)]||'application/octet-stream'});
    res.end(readFileSync(target));
  } catch(error) {
    requestErrors.push(String(error).slice(0,160));
    res.writeHead(500);res.end('FAILED');
  }
});

async function runChrome(url,size,label) {
  const profile=mkdtempSync(join(tmpdir(),'havana-cloud-pwa-smoke-'));
  const args=['--headless=new','--no-sandbox','--disable-gpu','--disable-extensions',
    '--no-default-browser-check','--no-first-run','--disable-background-networking',
    '--disable-component-update','--disable-sync','--disable-translate',
    '--disable-features=MediaRouter','--virtual-time-budget=11000',
    '--window-size='+size,'--user-data-dir='+profile,'--dump-dom',url];
  try {
    return await new Promise((resolve,reject)=>{
      const p=spawn(chrome,args,{stdio:['ignore','pipe','pipe']});
      let output='',stderr='',settled=false;
      const finish=(error,value)=>{
        if(settled)return;settled=true;clearTimeout(watchdog);
        if(error)reject(error);else resolve(value);
      };
      const watchdog=setTimeout(()=>{
        p.kill('SIGKILL');
        finish(new Error(label+': Chrome timeout '+stderr.slice(-450)));
      },25000);
      p.stdout.on('data',x=>{output+=x.toString();if(output.length>6_000_000){p.kill('SIGKILL');finish(new Error(label+': oversize DOM output'));}});
      p.stderr.on('data',x=>{stderr+=x.toString().slice(-3000);if(stderr.length>12000)stderr=stderr.slice(-12000);});
      p.on('error',error=>finish(error));
      p.on('close',code=>{
        if(code!==0)finish(new Error(label+': Chrome exited '+code+' '+stderr.slice(-850)));
        else finish(null,output);
      });
    });
  } finally {rmSync(profile,{recursive:true,force:true});}
}
await new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(0,'127.0.0.1',resolve);
});
try {
  const port=server.address().port;
  const cases=[
    {path:'/about',size:'390,844',name:'ABOUT narrow Chrome',must:['class="publicPage"','Almacenamiento privado en múltiples proveedores.','href="/privacy"']},
    {path:'/privacy',size:'1280,900',name:'PRIVACY desktop Chrome',must:['class="publicPage"','Cómo HAVANA NICE CLOUD maneja los datos.','Google OAuth']},
    {path:'/terms',size:'390,844',name:'TERMS narrow Chrome',must:['class="publicPage"','Condiciones para usar HAVANA NICE CLOUD.','href="/terms"']},
    {path:'/',size:'1280,900',name:'Private gate desktop Chrome',must:['class="gate"','type="password"','id="access-password"','ENTRAR']},
    {path:'/',size:'390,844',name:'Private gate narrow Chrome',must:['class="gate"','type="password"','id="access-password"','ENTRAR']},
  ];
  for(const item of cases) {
    const dom=await runChrome('http://127.0.0.1:'+port+item.path,item.size,item.name);
    for(const token of item.must) {
      if(!dom.includes(token)) {
        const bodyIndex=dom.indexOf('<body');
        const summary=bodyIndex>=0 ? dom.slice(bodyIndex,bodyIndex+1600) : dom.slice(-1600);
        console.error('PWA HEADLESS DOM DIAGNOSTIC '+item.name+': '+summary);
      }
      assert.ok(dom.includes(token),item.name+' missing '+token);
    }
    assert.ok(!dom.includes('chrome-error://'),item.name+': Chrome navigation failed');
    assert.ok(!dom.includes('vite-error-overlay'),item.name+': frontend runtime error overlay');
    console.log('PASS '+item.name+' (compiled React/CSS, no account credentials)');
  }
  assert.deepEqual(requestErrors,[], 'PWA browser smoke must not request missing build assets');
  console.log('PWA CHROME QA: '+JSON.stringify({
    cases:cases.length,passed:cases.length,failures:0,syntheticSessionDenied:true,
    livePrivateDataUsed:false,productionTouched:false,
    realSamsungQA:false,realIphoneQA:false,realOfflinePersistenceQA:false,
  }));
} finally {
  await new Promise(resolve=>server.close(resolve));
}
