/**
 * HAVANA CLOUD 3 — Cloudflare analytics, read-only and isolated.
 * No Durable Object storage, no Google Drive access, no persistent monitoring.
 * Cloudflare's GraphQL dataset groups usage per UTC day and namespace.
 */
export interface CloudflareUsageEnv {
  CF_ANALYTICS_TOKEN?: string;
  CF_ANALYTICS_ACCOUNT_ID?: string;
  CF_ANALYTICS_NAMESPACE_ID?: string;
}
type DailyGroup = {
  dimensions?: { date?: string; namespaceId?: string };
  sum?: { rowsRead?: number; rowsWritten?: number };
};
type AnalyticsResponse = {
  data?: { viewer?: { accounts?: Array<{ durableObjectsPeriodicGroups?: DailyGroup[] }> } };
  errors?: Array<{ message?: string }>;
};
export type DailyUsage = {
  date: string;
  rowsRead: number;
  rowsWritten: number;
  accountRowsRead: number;
  accountRowsWritten: number;
};
export const FREE_LIMITS = { rowsRead: 5_000_000, rowsWritten: 100_000 } as const;
const CACHE_MS = 120_000;
const MAX_GROUPS = 1000;
let ephemeralCache: { key: string; until: number; payload: unknown } | null = null;

export async function readCloudflareUsage(
  env: CloudflareUsageEnv,
  now = new Date(),
  forceRefresh = false,
): Promise<{ status: 'ready' | 'not_configured' | 'no_data' | 'error'; updatedAt: string; days: DailyUsage[]; limits: typeof FREE_LIMITS; resetAt: string; reason?: string }> {
  const updatedAt = now.toISOString();
  const today = updatedAt.slice(0, 10);
  const previous = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1))
    .toISOString().slice(0, 10);
  const resetAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
  const base = { updatedAt, days: [] as DailyUsage[], limits: FREE_LIMITS, resetAt };
  const accountId = env.CF_ANALYTICS_ACCOUNT_ID?.trim().toLowerCase() ?? '';
  const namespaceId = env.CF_ANALYTICS_NAMESPACE_ID?.trim().toLowerCase() ?? '';
  const token = env.CF_ANALYTICS_TOKEN?.trim() ?? '';
  if (!token || !/^[a-f0-9]{32}$/.test(accountId) || !/^[a-f0-9]{32}$/.test(namespaceId)) {
    return { ...base, status: 'not_configured', reason: 'analytics_credentials_missing' };
  }

  const cacheKey = accountId + ':' + namespaceId + ':' + today;
  if (!forceRefresh && ephemeralCache?.key === cacheKey && ephemeralCache.until > Date.now()) {
    return ephemeralCache.payload as Awaited<ReturnType<typeof readCloudflareUsage>>;
  }
  // All Durable Objects share the account's free quota. Read account-wide
  // data and filter the HAVANA CLOUD namespace locally instead of reporting
  // a misleading low namespace-only percentage.
  const query = `{
    viewer {
      accounts(filter: {accountTag: "${accountId}"}) {
        durableObjectsPeriodicGroups(
          filter: {date_geq: "${previous}", date_leq: "${today}"}
          limit: ${MAX_GROUPS}
        ) {
          dimensions { date namespaceId }
          sum { rowsRead rowsWritten }
        }
      }
    }
  }`;
  let result: AnalyticsResponse;
  try {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'authorization': 'Bearer ' + token,
        'content-type': 'application/json',
        'accept': 'application/json',
      },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) return { ...base, status: 'error', reason: 'analytics_http_' + response.status };
    result = await response.json() as AnalyticsResponse;
  } catch {
    return { ...base, status: 'error', reason: 'analytics_unreachable' };
  }
  if (result.errors?.length) return { ...base, status: 'error', reason: 'analytics_graphql_error' };
  const accounts = result.data?.viewer?.accounts;
  if (!accounts || accounts.length !== 1) return { ...base, status: 'error', reason: 'analytics_account_unavailable' };
  const groups = accounts[0].durableObjectsPeriodicGroups;
  if (!Array.isArray(groups)) return { ...base, status: 'error', reason: 'analytics_dataset_unavailable' };
  // Truncation would under-report account usage. Never show a partial figure.
  if (groups.length >= MAX_GROUPS) return { ...base, status: 'error', reason: 'analytics_result_truncated' };
  if (!groups.length) return { ...base, status: 'no_data', reason: 'analytics_no_samples' };

  const days: DailyUsage[] = [previous, today].map(date => ({
    date, rowsRead: 0, rowsWritten: 0, accountRowsRead: 0, accountRowsWritten: 0,
  }));
  let valid = 0;
  let matchedNamespace = false;
  for (const group of groups) {
    const day = days.find(d => d.date === group.dimensions?.date);
    const groupNamespace = group.dimensions?.namespaceId?.toLowerCase();
    const read = group.sum?.rowsRead;
    const written = group.sum?.rowsWritten;
    if (!day || !groupNamespace || !Number.isFinite(read) || !Number.isFinite(written) ||
      !Number.isSafeInteger(read) || !Number.isSafeInteger(written) || read! < 0 || written! < 0) {
      return { ...base, status: 'error', reason: 'analytics_invalid_metrics' };
    }
    valid++;
    day.accountRowsRead += read!;
    day.accountRowsWritten += written!;
    if (groupNamespace === namespaceId) {
      matchedNamespace = true;
      day.rowsRead += read!;
      day.rowsWritten += written!;
    }
  }
  if (!valid) return { ...base, status: 'no_data', reason: 'analytics_no_samples' };
  // An incorrect namespace ID must not appear as HAVANA CLOUD using zero rows.
  if (!matchedNamespace) return { ...base, status: 'no_data', reason: 'analytics_namespace_no_samples_or_wrong_id' };
  const payload = { ...base, status: 'ready' as const, days };
  ephemeralCache = { key: cacheKey, payload, until: Date.now() + CACHE_MS };
  return payload;
}
