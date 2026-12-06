import {useLayoutEffect,useState,type RefObject} from 'react';
import {useDrimeRemoteImage} from '../../hooks/useDrimeRemoteImage';
import {drimeDisplayProof} from '../../services/drime-display-proof';
import type {MediaRecord,LocalThumbnailPermission} from '../../services/media-types';

/** Optional screen layer. Existing preview remains below, original above.
 * Only active, authenticated, exact catalog derivatives may be requested. */
export default function DrimeDisplayLayer({item,live,mode,imageRef,onReady,onVisibilityChange}:{
 item:MediaRecord;live?:MediaRecord;mode:LocalThumbnailPermission;imageRef:RefObject<HTMLImageElement|null>;onReady:()=>void;onVisibilityChange:(visible:boolean)=>void;
}){
 const proof=drimeDisplayProof(item,live,mode);
 const src='/api/media/'+encodeURIComponent(item.key)+'/display';
 const image=useDrimeRemoteImage(src,!!proof,2,proof?.key||'',1024*1024,proof);
 const [decoded,setDecoded]=useState<string|null>(null);
 const visible=Boolean(proof&&image.url&&decoded===image.url);
 // This lazy layer owns its proof and decoded URL. Reset before paint on
 // proof loss, URL replacement or unmount; parent never imports the proof.
 useLayoutEffect(()=>{
  onVisibilityChange(visible);
  return()=>onVisibilityChange(false);
 },[visible,proof?.key,image.url,onVisibilityChange]);
 if(!image.url||!proof)return null;
 return <img ref={imageRef} className={'viewerImage viewerImageDisplay'+(decoded===image.url?' is-ready':'')} data-drime-display="true" src={image.url} alt="" aria-hidden="true" decoding="async" draggable={false} onError={()=>setDecoded(null)} onLoad={event=>{
  const node=event.currentTarget,source=node.currentSrc;
  void (async()=>{try{await node.decode();}catch{return;}if(node.isConnected&&node.currentSrc===source&&node.complete&&node.naturalWidth){setDecoded(node.getAttribute('src'));onReady();}})();
 }}/>;
}
