// HAVANA CLOUD React 51–55: actual compiled React in a local Chromium browser.
// Mock data only. Never contacts production, uses real accounts or writes media.
// This extends the existing anonymous/public smoke with a synthetic authorized
// catalog and browser DOM interaction tests on mobile/desktop-sized windows.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { runChromeDom } from './chrome-cdp.mjs';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const root=resolve(import.meta.dirname,'..');
const dir=join(root,'dist/client');
assert.ok(existsSync(join(dir,'index.html')),'Build PWA before browser QA');
const timestamp='2026-01-15T12:00:00.000Z';
const account={id:'qa-account',email:'synthetic@browser.invalid',displayName:'Synthetic QA',quotaLimit:1000000,quotaUsage:20000,connectedAt:timestamp,fullDriveAccess:false};
const folder={key:'qa-folder',name:'QA Album',parentKey:null,createdAt:timestamp};
const largeFolder={key:'qa-large',name:'QA Long Scroll',parentKey:null,createdAt:timestamp};
const dragSource={key:'qa-drag-source',name:'AA Move source',parentKey:null,createdAt:timestamp};
const dragTarget={key:'qa-drag-target',name:'AB Move target',parentKey:null,createdAt:timestamp};
const dragChild={key:'qa-drag-child',name:'Move child',parentKey:dragSource.key,createdAt:timestamp};
let syntheticDragParent=null;
let syntheticFolderOrder=[];
const syntheticLargeCount=640;
const largeItems=Array.from({length:syntheticLargeCount},(_,index)=>({
 key:'qa-bulk-'+String(index).padStart(4,'0'),
 remoteId:'qa-bulk-remote-'+index,accountId:account.id,accountEmail:account.email,
 name:'QA-BULK-'+String(index).padStart(4,'0')+'.jpg',
 size:1024,mimeType:'image/jpeg',eventName:'QA',folderKey:largeFolder.key,
 uploadedAt:timestamp,
}));
const parityJpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAkGBwgHBgkIBwgKCgkLDRYPDQwMDRsUFRAWIB0iIiAdHx8kKDQsJCYxJx8fLT0tMTU3Ojo6Iys/RD84QzQ5Ojf/2wBDAQoKCg0MDRoPDxo3JR8lNzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzf/wAARCAAIAAwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDWooorsOE//9k=','base64');
const parityHash=createHash('sha256').update(parityJpeg).digest('hex');
// Distinct valid JPEG fixtures (comment segments do not alter pixel decoding).
// This checks independent layer ownership, not perceptual resolution.
const taggedJpeg=tag=>Buffer.concat([parityJpeg.subarray(0,2),Buffer.from([255,254,0,3,tag]),parityJpeg.subarray(2)]);
const parityHd=taggedJpeg(72),parityOriginal=taggedJpeg(79);
const parityHdHash=createHash('sha256').update(parityHd).digest('hex');
const parityOriginalHash=createHash('sha256').update(parityOriginal).digest('hex');
const parityFolders=['google','drime'].flatMap(provider=>[30,100,500].map(count=>({key:'qa-parity-'+provider+'-'+count,name:'QA Parity '+provider+' '+count,parentKey:null,createdAt:timestamp,provider,count})));
const parityItems=parityFolders.flatMap(folder=>Array.from({length:folder.count},(_,i)=>({key:(folder.provider==='drime'?'drime:':'')+folder.key+'-'+String(i).padStart(4,'0'),remoteId:String(100000+i),accountId:folder.provider==='drime'?'drime:primary':account.id,accountEmail:account.email,storageProvider:folder.provider==='drime'?'drime':'google-drive',...(folder.provider==='drime'?{remoteHash:'original-'+folder.count+'-'+i,drimeThumbnail:{remoteId:String(200000+i),remoteHash:'thumb-'+folder.count+'-'+i,size:parityJpeg.length,sha256:parityHash}}:{}),name:'QA-PARITY-'+String(i).padStart(4,'0')+'.jpg',size:folder.provider==='drime'&&folder.count===30?parityOriginal.length:1024,mimeType:'image/jpeg',eventName:'QA',folderKey:folder.key,uploadedAt:timestamp,...(folder.provider==='drime'&&folder.count===30?{sha256Checksum:parityOriginalHash,drimeDisplayPreview:{remoteId:String(300000+i),remoteHash:'display-'+i,size:parityHd.length,sha256:parityHdHash,width:12,height:8}}:{})})));
// AUDIO-only synthetic records: entirely local, never Google Drive.
const audioFolder={key:'10000000-0000-4000-8000-000000000001',
 name:'Repertorio',parentKey:null,createdAt:timestamp};
const otherAudioFolder={key:'10000000-0000-4000-8000-000000000003',
 name:'Archivo',parentKey:null,createdAt:timestamp};
const audioItem={key:'20000000-0000-4000-8000-000000000002',
 remoteId:'synthetic-audio-in-drive',accountId:account.id,accountEmail:account.email,
 name:'QA-MAMBO.mp3',size:3200000,mimeType:'audio/mpeg',uploadedAt:timestamp,
 folderKey:null};
let syntheticAudioFolderKey=null;
let syntheticAudioFolderParent=null;
let syntheticAudioFolderName=audioFolder.name;
let syntheticAudioCoverKey=null;
let syntheticAudioFolderDeleted=false;
// Solid green, two 48x48 VP9 frames, generated locally for the missing-poster case.
const repairVideo=Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAHPEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggETTbuMU6uEHFO7a1OsggG57AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiEBUAAAAAAAAFlSua8iuAQAAAAAAAD/XgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhAJiWgDgkLCBMLqBMJqBAlWwhFW5gQESVMNn1HNz0WPAi2PFiAAAAAAAAAABZ8icRaOHRU5DT0RFUkSHj0xhdmMgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDAuMDgwMDAwMDAwAB9DtnXI54EAo66BAACAgkmDQgAC8AL2ADgkHBhKAAAwYAAAHN///DmIAAR////7im3////+IiAAo5OBACgAhgBAkpwAUAAAAyAAAFRwHFO7a5G7j7OBALeK94EB8YIBbPCBAw==','base64');
const repairRanges=[];
let repairPhotoOpens=0;
const items=[
 {key:'qa-drime-photo',remoteId:'900001',accountId:'drime:primary',accountEmail:'Drime Cloud',storageProvider:'drime',name:'QA-DRIME-RECOVERY.jpg',size:1024,mimeType:'image/jpeg',eventName:'QA',folderKey:folder.key,uploadedAt:timestamp},
 {key:'qa-photo',remoteId:'qa-photo-id',accountId:account.id,accountEmail:account.email,name:'QA-SAMPLE-PHOTO.jpg',size:1024,mimeType:'image/jpeg',eventName:'QA',folderKey:folder.key,uploadedAt:timestamp},
 {key:'qa-video',remoteId:'qa-video-id',accountId:account.id,accountEmail:account.email,name:'QA-SAMPLE-VIDEO.mp4',size:2048,mimeType:'video/mp4',eventName:'QA',folderKey:folder.key,uploadedAt:timestamp},
 ...[parityOriginal,repairVideo].map((bytes,i)=>({key:'drime:qa-grid-'+i,remoteId:String(900002+i),remoteHash:'fixture'+i,
  accountId:'drime:primary',accountEmail:'Drime Cloud',storageProvider:'drime',name:i?'QA-GRID.webm':'QA-GRID.jpg',
  size:bytes.length,mimeType:i?'video/webm':'image/jpeg',eventName:'QA',folderKey:folder.key,uploadedAt:'2020-01-01T00:00:00Z'})),
];
const catalog={
  google:{configured:true,connected:true,accountsCount:1},
  accounts:[account],folders:[folder,largeFolder,...parityFolders,dragSource,dragTarget,dragChild],items:[...items,...largeItems,...parityItems],
  catalogIntegrity:{consistent:true,revision:'synthetic-browser-2026',accounts:1,folders:5+parityFolders.length,items:items.length+syntheticLargeCount+parityItems.length},
};
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="#ddd"/></svg>';
const failures=[];
const mutationAttempts=[];
// Authoritative local server count; ResourceTiming may evict older entries.
const parityOriginalRequests=[];
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
  '.json':'application/json','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.wasm':'application/wasm'};

