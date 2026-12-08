// Private Drime synthetic HD diagnostic. No Node or UI dependencies.
// The same fixture and probe serve both private RPC and explicit CLI.
export const syntheticDisplayJpeg=Uint8Array.from(atob('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAkGBwgHBgkIBwgKCgkLDRYPDQwMDRsUFRAWIB0iIiAdHx8kKDQsJCYxJx8fLT0tMTU3Ojo6Iys/RD84QzQ5Ojf/2wBDAQoKCg0MDRoPDxo3JR8lNzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzf/wAARCAAIAAwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDWooorsOE//9k='),c=>c.charCodeAt(0));
const jpeg=syntheticDisplayJpeg;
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
  const found=await transport.findDisplayReceipt(parent,{size:displayBytes.length,sha256:digest,width:12,height:8},reason=>{result.searchReason=/^(http_[1-5][0-9]{2}|missing_body|body_limit|invalid_json|pagination_shape|page_limit|entry_shape|duplicate_id|query_broadened|ambiguous_name|name_not_found|workspace|privacy|deletion_state|model_deletion_state|deletion_evidence_missing|model_parent|parent_deletion_state|root_zero|parent|media_type|size|identity|digest|verified)$/.test(reason)?reason:'unknown';});
  result.searchVerified=exact(found,display)===true;
  if(found&&!result.searchVerified)result.searchReason='receipt_mismatch';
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
