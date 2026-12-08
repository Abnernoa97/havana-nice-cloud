export type OriginalMediaRef = { key: string; name: string; storageProvider?: string; accountId?: string; remoteId?: string; remoteHash?: string; size?: number; trashedAt?: string|null; driveTrashed?: boolean };

/** Same authenticated media route, with the exact linked Drime source locator.
 * Google and older records use their original URL. No token or signed URL. */
export function originalMediaContentUrl(item:OriginalMediaRef,connected=true):string {
 return mediaSourceUrl(item,'content',connected);
}
export function mediaSourceUrl(item:OriginalMediaRef,kind:'content'|'thumbnail'|'preview'|'display',connected=true):string {
 const url=`/api/media/${encodeURIComponent(item.key)}/${kind}`;
 if(!connected||item.storageProvider!=='drime'||item.accountId!=='drime:primary'||!item.key.startsWith('drime:')||item.trashedAt||item.driveTrashed||!item.remoteId||!/^[1-9][0-9]{0,15}$/.test(item.remoteId)||!Number.isSafeInteger(Number(item.remoteId))||!item.remoteHash||!/^[A-Za-z0-9_-]{1,512}$/.test(item.remoteHash)||!Number.isSafeInteger(item.size)||Number(item.size)<=0)return url;
 return url+'?drimeId='+encodeURIComponent(item.remoteId)+'&drimeHash='+encodeURIComponent(item.remoteHash)+'&drimeSize='+String(item.size);
}
