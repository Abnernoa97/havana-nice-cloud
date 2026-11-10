/**
 * Foreground, real-time local video compression.
 *
 * Source playback is streamed from a same-origin authenticated URL. The
 * recorder emits small chunks to the caller instead of buffering a second
 * full-sized video in JavaScript memory. No original file is overwritten.
 *
 * Recording requires captureStream and WebM MediaRecorder; unsupported
 * browsers and codecs fail explicitly, never silently copy the original.
 */
export interface CompressionStreamResult {
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
}
export interface VideoStreamSource {
  url: string;
  mimeType: string;
  originalBytes: number;
}
export const VIDEO_COMPRESSION_QUALITY = {
  light: { label: 'Ligera · ~10 MB/min', videoBitsPerSecond: 1_200_000, audioBitsPerSecond: 128_000 },
  balanced: { label: 'Equilibrada · ~18 MB/min', videoBitsPerSecond: 2_200_000, audioBitsPerSecond: 128_000 },
  high: { label: 'Alta · ~28 MB/min', videoBitsPerSecond: 3_600_000, audioBitsPerSecond: 160_000 },
} as const;
export type CompressionQuality = keyof typeof VIDEO_COMPRESSION_QUALITY;

export interface CompressionOptions {
  bitsPerSecond?: number;
  audioBitsPerSecond?: number;
  /** Used only by cloud preview creation; existing OPFS quality stays unchanged. */
  maxHeight?: number;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}
export interface CompressionStreamOptions extends CompressionOptions {
  onChunk: (chunk: Blob) => Promise<void>;
}
type CapturableMedia = HTMLMediaElement & { captureStream?: () => MediaStream };
const WEBM_TYPES = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];

