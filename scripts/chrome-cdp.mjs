// Single Chromium CDP owner for real wall-clock browser QA. Node 22 only;
// no network outside the explicitly local target under test.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createServer as makeTcpServer } from 'node:net';

const probe=spawnSync('bash',['-lc','command -v google-chrome || command -v chromium || command -v chromium-browser'],{encoding:'utf8'});
const executable=process.env.CHROME_BIN || probe.stdout.trim().split('\n')[0];
assert.ok(executable,'Headless Chrome/Chromium required; never skip browser QA');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

/** Wait for a browser to release its profile instead of racing subprocess
 * writes. The timeout is bounded, so a stuck Chromium cannot hang CI.
 */
function waitForBrowserClose(child,timeoutMs) {
  if(child.exitCode!==null || child.signalCode!==null) return Promise.resolve(true);
  return new Promise(resolve=>{
    let done=false;
    const finish=closed=>{
      if(done)return;
      done=true;
      clearTimeout(timer);
      child.removeListener('close',onClose);
      resolve(closed);
    };
    const onClose=()=>finish(true);
    const timer=setTimeout(()=>finish(false),timeoutMs);
    child.once('close',onClose);
  });
}

/** Browser QA success must never be rewritten as failure only because
 * a shared CI runner is still releasing its private, temporary profile.
 * Retry only transient OS races; never suppress real DOM/test failures.
 */
async function removeBrowserProfile(profile) {
  for(let attempt=0;attempt<5;attempt++){
    try {
      rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});
      return;
    } catch(error) {
      const code=error?.code;
      if(!['ENOTEMPTY','EBUSY','EPERM'].includes(code))throw error;
      if(attempt===4){
        console.warn('Chromium temporary profile cleanup still busy after bounded retries: '+code);
        return;
      }
      await pause(300*(attempt+1));
    }
  }
}

/** Read fully rendered DOM after a concrete selector exists. No virtual clock.
 * Profiles, cookies and browser processes are ephemeral and always cleaned up.
 */
