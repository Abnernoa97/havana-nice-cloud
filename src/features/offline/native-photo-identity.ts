export function nativePhotoKey(item: {accountId?:string;key:string;uploadedAt:string;driveModifiedAt?:string|null}, kind:'thumbnail'|'preview'): string | null {
  return item.accountId ? JSON.stringify([item.accountId,item.key,item.driveModifiedAt||item.uploadedAt||'1',kind]) : null;
}
