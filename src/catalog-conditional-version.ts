/**
 * Private catalogue conditional requests. The standard HTTP header remains
 * primary; a same-origin application header is a fallback for Android WebViews
 * or intermediaries that omit the conditional header.
 *
 * The version is a random catalog revision, not a credential. Never log it.
 * Authentication still happens separately before the Worker serves bootstrap.
 */
export function catalogVersionRequestHeaders(etag: string | null | undefined): Record<string, string> {
  return etag
    ? { 'If-None-Match': etag, 'X-HN-Catalog-Version': etag }
    : {};
}

export function clientHasCurrentCatalogVersion(headers: Headers, etag: string): boolean {
  return headers.get('if-none-match') === etag ||
    headers.get('x-hn-catalog-version') === etag;
}
