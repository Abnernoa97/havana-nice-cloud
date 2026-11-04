/**
 * Temporary, single-video diagnostic.
 *
 * The user's original HEVC video played before, then failed in Android Media3
 * after an offline open. Route ONLY that named video through the already
 * available HTML5 <video> viewer on the installed APK. This helps distinguish
 * a native Media3 decoder path from a file/Android decoder issue.
 *
 * The exact file content URL, Drive original and cache keys remain unchanged.
 * This is a diagnostic, NOT a promise that WebView can decode HDR HEVC.
 */
const INCIDENT_VIDEO_NAME = '20260726_125627.mp4';

export function isIncidentVideo(item: { name: string; mimeType: string }): boolean {
  return item.mimeType.startsWith('video/') &&
    item.name.trim().toLowerCase() === INCIDENT_VIDEO_NAME;
}

export function shouldProbeWithExistingWebViewer(
  item: { name: string; mimeType: string },
  nativeVideoAvailable: boolean,
): boolean {
  return nativeVideoAvailable && isIncidentVideo(item);
}

export function describeWebVideoError(
  code: number | null | undefined,
  networkState: number,
  readyState: number,
): string {
  const reason = code === 1 ? 'reproducción interrumpida' :
    code === 2 ? 'error de red al leer el video' :
    code === 3 ? 'error de decodificación de video' :
    code === 4 ? 'formato o fuente no compatible con el visor web' :
    'error multimedia no identificado';
  return `Prueba web: ${reason} (código ${code ?? 'sin código'}, red ${networkState}, datos ${readyState}).`;
}
