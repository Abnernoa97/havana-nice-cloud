import {useState,type RefObject} from 'react';
import {useDrimeRemoteImage} from '../../hooks/useDrimeRemoteImage';
import {drimeDisplayProof} from '../../services/drime-display-proof';
import type {MediaRecord,LocalThumbnailPermission} from '../../services/media-types';

/** Optional screen layer. Existing preview remains below, original above.
 * Only active, authenticated, exact catalog derivatives may be requested. */
export default function DrimeDisplayLayer({item,live,mode,imageRef,onReady}:{
 item:MediaRecord;live?:MediaRecord;mode:LocalThumbnailPermission;imageRef:RefObject<HTMLImageElement|null>;onReady:(proofKey:string|null)=>void;
}){
 const proof=drimeDisplayProof(item,live,mode);
 const src='/api/media/'+encodeURIComponent(item.key)+'/display';
 const image=useDrimeRemoteImage(src,!!proof,2,proof?.key||'',1024*1024,proof);
 const [decoded,setDecoded]=useState<string|null>(null);
 if(!image.url||!proof)return null;
 return <img ref={imageRef} className={'viewerImage viewerImageDisplay'+(decoded===image.url?' is-ready':'')} data-drime-display="true" src={image.url} alt="" aria-hidden="true" decoding="async" draggable={false} onError={()=>{setDecoded(null);onReady(null);}} onLoad={event=>{
  const node=event.currentTarget,source=node.currentSrc;
  void (async()=>{try{await node.decode();}catch{return;}if(node.isConnected&&node.currentSrc===source&&node.complete&&node.naturalWidth){setDecoded(node.getAttribute('src'));onReady(proof.key);}})();
 }}/>;
}
