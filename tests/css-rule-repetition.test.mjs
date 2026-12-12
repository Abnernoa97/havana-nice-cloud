import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditCssSources,
  classifyWithinFileSelectorRepetitions,
  classifyExactCssRuleRepetitions,
  auditMarkdown,
} from '../scripts/css-audit.mjs';

const rule = (file, selector, declarations, scope = '') => ({
  file, selector, scope,
  declarations: Object.entries(declarations).map(([property, value]) => ({ property, value })),
});

test('CSS: same selector with complementary declarations is not called duplicate', () => {
  const findings = classifyWithinFileSelectorRepetitions([
    rule('a.css', '.gallery', { display: 'grid' }),
    rule('a.css', '.gallery', { gap: '8px' }),
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].status, 'complementary');
  assert.deepEqual(findings[0].repeatedProperties, []);
});

test('CSS: repeated properties classify equal values and different values', () => {
  const findings = classifyWithinFileSelectorRepetitions([
    rule('a.css', '.same', { color: 'red' }),
    rule('a.css', '.same', { color: 'red' }),
    rule('a.css', '.different', { color: 'red' }),
    rule('a.css', '.different', { color: 'blue' }),
  ]);
  const bySelector = Object.fromEntries(findings.map(f => [f.selector, f]));
  assert.equal(bySelector['.same'].status, 'same-values');
  assert.deepEqual(bySelector['.same'].repeatedProperties, ['color']);
  assert.equal(bySelector['.different'].status, 'different-values');
  assert.deepEqual(bySelector['.different'].differingValues, ['color']);
});

test('CSS: separate @media scopes and files cannot become same-file duplicates', () => {
  const findings = classifyWithinFileSelectorRepetitions([
    rule('a.css', '.x', { color: 'red' }),
    rule('a.css', '.x', { color: 'blue' }, '@media (max-width: 520px)'),
    rule('b.css', '.x', { color: 'green' }),
  ]);
  assert.deepEqual(findings, []);
});

test('CSS: exact rule matching is a candidate, not deletion authorization', () => {
  const matches = classifyExactCssRuleRepetitions([
    rule('a.css', '.x', { color: 'red' }),
    rule('b.css', '.x', { color: 'red' }),
    rule('c.css', '.x', { color: 'red' }, '@media (max-width: 520px)'),
    rule('d.css', '.x', { color: 'blue' }),
  ]);
  assert.equal(matches.length, 1);
  assert.deepEqual(matches[0].files, ['a.css', 'b.css']);
  assert.equal(matches[0].appearances, 2);
});

test('CSS: entire current style inventory is classified, never deleted by analysis', () => {
  const report = auditCssSources();
  // AUDIO has one independently owned stylesheet; Books added three (screen, tab, v2-reader).
  // Keep the strict inventory and all subsequent ownership/duplicate checks.
  assert.equal(report.cssFileCount, 46);
  assert.ok(report.modules.some(row => row.file === 'src/styles/profile/provider-breakdown.css'), 'Provider quota breakdown retains its independent stylesheet owner');
  for (const name of ['screen.css', 'tab.css', 'v2-reader.css']) {
    assert.ok(report.modules.some(row => row.file === 'src/styles/books/' + name), 'Books stylesheet: ' + name);
  }
  assert.deepEqual(report.exactDuplicateCssGroups, []);
  assert.deepEqual(report.unownedCssFiles, []);
  assert.deepEqual(report.obsoletePatchCssFiles, []);
  assert.deepEqual(report.missingReferencedCssFiles, []);
  assert.deepEqual(report.unreferencedCssFiles, []);
  assert.ok(report.withinFileSelectorRepetitions.every(item =>
    ['complementary', 'same-values', 'different-values'].includes(item.status)));
  assert.ok(report.exactRuleRepetitions.every(item => item.appearances >= 2));
  assert.ok(report.repeatedSelectors.every(item => Array.isArray(item.sameValueProperties)));
  const preview = report.repeatedSelectors.find(item =>
    item.selector === '.contentTile .mediaPreview' && !item.scope);
  assert.ok(preview, 'Tile-specific background remains a cross-file design override');
  assert.ok(preview.differingValues.includes('background'),
    'The historical dark preview background and newer Galaxy surface stay independent');
  assert.ok(!preview.sameValueProperties.includes('overflow') &&
    !preview.differingValues.includes('overflow'),
    'There is now one canonical overflow owner, in unified-library.css');
  const dock = report.repeatedSelectors.find(item => item.selector === '.bottomDock' && !item.scope);
  assert.ok(dock, 'Dock remains styled by both its structural and editorial owner');
  assert.equal(dock.status, 'investigar', 'Editorial background intentionally overrides the structural background');
  assert.ok(dock.differingValues.includes('background'),
    'Retain the editorial theme background rather than labeling its override obsolete');
  assert.ok(!dock.sameValueProperties.includes('z-index') && !dock.differingValues.includes('z-index'),
    'Only the redundant z-index declaration was removed, leaving the editorial theme intact');
});

