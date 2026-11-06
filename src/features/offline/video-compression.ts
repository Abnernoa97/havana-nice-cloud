/**
 * Local, opt-in video transcoding pilot. Does not touch originals or Google Drive.
 * MediaRecorder uses real-time playback: long videos can take their full duration.
 * Browser support varies; no silent fallback to copying the original.
 */
export interface CompressionResult {
  blob: Blob;
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
}
export interface CompressionOptions {
  bitsPerSecond?: number;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}
type CapturableMedia = HTMLMediaElement & { captureStream?: () => MediaStream };

export function canCompressVideo(): boolean {
  return typeof document !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLMediaElement !== 'undefined' &&
    typeof (HTMLMediaElement.prototype as CapturableMedia).captureStream === 'function' &&
    ['video/webm;codecs=vp8,opus', 'video/webm'].some(type => MediaRecorder.isTypeSupported(type));
}
export async function compressVideo(file: Blob, options: CompressionOptions = {}): Promise<CompressionResult> {
  if (!file.type.startsWith('video/')) throw new Error('El archivo no es un video.');
  if (!canCompressVideo()) throw new Error('Este navegador no permite comprimir video con audio. No se modificó el original.');
  if (options.signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
  const mimeType = ['video/webm;codecs=vp8,opus', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type))!;
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  // Muted autoplay works after async downloading. CaptureStream retains audio.
  video.muted = true;
  video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;left:0;';
  document.body.appendChild(video);
  const url = URL.createObjectURL(file);
  video.src = url;
  const chunks: BlobPart[] = [];
  let recorder: MediaRecorder | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('No se pudo decodificar el video.'));
      video.load();
    });
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Duración no válida.');
    const stream = (video as CapturableMedia).captureStream?.();
    if (!stream || !stream.getVideoTracks().length) throw new Error('El navegador no pudo capturar las pistas de video.');
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: options.bitsPerSecond ?? 1_200_000 });
    const completed = new Promise<void>((resolve, reject) => {
      recorder!.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder!.onstop = () => resolve();
      recorder!.onerror = () => reject(new Error('Falló la compresión.'));
    });
    const abort = () => { video.pause(); if (recorder?.state !== 'inactive') recorder?.stop(); };
    options.signal?.addEventListener('abort', abort, { once: true });
    try {
      recorder.start(1000);
      await video.play();
      while (!video.ended && recorder.state !== 'inactive') {
        if (options.signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
        if (video.error) throw new Error('Error durante la reproducción.');
        options.onProgress?.(Math.min(0.99, video.currentTime / video.duration));
        await new Promise(resolve => setTimeout(resolve, 400));
      }
      if (recorder.state !== 'inactive') recorder.stop();
      await completed;
    } finally {
      options.signal?.removeEventListener('abort', abort);
    }
    if (options.signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    const blob = new Blob(chunks, { type: mimeType });
    if (!blob.size) throw new Error('La compresión produjo un archivo vacío.');
    if (blob.size >= file.size) throw new Error('La versión comprimida no ahorra espacio; se conserva el original.');
    options.onProgress?.(1);
    return { blob, mimeType, originalBytes: file.size, compressedBytes: blob.size, savedPercent: Math.round((1 - blob.size / file.size) * 100) };
  } finally {
    video.pause();
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    URL.revokeObjectURL(url);
    video.removeAttribute('src');
    video.load();
    video.remove();
  }
}
