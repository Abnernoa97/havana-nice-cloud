import type { Dispatch, RefObject, SetStateAction, UIEventHandler } from 'react';
import type { LocalThumbnailPermission, MediaRecord, OfflineVideoPlayback } from '../../services/media-types';
import ViewerPhotoSurface from './ViewerPhotoSurface';
import { matchesVideoPreviewSource, type VideoPreviewRecord } from '../../../worker/video-preview-policy';
import { cloudVideoPreviewContentUrl } from '../video/cloud-video-preview';

interface ViewerMediaCarouselProps {
  carouselRef: RefObject<HTMLDivElement | null>;
  zoom: number;
  items: MediaRecord[];
  index: number;
  windowStart: number;
  windowEnd: number;
  windowCenter: number;
  playing: boolean;
  offlineMode: boolean;
  offlineVideo: OfflineVideoPlayback | null;
  cloudPreviews: Record<string, VideoPreviewRecord>;
  localMode: LocalThumbnailPermission;
  authenticatedCatalog: Map<string, MediaRecord> | null;
  probeMessage: { key: string; message: string } | null;
  onScroll: UIEventHandler<HTMLDivElement>;
  onVideoRef: (key: string, node: HTMLVideoElement | null) => void;
  onToggleVideo: (key: string) => void;
  onVideoMetadata: (key: string, isActive: boolean, duration: number) => void;
  onVideoError: (item: MediaRecord, video: HTMLVideoElement) => void;
  onVideoCanPlay: (video: HTMLVideoElement, isActive: boolean) => void;
  onVideoTimeUpdate: (time: number) => void;
  onVideoPlay: () => void;
  onVideoPlaying: (item: MediaRecord) => void;
  onVideoPause: () => void;
  onVideoEnded: () => void;
  showWebProbe: (item: MediaRecord) => boolean;
  onPhotoZoomChange: Dispatch<SetStateAction<number>>;
  onControlsVisible: Dispatch<SetStateAction<boolean>>;
}

/** Single existing viewer carousel. State, refs and video side effects
 * remain managed by App through explicit callbacks, not mirrored here.
 */
