import type { MediaRecord } from '../../services/media-types';
import { originalMediaContentUrl } from '../../services/original-media-url';

/** Explicit diagnostic report only. Use already loaded records, never read SQL,
 * fetch provider objects, disclose identifiers, or change a record. */
export function countDrimeReadLocators(items:readonly MediaRecord[]){
 const counts={total:0,direct:0,missing:0,directWithoutThumbnail:0,images:0,videos:0,other:0,identityFields:0,remoteIds:0,hashes:0,sizes:0};
 for(const item of items){
  if(item.trashedAt||item.driveTrashed||!(item.storageProvider==='drime'||item.accountId==='drime:primary'||item.key.startsWith('drime:')))continue;
  counts.total++;
  if(originalMediaContentUrl(item,true).includes('?drimeId=')){
   counts.direct++;if(!item.drimeThumbnail)counts.directWithoutThumbnail++;
  }else{
   counts.missing++;
   // Overlapping reasons, never a substitute for a verified provider identity.
   if(item.storageProvider!=='drime'||item.accountId!=='drime:primary'||!item.key.startsWith('drime:'))counts.identityFields++;
   if(!/^[1-9][0-9]{0,15}$/.test(item.remoteId)||!Number.isSafeInteger(Number(item.remoteId)))counts.remoteIds++;
   if(!/^[A-Za-z0-9_-]{1,512}$/.test(item.remoteHash||''))counts.hashes++;
   if(!Number.isSafeInteger(item.size)||item.size<=0)counts.sizes++;
   if(item.mimeType.startsWith('image/'))counts.images++;
   else if(item.mimeType.startsWith('video/'))counts.videos++;
   else counts.other++;
  }
 }
 return counts;
}
