import type { DrimeUploadJournal } from './coordinator';

/** Only stale, incomplete sessions with no remote file or derivative.
 * A stale lease must also have expired before the entire inactivity window.
 * Age is an eligibility safeguard, not evidence that a file was deleted. */
export const DRIME_CLEANUP_AGE_MS=30*60*1000;
export const DRIME_CLEANUP_LIMIT=6;
export function isStaleIncompleteDrimeUpload(j:DrimeUploadJournal,cutoff:number):boolean{
  if(!Number.isFinite(j.updatedAt)||j.updatedAt>cutoff||j.remote||j.item||j.thumbnail)return false;
  if(j.pending&&(!Number.isFinite(j.pending.until)||j.pending.until>cutoff))return false;
  if(j.stage==='small')return !j.session&&!j.pending&&j.nextPart===1&&j.spec.size<5*1024*1024;
  if(j.stage!=='parts'||!j.session||j.spec.size<5*1024*1024)return false;
  const count=Math.ceil(j.spec.size/(5*1024*1024));
  if(!Number.isSafeInteger(j.nextPart)||j.nextPart<1||j.nextPart>count+1)return false;
  // All bytes acknowledged is not a completed multipart object. The durable
  // parts stage precedes the atomic completing claim. Permit explicit discard
  // only after 24 hours, with no outstanding part claim or remote receipt.
  if(j.nextPart===count+1)return !j.pending&&j.updatedAt<=cutoff-(24*60*60*1000-DRIME_CLEANUP_AGE_MS);
  return true;
}
