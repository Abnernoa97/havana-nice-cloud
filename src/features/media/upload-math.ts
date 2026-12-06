/** Same chunk floor/ceiling and per-connection adaptation as the original upload. */
export const MIB = 1024 * 1024;
export const MIN_CHUNK = MIB;
export const MAX_CHUNK = 8 * MIB;
export function clampUploadChunkSize(suggested: number) {
  return Math.min(MAX_CHUNK, Math.max(MIN_CHUNK, suggested || 4 * MIB));
}
/** Larger blocks only for one large video, to bound browser/Worker memory
 * and avoid changing the existing album concurrency or small-file behavior. */
export function webGoogleChunkCeiling(files: ReadonlyArray<{type:string;size:number}>) {
  return files.length === 1 && files[0].type.startsWith('video/') && files[0].size >= 64 * MIB
    ? 16 * MIB : MAX_CHUNK;
}
export function nextUploadChunkSize(size: number, attemptsUsed: number, elapsedMs: number, ceiling = MAX_CHUNK) {
  if (attemptsUsed === 1 && elapsedMs < 1800 && size < ceiling) {
    return Math.min(ceiling, size * 2);
  }
  if ((attemptsUsed > 1 || elapsedMs > 7000) && size > MIN_CHUNK) {
    return Math.max(MIN_CHUNK, Math.floor(size / 2));
  }
  return size;
}
export function selectUploadConcurrency(files: ReadonlyArray<{type:string}>) {
  const allImages = files.every((file) => file.type.startsWith('image/'));
  return Math.min(files.length, allImages ? 3 : 2);
}
export function calculateUploadNumbers(files: ReadonlyArray<{size:number}>, progress: ReadonlyMap<number,number>, totalUploadBytes: number) {
  const sentBytes = files.reduce((sum, _file, fileIndex) => sum + (progress.get(fileIndex) ?? 0), 0);
  const totalPercent = totalUploadBytes > 0 ? Math.round((sentBytes / totalUploadBytes) * 100) : 0;
  return {sentBytes,totalPercent};
}
