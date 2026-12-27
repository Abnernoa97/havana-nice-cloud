import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const main=readAppImplementation();
const c=readFileSync('src/features/ai/AiOverviewCard.tsx','utf8');
test('AI overview renders calculated progress without new analysis workers or autoplay',()=>{
  assert.equal((main.match(/<AiOverviewCard\b/g)||[]).length,1);
  assert.equal((c.match(/className="aiOverviewCard"/g)||[]).length,1);
  assert.match(main,/onAnalyze=\{\(\) => void runAiFullAnalysis\(\)\}/);
  assert.match(main,/disabled=\{aiScanning \|\| duplicateBusy \|\| uploading/);
  assert.match(c,/ANALIZAR TODO DE INICIO A FIN/);
  assert.doesNotMatch(c,/fetch\(|Worker\(|localStorage|useEffect|autoSync/);
});
