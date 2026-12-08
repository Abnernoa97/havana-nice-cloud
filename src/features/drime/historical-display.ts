import type {PrepareHistoricalDisplay} from '../../services/media-types';
import {HISTORICAL_DRIME_SOURCE_MAX,historicalDrimeSourceCurrent,verifiedHistoricalDrimeSource} from './historical-source';
import {tryDisplayUpload} from './display-upload';

// No original HTTP request: the viewer already owns a decoded blob URL.
// One preparation at a time; no queue, persistent data, polling or retry.
let active=false;
let capability:{until:number;enabled:boolean}|undefined;
async function canPrepare():Promise<boolean>{
 if(capability&&Date.now()<capability.until)return capability.enabled;
 let enabled=false;
 try{
  const r=await fetch('/api/drime/upload/capability',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(3000)});
  enabled=r.ok&&(await r.json()).displayEnabled===true;
 }catch{}
 capability={until:Date.now()+60000,enabled};
 return enabled;
}
export const prepareHistoricalDisplay:PrepareHistoricalDisplay=async(item,ownedUrl,readLive,stillCurrent,signal)=>{
 const valid=()=>!signal.aborted&&navigator.onLine!==false&&stillCurrent()&&historicalDrimeSourceCurrent(item,readLive());
 if(active||!ownedUrl.startsWith('blob:'+location.origin+'/')||!valid()||item.storageProvider!=='drime'||item.accountId!=='drime:primary'||item.drimeDisplayPreview||!item.sha256Checksum||!Number.isSafeInteger(item.size)||item.size<1||item.size>HISTORICAL_DRIME_SOURCE_MAX)return;
 active=true;
 try{
  if(!await canPrepare()||!valid())return;
  // Reading the existing object URL is local. Never fall back to /content.
  const response=await fetch(ownedUrl,{signal});
  if(!response.ok||Number(response.headers.get('content-length'))!==item.size){await response.body?.cancel().catch(()=>{});return;}
  const source=await response.blob();
  const file=await verifiedHistoricalDrimeSource(item,source,readLive,valid);
  if(!file||!valid())return;
  await tryDisplayUpload(file,item.key.slice('drime:'.length),item.sha256Checksum,valid);
 }catch{/* Optional; do not change original or viewer status. */}
 finally{active=false;}
};
