/**
 * Pure response projections for media delivery from Google Drive.
 * No remote fetch, cache, Durable Object, credentials or storage I/O.
 * Preserve the original API response headers and fallback precedence.
 */

/** 01. Distinguish quota exhaustion from transient storage errors. */
export function isMediaCatalogQuotaFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  return /free tier|daily.*limit|exceeded.*limit|quota|row.read.limit|row.write.limit/i.test(message);
}

/** 02. The original retry hint rounds up to UTC midnight, minimum 60s. */
export function mediaCatalogRetryAfterSeconds(now: Date, currentTimeMillis: number): number {
  const utcReset = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(60, Math.ceil((utcReset - currentTimeMillis) / 1000));
}

/** 03. A catalog MIME takes precedence over Google's response header. */
export function preferredMediaContentType(
  mediaMime: string | null | undefined,
  driveMime: string | null,
): string {
  return mediaMime || driveMime || 'application/octet-stream';
}

/** 04. Preserve partial-content compatibility for browsers and Android. */
export function preferredMediaAcceptRanges(driveRange: string | null): string {
  return driveRange || 'bytes';
}

/** 05. A download name must not inject headers or terminate its filename. */
export function mediaAttachmentDisposition(name: string): string {
  const safeName = name.replace(/[\r\n"]/g, '_');
  return 'attachment; filename="' + safeName + '"';
}

/** 06. Copy only the original, explicitly allowlisted Drive headers. */
export function projectedDriveMediaResponseHeaders(source: Headers): [string, string][] {
  const pairs: [string, string][] = [];
  for (const name of ['content-length', 'content-range', 'etag', 'last-modified']) {
    const value = source.get(name);
    if (value) pairs.push([name, value]);
  }
  return pairs;
}

/** 07. The larger preview URL is a best-effort Google convention. */
export function preferredDrivePreviewUrl(url: string): string {
  return url.replace(/=s\d+(?=$|[?&])/, '=s1600');
}

export type DrivePreviewQuality = 'requested-1600' | 'drive-default' | 'drive-fallback';

/** 08. Preserve initial and fallback preview quality reporting. */
export function drivePreviewQuality(
  enlarged: boolean,
  usedFallback: boolean,
): DrivePreviewQuality {
  return usedFallback ? 'drive-fallback' : enlarged ? 'requested-1600' : 'drive-default';
}

/** 09. Reject non-image Google preview responses, case-insensitively. */
export function isImagePreviewContentType(mime: string): boolean {
  return mime.toLowerCase().startsWith('image/');
}

/** 10. Keep private preview bytes uncached by shared edge caches. */
export function privateMediaPreviewHeaders(
  mime: string,
  quality: DrivePreviewQuality,
  contentLength: string | null,
): Headers {
  const headers = new Headers({
    'content-type': mime,
    'cache-control': 'private, max-age=86400, no-transform',
    'x-content-type-options': 'nosniff',
    'x-hn-preview-quality': quality,
    'vary': 'Cookie',
  });
  if (contentLength) headers.set('content-length', contentLength);
  return headers;
}
