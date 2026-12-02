import { WorkerEntrypoint } from 'cloudflare:workers';
import { DrimeTransport } from './transport.mjs';

function diagnostic(reason, httpStatus) {
  // Fixed categories and status only: no body, URL, account identifiers or credentials.
  console.info('DRIME_QUOTA_RESULT', JSON.stringify({ reason, ...(Number.isInteger(httpStatus) ? { httpStatus } : {}) }));
  return { connected: false, error: reason };
}

function quotaBytes(value) {
  if (typeof value === 'string' && /^\d{1,16}$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

// Internal RPC only. No public request can access the provider or its token.
export default class DrimeStorage extends WorkerEntrypoint {
  fetch() { return new Response('Not found', { status: 404 }); }

  // Explicit, private smoke test: never takes caller-supplied bytes or entry IDs.
  async testStorage() {
    const token = this.env.DRIME_API_TOKEN?.trim();
    if (!token) return { ok: false, stage: 'configuration', cleaned: false };
    const transport = new DrimeTransport(token);
    const bytes = Uint8Array.from(atob('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMVbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAkB0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAACAAAAAgAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAAAAABAAAAAAG4bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAQABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABY21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAASNzdGJsAAAAv3N0c2QAAAAAAAAAAQAAAK9hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAACAAIABIAAAASAAAAAAAAAABFUxhdmM2MS4xOS4xMDEgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANWF2Y0MBZAAK/+EAGGdkAAqs2UlsBEAAAAMAQAAAAwCDxIllgAEABmjr48siwP34+AAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAAWUAAAAMgAAAAYc3R0cwAAAAAAAAABAAAAAQAAQAAAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAEAAAABAAAAFHN0c3oAAAAAAAAAGQAAAAEAAAAUc3RjbwAAAAAAAAABAAADRQAAAGF1ZHRhAAAAWW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALGlsc3QAAAAkqXRvbwAAABxkYXRhAAAAAQAAAABMYXZmNjEuNy4xMDMAAAAIZnJlZQAAACFtZGF0AAAAFWWIhAAV//73ye/Apuvb3rW/YAEA+Q=='), c => c.charCodeAt(0));
    const digest = async data => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), b => b.toString(16).padStart(2,'0')).join('');
    const name = 'HAVANA-DRIME-TEST-' + crypto.randomUUID() + '.mp4';
    let stage = 'presign', entry = null, cleaned = false, ok = false, failureCode = null, rangeVerified = false;
    try {
      const hash = await digest(bytes);
      // The presign response failed the private-ACL requirement. Keep that guard.
      // Test the independently documented small-file endpoint with synthetic bytes only.
      stage = 'transfer';
      entry = await transport.uploadSmall({ name, size: bytes.length, mime: 'video/mp4', parentId: null }, bytes);
      stage = 'download';
      const response = await transport.download(entry.remoteHash);
      // Read a bounded amount; a malformed response cannot consume unbounded memory.
      const reader = response.body?.getReader();
      if (!reader) throw Error('empty_download');
      let offset = 0;
      const downloaded = new Uint8Array(bytes.length);
      try {
        for (;;) {
          const {done,value} = await reader.read();
          if (done) break;
          if (offset + value.length > bytes.length) throw Error('oversized_download');
          downloaded.set(value, offset); offset += value.length;
        }
      } finally { await reader.cancel().catch(() => {}); }
      stage = 'integrity';
      if (offset !== bytes.length || await digest(downloaded) !== hash) throw Error('integrity_failed');
      // A complete download alone does not establish video seeking support.
      stage = 'range';
      const start = bytes.length - 64;
      const partial = await transport.download(entry.remoteHash, 'bytes=' + start + '-' + (bytes.length - 1));
      if (partial.status !== 206 || partial.headers.get('Content-Range') !== 'bytes ' + start + '-' + (bytes.length - 1) + '/' + bytes.length) {
        if (partial.body) await partial.body.cancel().catch(() => {});
        throw Error('range_not_supported');
      }
      const partialReader = partial.body?.getReader();
      if (!partialReader) throw Error('empty_download');
      const tail = new Uint8Array(64);
      let tailOffset = 0;
      try {
        for (;;) {
          const {done,value} = await partialReader.read();
          if (done) break;
          if (tailOffset + value.length > tail.length) throw Error('oversized_download');
          tail.set(value, tailOffset); tailOffset += value.length;
        }
      } finally { await partialReader.cancel().catch(() => {}); }
      if (tailOffset !== tail.length || await digest(tail) !== await digest(bytes.slice(start))) throw Error('integrity_failed');
      rangeVerified = true;
      ok = true;
      stage = 'verified';
    } catch (error) {
      // Only fixed internal categories or HTTP status, never a provider message or URL.
      const code = error?.message;
      failureCode = error?.name === 'TypeError' && /illegal invocation|incorrect .this. reference/i.test(code || '') ? 'invalid_fetch_receiver' : typeof code === 'string' && /^(provider_http_[1-5][0-9]{2}|provider_invalid_response|not_configured|invalid_name|invalid_size|invalid_mime|invalid_extension|invalid_parent|invalid_key|non_private_upload|invalid_signed_url|invalid_workspace|invalid_file_hash|invalid_registered_entry|download_redirect_limit|download_redirect_missing|download_redirect_invalid|download_redirect_untrusted|range_not_supported|empty_download|oversized_download|integrity_failed)$/.test(code) ? code : error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network_or_runtime_error';
      // No automatic repeat of presign, upload or registration after ambiguous failure.
    } finally {
      // Only the ID returned by registering this invocation's own synthetic file.
      if (entry && entry.name === name && /^[1-9][0-9]*$/.test(entry.remoteId) && Number.isSafeInteger(Number(entry.remoteId))) {
        try {
          await transport.request('/file-entries/delete', { entryIds: [Number(entry.remoteId)], deleteForever: true });
          cleaned = true;
        } catch {}
      }
    }
    const result = { ok, stage, cleaned };
    // Check large-file session permissions without sending any bytes; abort only our own new session.
    let multipart;
    try {
      multipart = await transport.probeMultipart({ name: name.replace('.mp4', '-multipart.mp4'), size: 5 * 1024 * 1024 + 1, mime: 'video/mp4', parentId: null });
    } catch { multipart = { ready: false, aborted: false, acl: 'unknown' }; }
    console.info('DRIME_VIDEO_TEST', JSON.stringify({ ...result, rangeVerified, ...(failureCode ? { failureCode } : {}), multipart }));
    console.info('DRIME_STORAGE_TEST', JSON.stringify({ ...result, ...(failureCode ? { failureCode } : {}) }));
    return result;
  }

  async getQuota() {
    const token = typeof this.env.DRIME_API_TOKEN === 'string' ? this.env.DRIME_API_TOKEN.trim() : '';
    if (!token) return diagnostic('not_configured');
    let response;
    try {
      response = await fetch('https://app.drime.cloud/api/v1/user/space-usage?workspaceId=0', {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        redirect: 'manual', signal: AbortSignal.timeout(12000),
      });
    } catch (error) {
      return diagnostic(error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network_error');
    }
    if (!response.ok) return diagnostic('provider_http_error', response.status);
    let data;
    try {
      data = await response.json();
    } catch {
      return diagnostic('invalid_json', response.status);
    }
    if (data?.status !== 'success') return diagnostic('unexpected_api_status', response.status);
    const usedBytes = quotaBytes(data.used), availableBytes = quotaBytes(data.available);
    if (usedBytes === null || availableBytes === null) return diagnostic('invalid_quota', response.status);
    console.info('DRIME_QUOTA_RESULT', JSON.stringify({ reason: 'connected', httpStatus: response.status }));
    return { connected: true, usedBytes, availableBytes };
  }
}
