import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

/**
 * Test-only, synthetic loader: joins the canonical shared-origin guard
 * to the actual offline engine before importing it as an in-memory module.
 * Data URL modules cannot resolve relative imports; browser/Vite can.
 * No production file, user photo or persistent cache is touched.
 */
export function strippedOfflineEngineForLab(nativePortSource) {
  const engine = readFileSync(new URL('../../src/features/offline/engine.ts', import.meta.url), 'utf8');
  const sharedGuard = readFileSync(new URL('../../src/services/offline-origin-capacity.ts', import.meta.url), 'utf8');
  const importMarker = "import { hasConfirmedPhotoWriter, getOriginWriteCapacity } from '../../services/offline-origin-capacity';";
  if (!engine.includes(importMarker)) throw Error('Canonical offline capacity import changed.');
  const policy = readFileSync(new URL('../../src/features/offline/receipt-policy.ts', import.meta.url), 'utf8');
  const validation = readFileSync(new URL('../../src/features/offline/photo-source-validation.ts', import.meta.url), 'utf8');
  const aliases = {"offlinePhotoUrl":"receiptPhotoUrl","idFor":"receiptIdFor","versionFor":"receiptVersionFor","accountedOfflineReceiptBytes":"receiptAccountedBytes","isPreparedOfflineReceipt":"receiptIsPrepared","offlineCatalogSignature":"receiptCatalogSignature","planOfflineReconciliation":"receiptReconciliationPlan"};
  const policyForLab = policy.replace(/\b(offlinePhotoUrl|idFor|versionFor|accountedOfflineReceiptBytes|isPreparedOfflineReceipt|offlineCatalogSignature|planOfflineReconciliation)\b/g, name => aliases[name]);
  const retentionQueue = readFileSync(new URL('../../src/features/offline/thumbnail-retention-queue.ts', import.meta.url), 'utf8');
  const handoff = readFileSync(new URL('../../src/features/offline/thumbnail-retention-handoff.ts', import.meta.url), 'utf8');
  const nativeIdentity = readFileSync(new URL('../../src/features/offline/native-photo-identity.ts', import.meta.url), 'utf8');
  const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source, {mode:'strip'})).toString('base64');
  const orphan = readFileSync(new URL('../../src/features/offline/orphan-receipts.ts', import.meta.url), 'utf8')
    .replace("'./receipt-policy'", JSON.stringify(moduleUrl(policy)))
    .replace("'./photo-source-validation'", JSON.stringify(moduleUrl(validation)));
  const withoutImport = engine.replace(importMarker, '')
    .replaceAll("import('./native-photo-port')", nativePortSource
      ? 'import(' + JSON.stringify(moduleUrl(nativePortSource)) + ')'
      : "import('./native-photo-port')")
    .replace("import('./orphan-receipts')", 'import(' + JSON.stringify(moduleUrl(orphan)) + ')')
    .replace(/^import .* from '\.\/thumbnail-retention-queue';$/m, '')
    .replace(/^import .* from '\.\/thumbnail-retention-handoff';$/m, '')
    .replace(/^import .* from '\.\/receipt-policy';$/m, '')
    .replace(/^import .* from '\.\/photo-source-validation';$/m, '')
    .replace(/^import .* from '\.\/native-photo-identity';$/m, '')
    .replace(/^export \{ MAX_RESPONSE \} from '\.\/receipt-policy';$/m, '');
  return [sharedGuard, policyForLab, validation, retentionQueue, handoff, nativeIdentity, withoutImport].map(code => stripTypeScriptTypes(code, { mode: 'strip' })).join('\n');
}

