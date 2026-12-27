import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const { buildAiReviewProjection } = await import('../src/ai-review-projection-test-build.mjs');
const item = (key, size) => ({
  key, name: key + '.jpg', size, mimeType: 'image/jpeg', uploadedAt: '2026-11-01',
  accountId: 'main', accountEmail: 'hidden@example.invalid',
  remoteId: key, eventName: '', folderKey: null,
});

test('AI review preserves one protected duplicate, selection and byte totals', () => {
  const detail = { id:'pair', kind:'duplicate', keys:['small','large'], title:'Duplicados' };
  const mediaItems = [item('small',100), item('large',200)];
  const state = buildAiReviewProjection({
    detail, mediaItems, fingerprints:{}, cachedHints:new Map(),
    protectedKey:'small', selectedKeys:['large'],
  });
  assert.deepEqual(state.detailItems.map(x=>x.key), ['small','large']);
  assert.deepEqual(state.selectableItems.map(x=>x.key), ['large']);
  assert.equal(state.protectedKey, 'small');
  assert.equal(state.selectedBytes, 200);
  assert.equal(state.maxBytes, 200);
  assert.equal(state.allSelected, true);
  assert.equal(state.similarGroupFullySelected, false);
  assert.equal(state.reviewSuggestion, null);
  assert.deepEqual([...state.selectedSet], ['large']);
});

test('Similar AI review preserves the no-delete-entire-group safety rule', () => {
  const detail = { id:'pair', kind:'similar', keys:['small','large'], title:'Parecidos' };
  const mediaItems = [item('small',100), item('large',200)];
  const args = {
    detail, mediaItems, fingerprints:{}, cachedHints:new Map(),
    protectedKey:null, selectedKeys:['small','large'],
  };
  assert.equal(buildAiReviewProjection(args).similarGroupFullySelected, true);
  assert.equal(buildAiReviewProjection({...args,selectedKeys:['large']}).similarGroupFullySelected, false);
});

test('cached AI similarity hints including explicit null are authoritative', () => {
  const detail = {id:'pair',kind:'similar',keys:['small','large'],title:'Parecidos'};
  const mediaItems = [item('small',100),item('large',200)];
  const fp = Object.fromEntries(mediaItems.map((v,i)=>[v.key,{
    key:v.key,size:v.size,mimeType:v.mimeType,analysisVersion:2,
    sharpness:120+i*80,contrast:35,brightness:100,hash:'abcdef',analyzedAt:'now',
  }]));
  const args={detail,mediaItems,fingerprints:fp,protectedKey:null,selectedKeys:[]};
  assert.equal(buildAiReviewProjection({...args,cachedHints:new Map([['pair',null]])}).reviewSuggestion,null);
  const hint={key:'large',name:'large.jpg',reason:'Prueba'};
  assert.deepEqual(buildAiReviewProjection({...args,cachedHints:new Map([['pair',hint]])}).reviewSuggestion,hint);
});

test('duplicate-key catalog ordering remains stable and review selector does not mutate media', () => {
  const older=item('same',15), newer=item('same',25);
  const mediaItems=[older,newer]; const before=JSON.stringify(mediaItems);
  const out=buildAiReviewProjection({detail:{kind:'quality',id:'x',title:'x',keys:['same']},
    mediaItems,fingerprints:{},cachedHints:new Map(),protectedKey:null,selectedKeys:[]});
  assert.strictEqual(out.detailItems[0],older);
  assert.equal(JSON.stringify(mediaItems),before);
});

test('App delegates gate presentation and AI projection, preserving authenticated ownership', () => {
  const app=readAppImplementation();
  const gate=read('src/features/profile/PrivateAccessGate.tsx');
  const projection=read('src/features/ai/review-projection.ts');
  assert.match(app,/useAiState<AiReviewDetailState>\(\)/);
  assert.match(app,/buildAiReviewProjection\(\{/);
  assert.match(app,/protectedKey: protectedAiDuplicateKey\(\)/);
  assert.match(app,/<PrivateAccessGate/);
  assert.match(app,/onLogin=\{login\}/);
  assert.match(gate,/state === 'loading'/);
  assert.match(gate,/state === 'not-configured'/);
  assert.match(gate,/<form onSubmit=\{onLogin\}>/);
  assert.match(gate,/type="password"/);
  assert.match(gate,/autoComplete="current-password"/);
  assert.doesNotMatch(gate, /fetch\(|caches\.|indexedDB|localStorage|googleapis/);
  assert.doesNotMatch(projection,/fetch\(|caches\.|indexedDB|localStorage|googleapis|\.delete\(/);
});
