import {useLayoutEffect,useState,type RefObject} from 'react';
import {useDrimeRemoteImage} from '../../hooks/useDrimeRemoteImage';
import {drimeSessionThumbnailMemory} from '../../services/drime-thumbnail-memory';
import {drimeDisplayProof} from '../../services/drime-display-proof';
import type {MediaRecord,LocalThumbnailPermission} from '../../services/media-types';

/** Optional screen layer. Existing preview remains below, original above.
 * Cold HD is fetched only for the active slide. A prepared neighbor may
 * retain its already decoded HD, or borrow exact verified session bytes. */
export default function DrimeDisplayLayer({item,live,mode,isActive,imageRef,onReady,onVisibilityChange}:{
 item:MediaRecord;live?:MediaRecord;mode:LocalThumbnailPermission;isActive:boolean;imageRef:RefObject<HTMLImageElement|null>;onReady:()=>void;onVisibilityChange:(visible:boolean)=>void;
}){
 const proof=drimeDisplayProof(item,live,mode);
 const src='/api/media/'+encodeURIComponent(item.key)+'/display';
 const [decoded,setDecoded]=useState<string|null>(null);
 const [retainedKey,setRetainedKey]=useState('');
 const [warmKey,setWarmKey]=useState('');
 const proofKey=proof?.key||'',proofSize=proof?.size||0;
 useLayoutEffect(()=>{
  setWarmKey(proofKey&&drimeSessionThumbnailMemory.get({key:proofKey,size:proofSize})?proofKey:'');
 },[proofKey,proofSize,isActive]);
 const image=useDrimeRemoteImage(src,!!proof&&(isActive||retainedKey===proofKey||warmKey===proofKey),isActive?2:1,proofKey,1024*1024,proof);
 const visible=Boolean(proof&&image.url&&decoded===image.url);
 // This lazy layer owns its proof and decoded URL. Reset before paint on
 // proof loss, URL replacement or unmount; parent never imports the proof.
 useLayoutEffect(()=>{
  onVisibilityChange(visible);
  return()=>onVisibilityChange(false);
 },[visible,proof?.key,image.url,onVisibilityChange]);
 if(!image.url||!proof)return null;
 return <img ref={imageRef} className={'viewerImage viewerImageDisplay'+(decoded===image.url?' is-ready':'')} data-drime-display="true" src={image.url} alt="" aria-hidden="true" decoding="async" draggable={false} onError={()=>{setDecoded(null);setRetainedKey('');setWarmKey('');}} onLoad={event=>{
  const node=event.currentTarget,source=node.currentSrc;
  void (async()=>{try{await node.decode();}catch{return;}if(node.isConnected&&node.currentSrc===source&&node.complete&&node.naturalWidth){setDecoded(node.getAttribute('src'));setRetainedKey(proofKey);onReady();}})();
 }}/>;
}
