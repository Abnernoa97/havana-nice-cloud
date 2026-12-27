import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readAppImplementation();
const view=readFileSync('src/features/ai/AiReviewScreen.tsx','utf8');
const projection=readFileSync('src/features/ai/review-projection.ts','utf8');
test('AI review view is separated while App keeps all destructive protections',()=>{
 assert.equal((app.match(/<AiReviewScreen\b/g)||[]).length,1);
 for(const name of ['aiReviewScreen','aiReviewFiles','aiReviewBottomBar','aiReviewKeepNotice']) assert.ok(view.includes(name),name);
 assert.match(app,/protectedAiDuplicateKey\(\)/);
 assert.match(app,/buildAiReviewProjection\(\{/);
 assert.match(projection,/similarGroupFullySelected = detail\.kind === 'similar'/);
 assert.match(app,/onDelete=\{\(\) => requestDeleteMedia\(aiReviewSelectedKeys\)\}/);
 assert.match(view,/disabled=\{!selectedKeys\.length \|\| similarGroupFullySelected\}/);
 assert.doesNotMatch(view,/fetch\(|localStorage|window\.history|indexedDB|buildDriveLocation\(|requestDeleteMedia\(|runAiVisualScan\(/);
});
