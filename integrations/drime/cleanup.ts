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
  return Number.isSafeInteger(j.nextPart)&&j.nextPart>=1&&j.nextPart<=Math.ceil(j.spec.size/(5*1024*1024));
}
