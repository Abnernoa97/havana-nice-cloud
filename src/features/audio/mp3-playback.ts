/**
 * AUDIO playback is a separate, same-origin stream. The browser never receives
 * a Google Drive access token, remote ID, refresh token or direct Drive URL.
 */
export function audioPlaybackUrl(audioKey: string): string {
  return '/api/audio/' + encodeURIComponent(audioKey) + '/content';
}

export function describeAudioPlaybackFailure(code: number | null | undefined): string {
  switch (code) {
    case 2: return 'No se pudo cargar el audio. Revisa tu conexión a internet.';
    case 3: return 'El navegador no pudo decodificar este audio.';
    case 4: return 'No se puede reproducir este archivo en el dispositivo.';
    default: return 'No se pudo reproducir el audio. Intenta nuevamente.';
  }
}
