import type { MediaRecord } from '../../services/media-types';
import {videoSourceProof} from '../../services/video-source-identity';
import {originalMediaContentUrl} from '../../services/original-media-url';
import { VIDEO_COMPRESSION_QUALITY, compressVideoFromUrl, type CompressionQuality } from './video-compression';
import {
  createCompressedOpfsWriter, rememberIneffectiveOpfsCompression,
  type QueuedOpfsVideo,
} from './opfs-video-local';
import { syncQueuedOpfsVideo, type RemoteOpfsVideo } from './opfs-video-transfer';

export interface CompressUploadBatchResult {
  completed: number;
  attempted: number;
  failed: number;
  firstFailure: string;
  uploaded: number;
  uploadFailures: number;
  firstUploadFailure: string;
}
export interface CompressUploadBatchCallbacks {
  onProgress(value: number): void;
  onStage(message: string): void;
  onQueueUpdated(): void;
  onRemoteConfirmed(record: RemoteOpfsVideo): void;
  onIneffectiveRecorded(): void;
  onRecordError(message: string): void;
}

/**
 * One ordered source-key pipeline: fetch original video -> WebM OPFS staging
 * -> upload only the compressed video to secondary Drive. No intermediate
 * upload button, source mutation, photo-cache writes, or parallel transcodes.
 */
export async function runCompressUploadBatch(
  work: MediaRecord[],
  target: number,
  quality: CompressionQuality,
  signal: AbortSignal,
  events: CompressUploadBatchCallbacks,
): Promise<CompressUploadBatchResult> {
  let completed = 0, attempted = 0, failed = 0, firstFailure = '';
  let uploaded = 0, uploadFailures = 0, firstUploadFailure = '';
  for (const item of work) {
    if (signal.aborted || completed >= target) break;
    attempted++;
    events.onProgress(0);
    events.onStage('Comprimiendo ' + (completed + 1) + ' de ' + target + ': ' + item.name);
    let writer: Awaited<ReturnType<typeof createCompressedOpfsWriter>> | null = null;
    let saved = false;
    try {
      if (!item.mimeType.startsWith('video/')) throw new Error('No es un video.');
      const sourceProof=videoSourceProof(item);
      if (!sourceProof) throw new Error('No se pudo identificar la revisión original.');
      writer = await createCompressedOpfsWriter(item.key);
      const output = await compressVideoFromUrl({
        url: originalMediaContentUrl(item),
        mimeType: item.mimeType, originalBytes: item.size,
      }, {
        signal,
        bitsPerSecond: VIDEO_COMPRESSION_QUALITY[quality].videoBitsPerSecond,
        audioBitsPerSecond: VIDEO_COMPRESSION_QUALITY[quality].audioBitsPerSecond,
        onProgress: fraction => events.onProgress(Math.round(fraction * 100)),
        onChunk: chunk => writer!.append(chunk),
      });
      if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
      const newlyCompressed: QueuedOpfsVideo = await writer.commit({
        sourceKey: item.key,
        sourceProof,
        name: item.name.replace(/\.[^.]+$/, '').slice(0, 185) + '-OPFS.webm',
        mimeType: output.mimeType,
        originalSize: output.originalBytes,
        compressedSize: output.compressedBytes,
        savedPercent: output.savedPercent,
      });
      saved = true;
      completed++;
      events.onQueueUpdated();
      if (signal.aborted) break;
      events.onProgress(0);
      events.onStage('Guardando automáticamente en Drive secundario ' +
        completed + ' de ' + target + ': ' + item.name);
      try {
        const registered = await syncQueuedOpfsVideo(
          newlyCompressed, fraction => events.onProgress(Math.round(fraction * 100)), signal,
        );
        uploaded++;
        events.onRemoteConfirmed(registered);
        events.onQueueUpdated();
      } catch (uploadIssue) {
        if (signal.aborted) break;
        uploadFailures++;
        const reason = uploadIssue instanceof Error ? uploadIssue.message : 'No se pudo subir la copia.';
        if (!firstUploadFailure) firstUploadFailure = item.name + ': ' + reason;
        // Compressed local bytes remain indexed; automatic retry resumes later.
        events.onStage('Envío pendiente; copia comprimida conservada en OPFS.');
        break;
      }
    } catch (cause) {
      if (signal.aborted) break;
      failed++;
      const reason = cause instanceof Error ? cause.message : 'Formato o reproducción incompatible.';
      if (!firstFailure) firstFailure = item.name + ': ' + reason;
      if (/^El resultado no ahorra espacio\b/i.test(reason)) {
        try {
          await rememberIneffectiveOpfsCompression({
            sourceKey: item.key, name: item.name,
            originalSize: item.size, quality,
          });
          events.onIneffectiveRecorded();
        } catch {
          events.onRecordError('No se pudo guardar el historial de videos sin ahorro en OPFS.');
        }
      }
      events.onStage('Omitido incompatible · ' + item.name + ' · continuando con el siguiente.');
      // "No ahorra espacio" is NOT a device-out-of-storage condition.
      const sharedFailure = /^(?:Espacio compartido insuficiente|OPFS detuvo la compresión)/i.test(reason) ||
        /\b(?:QuotaExceededError|NetworkError|NotAllowedError|storage quota exceeded|failed to fetch|network request failed)\b/i.test(reason) ||
        /(?:HTTP|status|error)[_ :]*(?:401|403)\b/i.test(reason);
      if (sharedFailure || !navigator.onLine) {
        events.onStage('Lote pausado por falta de conexión, permisos o almacenamiento compartido.');
        break;
      }
    } finally {
      if (!saved && writer) await writer.abort().catch(() => {});
    }
  }
  return { completed, attempted, failed, firstFailure, uploaded, uploadFailures, firstUploadFailure };
}
