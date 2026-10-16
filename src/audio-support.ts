/**
 * Preserve user-provided MIME when valid. Some Android/browser providers report
 * generic octet-stream for audio; infer only known audio file extensions.
 * This never converts, compresses, or alters the original bytes.
 */
const audioExtensions: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/opus',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
};
export function resolvedUploadMimeType(name: string, rawType: string | null | undefined): string {
  const declared = (rawType || '').trim().toLowerCase();
  if (declared && declared !== 'application/octet-stream') return declared;
  const extension = name.split('.').pop()?.toLowerCase() || '';
  return audioExtensions[extension] || declared || 'application/octet-stream';
}
export function isSupportedAudioMime(mimeType: string): boolean {
  return mimeType.toLowerCase().startsWith('audio/');
}
