import type { MediaRecord } from '../../services/media-types';
import { originalMediaContentUrl } from '../../services/original-media-url';

/** Explicit diagnostic report only. Use already loaded records, never read SQL,
 * fetch provider objects, disclose identifiers, or change a record. */
export function countDrimeReadLocators(items:readonly MediaRecord[]){
 const counts={total:0,direct:0,missing:0,directWithoutThumbnail:0,images:0,videos:0,other:0};
 for(const item of items){
  if(item.trashedAt||item.driveTrashed||!(item.storageProvider==='drime'||item.accountId==='drime:primary'||item.key.startsWith('drime:')))continue;
  counts.total++;
  if(originalMediaContentUrl(item,true).includes('?drimeId=')){
   counts.direct++;if(!item.drimeThumbnail)counts.directWithoutThumbnail++;
  }else{
   counts.missing++;
   if(item.mimeType.startsWith('image/'))counts.images++;
   else if(item.mimeType.startsWith('video/'))counts.videos++;
   else counts.other++;
  }
 }
 return counts;
}
