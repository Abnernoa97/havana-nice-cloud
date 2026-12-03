import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('quota API has exactly one owner and quota UI is presentation only', () => {
  const hook = read('src/features/offline/useSecondaryDriveQuota.ts');
  const panel = read('src/features/offline/SecondaryDriveQuotaPanel.tsx');
  const pilot = read('src/features/offline/OfflineVideoProfilePilot.tsx');
  assert.match(hook, /fetch\('\/api\/opfs\/google\/quota'/);
  assert.match(hook, /cache: 'no-store'/);
  assert.match(hook, /useCallback\(async \(\) =>/);
  assert.doesNotMatch(pilot, /fetch\('\/api\/opfs\/google\/quota'/);
  assert.match(pilot, /useSecondaryDriveQuota\(\)/);
  assert.match(pilot, /<SecondaryDriveQuotaPanel/);
  assert.match(pilot, /void refreshQuota\(\)/);
  assert.match(panel, /role="progressbar"/);
  assert.match(panel, /onClick=\{onRefresh\}/);
  assert.doesNotMatch(panel, /fetch\(|navigator\.storage|caches\.|\.removeEntry|googleapis/);
});

test('visual controls and localization are retained without creating a second OPFS motor', () => {
  const panel = read('src/features/offline/SecondaryDriveQuotaPanel.tsx');
  assert.match(panel, /Espacio en Drive secundario/);
  assert.match(panel, /disponibles/);
  assert.match(panel, /Total videos/);
  assert.match(panel, /Comprimidos/);
  assert.match(panel, /Pendientes/);
  assert.match(panel, /Math\.min\(100/);
  assert.match(panel, /quotaLoading \? 'Consultando…'/);
  assert.match(panel, /if \(!linked\) return null;/);
});
