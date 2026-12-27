// Compare the compiled PWA with the approved React 40 deployment's assets.
// This is an objective bundle/cache budget, NOT a simulated device-speed claim.
// Never fetch media, read private accounts, mutate caches or publish.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = resolve(import.meta.dirname, '..');
const assets = join(root, 'dist/client/assets');
const entry = readdirSync(assets);
function exactlyOne(pattern, label) {
  const matching = entry.filter(name => pattern.test(name));
  assert.equal(matching.length,1,label + ' must have a single compiled entry');
  return matching[0];
}
const main = exactlyOne(/^index-[\w-]+\.js$/, 'React JS bundle');
const css = exactlyOne(/^index-[\w-]+\.css$/, 'One UI CSS bundle');
// The only permitted CSS change in this cleanup is deleting the retired
// profile sheet. Its old compiled hash must disappear, not be preserved.
assert.notEqual(css,'index-C_0pl5JT.css',
  'Compiled CSS still equals a build containing the retired profile sheet');
assert.equal(existsSync(join(root,'src/styles/profile/havana-nice-app-profile.css')),false,
  'Retired external profile stylesheet must not return');
assert.doesNotMatch(readFileSync(join(assets,css),'utf8'),/\.hnAppProfile(?:Card|Entry|Body|Status|Categories|Usage)/,
  'Compiled CSS must not retain abandoned app-panel selectors');
for(const name of ['ai-similarity.worker-B7-tW2b8.js',
  'semantic-search.worker-C24Axn1h.js']) {
  assert.ok(entry.includes(name),'AI worker path/hash drift: ' + name);
}

function measure(name) {
  const bytes=readFileSync(join(assets,name));
  return {name,bytes:bytes.length,gzipBytes:gzipSync(bytes).length};
}
const js=measure(main);
const style=measure(css);
const base = {jsBytes:451600,jsGzip:134700,cssBytes:138310,cssGzip:24950};
const limits = {jsBytes:474180,jsGzip:141435,cssBytes:145226,cssGzip:26200};
assert.ok(js.bytes <= limits.jsBytes,'React JS total exceeds the 40/60 +5% budget');
assert.ok(js.gzipBytes <= limits.jsGzip,'React JS gzip exceeds the 40/60 +5% budget');
assert.ok(style.bytes <= limits.cssBytes,'One UI CSS total exceeds the 40/60 +5% budget');
assert.ok(style.gzipBytes <= limits.cssGzip,'One UI CSS gzip exceeds the 40/60 +5% budget');

const bootstrap=readFileSync(join(root,'src/app/main.tsx'),'utf8');
const photoEngine=readFileSync(join(root,'src/features/offline/engine.ts'),'utf8');
const readHook=readFileSync(join(root,'src/hooks/useLocalPhotoReadAccess.ts'),'utf8');
const sw=readFileSync(join(root,'public/sw.js'),'utf8');
const viewer=readFileSync(join(root,'src/features/viewer/ViewerPhotoSurface.tsx'),'utf8');
const bootstrapStyles = [...bootstrap.matchAll(/^import '(\.\.\/styles\/[^']+\.css)';$/gm)].map(match => match[1]);
assert.equal(bootstrapStyles.length,42,'Original 38 bootstrap sheets plus approved Books tab, provider breakdown and album separators');
assert.equal(new Set(bootstrapStyles).size,42,'No duplicate bootstrap styles');
assert.equal(bootstrapStyles.indexOf('../styles/profile/provider-breakdown.css'),bootstrapStyles.indexOf('../styles/profile/galaxy-profile.css')+1,'Provider breakdown owns its isolated cascade slot');
assert.equal(bootstrapStyles.indexOf('../styles/gallery/album-separators.css'),bootstrapStyles.indexOf('../styles/gallery/list.css')+1,'Album separator owns its isolated cascade slot');
assert.equal(bootstrapStyles.indexOf('../styles/books/tab.css'),
  bootstrapStyles.indexOf('../styles/gallery/one-ui.css')+1,'Books tab belongs immediately after gallery One UI');
assert.equal(bootstrapStyles.indexOf('../styles/media/one-ui-viewer-feedback.css'),
  bootstrapStyles.indexOf('../styles/books/tab.css')+1,'Existing viewer feedback retains its cascade position');
assert.equal((bootstrap.match(/navigator\.serviceWorker\.register\(/g)||[]).length,1,
  'Only one Service Worker registration is permitted');
assert.match(photoEngine,/hn-cloud-private-photos-v1/);
assert.match(photoEngine,/hn-cloud-private-offline-v1/);
assert.match(sw,/fetch\(req\)/);
assert.doesNotMatch(readHook,/\bfetch\(|localStorage|indexedDB|new Worker\(|setInterval\(/,
  'The photo access hook must not create new network/cache work');
assert.match(viewer,/prepareLocal && \(previewSrc\?\.startsWith\('blob:'\) \|\| \(canPrepareDrime && !!previewSrc\)\)/);
const rawJsGrowthPct = Math.round(10000*(js.bytes/base.jsBytes-1))/100;
console.log('REACT 40 BUNDLE BASELINE (Vite rounded): ' + JSON.stringify(base));
console.log('REACT 50 BUILD BUDGET: ' + JSON.stringify({
  js,style,rawJsGrowthPct,cssLegacyPanelRemoved:true,
  aiWorkerHashesUnchanged:true,offlineCacheNamesUnchanged:true,
  deviceLatencyVerified:false,
  note:'Node gzip measurement is a guard; do not directly compare to Vite-rounded gzip estimate',
}));