export function canCompressVideo(): boolean {
  return typeof document !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLMediaElement !== 'undefined' &&
    typeof (HTMLMediaElement.prototype as CapturableMedia).captureStream === 'function' &&
    WEBM_TYPES.some(type => MediaRecorder.isTypeSupported(type));
}
export async function compressVideoFromUrl(
  source: VideoStreamSource,
  options: CompressionStreamOptions,
): Promise<CompressionStreamResult> {
  if (!source.mimeType.startsWith('video/') ||
      !Number.isSafeInteger(source.originalBytes) || source.originalBytes <= 0) {
    throw new Error('El archivo original no está identificado como video válido.');
  }
  if (!canCompressVideo()) {
    throw new Error('Este navegador no admite la compresión WebM. No se modificó el original.');
  }
  const sourceUrl = new URL(source.url, window.location.origin);
  if (sourceUrl.origin !== window.location.origin) throw new Error('La fuente debe pertenecer a HAVANA CLOUD.');
  if (options.signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
  const mimeType = WEBM_TYPES.find(type => MediaRecorder.isTypeSupported(type))!;
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'metadata';
  // A muted player can autoplay on mobile; captureStream retains source audio.
  video.muted = true;
  video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;left:0;';
  document.body.appendChild(video);
  video.src = sourceUrl.href;
  let recorder: MediaRecorder | null = null;
  let videoStream: MediaStream | null = null;
  let sourceStream: MediaStream | null = null;
  let scaledStream: MediaStream | null = null;
  let paintFrame: number | null = null;
  let bytes = 0;
  let writeError: unknown = null;
  let recordingError: unknown = null;
  let writes: Promise<void> = Promise.resolve();
  const abortPlayback = () => {
    video.pause();
    if (recorder?.state !== 'inactive') recorder?.stop();
  };
  options.signal?.addEventListener('abort', abortPlayback, { once: true });
  try {
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        video.removeEventListener('loadedmetadata', loaded);
        video.removeEventListener('error', failed);
        options.signal?.removeEventListener('abort', cancelled);
        if (error) reject(error); else resolve();
      };
      const loaded = () => finish();
      const failed = () => finish(new Error('El navegador no pudo decodificar este video.'));
      const cancelled = () => finish(new DOMException('Cancelado', 'AbortError'));
      video.addEventListener('loadedmetadata', loaded, { once: true });
      video.addEventListener('error', failed, { once: true });
      options.signal?.addEventListener('abort', cancelled, { once: true });
      video.load();
    });
    if (!video.videoWidth || !video.videoHeight || !Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error('Este video no tiene una pista de imagen o duración compatible.');
    }
    sourceStream = (video as CapturableMedia).captureStream?.() ?? null;
    if (!sourceStream || !sourceStream.getVideoTracks().length) {
      throw new Error('No se pudo capturar la pista de video para compresión.');
    }
    videoStream = sourceStream;
    if (options.maxHeight && video.videoHeight > options.maxHeight) {
      // Only the new cloud preview uses the shared encoder's scaling option.
      // Existing OPFS compression still captures the original dimensions.
      const ratio = options.maxHeight / video.videoHeight;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(2, Math.floor(video.videoWidth * ratio / 2) * 2);
      canvas.height = Math.max(2, Math.floor(video.videoHeight * ratio / 2) * 2);
      const context = canvas.getContext('2d', { alpha: false });
      if (!context || !canvas.captureStream) {
        throw new Error('Este dispositivo no admite reducción de video en el navegador.');
      }
      scaledStream = canvas.captureStream(24);
      videoStream = new MediaStream([
        ...scaledStream.getVideoTracks(),
        ...sourceStream.getAudioTracks(),
      ]);
      let lastDrawAt = -Infinity;
      const draw = (at: number) => {
        if (video.ended || !videoStream?.active) return;
        // A bounded 24-fps canvas is sufficient for the light preview and
        // avoids 60 full 720p redraws per second on midrange Android phones.
        if (at - lastDrawAt >= 1000 / 24) {
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          lastDrawAt = at;
        }
        paintFrame = window.requestAnimationFrame(draw);
      };
      paintFrame = window.requestAnimationFrame(draw);
    }
    const requestedBitrate = options.bitsPerSecond ?? 1_200_000;
    recorder = new MediaRecorder(videoStream, {
      mimeType,
      videoBitsPerSecond: requestedBitrate,
      audioBitsPerSecond: options.audioBitsPerSecond ?? 128_000,
    });
    const finished = new Promise<void>(resolve => {
      recorder!.ondataavailable = event => {
        if (!event.data.size) return;
        const chunk = event.data;
        writes = writes.then(async () => {
          if (writeError) return;
          await options.onChunk(chunk);
          bytes += chunk.size;
        }).catch(error => {
          writeError = error;
          abortPlayback();
        });
      };
      recorder!.onstop = () => resolve();
      recorder!.onerror = () => {
        recordingError = new Error('El navegador interrumpió la grabación comprimida.');
        abortPlayback();
      };
    });
    recorder.start(1000);
    await video.play();
    while (!video.ended && recorder.state !== 'inactive') {
      if (options.signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
      if (writeError) throw writeError;
      if (recordingError) throw recordingError;
      if (video.error) throw new Error('Falló la reproducción del video original.');
      options.onProgress?.(Math.min(0.99, video.currentTime / video.duration));
      await new Promise<void>(resolve => setTimeout(resolve, 400));
    }
    if (recorder.state !== 'inactive') recorder.stop();
    await finished;
    await writes;
    if (options.signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    if (writeError) throw writeError;
    if (recordingError) throw recordingError;
    if (!video.ended) throw new Error('La compresión terminó antes de completar el video.');
    if (bytes <= 0) throw new Error('No se produjo un archivo de video.');
    if (bytes >= source.originalBytes) {
      throw new Error('El resultado no ahorra espacio; se conservará el video original.');
    }
    options.onProgress?.(1);
    return {
      mimeType,
      originalBytes: source.originalBytes,
      compressedBytes: bytes,
      savedPercent: Math.round((1 - bytes / source.originalBytes) * 100),
    };
  } finally {
    options.signal?.removeEventListener('abort', abortPlayback);
    video.pause();
    if (recorder?.state !== 'inactive') recorder?.stop();
    if (paintFrame !== null) window.cancelAnimationFrame(paintFrame);
    scaledStream?.getTracks().forEach(track => track.stop());
    videoStream?.getTracks().forEach(track => track.stop());
    sourceStream?.getTracks().forEach(track => track.stop());
    video.removeAttribute('src');
    video.load();
    video.remove();
  }
}

