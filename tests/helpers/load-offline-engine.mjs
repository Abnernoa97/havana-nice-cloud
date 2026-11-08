import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

/**
 * Test-only, synthetic loader: joins the canonical shared-origin guard
 * to the actual offline engine before importing it as an in-memory module.
 * Data URL modules cannot resolve relative imports; browser/Vite can.
 * No production file, user photo or persistent cache is touched.
 */
export function strippedOfflineEngineForLab() {
  const engine = readFileSync(new URL('../../src/features/offline/engine.ts', import.meta.url), 'utf8');
  const sharedGuard = readFileSync(new URL('../../src/services/offline-origin-capacity.ts', import.meta.url), 'utf8');
  const importMarker = "import { getOriginWriteCapacity } from '../../services/offline-origin-capacity';";
  if (!engine.includes(importMarker)) throw Error('Canonical offline capacity import changed.');
  const withoutImport = engine.replace(importMarker, '');
  return stripTypeScriptTypes(sharedGuard, { mode: 'strip' }) +
    '\n' + stripTypeScriptTypes(withoutImport, { mode: 'strip' });
}
