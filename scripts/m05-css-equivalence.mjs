// Controlled comparison of shipped CSS to the exact 1610 source, no real accounts.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {restoreM05Baseline} from '../tests/fixtures/m05-css-history.mjs';
const root=resolve(import.meta.dirname,'..');
const read=p=>readFileSync(join(root,p),'utf8');
const paths=[...read('src/app/main.tsx').matchAll(/^import '\.\.\/([^']+\.css)';$/gm)].map(m=>'src/'+m[1]);
assert.equal(paths.length,42);
const plain=paths.map(read).join('\n');
const baseline=paths.map(p=>restoreM05Baseline(p,read(p))).join('\n');
const chrome=process.env.CHROME_BIN||spawnSync('bash',['-lc','command -v google-chrome || command -v chromium'],{encoding:'utf8'}).stdout.trim();
assert.ok(chrome,'Chromium required');
const markup=`<div class="minimalCloud">
<div class="bottomDock"><button data-qa="dock" class="dockItem">Item</button><button data-qa="add" class="dockAdd">+</button><button data-qa="open" class="dockAdd open">+</button></div>
<footer class="publicFooter"><a data-qa="footer" href="#x">Footer</a></footer>
<div class="duplicateCopies"><button data-qa="trash" class="duplicateTrashCopies">Trash</button><div data-qa="safety" class="duplicateSafetyNote">Note</div></div>
<div class="galleryAlbumsRoot">
<div class="samsungAlbumTile"><div class="albumMeta"><b data-qa="samsung-title">Album</b><small data-qa="samsung-count">15</small></div></div>
${['small','medium','large'].map(mode=>`<div class="contentCollection view-${mode}"><div class="folderTile"><div class="albumMeta"><b data-qa="${mode}-title">Title</b><small data-qa="${mode}-count">12</small></div><div data-qa="${mode}-folder" class="folderPreview"></div></div></div>`).join('')}
<div class="contentTile"><div data-qa="media" class="mediaPreview"></div><div data-qa="shared" class="mediaPreview folderPreview"></div></div>
<div data-qa="folder" class="folderPreview"></div></div>
<div class="mediaDetailsBackdrop"><section class="mediaDetailsSheet" data-qa="details"><h2>Details</h2><dl class="mediaDetailsList"><div data-qa="details-row"><dt>name</dt><dd>file</dd></div></dl></section></div>
</div>`;
const widths=[[360,820],[390,844],[414,896],[500,860],[520,900],[521,900],[600,900],[601,900],[820,1180],[1280,800],[844,390]];
const encode=v=>JSON.stringify(v).replace(/<\//g,'<\\/');
const html=`<!doctype html><meta charset="utf-8"><div id="frames"></div><pre id="result">PENDING</pre><script>
const before=${encode(baseline)},after=${encode(plain)},markup=${encode(markup)},sizes=${encode(widths)};
async function snapshot(css,width,height){
 const f=document.createElement('iframe');f.style.cssText='width:'+width+'px;height:'+height+'px;border:0';
 const loaded=new Promise(resolve=>f.onload=resolve);f.srcdoc='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style>'+markup;document.getElementById('frames').append(f);await loaded;
 const doc=f.contentDocument,w=f.contentWindow,out={width:w.innerWidth};
 for(const el of doc.querySelectorAll('[data-qa]')){
   const c=w.getComputedStyle(el),props={};
   for(const key of Array.from(c))props[key]=c.getPropertyValue(key);
   const rect=el.getBoundingClientRect();
   out[el.dataset.qa]={props,rect:[rect.x,rect.y,rect.width,rect.height]};
 }
 f.remove();return out;
}
(async()=>{const diff=[];let count=0;
for(const [w,h] of sizes){const a=await snapshot(before,w,h),b=await snapshot(after,w,h);for(const k of Object.keys(a)){count++;if(JSON.stringify(a[k])!==JSON.stringify(b[k])){const changed=Object.keys(a[k]?.props||{}).filter(p=>a[k].props[p]!==b[k]?.props?.[p]);diff.push({w,h,k,changed,oldRect:a[k]?.rect,newRect:b[k]?.rect});}}}
document.getElementById('result').textContent=JSON.stringify({count,diff});})().catch(e=>document.getElementById('result').textContent=JSON.stringify({error:String(e)}));
</script>`;
const dir=mkdtempSync(join(tmpdir(),'havana-m05-equivalence-'));
try{
 const file=join(dir,'test.html');writeFileSync(file,html);
 const run=spawnSync(chrome,['--headless=new','--no-sandbox','--disable-gpu','--disable-background-networking','--disable-dev-shm-usage','--virtual-time-budget=15000','--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:45000,maxBuffer:12*1024*1024});
 assert.equal(run.status,0,run.stderr?.slice(-500));
 const raw=run.stdout.match(/<pre id="result">([^<]+)<\/pre>/)?.[1];
 assert.ok(raw&&raw!=='PENDING','Computed CSS comparison did not complete');
 const report=JSON.parse(raw.replaceAll('&quot;','"').replaceAll('&amp;','&'));
 assert.ok(!report.error,report.error);
 assert.ok(report.count>100);
 assert.deepEqual(report.diff,[],'All computed properties and bounding rectangles must match');
 console.log('M05 identical computed CSS: '+report.count+' comparisons across '+widths.length+' viewport configurations');
}finally{rmSync(dir,{recursive:true,force:true});}
