export function formatStorage(value: number | null) {
  if (value === null) return '—';
  const gigabytes = value / 1024 / 1024 / 1024;
  const decimals = gigabytes >= 1 ? 2 : 3;
  return `${gigabytes.toFixed(decimals)} GB`;
}

export function formatFileSize(value: number) {
  if (value >= 1024 * 1024 * 1024) return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${value} B`;
}

export function formatReclaimableSpace(value: number) {
  if (value >= 1024 * 1024 * 1024) return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${value} B`;
}

type MediaMutationKeyField = 'trashedKeys' | 'deletedKeys';

// A successful HTTP response must account for every requested key.
// Missing or malformed acknowledgements must NEVER be displayed as success.
export function validateMediaMutationBatch(
  payload: unknown,
  requestedKeys: string[],
  successField: MediaMutationKeyField,
): { succeeded: string[]; failed: Array<{ key: string; error: string }> } {
  const unconfirmed = () => ({
    succeeded: [] as string[],
    failed: requestedKeys.map((key) => ({ key, error: 'unconfirmed_server_response' })),
  });
  if (!payload || typeof payload !== 'object') return unconfirmed();
  const data = payload as Record<string, unknown>;
  const successes = data[successField];
  const errors = data.failed;
  if (!Array.isArray(successes) || !Array.isArray(errors)) return unconfirmed();

  const allowed = new Set(requestedKeys);
  const accountedFor = new Set<string>();
  const succeeded: string[] = [];
  const failed: Array<{ key: string; error: string }> = [];

  for (const key of successes) {
    if (typeof key !== 'string' || !allowed.has(key) || accountedFor.has(key)) return unconfirmed();
    succeeded.push(key);
    accountedFor.add(key);
  }
  for (const entry of errors) {
    if (!entry || typeof entry !== 'object') return unconfirmed();
    const failure = entry as Record<string, unknown>;
    if (
      typeof failure.key !== 'string' ||
      !allowed.has(failure.key) ||
      accountedFor.has(failure.key)
    ) return unconfirmed();
    failed.push({ key: failure.key, error: typeof failure.error === 'string' ? failure.error : 'operation_failed' });
    accountedFor.add(failure.key);
  }
  for (const key of requestedKeys) {
    if (!accountedFor.has(key)) failed.push({ key, error: 'unconfirmed_server_result' });
  }
  return { succeeded, failed };
}

export function formatDuration(value: number | undefined) {
  if (!value || !Number.isFinite(value) || value <= 0) return '';
  const total = Math.round(value);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}


/** Single immutable toggle used by normal gallery, trash and AI review
 * selection. Their distinct UI close actions and protected-duplicate guard
 * remain with the caller. Always return a new array as before.
 */
export function toggleSelectedKey(current: string[], key: string): string[] {
  return current.includes(key)
    ? current.filter((entry) => entry !== key)
    : [...current, key];
}
