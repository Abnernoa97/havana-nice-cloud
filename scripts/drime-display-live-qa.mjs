// Opt-in private C13 smoke. No public HTTP route, CI secret or automatic run.
// Only our synthetic fixtures; never accept a caller's media identity.
import {pathToFileURL} from 'node:url';
import {DrimeTransport} from '../integrations/drime/transport.mjs';
import {bytes as jpeg} from '../tests/drime/display-fixture.mjs';
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
const fixture=tag=>Uint8Array.from([...jpeg.slice(0,2),255,254,0,3,tag,...jpeg.slice(2)]);
const exact=(a,b)=>a&&b&&a.remoteId===b.remoteId&&a.remoteHash===b.remoteHash&&a.name===b.name&&a.size===b.size;
export async function runDisplayLiveProbe(transport){
 const result={ok:false,stage:'parent',verified:false,searchVerified:false,originalIntact:false,cleaned:false};
 const name='HAVANA-DRIME-TEST-'+crypto.randomUUID()+'.jpg';
 const originalBytes=fixture(79),displayBytes=fixture(72);
 let parent=null,display=null,displayAttempted=false,displayCleaned=false,parentCleaned=false;
 try{
  parent=await transport.uploadSmall({name,size:originalBytes.length,mime:'image/jpeg'},originalBytes);
  const model=await transport.verifyCatalogEntry(parent);
  if(parent.name!==name||model.name!==name||model.type!=='image'||!(model.public===false||model.public===0))throw Error('parent_unverified');
  const originalDigest=await sha(originalBytes);
  if(!(await transport.verifyContent(parent,originalDigest)).verified)throw Error('original_unverified');
  result.stage='display';
  const displayName='HAVANA-DRIME-PREVIEW-'+parent.remoteId+'.jpg';
  const digest=await sha(displayBytes);
  displayAttempted=true;
  display=await transport.uploadSmall({name:displayName,size:displayBytes.length,mime:'image/jpeg'},displayBytes);
  if(display.name!==displayName||display.remoteId===parent.remoteId||display.remoteHash===parent.remoteHash)throw Error('receipt_identity');
  result.verified=(await transport.verifyDisplayReceipt(parent,display,digest)).verified===true;
  if(!result.verified)throw Error('display_unverified');
  result.stage='search';
  // One bounded read-only lookup; no retry or enumeration fallback.
  const found=await transport.findDisplayReceipt(parent,{size:displayBytes.length,sha256:digest,width:12,height:8});
  result.searchVerified=exact(found,display)===true;
  result.stage='original';
  result.originalIntact=(await transport.verifyContent(parent,originalDigest)).verified===true;
 }catch(e){
  const code=String(e?.message||'');
  result.failure=/^(provider_http_[1-5][0-9]{2}|parent_unverified|original_unverified|receipt_identity|display_unverified|invalid_catalog_identity|catalog_identity_mismatch|private_entry_unverified|thumbnail_identity_mismatch|invalid_thumbnail_identity|invalid_registered_entry)$/.test(code)?code:'runtime_or_network';
 }finally{
  // The returned exact synthetic receipt is the only possible delete target.
  // A lost/ambiguous derivative receipt preserves the synthetic parent, never
  // guesses an identity, never retries a mutation.
  if(display&&parent&&display.name==='HAVANA-DRIME-PREVIEW-'+parent.remoteId+'.jpg'&&display.remoteId!==parent.remoteId&&display.remoteHash!==parent.remoteHash){
   try{displayCleaned=(await transport.deleteDisplayEntry(parent,display)).deleted===true;}catch{}
  }
  if(parent&&parent.name===name&&(!displayAttempted||displayCleaned)){
   try{const m=await transport.verifyCatalogEntry(parent);if(m.name===name&&(m.public===false||m.public===0))parentCleaned=(await transport.deleteVerifiedEntry(parent)).deleted===true;}catch{}
  }
  result.cleaned=parentCleaned&&(!displayAttempted||displayCleaned);
 }
 result.ok=result.verified&&result.searchVerified&&result.originalIntact&&result.cleaned;
 if(result.ok)result.stage='verified';
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const token=process.env.DRIME_API_TOKEN?.trim();
 if(process.env.HAVANA_DRIME_LIVE_QA!=='1'||!token){
  console.log('DRIME C13 LIVE QA: BLOCKED (explicit opt-in and private environment credential required)');
  process.exitCode=2;
 }else{
  const result=await runDisplayLiveProbe(new DrimeTransport(token));
  console.log('DRIME C13 LIVE QA: '+JSON.stringify(result));
  if(!result.ok)process.exitCode=1;
 }
}
