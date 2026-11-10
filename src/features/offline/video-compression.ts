/**
 * Compatibility facade: offline OPFS and cloud video previews share the
 * same canonical decoder/MediaRecorder implementation in services.
 * No duplicated media encoder, state owner or phone storage writes.
 */
export {
  canCompressVideo, compressVideoFromUrl, VIDEO_COMPRESSION_QUALITY,
  type CompressionStreamResult, type VideoStreamSource,
  type CompressionOptions, type CompressionStreamOptions, type CompressionQuality,
} from '../../services/video-compression';
