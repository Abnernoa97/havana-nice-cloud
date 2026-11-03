import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLOUD_OPS_STORAGE,
  readCloudActivity,
  recordCloudActivity,
  recordCloudActivityBatch,
} from '../src/cloud-activity-test-build.mjs';

test('local cloud counters aggregate safely without network, IDs or credentials', () => {
  const entries = new Map();
  globalThis.window = {
    localStorage: {
      getItem: key => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
    },
  };
  assert.equal(readCloudActivity().counts.semanticOnlineThumbnail, 0);
  recordCloudActivity('semanticOnlineThumbnail');
  recordCloudActivity('semanticOnlineThumbnail', 2);
  recordCloudActivity('duplicateRequests');
  recordCloudActivity('driveSyncPageRequests');
  recordCloudActivity('driveSyncPageRequests', 0);
  recordCloudActivityBatch({ galleryThumbnailResources: 4, bootstrapNotModified: 1 });
  recordCloudActivityBatch({ galleryThumbnailResources: -2, galleryPreviewResources: 1.5 });
  const result = readCloudActivity();
  assert.equal(result.counts.semanticOnlineThumbnail, 3);
  assert.equal(result.counts.duplicateRequests, 1);
  assert.equal(result.counts.driveSyncPageRequests, 1);
  assert.equal(result.counts.galleryThumbnailResources, 4);
  assert.equal(result.counts.bootstrapNotModified, 1);
  assert.equal(result.counts.galleryPreviewResources, 0);
  assert.equal(entries.size, 1);
  assert(entries.has(CLOUD_OPS_STORAGE));
  const stored = entries.get(CLOUD_OPS_STORAGE);
  assert(!/access_token|secret|PRIVATE_TOKEN|fileName/i.test(stored));
});