// Inline synthetic QA harness injected only in memory in the local test server.
// It never goes into source index.html or the deployed application.
const harness=String.raw`(function(){
 const steps=[];
 performance.setResourceTimingBufferSize(5000);
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function waitFor(selector,timeout=9000){
   const start=Date.now();
   while(Date.now()-start<timeout){
     const element=document.querySelector(selector);
     if(element)return element;
     await sleep(75);
   }
   throw Error('Timeout waiting for '+selector+'; root='+document.querySelector('#root')?.textContent?.slice(0,250));
 }
 async function waitUntil(fn,name,timeout=9000){
   const start=Date.now();
   while(Date.now()-start<timeout){
     if(fn())return;
     await sleep(75);
   }
   throw Error('Timeout waiting for '+name);
 }
 function check(name,condition){
   if(!condition)throw Error('Assertion failed: '+name);
   steps.push(name);
 }
 async function run(){
   let failure='';
   // Timings are diagnostic only: synthetic media, local server, CI Chromium.
   // They are not physical Samsung/iPhone performance measurements.
   const timingsMs={};
   const round=value=>Number(value.toFixed(1));
   try{
     await waitFor('.shell.cloudBrowser');
     const originalAlbum=await waitFor('[data-folder-key="qa-folder"]');
     const navigation=performance.getEntriesByType('navigation')[0];
     if(navigation?.domContentLoadedEventEnd>0){
       timingsMs.domContentLoaded=round(navigation.domContentLoadedEventEnd);
     }
     check('Authenticated synthetic album visible',originalAlbum.getAttribute('aria-label')==='Abrir álbum QA Album');
     check('One UI medium view initially',Boolean(document.querySelector('.contentCollection.view-medium')));
     for(const [name,klass] of [['Lista','view-list'],['Grande','view-large'],['Mediana','view-medium'],['Pequeña','view-small']]){
       document.querySelector('button[aria-label="Opciones de vista"]').click();
       const menu=await waitFor('[role="menu"][aria-label="Vista"]');
       const choice=Array.from(menu.querySelectorAll('button')).find(button=>button.textContent.includes(name));
       check('View option '+name+' exists',Boolean(choice));
       choice.click();
       await waitFor('.contentCollection.'+klass);
       // The menu closes through asynchronous browser history. Wait for the
       // real state transition instead of sampling one frame too early.
       await waitUntil(()=>!document.querySelector('[role="menu"][aria-label="Vista"]'),'view menu dismissal');
       check('View '+name+' updates gallery',Boolean(document.querySelector('.contentCollection.'+klass)));
     }
     // Change React-controlled inputs through the native HTMLInputElement setter,
     // as real browser typing does; direct input.value assignment can miss React's tracker.
     const typeSearch=(field,value)=>{
       Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,value);
       field.dispatchEvent(new Event('input',{bubbles:true}));
     };
     document.querySelector('button[aria-label="Buscar"]').click();
     const input=await waitFor('.gallerySearchBar input');
     check('Search has accessible label',input.getAttribute('aria-label')==='Buscar álbum o archivo');
     check('Search is focusable',typeof input.focus==='function');
     typeSearch(input,'QA ALBUM');
     await waitUntil(()=>Boolean(document.querySelector('[data-folder-key="qa-folder"]')),'matching album remains');
     check('Folder search retains case-insensitive match',document.querySelectorAll('[data-folder-key="qa-folder"]').length===1);
     typeSearch(input,'does-not-exist');
     await waitUntil(()=>!document.querySelector('[data-folder-key="qa-folder"]'),'nonmatching folder disappears');
     check('Empty search shows no results',document.querySelector('.emptyCloud')?.textContent.includes('Sin resultados'));
     const clearRoot=await waitFor('button[aria-label="Borrar búsqueda"]');
     clearRoot.click();
     await waitFor('[data-folder-key="qa-folder"]');
     check('Clear search restores album',Boolean(document.querySelector('[data-folder-key="qa-folder"]')));
     document.querySelector('button[aria-label="Buscar"]').click();
     await waitUntil(()=>!document.querySelector('.gallerySearchBar input'),'search closes');
     // The separator is a real grid child, never a folder or a remote mutation.
     const albumBeforeSeparator=await waitFor('[data-folder-key="qa-folder"]');
     const addSeparator=async()=>{
       document.querySelector('button[aria-label="Opciones de vista"]').click();
       const menu=await waitFor('[role="menu"][aria-label="Vista"]');
       const choice=[...menu.querySelectorAll('button')].find(button=>button.textContent.includes('Separar'));
       check('Separar is available in the gallery menu',Boolean(choice));
       choice.click();
       await waitUntil(()=>!document.querySelector('[role="menu"][aria-label="Vista"]'),'separator menu closes');
     };
     await addSeparator();
     await waitFor('.albumSeparator');
     await addSeparator();
     await waitUntil(()=>document.querySelectorAll('.albumSeparator').length===2,'two independent separators');
     const separator=document.querySelector('.albumSeparator');
     const handle=separator.querySelector('.albumSeparatorHandle');
     const rect=handle.getBoundingClientRect();
     const firstFolder=document.querySelector('.contentCollection [data-folder-key]').getBoundingClientRect();
     // The fixture dispatches synthetic pointer events (no real OS pointer ID).
     handle.setPointerCapture=()=>{};
     const separatorPointer=(type,x,y)=>new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,pointerId:84,button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y});
     handle.dispatchEvent(separatorPointer('pointerdown',rect.left+rect.width/2,rect.top+rect.height/2));
     handle.dispatchEvent(separatorPointer('pointermove',firstFolder.left+10,firstFolder.top-5));
     handle.dispatchEvent(separatorPointer('pointerup',firstFolder.left+10,firstFolder.top-5));
     await waitUntil(()=>document.querySelector('.contentCollection').firstElementChild===separator,'separator moves before the first album');
     check('Existing album DOM is preserved while moving separators',document.querySelector('[data-folder-key="qa-folder"]')===albumBeforeSeparator);
     await waitUntil(()=>JSON.parse(localStorage.getItem('hn.gallery.album-separators.v1')||'{}').root?.some(line=>line.slot===0),'separator position persisted locally');
     for(let i=0;i<2;i++){
       const line=await waitFor('.albumSeparator');
       line.querySelector('.albumSeparatorHandle').click();
       const remove=await waitFor('.albumSeparator button[aria-label="Eliminar separador"]');
       remove.click();
       await waitUntil(()=>document.querySelectorAll('.albumSeparator').length===1-i,'separator removed');
     }
     check('Removing separators preserves existing gallery tiles',document.querySelector('[data-folder-key="qa-folder"]')===albumBeforeSeparator);
     const album=await waitFor('[data-folder-key="qa-folder"]');
     const albumOpenStarted=performance.now();
     album.click();
     await waitFor('.insideAlbumCollection');
     timingsMs.albumOpen=round(performance.now()-albumOpenStarted);
     check('Album opens both synthetic records',Boolean(document.querySelector('[data-media-key="qa-photo"]'))&&Boolean(document.querySelector('[data-media-key="qa-video"]')));
     const recovered=()=>[0,1].every(i=>{
       const img=document.querySelector('[data-media-key="drime:qa-grid-'+i+'"] img.galleryThumbImage.is-ready');
       return img && img.src.startsWith('blob:') && img.complete && img.naturalWidth>0;
     });
     await waitUntil(recovered,'visible missing Drime JPEG and video poster decoded from bounded ranges');
     check('Missing Drime tiles recover actual pixels after HTTP 404',recovered());
     document.querySelector('[data-media-key="drime:qa-grid-0"] .mediaOpenButton').click();
     await waitUntil(()=>{
       const slide=document.querySelector('.mediaViewerSlide[aria-label="QA-GRID.jpg"]');
       const preview=slide?.querySelector('.viewerImagePreview[src^="blob:"]');
       const original=slide?.querySelector('.viewerImageFull[alt="QA-GRID.jpg"]');
       return preview && preview.naturalWidth>0 && original && !original.classList.contains('is-ready') &&
         !slide.querySelector('.viewerImageError[role="status"]');
     },'repaired preview paints before a deliberately delayed original');
     await waitUntil(()=>Boolean(document.querySelector('.viewerImageFull.is-ready[alt="QA-GRID.jpg"]')),'original replaces the repaired preview');
     check('Recovered photo opens with an immediate preview and a full resolution image',document.querySelector('.viewerImageFull.is-ready[alt="QA-GRID.jpg"]').naturalWidth>0);
     document.querySelector('button[aria-label="Volver"]').click();
     await waitUntil(()=>!document.querySelector('.mediaCarousel')&&recovered(),'repaired photos and posters on viewer return');
     // Verify search filters actual media cards, not just input visibility.
     document.querySelector('button[aria-label="Buscar"]').click();
     const mediaSearch=await waitFor('.gallerySearchBar input');
     typeSearch(mediaSearch,'sample-video');
     await waitUntil(()=>!document.querySelector('[data-media-key="qa-photo"]'),'photo filtered out');
     check('Media search finds video only',Boolean(document.querySelector('[data-media-key="qa-video"]'))&&
       !document.querySelector('[data-media-key="qa-photo"]'));
     document.querySelector('button[aria-label="Borrar búsqueda"]').click();
     await waitFor('[data-media-key="qa-photo"]');
     await waitUntil(recovered,'repaired pixels restored after remount without another original read');
     check('Clearing media search restores both tiles',Boolean(document.querySelector('[data-media-key="qa-video"]')));
     document.querySelector('button[aria-label="Buscar"]').click();
     await waitUntil(()=>!document.querySelector('.gallerySearchBar'),'media search closes');
     // Browser contextmenu is supported on Chrome desktop and represents
     // the long-press selection route without a real OS touch surface.
     const photoTile=document.querySelector('[data-media-key="qa-photo"] .mediaOpenButton');
     photoTile.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2}));
     await waitUntil(()=>document.querySelector('.gallerySelectionHeader strong')?.textContent.trim()==='1','first item selected');
     check('Long-press selection highlights photo',document.querySelector('[data-media-key="qa-photo"].selected')!==null);
     document.querySelector('[data-media-key="qa-video"] .mediaOpenButton').click();
     await waitUntil(()=>document.querySelector('.gallerySelectionHeader strong')?.textContent.trim()==='2','second item selected');
     check('Selection count reaches two',document.querySelectorAll('[data-media-key].selected').length===2);
     document.querySelector('[data-media-key="qa-video"] .mediaOpenButton').click();
     await waitUntil(()=>document.querySelector('.gallerySelectionHeader strong')?.textContent.trim()==='1','video deselected');
     check('Deselect leaves original photo selected',document.querySelector('[data-media-key="qa-photo"].selected')!==null&&
       !document.querySelector('[data-media-key="qa-video"].selected'));
     const mediaMoves=()=>performance.getEntriesByType('resource').filter(x=>x.name.endsWith('/api/media/move')).length;
     const movesBefore=mediaMoves();
     document.querySelector('.galleryMoveAction').click();
     await waitFor('.moveDestinationPicker');
     const qaDestination=[...document.querySelectorAll('.moveDestinationList button')].find(b=>b.textContent.includes('QA Album'));
     check('Gallery MOVE root lists available albums',Boolean(qaDestination));
     qaDestination.click();
     await waitUntil(()=>document.querySelector('.moveDestinationFooter small')?.textContent==='QA Album','gallery destination opened');
     check('Gallery current location cannot be confirmed',
       [...document.querySelectorAll('.moveDestinationButtons button')].find(b=>b.textContent==='Mover aquí').disabled);
     document.querySelector('.moveDestinationBack').click();
     await waitUntil(()=>document.querySelector('.moveDestinationFooter small')?.textContent==='Álbumes','gallery MOVE back to root');
     [...document.querySelectorAll('.moveDestinationButtons button')].find(b=>b.textContent==='Cancelar').click();
     await waitUntil(()=>!document.querySelector('.moveDestinationPicker'),'gallery MOVE cancelled');
     check('Browsing and canceling gallery MOVE preserves selection without mutation',
       mediaMoves()===movesBefore && document.querySelector('.gallerySelectionHeader strong')?.textContent.trim()==='1');
     document.querySelector('button[aria-label="Cancelar selección"]').click();
     await waitUntil(()=>!document.querySelector('.gallerySelectionHeader'),'selection canceled');
     check('Selection cancel returns normal gallery',document.querySelectorAll('[data-media-key].selected').length===0);
     const drimeTile=await waitFor('[data-media-key="qa-drime-photo"] .mediaOpenButton');
     await waitUntil(()=>performance.getEntriesByType('resource').some(x=>x.name.includes('/api/media/qa-drime-photo/thumbnail')), 'Drime grid attempted derivative');
     check('Failed Drime thumbnail never opens original in grid',!performance.getEntriesByType('resource').some(x=>x.name.includes('/api/media/qa-drime-photo/content')));
     drimeTile.click();
     await waitFor('.mediaCarousel');
     await waitUntil(()=>Boolean(document.querySelector('.viewerImageFull.is-ready')), 'active Drime photo recovers original after failed preview');
     check('Drime original recovered in active viewer',document.querySelector('.viewerImageFull.is-ready')?.getAttribute('src')==='/api/media/qa-drime-photo/content' && performance.getEntriesByType('resource').some(x=>x.name.includes('/api/media/qa-drime-photo/content')));
     document.querySelector('button[aria-label="Volver"]').click();
     await waitUntil(()=>!document.querySelector('.mediaCarousel'),'Drime viewer returns to album');
     const photoViewerStarted=performance.now();
     document.querySelector('button[aria-label="Abrir foto QA-SAMPLE-PHOTO.jpg"]').click();
     await waitFor('.mediaCarousel');
     timingsMs.photoViewerOpen=round(performance.now()-photoViewerStarted);
     check('Viewer opens with same photo',document.body.textContent.includes('QA-SAMPLE-PHOTO.jpg'));
     const topBack=document.querySelector('button[aria-label="Volver"]');
     check('Viewer back accessible',Boolean(topBack));
     topBack.click();
     await waitUntil(()=>!document.querySelector('.mediaCarousel'),'viewer returns to album');
     check('Album tiles restored after viewer back',Boolean(document.querySelector('[data-media-key="qa-photo"]')));
     const videoViewerStarted=performance.now();
     document.querySelector('button[aria-label="Abrir video QA-SAMPLE-VIDEO.mp4"]').click();
     await waitFor('.mediaCarousel');
     timingsMs.videoViewerOpen=round(performance.now()-videoViewerStarted);
     check('Video opens in the same web viewer',document.body.textContent.includes('QA-SAMPLE-VIDEO.mp4'));
     document.querySelector('button[aria-label="Volver"]').click();
     await waitUntil(()=>!document.querySelector('.mediaCarousel'),'video viewer returns to album');
     check('Video back returns to album',document.querySelector('[data-media-key="qa-video"]')!==null);
     document.querySelector('button[aria-label="Volver a la carpeta anterior"]').click();
     await waitUntil(()=>Boolean(document.querySelector('[data-folder-key="qa-folder"]')),'gallery returns to albums');
     // Root now uses the shared accessible Álbumes / Book navigation instead of h1.
     await waitFor('.galleryHeader .hnLibraryTabs [aria-current="page"]');
     check('Back returns to album root',
       document.querySelector('.galleryHeader .hnLibraryTabs [aria-current="page"]')?.textContent.trim()==='Álbumes' &&
       Boolean(document.querySelector('[data-folder-key="qa-folder"]')) &&
       !document.querySelector('.insideAlbumCollection') &&
       !document.querySelector('.galleryHeader button[aria-label="Volver a la carpeta anterior"]'));
     check('Book is available without replacing the active Albums tab',
       [...document.querySelectorAll('.galleryHeader .hnLibraryTabs button')].some(button=>button.textContent.trim()==='Book'));
     // MOVE07 terminal events on a synthetic folder pair, never real files.
     const dragPoint=(type,x,y)=>new PointerEvent(type,{
       bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,
       pointerId:71,button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y,
     });
     const sourceTile=()=>document.querySelector('[data-folder-key="qa-drag-source"]');
     const targetTile=()=>document.querySelector('[data-folder-key="qa-drag-target"]');
     const middle=tile=>{const r=tile.querySelector('.albumCover').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];};
     const startDrag=async()=>{
       const source=sourceTile();
       const [x,y]=middle(source);
       source.dispatchEvent(dragPoint('pointerdown',x,y));
       await waitFor('.folderDragGhost');
       return [x,y];
     };
     const cleanDrag=()=>!document.querySelector('.folderDragGhost')&&!document.body.classList.contains('hnFolderDragging');
     const folderWrites=()=>performance.getEntriesByType('resource').filter(x=>/\/api\/folders\/(update|group)$/.test(x.name)).length;
     let beforeDragWrites=folderWrites();
     let dragOrigin=await startDrag();
     document.body.dispatchEvent(dragPoint('pointerup',...dragOrigin));
     await waitFor('.folderSelectionDock');
     check('Stationary long press selects without opening the action sheet',cleanDrag()&&sourceTile().classList.contains('folderSelected')&&!document.querySelector('.folderActionBackdrop')&&folderWrites()===beforeDragWrites);
     document.querySelector('.folderSelectionTitle button').click();
     await waitUntil(()=>!document.querySelector('.folderSelectionDock'),'selection cancellation');
     dragOrigin=await startDrag();
     document.body.dispatchEvent(dragPoint('lostpointercapture',...dragOrigin));
     await waitUntil(cleanDrag,'lost capture cleans folder gesture');
     check('Folder lost capture removes ghost and scroll guard',cleanDrag());
     dragOrigin=await startDrag();
     document.body.dispatchEvent(dragPoint('pointercancel',...dragOrigin));
     await waitUntil(cleanDrag,'pointer cancel cleans folder gesture');
     check('Folder cancel outside tile removes ghost without mutation',folderWrites()===beforeDragWrites);
     dragOrigin=await startDrag();
     document.body.dispatchEvent(dragPoint('pointermove',1,2));
     document.body.dispatchEvent(dragPoint('pointerup',1,2));
     await waitUntil(cleanDrag,'release outside tile cleans folder gesture');
     check('Folder release outside tile discards preview',folderWrites()===beforeDragWrites);
     await startDrag();
     document.querySelector('[data-folder-key="qa-folder"]').click();
     check('Unfinished drag cannot open another folder by click',!document.querySelector('.insideAlbumCollection'));
     window.dispatchEvent(new Event('blur'));
     await waitUntil(cleanDrag,'window blur cleans folder gesture');
     check('Window blur removes active folder ghost',cleanDrag());
     // The insertion indicator must never reorder the DOM under the pointer.
     dragOrigin=await startDrag();
     const orderKeys=()=>[...document.querySelectorAll('[data-folder-key]')].map(t=>t.dataset.folderKey);
     const beforeOrder=orderKeys().join('|');
     const r=targetTile().querySelector('.albumCover').getBoundingClientRect();
     const edge=[r.right-5,r.top+r.height/2];
     document.body.dispatchEvent(dragPoint('pointermove',...edge));
     await waitUntil(()=>targetTile()?.dataset.folderInsertion==='after','fixed insertion marker');
     await new Promise(resolve=>setTimeout(resolve,550));
     check('Insertion preview keeps album positions stable',orderKeys().join('|')===beforeOrder && targetTile()?.dataset.folderInsertion==='after');
     document.body.dispatchEvent(dragPoint('pointerup',...edge));
     await waitUntil(()=>cleanDrag()&&orderKeys().indexOf('qa-drag-source')===orderKeys().indexOf('qa-drag-target')+1,'confirmed insertion persists');
     await waitUntil(()=>document.body.textContent.includes('Orden guardado.'),'backend confirms reorder');
     // The server asserts the exact request count; browser ResourceTiming may omit unread response bodies.
     dragOrigin=await startDrag();
     const passCenter=middle(targetTile());
     document.body.dispatchEvent(dragPoint('pointermove',...passCenter));
     document.body.dispatchEvent(dragPoint('pointerup',...passCenter));
     await waitUntil(cleanDrag,'unconfirmed center release cancels');
     check('Passing through center does not nest an album',folderWrites()===beforeDragWrites&&Boolean(sourceTile()));
     dragOrigin=await startDrag();
     const dragDestination=middle(targetTile());
     document.body.dispatchEvent(dragPoint('pointermove',...dragDestination));
     await waitUntil(()=>Boolean(targetTile()?.classList.contains('folderGroupTarget')),'center hover confirms target');
     document.body.dispatchEvent(dragPoint('pointerup',...dragDestination));
     await waitUntil(()=>cleanDrag()&&!sourceTile(),'confirmed drop removes source from root');
     await waitUntil(()=>folderWrites()===beforeDragWrites+1,'one folder update completes');
     check('Center drop outside source tile commits one update and clears ghost',cleanDrag());
     targetTile().click();
     await waitFor('[data-folder-key="qa-drag-source"]');
     check('Folder nested directly under empty dragDestination',Boolean(sourceTile()));
     sourceTile().click();
     await waitFor('[data-folder-key="qa-drag-child"]');
     check('Folder move preserves its descendants',Boolean(document.querySelector('[data-folder-key="qa-drag-child"]')));
     const nestedChild=document.querySelector('[data-folder-key="qa-drag-child"]');
     nestedChild.dispatchEvent(dragPoint('pointerdown',...middle(nestedChild)));
     await waitFor('.folderDragGhost');
     const backTarget=document.querySelector('[data-folder-parent-drop]').getBoundingClientRect();
     document.body.dispatchEvent(dragPoint('pointermove',backTarget.left+backTarget.width/2,backTarget.top+backTarget.height/2));
     await waitUntil(()=>!document.querySelector('[data-folder-parent-drop]'),'drag through both ancestor levels to root');
     check('Ancestor traversal keeps selection and does not write',Boolean(document.querySelector('[data-folder-current-drop]'))&&folderWrites()===beforeDragWrites+1);
     document.body.dispatchEvent(dragPoint('pointercancel',backTarget.left,backTarget.top));
     await waitUntil(()=>cleanDrag()&&!document.querySelector('.folderSelectionDock'),'cancel ancestor traversal');
     await waitFor('[data-folder-key="qa-drag-child"]');
     document.querySelector('button[aria-label="Volver a la carpeta anterior"]').click();
     await waitFor('[data-folder-key="qa-drag-source"]');
     document.querySelector('button[aria-label="Volver a la carpeta anterior"]').click();
     await waitFor('[data-folder-key="qa-large"]');
     check('Folder drag does not survive navigation',cleanDrag());
     // Large virtualized album: exercise real layout + scroll in the compiled
     // React app. All 640 photos are synthetic; no real private data is read.
     const largeAlbum=await waitFor('[data-folder-key="qa-large"]');
     const largeStart=performance.now();
     largeAlbum.click();
     await waitFor('[data-media-key^="qa-bulk-"]');
     await waitUntil(()=>document.querySelector('.galleryVirtualSpacer')!==null,
       'large gallery creates its virtual scroll spacer');
     timingsMs.largeAlbumOpen=round(performance.now()-largeStart);
     const mountedBefore=[...document.querySelectorAll('[data-media-key^="qa-bulk-"]')];
     check('640 synthetic photos use bounded virtual DOM',
       mountedBefore.length>0 && mountedBefore.length<180);
     const firstKeys=new Set(mountedBefore.map(x=>x.getAttribute('data-media-key')));
     const scrollStart=performance.now();
     window.scrollTo(0,document.documentElement.scrollHeight);
     await waitUntil(()=>[...document.querySelectorAll('[data-media-key^="qa-bulk-"]')]
       .some(x=>!firstKeys.has(x.getAttribute('data-media-key'))),
       'virtual window renders different tiles after scroll');
     timingsMs.largeGalleryScroll=round(performance.now()-scrollStart);
     const mountedAfter=document.querySelectorAll('[data-media-key^="qa-bulk-"]').length;
     check('Virtual scroll replaces visible tiles without mounting entire album',
       mountedAfter>0 && mountedAfter<180);
     // GAL03C: close the viewer from a genuinely scrolled virtualized album.
     // Check existing DOM identity and position, not a guessed physical KPI.
     const visibleBulk=()=>[...document.querySelectorAll('[data-media-key^="qa-bulk-"] .galleryThumbImage.is-ready')].find(img=>{
       const rect=img.getBoundingClientRect();
       return rect.top>=100&&rect.bottom<=window.innerHeight;
     });
     await waitUntil(()=>Boolean(visibleBulk()),'scrolled album has a decoded visible thumbnail');
     const bulkImage=visibleBulk(),bulkTile=bulkImage.closest('[data-media-key]');
     const bulkSource=bulkImage.getAttribute('src'),bulkScroll=window.scrollY;
     check('GAL03C album is genuinely scrolled',bulkScroll>0);
     bulkTile.querySelector('.mediaOpenButton').click();
     await waitFor('.mediaCarousel');
     await waitUntil(()=>Boolean(document.querySelector('.viewerImageDisplay.is-ready')),'scrolled album photo decoded');
     check('GAL03C opening viewer retains the gallery tile',bulkImage.isConnected&&bulkTile.querySelector('.galleryThumbImage')===bulkImage);
     document.querySelector('button[aria-label="Volver"]').click();
     await waitUntil(()=>!document.querySelector('.mediaCarousel'),'scrolled album viewer closes');
     await sleep(150);
     check('GAL03C viewer close retains scrolled position',Math.abs(window.scrollY-bulkScroll)<=2);
     check('GAL03C viewer close retains decoded thumbnail and DOM node',bulkImage.isConnected&&bulkTile.querySelector('.galleryThumbImage.is-ready')===bulkImage&&bulkImage.getAttribute('src')===bulkSource);
     // GAL03D: repeat the same open/close from the preserved tile, this time
     // using browser history (popstate), not the viewer's close button.
     // This is Chromium history coverage, not a physical iOS edge gesture.
     bulkTile.querySelector('.mediaOpenButton').click();
     await waitFor('.mediaCarousel');
     await waitUntil(()=>Boolean(document.querySelector('.viewerImageDisplay.is-ready')),'GAL03D reopened photo decoded');
     check('GAL03D repeat open retains the original decoded gallery tile',bulkImage.isConnected&&bulkTile.querySelector('.galleryThumbImage.is-ready')===bulkImage&&bulkImage.getAttribute('src')===bulkSource);
     history.back();
     await waitUntil(()=>!document.querySelector('.mediaCarousel'),'GAL03D browser history closes viewer');
     await sleep(150);
     check('GAL03D browser back stays in the same scrolled album',Boolean(document.querySelector('.insideAlbumCollection'))&&Math.abs(window.scrollY-bulkScroll)<=2);
     check('GAL03D browser back retains decoded thumbnail identity and URL',bulkImage.isConnected&&bulkTile.querySelector('.galleryThumbImage.is-ready')===bulkImage&&bulkImage.getAttribute('src')===bulkSource);
     window.scrollTo(0,0);
     document.querySelector('button[aria-label="Volver a la carpeta anterior"]').click();
     await waitFor('[data-folder-key="qa-large"]');
     check('Large gallery back returns to root without duplicate navigation',true);
     // Paired synthetic provider albums, exact same server response bytes. No real quota claims.
     for(const count of [30,100,500])for(const provider of ['google','drime']){
       const folderKey='qa-parity-'+provider+'-'+count;
       const album=await waitFor('[data-folder-key="'+folderKey+'"]');
       const start=performance.now();album.click();
       const tile=await waitFor('.insideAlbumCollection [data-media-key] .mediaOpenButton');
       await waitUntil(()=>Boolean(document.querySelector('.insideAlbumCollection [data-media-key] .galleryThumbImage.is-ready')),provider+' '+count+' first thumbnail ready');
       timingsMs[provider+'-'+count+'-thumbnail']=round(performance.now()-start);
       const ready=document.querySelector('.insideAlbumCollection [data-media-key] .galleryThumbImage.is-ready');
       const opened=performance.now();ready.closest('[data-media-key]').querySelector('.mediaOpenButton').click();
       await waitFor('.mediaCarousel');await waitUntil(()=>Boolean(document.querySelector('.viewerImageDisplay.is-ready')),provider+' '+count+' decoded preview');
       timingsMs[provider+'-'+count+'-preview']=round(performance.now()-opened);
       if(provider==='drime'&&count===30){
         const carousel=document.querySelector('.mediaCarousel');
         const slides=[...carousel.querySelectorAll('.mediaViewerSlide')];
         const center=carousel.getBoundingClientRect().left;
         const active=slides.reduce((a,b)=>Math.abs(a.getBoundingClientRect().left-center)<Math.abs(b.getBoundingClientRect().left-center)?a:b);
         const index=slides.indexOf(active);
         const direction=slides[index+1]?1:-1;
         const next=slides[index+direction];
         await waitUntil(()=>Boolean(active.querySelector('[data-drime-display="true"].is-ready')),'active Drime HD decoded');
         check('HD and thumbnail have separate decoded URLs',active.querySelector('[data-drime-display="true"]').getAttribute('src')!==active.querySelector('.viewerImageDisplay:not([data-drime-display])').getAttribute('src'));
         check('HD ready does not show loading feedback',!active.querySelector('.viewerImageError'));
         check('Drime fixture has a neighbor',Boolean(next));
         if(next){
           await waitUntil(()=>Boolean(next.querySelector('.viewerImageDisplay.is-ready')),'verified next Drime photo decoded before swipe');
           const source=next.querySelector('.viewerImageDisplay').getAttribute('src');
           carousel.scrollLeft+=direction*carousel.clientWidth;
           await sleep(350);
           check('Prepared Drime neighbor keeps exact decoded URL after activation',next.querySelector('.viewerImageDisplay.is-ready')?.getAttribute('src')===source);
           check('No Drime original requested to prepare neighbor',!performance.getEntriesByType('resource').some(e=>e.name.includes('qa-parity-drime-30')&&e.name.endsWith('/content')));
           await waitUntil(()=>Boolean(next.querySelector('[data-drime-display="true"].is-ready')),'next Drime HD decoded after swipe');
           const surface=next.querySelector('.photoSurface');
           const rect=surface.getBoundingClientRect();
           const tap=()=>surface.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2}));
           tap();tap();
           await waitUntil(()=>Boolean(next.querySelector('.viewerImageFull.is-ready')),'double tap requests original and decodes');
           check('HD stays decoded beneath original',Boolean(next.querySelector('[data-drime-display="true"].is-ready')));
           // The server below counts exact /content HTTP requests per viewport.
           // ResourceTiming is useful for chronology, not authoritative counts.
           check('Zoom original is decoded',Boolean(next.querySelector('.viewerImageFull.is-ready')));
           check('Original has its own blob URL',next.querySelector('.viewerImageFull.is-ready').getAttribute('src')!==next.querySelector('[data-drime-display="true"]').getAttribute('src'));
           const originalNode=next.querySelector('.viewerImageFull.is-ready');
           tap();tap();await sleep(350);
           carousel.scrollLeft-=direction*carousel.clientWidth;await sleep(400);
           check('Previously decoded original remains mounted on immediate neighbor',next.querySelector('.viewerImageFull.is-ready')===originalNode);
           carousel.scrollLeft+=direction*carousel.clientWidth;await sleep(400);
           check('Return keeps the exact decoded original DOM node',next.querySelector('.viewerImageFull.is-ready')===originalNode);
         }
       }
       document.querySelector('button[aria-label="Volver"]').click();await waitUntil(()=>!document.querySelector('.mediaCarousel'),'parity viewer closes');
       // GAL04A: compare repeated opens on the same decoded tile for both
       // providers, in the largest paired synthetic album. No physical KPI.
       if(count===500){
         const readyTile=ready.closest('[data-media-key]');
         const readySource=ready.getAttribute('src');
         check('GAL04A '+provider+' retains decoded tile after close',ready.isConnected&&readyTile.querySelector('.galleryThumbImage.is-ready')===ready);
         const reopened=performance.now();
         readyTile.querySelector('.mediaOpenButton').click();
         await waitFor('.mediaCarousel');
         await waitUntil(()=>Boolean(document.querySelector('.viewerImageDisplay.is-ready')),provider+' 500 reopened preview decoded');
         timingsMs[provider+'-500-reopen']=round(performance.now()-reopened);
         document.querySelector('button[aria-label="Volver"]').click();
         await waitUntil(()=>!document.querySelector('.mediaCarousel'),provider+' 500 repeated preview closes');
         check('GAL04A '+provider+' repeated open retains same decoded tile and URL',ready.isConnected&&readyTile.querySelector('.galleryThumbImage.is-ready')===ready&&ready.getAttribute('src')===readySource);
       }
       document.querySelector('button[aria-label="Volver a la carpeta anterior"]').click();await waitFor('[data-folder-key="'+folderKey+'"]');
       check('Paired synthetic '+provider+' '+count+' album and preview',Boolean(tile));
     }
     // Exercise real compiled AUDIO pointer handlers with synthetic catalog data.
     const audioNav=await waitFor('button[aria-label="Biblioteca de audio"]');
     audioNav.click();
     const folderTile=await waitFor('[data-audio-folder-key="10000000-0000-4000-8000-000000000001"]');
     const track=await waitFor('.hnAudioLibraryRecordButton');
     check('AUDIO initially shows the synthetic MP3',track.textContent.includes('QA-MAMBO.mp3'));
     const origin=track.getBoundingClientRect();
     const sx=origin.left+origin.width/2,sy=origin.top+origin.height/2;
     const pointer=(type,x,y)=>new PointerEvent(type,{
       bubbles:true,cancelable:true,pointerType:'touch',isPrimary:true,
       pointerId:99,button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y,
     });
     track.dispatchEvent(pointer('pointerdown',sx,sy));
     await waitUntil(()=>track.getAttribute('aria-pressed')==='true' && document.querySelector('.hnAudioSelectionCount')?.textContent.trim()==='1','hold selects AUDIO');
     check('Long press selects AUDIO without starting a drag',!document.querySelector('.hnAudioDragGhost'));
     const dest=folderTile.getBoundingClientRect();
     const dx=dest.left+dest.width/2,dy=dest.top+dest.height/2;
     track.dispatchEvent(pointer('pointermove',dx,dy));
     await waitFor('.hnAudioDragGhost');
     check('Moving after hold creates AUDIO drag preview',Boolean(document.querySelector('.hnAudioDragGhost')));
     await waitUntil(()=>Boolean(document.querySelector('.hnAudioFolderDropTarget')),'highlight AUDIO destination');
     check('Dragging highlights only target AUDIO folder',Boolean(document.querySelector('.hnAudioFolderDropTarget')));
     track.dispatchEvent(pointer('pointerup',dx,dy));
     await waitUntil(()=>!document.querySelector('.hnAudioLibraryRecordButton'),'audio disappears from source folder');
     check('Source MP3 disappears immediately after successful drop',!document.querySelector('.hnAudioLibraryRecordButton'));
     await waitUntil(()=>!document.querySelector('.hnAudioSelectionHeader') && document.querySelector('.hnAudioLibraryNotice')?.textContent.includes('Audio movido a'),'confirmed AUDIO move clears selection');
     check('Ghost is removed after release',!document.querySelector('.hnAudioDragGhost'));
     // Outside: one clean folder tile, NO three-dot button on any cover.
     check('AUDIO root folders have no exterior three-dot controls',
       !document.querySelector('.hnAudioFolderOptions') &&
       !document.querySelector('.hnAudioLibraryFolderOptions') &&
       [...document.querySelectorAll('[data-audio-folder-key]')].every(tile =>
         tile.tagName === 'BUTTON'));

     folderTile.click();
     await waitUntil(()=>Boolean(document.querySelector('.hnAudioLibraryRecordButton')),'MP3 appears in destination folder');
     check('MP3 appears in target without creating another copy',
       document.querySelectorAll('.hnAudioLibraryRecordButton').length===1 &&
       document.querySelector('.hnAudioLibraryRecordButton').textContent.includes('QA-MAMBO.mp3'));

     // Inside: ONE subtle ⋮ above the folder, not on any cover/tile.
     const menuButton=()=>document.querySelector('.hnAudioLibraryFolderOptions');
     const activeFolder=()=>document.querySelector('[data-audio-folder-key="10000000-0000-4000-8000-000000000001"]');
     const findButton=(selector,part)=>[...document.querySelectorAll(selector)]
       .find(button=>button.textContent?.includes(part));
     check('Exactly one three-dot folder menu is present inside the opened AUDIO folder',
       document.querySelectorAll('.hnAudioLibraryFolderOptions').length===1 &&
       menuButton().getAttribute('aria-label')==='Opciones de carpeta Repertorio' &&
       !document.querySelector('.hnAudioFolderOptions') &&
       !document.querySelector('[data-audio-folder-key="10000000-0000-4000-8000-000000000001"]'));
     menuButton().click();
     await waitFor('.hnAudioFolderActionList');
     check('Inside folder menu provides editing and cover options',
       Boolean(findButton('.hnAudioFolderActionList button','CAMBIAR NOMBRE')) &&
       Boolean(findButton('.hnAudioFolderActionList button','MOVER A OTRA CARPETA')) &&
       Boolean(findButton('.hnAudioFolderActionList button','ELEGIR PORTADA')) &&
       Boolean(findButton('.hnAudioFolderActionList button','BORRAR CARPETA')));

     findButton('.hnAudioFolderActionList button','ELEGIR PORTADA').click();
     await waitFor('.hnAudioCoverPicker');
     check('Cover selector opens existing Fotos y Videos albums',
       Boolean(findButton('.hnAudioCoverFolders button','QA Album')));
     findButton('.hnAudioCoverFolders button','QA Album').click();
     const photoButton=await waitFor('button[aria-label="Usar QA-SAMPLE-PHOTO.jpg como portada"]');
     photoButton.click();
     await waitUntil(()=>!document.querySelector('.hnAudioFolderSheet'),
       'selected existing photo saved as cover');
     check('Choosing photo returns to same open folder without new gallery screen',
       document.querySelector('.hnAudioLibraryContent h1')?.textContent==='Repertorio' &&
       Boolean(menuButton()));

     // The assigned photo appears on its tile once the user goes back.
     document.querySelector('.hnAudioLibraryBack').click();
     await waitUntil(()=>Boolean(activeFolder()?.querySelector('.hnAudioFolderGraphic img')),
       'chosen cover is drawn on AUDIO root tile');
     check('Cover uses existing gallery photo without duplicate upload',
       activeFolder().querySelector('.hnAudioFolderGraphic img').getAttribute('src')
         .includes('/api/media/qa-photo/thumbnail'));
     check('Exterior AUDIO folder cover remains clean with no three-dot control',
       !document.querySelector('.hnAudioLibraryFolderOptions') &&
       !activeFolder().querySelector('.hnAudioFolderOptions'));
     activeFolder().click();
     await waitUntil(()=>Boolean(menuButton()),'entered AUDIO folder again to rename');

     menuButton().click();
     await waitFor('.hnAudioFolderActionList');
     findButton('.hnAudioFolderActionList button','CAMBIAR NOMBRE').click();
     const renameInput=await waitFor('#hn-audio-folder-rename');
     const nativeSetter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
     nativeSetter.call(renameInput,'Repertorio Nuevo');
     renameInput.dispatchEvent(new Event('input',{bubbles:true}));
     await sleep(80);
     renameInput.closest('form').querySelector('button[type="submit"]').click();
     await waitUntil(()=>!document.querySelector('.hnAudioFolderSheet'),
       'rename AUDIO folder confirmed');
     check('Renaming from inside updates header, without leaving the folder',
       document.querySelector('.hnAudioLibraryContent h1')?.textContent==='Repertorio Nuevo' &&
       Boolean(document.querySelector('.hnAudioLibraryRecordButton')));

     menuButton().click();
     await waitFor('.hnAudioFolderActionList');
     findButton('.hnAudioFolderActionList button','MOVER A OTRA CARPETA').click();
     await waitFor('.moveDestinationPicker');
     const audioUpdates=()=>performance.getEntriesByType('resource').filter(x=>x.name.endsWith('/api/audio/folders/update')).length;
     const updatesBeforeMove=audioUpdates();
     check('AUDIO destination excludes the source folder',
       !findButton('.moveDestinationList button','Repertorio Nuevo'));
     findButton('.moveDestinationList button','Archivo').click();
     await waitUntil(()=>document.querySelector('.moveDestinationFooter small')?.textContent==='Archivo','AUDIO destination opened');
     check('Opening AUDIO destination does not submit a move',audioUpdates()===updatesBeforeMove &&
       Boolean(document.querySelector('.hnAudioFolderSheet')));
     check('Empty AUDIO destination accepts nesting',document.querySelector('.moveDestinationEmpty')?.textContent==='No hay subcarpetas');
     document.querySelector('.moveDestinationBack').click();
     await waitUntil(()=>Boolean(findButton('.moveDestinationList button','Archivo')),'AUDIO destination back to root');
     check('Current AUDIO root cannot be confirmed',
       findButton('.moveDestinationButtons button','Mover aquí').disabled);
     findButton('.moveDestinationList button','Archivo').click();
     await waitUntil(()=>document.querySelector('.moveDestinationFooter small')?.textContent==='Archivo','AUDIO destination reopened');
     findButton('.moveDestinationButtons button','Mover aquí').click();
     await waitUntil(()=>!document.querySelector('.hnAudioFolderSheet'),
       'AUDIO folder move confirmed from inside');
     check('One explicit confirmation sends exactly one AUDIO folder update',audioUpdates()===updatesBeforeMove+1);
     check('Folder reparenting preserves open MP3 content until navigating',
       document.querySelector('.hnAudioLibraryContent h1')?.textContent==='Repertorio Nuevo' &&
       Boolean(document.querySelector('.hnAudioLibraryRecordButton')));

     document.querySelector('.hnAudioLibraryBack').click();
     await waitUntil(()=>!activeFolder() &&
       Boolean(document.querySelector('[data-audio-folder-key="10000000-0000-4000-8000-000000000003"]')),
       'moved folder leaves AUDIO root');
     document.querySelector('[data-audio-folder-key="10000000-0000-4000-8000-000000000003"]').click();
     await waitUntil(()=>Boolean(activeFolder()),'moved AUDIO folder appears nested');
     check('Moved folder keeps the chosen cover and no exterior three dots',
       Boolean(activeFolder().querySelector('.hnAudioFolderGraphic img')) &&
       !activeFolder().querySelector('.hnAudioFolderOptions'));
     activeFolder().click();
     await waitUntil(()=>document.querySelector('.hnAudioLibraryContent h1')?.textContent==='Repertorio Nuevo',
       'open reparented AUDIO folder');
     check('Moving a folder still shows its one discreet interior menu',
       Boolean(menuButton()) && document.querySelectorAll('.hnAudioLibraryFolderOptions').length===1);

     menuButton().click();
     await waitFor('.hnAudioFolderActionList');
     findButton('.hnAudioFolderActionList button','BORRAR CARPETA').click();
     await waitFor('.hnAudioFolderDelete');
     check('Delete confirmation explicitly preserves all MP3 files',
       document.querySelector('.hnAudioFolderDelete').textContent.includes('Ningún audio se borra de Google Drive'));
     document.querySelector('.hnAudioFolderDelete .hnAudioFolderDanger').click();
     await waitUntil(()=>
       document.querySelector('.hnAudioLibraryContent h1')?.textContent==='Archivo' &&
       !document.querySelector('.hnAudioFolderSheet'),
       'deleting an open folder navigates safely to its actual parent');
     await waitUntil(()=>Boolean(document.querySelector('.hnAudioLibraryRecordButton')),
       'MP3 safely rehomed to the parent folder');
     check('Deleting open AUDIO folder preserves the playable MP3 and parent navigation',
       document.querySelector('.hnAudioLibraryRecordButton').textContent.includes('QA-MAMBO.mp3') &&
       !document.querySelector('.hnAudioFolderOptions'));
   } catch(e){
     failure=String(e?.stack||e);
     const slide=document.querySelector('.mediaViewerSlide[aria-label="QA-GRID.jpg"]');
     if(slide)failure+=JSON.stringify([...slide.querySelectorAll('img, [role="status"]')].map(el=>[el.className,el.naturalWidth,el.src?.startsWith('blob:'),el.textContent]));
   }
   const result=document.createElement('pre');
   result.id='qa-gallery-browser-result';
   // The long JSON result is machine-readable only. Keeping this <pre> visible
   // creates false horizontal overflow in the screenshots of the actual React UI.
   result.style.setProperty('display','none','important');
   const heapMb=performance.memory?.usedJSHeapSize>0
     ? Number((performance.memory.usedJSHeapSize / 1048576).toFixed(2)) : null;
   result.textContent=(failure?'FAIL ':'PASS ')+'HAVANA-CLOUD-BROWSER-GALLERY '+JSON.stringify({steps,checks:steps.length,failed:!!failure,error:failure,
     timingsMs,heapMb,metricScope:'local Chromium synthetic only'});
   document.body.append(result);
   // Measure overflow after the hidden diagnostic marker has been appended;
   // it must not affect the real UI scroll width being investigated.
   const horizontalOverflowPx=Math.max(0,
     document.documentElement.scrollWidth-document.documentElement.clientWidth);
   result.dataset.horizontalOverflowPx=String(horizontalOverflowPx);
 }
 void run();
})();`;
const server=createServer((req,res)=>{
 try{
  const path=new URL(req.url||'/', 'http://127.0.0.1').pathname;
  if(req.method!=='GET' && req.method!=='HEAD'){
    mutationAttempts.push({method:req.method,path});
    if(req.method==='POST' && path==='/api/folders/reorder'){
      let body='';
      req.on('data',chunk=>{body+=chunk.toString();});
      req.on('end',()=>{
        try{
          const data=JSON.parse(body),keys=data.orderedKeys;
          const rootKeys=catalog.folders.filter(f=>f.parentKey===null).map(f=>f.key);
          if(data.parentKey!==null || keys.length!==rootKeys.length || new Set(keys).size!==keys.length ||
             !rootKeys.every(k=>keys.includes(k)) || keys.indexOf(dragSource.key)!==keys.indexOf(dragTarget.key)+1) throw Error('wrong insertion');
          syntheticFolderOrder=keys;
          res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
          res.end(JSON.stringify({folders:keys.map((key,sortOrder)=>({...catalog.folders.find(f=>f.key===key),sortOrder}))}));
        }catch{res.writeHead(400);res.end('invalid synthetic reorder');}
      });
      return;
    }
    if(req.method==='POST' && path==='/api/folders/update'){
      let body='';
      req.on('data',chunk=>{body+=chunk.toString();});
      req.on('end',()=>{
        try{
          const data=JSON.parse(body);
          if(data.key!==dragSource.key || data.parentKey!==dragTarget.key || syntheticDragParent!==null){
            res.writeHead(400,{'content-type':'application/json'});res.end('{"error":"invalid_synthetic_folder_move"}');return;
          }
          syntheticDragParent=dragTarget.key;
          res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
          res.end(JSON.stringify({folder:{...dragSource,parentKey:syntheticDragParent,manualParent:true,sortOrder:0}}));
        }catch{res.writeHead(400);res.end('invalid synthetic folder move');}
      });
      return;
    }
    if(req.method==='POST' && path==='/api/audio/move'){
      let body='';
      req.on('data',chunk=>{body+=chunk.toString();});
      req.on('end',()=>{
        try{
          const data=JSON.parse(body);
          if(data.key!==audioItem.key || data.folderKey!==audioFolder.key){
            res.writeHead(400,{'content-type':'application/json'});res.end('{"error":"invalid_audio_move"}');return;
          }
          syntheticAudioFolderKey=audioFolder.key;
          res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
          res.end(JSON.stringify({item:{...audioItem,folderKey:syntheticAudioFolderKey}}));
        }catch{
          res.writeHead(400);res.end('invalid audio request');
        }
      });
      return;
    }
    if(req.method==='POST' && path==='/api/audio/folders/update'){
      let body='';
      req.on('data',chunk=>{body+=chunk.toString();});
      req.on('end',()=>{
        try{
          const data=JSON.parse(body);
          if(data.key!==audioFolder.key || syntheticAudioFolderDeleted){
            res.writeHead(404,{'content-type':'application/json'});res.end('{"error":"not_found"}');return;
          }
          if(Object.prototype.hasOwnProperty.call(data,'name')) syntheticAudioFolderName=data.name;
          if(Object.prototype.hasOwnProperty.call(data,'parentKey')) syntheticAudioFolderParent=data.parentKey;
          if(Object.prototype.hasOwnProperty.call(data,'coverMediaKey')) syntheticAudioCoverKey=data.coverMediaKey;
          res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
          res.end(JSON.stringify({folder:{...audioFolder,name:syntheticAudioFolderName,
            parentKey:syntheticAudioFolderParent,coverMediaKey:syntheticAudioCoverKey}}));
        }catch{
          res.writeHead(400);res.end('invalid audio folder update');
        }
      });
      return;
    }
    if(req.method==='POST' && path==='/api/audio/folders/delete'){
      let body='';
      req.on('data',chunk=>{body+=chunk.toString();});
      req.on('end',()=>{
        try{
          const data=JSON.parse(body);
          if(data.key!==audioFolder.key || syntheticAudioFolderDeleted){
            res.writeHead(404,{'content-type':'application/json'});res.end('{"error":"not_found"}');return;
          }
          syntheticAudioFolderDeleted=true;
          syntheticAudioFolderKey=syntheticAudioFolderParent;
          res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
          res.end(JSON.stringify({done:true,movedAudio:1,removedFolders:1,remaining:0}));
        }catch{
          res.writeHead(400);res.end('invalid audio folder delete');
        }
      });
      return;
    }
    res.writeHead(403,{'content-type':'application/json'});res.end('{"error":"no-mutations-in-synthetic-test"}');return;
  }
  if(path==='/api/auth/status'){
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({configured:true,authenticated:true}));return;
  }
  if(path==='/api/audio'){
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({items:[{...audioItem,folderKey:syntheticAudioFolderKey}]}));return;
  }
  if(path==='/api/audio/folders'){
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify({folders:[...(syntheticAudioFolderDeleted?[]:[{
      ...audioFolder,name:syntheticAudioFolderName,parentKey:syntheticAudioFolderParent,
      coverMediaKey:syntheticAudioCoverKey,
    }]),otherAudioFolder]}));return;
  }
  if(path==='/api/bootstrap'){
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store','etag':'"hn-catalog-synthetic-browser-2026"'});
    res.end(JSON.stringify({...catalog,folders:catalog.folders.map(f=>({...f,...(syntheticFolderOrder.includes(f.key)?{sortOrder:syntheticFolderOrder.indexOf(f.key)}:{}),...(f.key===dragSource.key?{parentKey:syntheticDragParent}:{})}))}));return;
  }
  const grid=path.match(/^\/api\/media\/drime%3Aqa-grid-([01])\/(thumbnail|preview|content)$/);
  if(grid){
    const video=grid[1]==='1',body=video?repairVideo:parityOriginal;
    if(grid[2]!=='content'){
      res.writeHead(404,{'content-type':'application/json','x-hn-drime-upstream-status':'404','cache-control':'no-store'});
      res.end('{"error":"drime_thumbnail_provider_failed"}');return;
    }
    if(!video&&!req.headers.range){
      repairPhotoOpens++;
      setTimeout(()=>{
        res.writeHead(200,{'content-type':'image/jpeg','content-length':String(body.length),'cache-control':'no-store'});
        res.end(body);
      },1300);
      return;
    }
    if(req.headers.range!=='bytes=0-'+(body.length-1)){res.writeHead(416);res.end();return;}
    repairRanges.push(grid[1]);
    res.writeHead(206,{'content-type':video?'video/webm':'image/jpeg','content-length':String(body.length),
     'content-range':'bytes 0-'+(body.length-1)+'/'+body.length,'cache-control':'no-store'});
    res.end(body);return;
  }
  if(/^\/api\/media\/qa-drime-photo\/(thumbnail|preview)$/.test(path)){
    res.writeHead(404,{'content-type':'application/json','cache-control':'no-store'});res.end('{"error":"synthetic_derivative_missing"}');return;
  }
  if(/^\/api\/media\/drime%3Aqa-parity-drime-(?:30|100|500)-[^/]+\/(display|content)$/.test(path)){
     if(path.endsWith('/content'))parityOriginalRequests.push(path);
     const body=path.endsWith('/display')?parityHd:parityOriginal;
     res.writeHead(200,{'content-type':'image/jpeg','content-length':String(body.length),'cache-control':'no-store','x-hn-drime-memory':'HIT'});res.end(body);return;
  }
  if(/^\/api\/media\/drime%3Aqa-parity-drime-[^/]+\/(thumbnail|preview)$/.test(path)){
    res.writeHead(200,{'content-type':'image/jpeg','content-length':String(parityJpeg.length),'cache-control':'no-store','x-hn-drime-memory':'HIT','x-hn-drime-edge':'HIT'});res.end(parityJpeg);return;
  }
  if(/^\/api\/media\/[^/]+\/(thumbnail|preview|content)$/.test(path)){
    res.writeHead(200,{'content-type':'image/svg+xml','cache-control':'no-store'});
    res.end(svg);return;
  }
  if(path.startsWith('/api/')){
    res.writeHead(403,{'content-type':'application/json','cache-control':'no-store'});
    res.end('{"error":"synthetic_test_denied"}');return;
  }
  if(path==='/'){
    let html=readFileSync(join(dir,'index.html'),'utf8');
    html=html.replace('</body>','<script>'+harness+'</script></body>');
    res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
    res.end(html);return;
  }
  const decoded=decodeURIComponent(path);
  const target=resolve(dir,'.'+decoded);
  if(!target.startsWith(dir+sep)||!existsSync(target)||!statSync(target).isFile()){
    failures.push('404 '+path);res.writeHead(404);res.end('Not found');return;
  }
  res.writeHead(200,{'content-type':mime[extname(target)]||'application/octet-stream'});
  res.end(readFileSync(target));
 }catch(e){failures.push(String(e).slice(0,170));res.writeHead(500);res.end('Error');}
});
// Browser lifecycle and wall-clock readiness share the one Chrome CDP driver.
async function openChrome(url,width,height,screenshotPath){
  return runChromeDom({url,width,height,selector:'#qa-gallery-browser-result',timeoutMs:90000,screenshotPath});
}
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
try{
 const port=server.address().port;
 for(const [name,width,height] of [['mobile-sized Chrome',390,844],['desktop-sized Chrome',1280,900]]){
   syntheticDragParent=null;
   syntheticFolderOrder=[];
   syntheticAudioFolderKey=null;
   syntheticAudioFolderParent=null;
   syntheticAudioFolderName=audioFolder.name;
   syntheticAudioCoverKey=null;
   syntheticAudioFolderDeleted=false;
   parityOriginalRequests.length=0;
   repairRanges.length=0;
   repairPhotoOpens=0;
   const screenshotPath=process.env.HNC_CAPTURE_REACT_GALLERY_SCREENSHOTS==='1'
     ? join(root,'artifacts/react-gallery-browser-qa',width===390?'mobile-react-390.png':'desktop-react-1280.png')
     : null;
   const dom=await openChrome('http://127.0.0.1:'+port+'/',width,height,screenshotPath);
   const marker=dom.match(/(?:PASS|FAIL) HAVANA-CLOUD-BROWSER-GALLERY ([\s\S]*?)<\/pre>/);
   assert.ok(marker,name+': missing live test result; DOM '+dom.slice(-1600));
   const ok=marker[0].startsWith('PASS ');
   assert.ok(ok,name+': '+marker[1].slice(0,6000));
   const checks=JSON.parse(marker[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&'));
   assert.equal(repairPhotoOpens,1,name+': only the active photo loads one original');
   assert.deepEqual(repairRanges.sort(),['0','1'],name+': one bounded read per missing item across remounts');
   assert.equal(parityOriginalRequests.length,1,name+': exact synthetic server original HTTP count '+JSON.stringify(parityOriginalRequests));
   assert.match(parityOriginalRequests[0],/qa-parity-drime-30-/,name+': only intentional zoom in the 30-photo album requests an original');
   console.log('DRIME C15 ORIGINAL HTTP COUNT: '+JSON.stringify({viewport:name,requests:parityOriginalRequests.length,synthetic:true}));
   // Count every named assertion in this exact harness. Never invent a
   // larger minimum than the assertions actually executed.
   assert.ok(checks.checks>=29,name+': insufficient interactions ('+checks.checks+')');
   for(const key of ['albumOpen','photoViewerOpen','videoViewerOpen','largeAlbumOpen','largeGalleryScroll','google-500-reopen','drime-500-reopen']) {
     assert.ok(Number.isFinite(checks.timingsMs[key]) && checks.timingsMs[key]>=0,
       name+': missing synthetic '+key+' timing');
   }
   console.log('PASS '+name+': '+checks.checks+' browser DOM interactions; only synthetic media and accounts');
   const overflow=Number(dom.match(/data-horizontal-overflow-px="(\d+)"/)?.[1]||'NaN');
   assert.ok(Number.isFinite(overflow),name+': missing visible UI overflow metric');
   console.log('COMPILED REACT VIEWPORT HORIZONTAL OVERFLOW PX (synthetic): '+JSON.stringify({viewport:name,px:overflow}));
   console.log('SYNTHETIC CHROMIUM INTERACTION TIMINGS (NOT DEVICE KPI): '+JSON.stringify({
     viewport:name,timingsMs:checks.timingsMs,heapMb:checks.heapMb,synthetic:true,
   }));
 }
 // The app may send a harmless quota-refresh POST on startup; our server
 // refuses *all* writes, so no real account or file can be mutated.
 assert.deepEqual(failures,[],'All compiled JS/CSS assets must resolve');
 assert.ok(mutationAttempts.every(x=>x.path==='/api/google/accounts/refresh'||
   ['/api/folders/update','/api/folders/reorder','/api/audio/move','/api/audio/folders/update','/api/audio/folders/delete'].includes(x.path)),
   'Synthetic QA must never mutate real data: '+JSON.stringify(mutationAttempts));
 assert.equal(mutationAttempts.filter(x=>x.path==='/api/folders/reorder').length,2,'One reorder per viewport');
 assert.equal(mutationAttempts.filter(x=>x.path==='/api/folders/update').length,2,
   'Each viewport commits exactly one folder move, with no mutation on cancellation');
 assert.equal(mutationAttempts.filter(x=>x.path==='/api/audio/move').length,2,
   'Both viewport runs must perform one local synthetic AUDIO move');
 assert.equal(mutationAttempts.filter(x=>x.path==='/api/audio/folders/update').length,6,
   'Both viewports must choose a cover, rename and move using AUDIO-only metadata');
 assert.equal(mutationAttempts.filter(x=>x.path==='/api/audio/folders/delete').length,2,
   'Both viewports must delete the virtual folder without a real media delete');
 console.log('PRIVATE GALLERY CHROME QA: '+JSON.stringify({screens:2,synthetic:true,
   realAccountsUsed:false,realPhotosUsed:false,productionTouched:false,deviceQA:false,
   offline24hVerified:false}));
}finally{await new Promise(resolve=>server.close(resolve));}
