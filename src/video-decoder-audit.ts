/**
 * HAVANA CLOUD · One-file decoder A/B check.
 * The existing Android Media3 route remains unchanged for every other video.
 * This intentionally uses the EXISTING HTML5 viewer and ORIGINAL Drive URL.
 * No conversion, cache deletion, upload, APK, or media bytes changes.
 */
export const VIDEO_DECODER_PROBE_NAME = '20260726_125627.mp4';

export function isTargetVideoDecoderProbe(
  item: { name: string; mimeType: string } | null | undefined,
): boolean {
  return item?.mimeType.startsWith('video/') === true &&
    item.name.trim().toLowerCase() === VIDEO_DECODER_PROBE_NAME;
}

export function describeBrowserVideoError(
  mediaErrorCode: number | null | undefined,
): string {
  switch (mediaErrorCode) {
    case 1:
      return 'Prueba cancelada antes de completar la reproducción.';
    case 2:
      return 'El visor web reportó un problema de conexión. Código 2.';
    case 3:
      return 'El visor web recibió el video, pero falló su decodificación. Código 3.';
    case 4:
      return 'El visor web no admite esta fuente o formato. Código 4.';
    default:
      return 'El visor web no pudo reproducir el video. Error sin código multimedia.';
  }
}
