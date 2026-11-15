/** Cloud preview adapter. The original media stays in Google Drive. */
export interface BookPage {
 id:string; url:string; fit:'cover'|'contain'; position:number; published:boolean;
}
export function bookMediaUrl(value:string|null|undefined):string|null {
 if(!value)return null;
 try {
  const url=new URL(value,window.location.origin);
  if(url.origin!==window.location.origin ||
   !url.pathname.startsWith('/api/media/') || !url.pathname.endsWith('/preview'))return null;
  return url.href;
 } catch {return null;}
}
