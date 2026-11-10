/** Shared pure capability and API-response guards; never imports the encoder. */
import { canCompressVideo } from '../../services/video-codec-capability';

export function canCreateCloudVideoPreview(): boolean {
  return canCompressVideo() && typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function';
}
export async function readCloudVideoPreviewJson<T>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) {
    if (response.status === 413) throw new Error('No hay espacio libre suficiente en Google Drive para la vista ligera.');
    if (response.status === 401) throw new Error('Tu sesión caducó. Vuelve a entrar.');
    if (response.status === 409) throw new Error('Este video cambió o ya tiene una versión ligera. Actualiza la biblioteca.');
    throw new Error(fallback);
  }
  if (!data) throw new Error(fallback);
  return data;
}
