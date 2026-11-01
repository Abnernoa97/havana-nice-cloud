// HAVANA CLOUD: E2E against the actual compiled React PWA with a local fake API.
// No account, session, Cloudflare Worker, Google Drive, or real photo is contacted.
// The server only binds to 127.0.0.1; Playwright blocks all non-loopback traffic.
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from 'playwright';

const root = resolve('dist/client');
const port = 0; // Let the runner allocate a free loopback port.
const folderKey = 'qa-folder-oneui';
const files = Array.from({length: 12}, (_, index) => ({
  key:'qa-photo-'+String(index+1),
  remoteId:'synthetic-'+String(index+1),
  accountId:'synthetic-account',
  accountEmail:'qa.invalid',
  name:'Foto QA '+String(index+1),
  size:1024 * 90,
  mimeType:'image/jpeg',
  eventName:'Prueba ficticia',
  folderKey,
  uploadedAt:new Date(Date.UTC(2026,9,1+index)).toISOString(),
}));
const folders=[{key:folderKey,name:'Álbum QA',parentKey:null,createdAt:'2026-10-01T12:00:00Z',sortOrder:0}];
const calls=[];
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.json':'application/json'};
const image=(idx)=> {
  const shades=['#8eafbd','#9bc0b1','#d1ada1','#d3b1c8','#9aaed0'];
  const color=shades[idx%shades.length];
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="500" height="500"><rect width="500" height="500" fill="'+color+'"/><circle cx="365" cy="126" r="62" fill="#fff" opacity=".45"/><path d="M0 378L138 164L240 278L326 206L500 390V500H0Z" fill="#4f6175" opacity=".4"/><text x="22" y="470" fill="#fff" font-family="sans-serif" font-size="26">QA '+(idx+1)+'</text></svg>';
};
const json=(res,status,value)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value));};
const server=createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,'http://127.0.0.1');
    if(u.pathname.startsWith('/api/')){
      calls.push({method:req.method,path:u.pathname});
      if(req.method!=='GET'){
        return json(res,405,{error:'synthetic_qa_mutations_disabled'});
      }
      if(u.pathname==='/api/auth/status'){
        return json(res,200,{configured:true,authenticated:true});
      }
      if(u.pathname==='/api/bootstrap'){
        return json(res,200,{
          google:{configured:false,callback:'',scope:''},
          accounts:[],folders,items:files,
        });
      }
      const match=u.pathname.match(/^\/api\/media\/(qa-photo-\d+)\/(thumbnail|preview|content)$/);
      if(match) {
        const n=Number(match[1].slice('qa-photo-'.length));
        res.writeHead(200,{'content-type':'image/svg+xml','cache-control':'no-store'});
        return res.end(image(n));
      }
      return json(res,404,{error:'synthetic_qa_no_fixture'});
    }
    let pathname=decodeURIComponent(u.pathname);
    if(pathname==='/' || pathname==='')pathname='/index.html';
    const filename=resolve(root,'.'+pathname);
    if(!(filename===root || filename.startsWith(root+sep)))return json(res,403,{error:'outside_root'});
    const bytes=await readFile(filename).catch(()=>null);
    if(!bytes)return json(res,404,{error:'asset_missing'});
    res.writeHead(200,{'content-type':mime[extname(filename)]||'application/octet-stream','cache-control':'no-store'});
    res.end(bytes);
  }catch(err){json(res,500,{error:'qa_server_error'});}
});
await new Promise(resolveReady=>server.listen(port,'127.0.0.1',resolveReady));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({
  viewport:{width:390,height:844},
  deviceScaleFactor:1,
  isMobile:true,
  hasTouch:true,
  serviceWorkers:'block',
});
await context.route('**/*',async route=>{
  const url=route.request().url();
  if(!url.startsWith(base+'/'))return route.abort('blockedbyclient');
  return route.continue();
});
const page=await context.newPage();
const evidence='oneui-visual-evidence';
await mkdir(evidence,{recursive:true});
const findings=[],failures=[];
const assertion=(name,ok,detail)=>{
  findings.push({name,result:ok?'PASS':'FAIL',detail:detail||''});
  if(!ok)failures.push(name+(detail?' · '+detail:''));
};
const snapshot=async name=>page.screenshot({path:evidence+'/real-react-'+name+'.png',fullPage:true,animations:'disabled'});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
try {
  await page.goto(base+'/',{waitUntil:'domcontentloaded'});
  await page.locator('.galleryAlbumsRoot').waitFor({timeout:20000});
  const rootTile=page.getByRole('button',{name:'Abrir álbum Álbum QA'});
  await rootTile.waitFor({timeout:15000});
  assertion('Authenticated React PWA renders synthetic folder',await rootTile.count()===1);
  await snapshot('albums');
  await rootTile.click();
  await page.locator('.galleryInsideAlbum').waitFor({timeout:10000});
  await page.getByRole('button',{name:'Abrir foto Foto QA 1',exact:true}).waitFor({timeout:10000});
  assertion('Real React folder navigation',await page.locator('.galleryInsideAlbum').count()===1);
  assertion('Synthetic photo tiles rendered',(await page.locator('.mediaTile').count())===files.length);
  await snapshot('inside');

  await page.getByRole('button',{name:'Opciones de vista'}).first().click();
  await page.locator('.galleryViewMenu').waitFor();
  await page.locator('.galleryViewMenu button').filter({hasText:'Lista'}).click();
  assertion('Live view switch to list',await page.locator('.contentCollection.view-list').count()===1);
  await page.getByRole('button',{name:'Opciones de vista'}).first().click();
  await page.locator('.galleryViewMenu button').filter({hasText:'Grande'}).click();
  assertion('Return from list to grid',await page.locator('.contentCollection.view-large').count()===1);

  await page.getByRole('button',{name:'Buscar',exact:true}).first().click();
  const search=page.getByRole('textbox',{name:'Buscar álbum o archivo'});
  await search.waitFor();
  await search.fill('Foto QA 12');
  assertion('Live search filter',await page.locator('.mediaTile').count()===1);
  await search.fill('');
  await page.getByRole('button',{name:'Buscar',exact:true}).first().click();
  assertion('Close gallery search restores tiles',await page.locator('.mediaTile').count()===files.length);

  const thumb=page.getByRole('button',{name:'Abrir foto Foto QA 1',exact:true});
  await thumb.click();
  await page.locator('.mediaViewerScreen').waitFor({timeout:10000});
  assertion('Real React photo viewer opens',await page.locator('.mediaViewerScreen').count()===1);
  await snapshot('viewer');
  await page.locator('.mediaViewerScreen .viewerClose').click();
  await page.locator('.mediaViewerScreen').waitFor({state:'detached',timeout:10000});
  assertion('Viewer close returns to album',await page.locator('.galleryInsideAlbum').count()===1);

  const hold=page.getByRole('button',{name:'Abrir foto Foto QA 1',exact:true});
  await hold.scrollIntoViewIfNeeded();
  const rect=await hold.boundingBox();
  if(!rect)throw new Error('No coordinates for long press');
  await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
  await page.mouse.down();
  await page.waitForTimeout(520);
  await page.mouse.up();
  await page.locator('.selectionMode').waitFor({timeout:10000});
  assertion('Actual onPointerDown long press selects media',await page.locator('.gallerySelectionMark').count()===1);
  await snapshot('selected');
  await page.getByRole('button',{name:'Abrir foto Foto QA 2',exact:true}).click();
  assertion('Selection mode supports additional tile',await page.locator('.gallerySelectionMark').count()===2);
  await page.getByRole('button',{name:'Cancelar selección'}).click();
  assertion('Cancel selection removes marks',await page.locator('.gallerySelectionMark').count()===0);

  const pinch=await page.evaluate(()=>{
    const section=document.querySelector('.galleryInsideAlbum .contentCollection');
    if(!section)return {error:'No grid'};
    const before=[...section.classList].find(x=>x.startsWith('view-'));
    const t=(id,x,y)=>new Touch({identifier:id,target:section,clientX:x,clientY:y});
    const trigger=(name,list)=>section.dispatchEvent(new TouchEvent(name,{
      bubbles:true,cancelable:true,touches:list,targetTouches:list,changedTouches:list,
    }));
    const first=[t(1,120,240),t(2,260,240)];
    const second=[t(1,175,240),t(2,205,240)];
    trigger('touchstart',first);trigger('touchmove',second);trigger('touchend',[]);
    return {before};
  });
  await page.waitForTimeout(120);
  const densityAfter=await page.locator('.contentCollection').getAttribute('class');
  assertion('React pinch handlers respond to touch events',!pinch.error && pinch.before==='view-large' && densityAfter.includes('view-medium'),JSON.stringify({pinch,densityAfter}));

  const unexpectedWrites=calls.filter(x=>x.method!=='GET');
  assertion('Zero API mutation calls',unexpectedWrites.length===0,JSON.stringify(unexpectedWrites));
  assertion('No unhandled React page errors',errors.length===0,JSON.stringify(errors.slice(0,4)));
} catch(e) {
  failures.push(String(e?.stack||e));
  findings.push({name:'Harness execution',result:'FAIL',detail:String(e?.message||e)});
} finally {
  await writeFile(evidence+'/real-react-interactions.json',JSON.stringify({
    environment:'real React bundle with local-only synthetic API',
    authenticatedUser:false,realUserData:false,productionAccess:false,
    assertions:findings,failures,
    apiCalls:calls.reduce((acc,x)=>{acc[x.method+' '+x.path]=(acc[x.method+' '+x.path]||0)+1;return acc;},{}),
    pageErrors:errors.slice(0,12),
  },null,2));
  await context.close();
  await browser.close();
  await new Promise(resolveClose=>server.close(resolveClose));
}
console.log(JSON.stringify({passed:findings.filter(x=>x.result==='PASS').length,total:findings.length,failures,findings},null,2));
if(failures.length)process.exitCode=1;
