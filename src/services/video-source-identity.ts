/** Exact primary-video provenance shared by the compression owner and Worker.
 * Legacy secondary records lacking this identity are not eligible for automatic
 * native reuse. A filename, timestamp alone or matching size is not evidence. */
export interface VideoSourceIdentity {
  key:string; accountId:string; remoteId:string; mimeType:string; size:number;
  uploadedAt:string; driveModifiedAt?:string|null; sha256Checksum?:string|null;
  trashedAt?:string|null; driveTrashed?:boolean;
}
export function videoSourceProof(item:VideoSourceIdentity):string|null {
  const revision=item.driveModifiedAt || item.uploadedAt;
  const fields=[item.key,item.accountId,item.remoteId,revision,item.mimeType];
  if (item.trashedAt || item.driveTrashed || !item.mimeType.startsWith('video/') ||
      !Number.isSafeInteger(item.size) || item.size<=0 ||
      !fields.every(x=>typeof x==='string' && x.length>0 && x.length<=512) ||
      (item.sha256Checksum!=null && !/^[a-fA-F0-9]{64}$/.test(item.sha256Checksum))) return null;
  return JSON.stringify([...fields,item.size,item.sha256Checksum?.toLowerCase() ?? null]);
}
