/** Shared codec support probe; no encoder or storage dependencies. */
export type CapturableMedia = HTMLMediaElement & { captureStream?: () => MediaStream };
export const WEBM_TYPES = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'] as const;
export function canCompressVideo(): boolean {
  return typeof document !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLMediaElement !== 'undefined' &&
    typeof (HTMLMediaElement.prototype as CapturableMedia).captureStream === 'function' &&
    WEBM_TYPES.some(type => MediaRecorder.isTypeSupported(type));
}
