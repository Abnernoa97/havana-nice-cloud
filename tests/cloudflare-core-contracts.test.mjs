import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// These are source-level safeguards migrated from two isolated branch workflows.
// Production build, strict frontend+Worker types and synthetic unit tests run in
// havana-cloud-main-ci.yml; this file preserves the previously unique guards.

const backend = readFileSync('worker/index.ts', 'utf8');
const panel = readFileSync('src/CloudflareUsage.tsx', 'utf8');

test('quota refresh changes catalog revision only when account quota changes', () => {
  const start = backend.indexOf("if (url.pathname === '/api/google/accounts/refresh'");
  const end = backend.indexOf("if (url.pathname === '/api/google/upload/fast'", start);
  assert(start > 0 && end > start, 'expected Google account refresh route');
  const refresh = backend.slice(start, end);
  assert(refresh.includes('if (googleQuotaChanged(account, nextQuota)) {'));
  assert(refresh.includes('await store.upsertGoogleAccount({ ...account, ...nextQuota });'));
  assert(!refresh.includes('await store.updateMedia('), 'refresh must not mutate media');
  // Current contract is the header-aware helper, replacing a historical
  // direct string comparison; separate conditional-header tests cover it.
  assert(backend.includes('clientHasCurrentCatalogVersion(request.headers, etag)'));
  assert(backend.includes("return new Response(null, { status: 304"));
});

test('private Cloudflare usage panel stays authenticated and keeps secrets server side', () => {
  const authentication = backend.indexOf('if (!authenticated) {');
  const route = backend.indexOf("if (url.pathname === '/api/admin/cloudflare-usage'");
  assert(authentication !== -1 && route > authentication, 'auth gate must precede usage API');
  assert(panel.includes("document.visibilityState === 'visible'"));
  assert(panel.includes("credentials: 'same-origin'"));
  assert(panel.includes("fetch('/api/admin/cloudflare-usage'"));
  assert(!panel.includes('https://api.cloudflare.com/client/v4/graphql'),
    'browser must not access Cloudflare GraphQL directly');
  assert(!backend.includes('CF_ANALYTICS_TOKEN:'),
    'secret token must never be embedded as a literal in Worker code');
});
