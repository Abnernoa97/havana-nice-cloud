import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readAppImplementation();
const c=readFileSync('src/features/viewer/ViewerPlaybackActions.tsx','utf8');
test('Viewer playback controls stay presentational with one real DOM owner',()=>{
  assert.match(app,/<ViewerPlaybackActions/);
  assert.match(c,/<ViewerTimeline/);
  assert.match(c,/<ViewerBottomActions/);
  assert.match(app,/if \(video\) video\.currentTime = value;/);
  assert.match(app,/onDelete=\{\(\) => requestDeleteMedia\(\[viewerMedia\.key\]\)\}/);
  assert.doesNotMatch(c,/fetch\(|window\.history|localStorage|addEventListener|navigator|useState/);
});