export default function ViewerMediaCarousel({
  carouselRef, zoom, items, index, windowStart, windowEnd, windowCenter,
  playing, offlineMode, offlineVideo, cloudPreviews, localMode, authenticatedCatalog, probeMessage,
  onScroll, onVideoRef, onToggleVideo, onVideoMetadata, onVideoError,
  onVideoCanPlay, onVideoTimeUpdate, onVideoPlay, onVideoPlaying,
  onVideoPause, onVideoEnded, showWebProbe, onPhotoZoomChange, onControlsVisible,
}: ViewerMediaCarouselProps) {
  return (
    <div
      ref={carouselRef}
      className={`mediaCarousel ${zoom > 1 ? 'photoZoomed' : ''}`}
      onScroll={onScroll}
    >
      {windowStart > 0 && (
        <div className="mediaViewerSpacer" style={{ flexBasis: `${windowStart * 100}%` }} aria-hidden="true" />
      )}
      {items.slice(windowStart, windowEnd).map((item, offset) => {
        const slideIndex = windowStart + offset;
        const isVideo = item.mimeType.startsWith('video/');
        const isActive = slideIndex === index;
        const isNear = Math.abs(slideIndex - index) <= 1 || Math.abs(slideIndex - windowCenter) <= 1;
        const localVideo = isActive && offlineVideo?.key === item.key ? offlineVideo : null;
        const cloudPreview = cloudPreviews[item.key];
        const remoteVideoSrc = !offlineMode && matchesVideoPreviewSource(cloudPreview, item)
          ? cloudVideoPreviewContentUrl(item.key, cloudPreview.remoteId)
          : `/api/media/${encodeURIComponent(item.key)}/content`;
        const activeVideoSrc = localVideo?.loading
          ? undefined
          : localVideo?.url || remoteVideoSrc;
        return (
          <section className="mediaViewerSlide" key={item.key} aria-label={item.name}>
            {isVideo ? isNear ? (
              <div
                className="viewerMediaSurface"
                role="button"
                tabIndex={0}
                aria-label={isActive && playing ? 'Pausar video' : 'Reproducir video'}
                onClick={() => { if (isActive) onToggleVideo(item.key); }}
              >
                {isActive ? (
                  <video
                    ref={(node) => onVideoRef(item.key, node)}
                    className="viewerVideo"
                    src={activeVideoSrc}
                    poster={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                    // Online: show Cloudflare's existing small Drive thumbnail
                    // before any full-original video byte request. The original
                    // range stream starts on Play, not on opening the gallery.
                    // Preserve eager decoding of a user-authorized OFFLINE copy.
                    preload={localVideo?.url ? 'auto' : 'none'}
                    playsInline
                    disablePictureInPicture
                    onLoadedMetadata={(event) => onVideoMetadata(item.key, isActive, event.currentTarget.duration)}
                    onError={(event) => onVideoError(item, event.currentTarget)}
                    onCanPlay={(event) => onVideoCanPlay(event.currentTarget, isActive)}
                    onTimeUpdate={(event) => { if (isActive) onVideoTimeUpdate(event.currentTarget.currentTime); }}
                    onPlay={() => { if (isActive) onVideoPlay(); }}
                    onPlaying={() => { if (isActive) onVideoPlaying(item); }}
                    onPause={() => { if (isActive) onVideoPause(); }}
                    onEnded={() => { if (isActive) onVideoEnded(); }}
                  />
                ) : (
                  <img className="viewerVideo viewerVideoPoster"
                    src={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                    alt="" aria-hidden="true" decoding="async" draggable={false} />
                )}
                {isActive && !localVideo?.found && !offlineMode &&
                  matchesVideoPreviewSource(cloudPreview, item) && (
                    <small role="status" className="hnVideoPreviewStatus"
                      style={{position:'absolute',top:12,right:12,zIndex:5,padding:'5px 9px',
                        borderRadius:8,background:'rgba(0,0,0,.72)',color:'#fff',fontSize:12}}>
                      VIDEO LIGERO · 720p
                    </small>
                  )}
                {isActive && localVideo?.found && <small role="status" style={{
                  position:'absolute',top:12,right:12,zIndex:5,padding:'5px 9px',
                  borderRadius:8,background:'rgba(0,0,0,.72)',color:'#fff',fontSize:12,
                }}>VIDEO OFFLINE · OPFS</small>}
                {isActive && localVideo?.loading && <small role="status" style={{
                  position:'absolute',top:12,left:12,zIndex:5,padding:'5px 9px',
                  borderRadius:8,background:'rgba(0,0,0,.72)',color:'#fff',fontSize:12,
                }}>Preparando copia offline…</small>}
                {isActive && showWebProbe(item) && (
                  <small role="status" aria-live="polite" style={{position:'absolute',top:14,left:12,right:12,zIndex:5,padding:'8px 10px',borderRadius:8,background:'rgba(0,0,0,.78)',color:'#fff',fontSize:12,lineHeight:1.35}}>
                    {probeMessage?.key === item.key ? probeMessage.message : 'Prueba de reproducción web (solo este video).'}
                  </small>
                )}
                {isActive && !playing && <span className="viewerPlay" aria-hidden="true">▶</span>}
              </div>
            ) : null : isNear ? (
              <ViewerPhotoSurface
                item={item}
                isActive={isActive}
                prepareLocal={Math.abs(slideIndex - index) <= 1}
                offlineMode={offlineMode}
                localMode={localMode}
                authenticatedItem={authenticatedCatalog?.get(item.key)}
                onZoomChange={onPhotoZoomChange}
                setControlsVisible={onControlsVisible}
              />
            ) : null}
          </section>
        );
      })}
      {windowEnd < items.length && (
        <div className="mediaViewerSpacer"
          style={{ flexBasis: `${(items.length - windowEnd) * 100}%` }} aria-hidden="true" />
      )}
    </div>
  );
}
