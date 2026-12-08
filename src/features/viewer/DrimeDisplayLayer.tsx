import {useLayoutEffect,useState,type RefObject} from 'react';
import {useDrimeRemoteImage,useDrimeSessionImage} from '../../hooks/useDrimeRemoteImage';
import {mediaSourceUrl} from '../../services/original-media-url';
import {drimeDisplayProof} from '../../services/drime-display-proof';
import type {MediaRecord,LocalThumbnailPermission} from '../../services/media-types';

/** Optional screen layer. Existing preview remains below, original above.
 * Cold HD is fetched only for the active slide. A prepared neighbor may
 * retain its already decoded HD, or borrow exact verified session bytes. */
export default function DrimeDisplayLayer({item,live,mode,isActive,imageRef,onReady,onVisibilityChange}:{
 item:MediaRecord;live?:MediaRecord;mode:LocalThumbnailPermission;isActive:boolean;imageRef:RefObject<HTMLImageElement|null>;onReady:()=>void;onVisibilityChange:(visible:boolean)=>void;
}){
 const proof=drimeDisplayProof(item,live,mode);
 const src=mediaSourceUrl(item,'display',navigator.onLine!==false);
 const [decoded,setDecoded]=useState<string|null>(null);
 const [retainedKey,setRetainedKey]=useState('');
 const proofKey=proof?.key||'';
 const {url:sessionUrl,discard:discardSession}=useDrimeSessionImage(proof,!!proof);
 // Inactive slides can borrow a local HD or retain an already decoded URL.
 // A warm-cache observation can never trigger a cold request after eviction.
 const image=useDrimeRemoteImage(src,!!proof&&!sessionUrl&&(isActive||retainedKey===proofKey),isActive?2:1,proofKey,1024*1024,proof,false,undefined,proof?item:undefined);
 const imageUrl=sessionUrl||image.url;
 const visible=Boolean(proof&&imageUrl&&decoded===imageUrl);
 // This lazy layer owns its proof and decoded URL. Reset before paint on
 // proof loss, URL replacement or unmount; parent never imports the proof.
 useLayoutEffect(()=>{
  onVisibilityChange(visible);
  return()=>onVisibilityChange(false);
 },[visible,proof?.key,imageUrl,onVisibilityChange]);
 if(!imageUrl||!proof)return null;
 return <img ref={imageRef} className={'viewerImage viewerImageDisplay'+(decoded===imageUrl?' is-ready':'')} data-drime-display="true" src={imageUrl} alt="" aria-hidden="true" decoding="async" draggable={false} onError={()=>{setDecoded(null);setRetainedKey('');if(sessionUrl)discardSession();else image.discardDecoded?.();}} onLoad={event=>{
  const node=event.currentTarget,source=node.currentSrc;
  void (async()=>{try{await node.decode();}catch{return;}if(node.isConnected&&node.currentSrc===source&&node.complete&&node.naturalWidth){setDecoded(node.getAttribute('src'));setRetainedKey(proofKey);onReady();}})();
 }}/>;
}