async function runChromeDomOnce({url,width=1280,height=900,selector,timeoutMs=16000,screenshotPath=null}) {
  assert.ok(url.startsWith('http://127.0.0.1:'),'Browser QA cannot target production');
  const profile=mkdtempSync(join(tmpdir(),'havana-cloud-chrome-cdp-'));
  // Some CI Chrome builds never expose DevToolsActivePort for port=0.
  // Reserve an OS-chosen local port and ask Chrome to bind it explicitly.
  const reservation=makeTcpServer();
  await new Promise((resolve,reject)=>{
    reservation.once('error',reject);
    reservation.listen(0,'127.0.0.1',resolve);
  });
  const reservedPort=reservation.address().port;
  await new Promise(resolve=>reservation.close(resolve));
  const flags=['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-extensions',
    '--no-first-run','--no-default-browser-check','--disable-background-networking',
    '--disable-component-update','--disable-sync','--disable-translate',
    '--disable-features=MediaRouter','--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port='+reservedPort,
    '--user-data-dir='+profile,'about:blank'];
  const child=spawn(executable,flags,{stdio:['ignore','ignore','pipe']});
  let stderr='',closed=false,ws=null,callId=0;
  // Browser smoke must report the real JavaScript exception, not only an
  // empty React root after the selector timeout. Diagnostic-only; no app code.
  const runtimeExceptions=[];
  const port=reservedPort;
  const inflight=new Map();
  child.stderr.on('data',data=>{stderr=(stderr+data.toString()).slice(-12000);});
  child.once('close',()=>{closed=true;});
  async function command(method,params={}){
    const id=++callId;
    const reply=new Promise((resolve,reject)=>inflight.set(id,{resolve,reject}));
    ws.send(JSON.stringify({id,method,params}));
    return reply;
  }
  try {
    const started=Date.now();
    // The kernel assigned port is known. Only the HTTP target probe controls
    // readiness, avoiding banner parsing and obsolete port=0 fallbacks.
    let targets=null;
    for(let i=0;i<300;i++){
      const r=await fetch('http://127.0.0.1:'+port+'/json/list').catch(()=>null);
      if(r?.ok){targets=await r.json();if(targets?.find(x=>x.type==='page'))break;}
      if(closed)break; // A crashed Chrome cannot become ready; outer retry owns relaunch.
      await pause(50);
    }
    const tab=targets?.find(x=>x.type==='page');
    assert.ok(tab?.webSocketDebuggerUrl,'No Chrome page target at CDP port '+port+'; exit='+child.exitCode+'; signal='+child.signalCode+'; stderr='+stderr.slice(-1100));
    ws=new WebSocket(tab.webSocketDebuggerUrl);
    ws.addEventListener('message',event=>{
      const data=JSON.parse(event.data);
      if(data.method==='Runtime.exceptionThrown') {
        const detail=data.params?.exceptionDetails;
        const summary=detail?.exception?.description || detail?.text || 'Unidentified browser exception';
        runtimeExceptions.push(String(summary).slice(0,650));
      }
      if(data.id && inflight.has(data.id)){
        const item=inflight.get(data.id);inflight.delete(data.id);
        if(data.error)item.reject(new Error(data.error.message));else item.resolve(data.result);
      }
    });
    await new Promise((resolve,reject)=>{
      ws.addEventListener('open',resolve,{once:true});
      ws.addEventListener('error',reject,{once:true});
    });
    await command('Page.enable');
    await command('Runtime.enable');
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
    await command('Page.navigate',{url});
    const expression=selector.startsWith('js:')?selector.slice(3):
      'Boolean(document.querySelector('+JSON.stringify(selector)+'))';
    let ready=false;
    while(Date.now()-started<timeoutMs){
      const evaluation=await command('Runtime.evaluate',{
        expression,returnByValue:true,awaitPromise:true,
      });
      if(evaluation?.exceptionDetails)throw Error('Chrome JS exception: '+JSON.stringify(evaluation.exceptionDetails).slice(0,300));
      if(evaluation?.result?.value===true){ready=true;break;}
      await pause(90);
    }
    if(!ready){
      const value=await command('Runtime.evaluate',{expression:'document.body?.innerHTML?.slice(0,480)',returnByValue:true});
      throw Error('DOM readiness timeout: '+selector+'; actual='+JSON.stringify(value?.result?.value)+
        '; runtimeExceptions='+JSON.stringify(runtimeExceptions.slice(-4)));
    }
    const result=await command('Runtime.evaluate',{expression:'document.documentElement.outerHTML',returnByValue:true});
    assert.ok(typeof result?.result?.value==='string','Missing Chrome DOM from CDP');
    // Optional evidence is of the actual compiled React screen (not the CSS fixture).
    // It contains synthetic data only and is never opened against production.
    if(screenshotPath){
      const png=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      assert.ok(typeof png?.data==='string' && png.data.length>100,'Chrome screenshot not available');
      mkdirSync(dirname(screenshotPath),{recursive:true});
      writeFileSync(screenshotPath,Buffer.from(png.data,'base64'));
    }
    return result.result.value;
  }finally {
    if(ws){try{ws.close();}catch{}}
    for(const pending of inflight.values())pending.reject(Error('Chrome CDP closed'));
    inflight.clear();
    if(!closed) {
      child.kill('SIGTERM');
      if(!(await waitForBrowserClose(child,1000))) {
        child.kill('SIGKILL');
        await waitForBrowserClose(child,1600);
      }
    }
    await removeBrowserProfile(profile);
  }
}


/** Retry only a failed Chromium process launch. Never retry or hide a DOM
 * assertion, broken React route or failed browser interaction.
 * Shared CI runners occasionally fail to bind a debug target on first spawn.
 */
export async function runChromeDom(options) {
  for (let attempt=1;attempt<=3;attempt++) {
    try {
      return await runChromeDomOnce(options);
    } catch (error) {
      if (!/No Chrome page target at CDP port/.test(String(error)) || attempt===3) {
        throw error;
      }
      await pause(350 * attempt);
    }
  }
  throw Error('Chromium startup unavailable');
}
