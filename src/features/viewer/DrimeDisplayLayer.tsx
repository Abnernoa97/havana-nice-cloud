import {useLayoutEffect,useState,type RefObject} from 'react';
import {useDrimeRemoteImage,useDrimeSessionImage} from '../../hooks/useDrimeRemoteImage';
import {mediaSourceUrl} from '../../services/original-media-url';
import {drimeDisplayProof} from '../../services/drime-display-proof';
import {drimeCachedSnapshotHint} from '../../../integrations/drime/edge-thumbnail';
import type {MediaRecord,LocalThumbnailPermission} from '../../services/media-types';

/** Native browser readiness for this exact authenticated network layer.
 * A revoked blob or a previous source must never satisfy the HD gate. */
function readyNativeDisplaySource(node:HTMLImageElement|null,url:string|null):boolean{
 return !!(url&&url.startsWith('/api/media/')&&node?.complete&&node.naturalWidth>0&&node.getAttribute('src')===url&&node.currentSrc===node.src);
}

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
 // During SQL recovery, the snapshot is only a locator. Its HD is read
 // online through the authenticated provider route, never borrowed from memory.
 const recoveryHint=mode==='offline'&&src.includes('?drimeId=')?drimeCachedSnapshotHint(item,true):'';
 const proofKey=proof?.key||recoveryHint;
 const canRead=!!proof||!!recoveryHint;
 const {url:sessionUrl,discard:discardSession}=useDrimeSessionImage(proof,!!proof);
 // Inactive slides can borrow a local HD or retain an already decoded URL.
 // A warm-cache observation can never trigger a cold request after eviction.
 const image=useDrimeRemoteImage(src,canRead&&!sessionUrl&&(isActive||!!proof&&retainedKey===proofKey),isActive?2:1,proofKey,1024*1024,proof,!!recoveryHint,undefined,canRead?item:undefined);
 const imageUrl=sessionUrl||image.url;
 const visible=Boolean(canRead&&imageUrl&&decoded===imageUrl);
 // Cached native images may already be complete before load is delivered.
 // Blob layers keep their existing explicit decode gate.
 useLayoutEffect(()=>{
  if(canRead&&readyNativeDisplaySource(imageRef.current,imageUrl)){
   setDecoded(imageUrl);setRetainedKey(proofKey);onReady();
  }
 },[canRead,imageUrl,proofKey]);
 // This lazy layer owns its proof and decoded URL. Reset before paint on
 // proof loss, URL replacement or unmount; parent never imports the proof.
 useLayoutEffect(()=>{
  onVisibilityChange(visible);
  return()=>onVisibilityChange(false);
 },[visible,proofKey,imageUrl,onVisibilityChange]);
 if(!imageUrl||!canRead)return null;
 return <img ref={imageRef} className={'viewerImage viewerImageDisplay'+(decoded===imageUrl?' is-ready':'')} data-drime-display="true" src={imageUrl} alt="" aria-hidden="true" decoding="async" fetchPriority={isActive?'auto':'low'} draggable={false} onError={()=>{setDecoded(null);setRetainedKey('');if(sessionUrl)discardSession();else image.discardDecoded?.();}} onLoad={event=>{
  const node=event.currentTarget,source=node.currentSrc;
  void (async()=>{try{if(source.startsWith('blob:'))await node.decode();}catch{return;}if(node.isConnected&&node.currentSrc===source&&node.complete&&node.naturalWidth){setDecoded(node.getAttribute('src'));setRetainedKey(proofKey);onReady();}})();
 }}/>;
}
