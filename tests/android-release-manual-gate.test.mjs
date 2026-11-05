import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../.github/workflows/android-apk.yml', import.meta.url), 'utf8');

test('Android APK publish is explicitly gated to manual workflow dispatch', () => {
  assert.match(source, /^on:\n  push:\n/m, 'retain push-triggered Android build');
  assert.match(source, /^  workflow_dispatch:\n/m, 'retain manually initiated release');
  assert.match(
    source,
    /^      - name: Publish latest APK\n(?:        #[^\n]*\n)*        if: github\.event_name == 'workflow_dispatch'\n/m,
    'only workflow_dispatch may execute the release upload step',
  );
  assert.match(source, /gh release upload android-latest/, 'keep existing test APK release destination');
  assert.match(source, /android\/\*\*/, 'keep code-change build trigger');
});