test('CSS: Drive error has one effective color owner, obsolete gray fallback removed', () => {
  const report = auditCssSources();
  const drive = report.withinFileSelectorRepetitions.find(x =>
    x.file === 'src/styles/drive/setup.css' && x.selector === '.hnDriveSetupError' && !x.scope);
  assert.ok(drive, 'The two complementary Drive error rules must remain visible to audit');
  assert.equal(drive.status, 'complementary');
  assert.deepEqual(drive.repeatedProperties, []);
});

test('CSS: AI module grid uses one effective important column owner', () => {
  const report = auditCssSources();
  const row = report.withinFileSelectorRepetitions.find(x =>
    x.file === 'src/styles/ai/quality-and-controls.css' && x.selector === '.aiModuleActions' && !x.scope);
  assert.ok(row, 'AI module actions has its structural and important layout rules');
  assert.equal(row.status, 'complementary');
  assert.deepEqual(row.repeatedProperties, []);
});

test('CSS: superseded footer, search icon and AI review code declarations have one owner', () => {
  const findings=auditCssSources().withinFileSelectorRepetitions;
  const targets=[
    ['src/styles/public/pages.css','.publicFooter','justify-content'],
    ['src/styles/gallery/core.css','.gallerySearchBar svg','width'],
    ['src/styles/gallery/core.css','.gallerySearchBar svg','height'],
    ['src/styles/ai/review-large-media.css','.aiReviewFileCard .aiReviewData code','font-size']
  ];
  for(const [file,selector,property] of targets){
    const group=findings.find(x=>x.file===file&&x.selector===selector&&!x.scope);
    if(group) assert.ok(!group.repeatedProperties.includes(property),file+': old '+property+' no longer competes');
  }
});

test('CSS: complete triage report covers shared, within-file and exact-rule conflicts', () => {
  const report = auditCssSources();
  const markdown = auditMarkdown(report);
  assert.match(markdown, /Propiedades compartidas dentro de la misma hoja/);
  assert.match(markdown, /Reglas literalmente iguales entre hojas/);
  assert.ok(markdown.includes('Total con propiedades solapadas: **' +
    report.withinFileSelectorRepetitions.filter(row => row.repeatedProperties.length).length + '**.'));
  assert.ok(markdown.includes('Total: **' + report.exactRuleRepetitions.length + '**.'));
  const isolated = report.exactRuleRepetitions.find(x => x.selector === '*');
  assert.ok(isolated?.files.includes('public/cloud-info.css') &&
    isolated.files.includes('src/styles/base/global.css'),
    'The duplicated reset is intentional across public HTML vs private PWA entry points');
});


test('P1: retired book and offline class names have no runtime consumer; external PageFlip wrapper is preserved', async () => {
  const {execFileSync}=await import('node:child_process');
  const {readFileSync}=await import('node:fs');
  const retired=['hnBooksPageControls','hnOfflineIntro','hnOfflineVideoPicker','hnOfflineVideoPlayer'];
  const files=execFileSync('git',['ls-files','--','src','worker','integrations','public','android/app/src/main','index.html'],{encoding:'utf8'})
    .trim().split(/\r?\n/).filter(path=>/\.(?:tsx?|jsx?|mjs|css|html|kt|java|xml)$/i.test(path));
  for(const path of files){
    const source=readFileSync(path,'utf8');
    for(const name of retired) assert.ok(!source.includes(name),path+': retired selector '+name);
  }
  assert.match(readFileSync('src/features/books/BooksPageFlip.tsx','utf8'),/new PageFlip\(/);
  assert.match(readFileSync('src/styles/books/v2-reader.css','utf8'),/\.hn-book-flip-host \.stf__wrapper/);
  assert.ok(auditCssSources().potentialOrphans.every(row=>!retired.includes(row.name)));
});


test('P1-C removes superseded same-scope declarations, not the live owners',()=>{
 const a=auditCssSources();
 const retired=[
  ['ai/review-detail.css','.aiReviewData code',['color','font-size']],
  ['ai/semantic-search.css','.hnSemanticResult button',['min-height','padding','font-size']],
  ['base/global.css','article small',['letter-spacing']],
  ['gallery/core.css','.gallerySearchBar button',['color']],
  ['gallery/unified-library.css','.minimalCloud .fabMenu',['right','bottom']],
  ['gallery/unified-library.css','.minimalCloud .floatingStatus',['bottom']],
  ['offline/profile.css','.hnOfflineRunning',['color']],
  ['public/pages.css','.privateLink',['color']],
  ['public/pages.css','.publicFooter a',['color']]
 ];
 for(const [file,selector,properties] of retired){
  const row=a.withinFileSelectorRepetitions.find(r=>r.file==='src/styles/'+file&&r.selector===selector&&!r.scope);
  for(const p of properties)assert.ok(!row?.repeatedProperties.includes(p),file+' '+selector+' '+p);
 }
 assert.equal(a.withinFileSelectorRepetitions.filter(r=>r.repeatedProperties.length>0).length,8);
 assert.ok(a.exactRuleRepetitions.some(r=>r.selector==='*'&&r.files.includes('public/cloud-info.css')));
});
