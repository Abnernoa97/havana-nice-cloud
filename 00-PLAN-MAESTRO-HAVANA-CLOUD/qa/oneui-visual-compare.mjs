// Isolated synthetic visual comparison. Never opens the authenticated PWA or real media.
// Run from the repository root, using Chromium from Playwright on a CI runner.
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const baseline = execFileSync('git', ['show', 'origin/main:src/style.css'], {encoding:'utf8'});
const candidate = await readFile('src/style.css','utf8');
const out = 'oneui-visual-evidence';
await mkdir(out,{recursive:true});
const browser = await chromium.launch({headless:true});
const widths = [{name:'phone',width:390,height:844},{name:'tablet',width:800,height:1000}];
const states = ['albums','inside','selected','menu'];
const svg = (index) => {
  const palette = ['#9bc9c5','#aec4e9','#d1bbcc','#e3c6a0','#b8c9ac','#b9aecf'];
  const color = palette[index % palette.length];
  const markup = '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420"><rect width="420" height="420" fill="' + color + '"/><circle cx="320" cy="105" r="69" fill="#ffffff" opacity=".28"/><path d="M0 320L130 175L230 255L300 190L420 345V420H0Z" fill="#5f7893" opacity=".3"/></svg>';
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(markup);
};
const mediaCard = (i,selected) => '<article class="contentTile mediaTile' + (selected && i < 2 ? ' selected' : '') + '"><button type="button" class="mediaPreview mediaOpenButton" aria-label="Foto de prueba ' + (i+1) + '"><img class="galleryThumbImage" alt="" src="' + svg(i) + '"/>' + (selected && i < 2 ? '<span class="gallerySelectionMark">✓</span>' : '') + '</button><div class="tileMeta mediaInfo listInfoPanel"><b>Foto de prueba ' + (i+1) + '</b><small>1 MB</small></div></article>';
const albumCard = (i) => '<button type="button" class="contentTile folderTile samsungAlbumTile"><span class="folderPreview albumCover albumCover-1"><img class="galleryThumbImage" alt="" src="' + svg(i) + '"/></span><span class="tileMeta albumMeta"><b>Álbum de prueba ' + (i+1) + '</b><small>12</small></span></button>';
function fixture(state,stylesheet) {
  const inside = state !== 'albums' && state !== 'menu';
  const selected = state === 'selected';
  const menu = state === 'menu';
  const rootClass = inside ? 'galleryInsideAlbum' : 'galleryAlbumsRoot';
  const heading = inside ? 'Álbum de prueba' : 'Álbumes';
  const headingPart = selected
    ? '<div class="gallerySelectionHeader"><button class="gallerySelectionClose" type="button">×</button><strong>2</strong><div class="gallerySelectionActions"><button class="galleryDownloadAction">DESCARGAR</button><button class="galleryMoveAction">MOVER</button><button class="galleryDeleteAction">BORRAR</button></div></div>'
    : '<div class="galleryTitleRow">' + (inside ? '<button class="galleryBack" aria-label="Volver">‹</button>' : '') + '<h1>' + heading + '</h1><div class="galleryHeaderActions"><button aria-label="Buscar">⌕</button><button class="galleryMore" aria-label="Vista">⋮</button></div></div>';
  const menuPart = menu ? '<div class="galleryViewMenu" role="menu"><button class="active"><span>Lista</span><i>✓</i></button><button><span>Grande</span><i></i></button><button><span>Mediana</span><i></i></button><button><span>Pequeña</span><i></i></button></div>' : '';
  const cards = inside ? Array.from({length:12},(_,i)=>mediaCard(i,selected)).join('') : Array.from({length:6},(_,i)=>albumCard(i)).join('');
  const gridClass = inside ? 'contentCollection mediaOnly view-medium' : 'contentCollection hasAlbums view-medium';
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>' + stylesheet + '</style></head><body><main class="shell cloudBrowser minimalCloud ' + rootClass + (selected ? ' selectionMode':'') + '"><header class="galleryHeader">' + headingPart + menuPart + '</header><section class="' + gridClass + '">' + cards + '</section></main></body></html>';
}
let findings=[];
for(const viewport of widths) {
  const page=await browser.newPage({viewport:{width:viewport.width,height:viewport.height},deviceScaleFactor:1});
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const state of states) {
    const label=viewport.name+'-'+state;
    await page.setContent(fixture(state,baseline),{waitUntil:'load'});
    await page.locator('.galleryHeader').waitFor();
    const before = await page.screenshot({path:out+'/'+label+'-before.png',animations:'disabled',fullPage:true});
    await page.setContent(fixture(state,candidate),{waitUntil:'load'});
    await page.locator('.galleryHeader').waitFor();
    const after = await page.screenshot({path:out+'/'+label+'-after.png',animations:'disabled',fullPage:true});
    const p=PNG.sync.read(before),q=PNG.sync.read(after);
    if(p.width!==q.width||p.height!==q.height) {
      findings.push({label,result:'SIZE_CHANGED',before:[p.width,p.height],after:[q.width,q.height]});
      continue;
    }
    const diff=new PNG({width:p.width,height:p.height});
    const differingPixels=pixelmatch(p.data,q.data,diff.data,p.width,p.height,{threshold:0.08,includeAA:true});
    await writeFile(out+'/'+label+'-diff.png',PNG.sync.write(diff));
    findings.push({label,result:differingPixels===0?'IDENTICAL':'DIFFERENT',differingPixels,pixels:p.width*p.height});
  }
  await page.close();
}
await browser.close();
const html=['<!doctype html><meta charset="utf-8"><title>One UI - Before / After (synthetic QA)</title><style>body{font-family:system-ui;background:#f5f6f8;color:#1a2733;padding:20px}section{margin:26px 0;border-top:1px solid #ccc}figure{display:inline-block;vertical-align:top;margin:8px;width:min(31%,390px)}img{max-width:100%;border:1px solid #ccc}figcaption{padding:5px}</style><h1>HAVANA CLOUD One UI · Antes y después</h1><p>Prueba sintética con imágenes ficticias. No prueba login, caché, gestos ni dispositivo Android.</p>'];
for(const item of findings) {
  html.push('<section><h2>'+item.label+' · '+item.result+' ('+(item.differingPixels??'size')+')</h2>');
  for(const side of ['before','after','diff'])html.push('<figure><img loading="lazy" src="'+item.label+'-'+side+'.png"><figcaption>'+side+'</figcaption></figure>');
  html.push('</section>');
}
await writeFile(out+'/index.html',html.join('\n'));
await writeFile(out+'/report.json',JSON.stringify({base:'main',candidate:'audit/plan-maestro-unico-20261029',synthetic:true,states:findings},null,2));
console.log(JSON.stringify(findings,null,2));
if(findings.some(x=>x.result!=='IDENTICAL'))process.exitCode=1;
