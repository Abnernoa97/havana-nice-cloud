import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const app = readAppImplementation();
const observer = read('src/features/media/useNativeUploadStatus.ts');
const banner = read('src/features/media/NativeUploadBanner.tsx');
const dialog = read('src/features/media/NativeVideoDiagnosticDialog.tsx');
const offline = read('src/features/offline/OfflineConnectionBanner.tsx');

test('a single Android status observer owns the original native bridge and listeners', () => {
  assert.equal((app.match(/useNativeUploadStatus\(/g) || []).length, 1);
  assert.equal((observer.match(/window\.setInterval\(readNativeStatus, 1000\)/g) || []).length, 1);
  assert.match(observer, /status\.current > previous\.current/);
  assert.match(observer, /previous !== null && previous\.completed !== true/);
  assert.match(observer, /window\.clearInterval\(timer\)/);
  assert.match(observer, /removeEventListener\('hn-native-upload-status', handleNativeStatus\)/);
  assert.match(observer, /removeEventListener\('visibilitychange', handleVisibility\)/);
  assert.doesNotMatch(app, /const readNativeStatus =/);
});

test('native status, diagnostic and offline banners stay display-only', () => {
  assert.equal((app.match(/<NativeUploadBanner\b/g) || []).length, 2);
  assert.match(app, /nativeAudioBanner=\{<NativeUploadBanner audio/);
  assert.match(banner, /const combined = useNativeUploadBannerStatus\(\)/);
  assert.match(observer, /useSyncExternalStore\(subscribeBanner, getBannerStatus\)/);
  assert.equal((app.match(/<NativeVideoDiagnosticDialog\b/g) || []).length, 1);
  assert.equal((app.match(/<OfflineConnectionBanner\b/g) || []).length, 1);
  assert.match(banner, /Confirmación pendiente/);
  assert.match(app.slice(app.indexOf('<main className={`shell cloudBrowser'),app.indexOf('<GalleryToolbar')), /<NativeUploadBanner \/>/);
  assert.match(banner, /role="progressbar"/);
  assert.match(banner, /aria-label="Cancelar pendientes"/);
  assert.match(banner, /\(status\.cancelable \?\? 0\) > 0/);
  assert.match(banner, /window\.confirm/);
  assert.match(dialog, /Diagnóstico del reproductor/);
  assert.match(offline, /Biblioteca local/);
  for (const source of [banner, dialog, offline]) {
    assert.doesNotMatch(source, /\bfetch\(|indexedDB|localStorage|sessionStorage|setInterval|addEventListener/);
  }
  assert.equal((app.match(/window\.HavanaNativeDiagnostics\?\.clearReport/g) || []).length, 1);
  assert.match(app, /nativeVideoContentUrl\(/);
});


test('native registration-only wait is not presented as a running byte transfer', () => {
  const start = banner.indexOf('  const registrationPending =');
  const end = banner.indexOf('  return (', start);
  assert.ok(start >= 0 && end > start);
  const classify = new Function('status', banner.slice(start,end) + 'return {registrationPending,onlyRegistrationPending,awaitingConfirmation};');
  const status = {active:true,total:89,current:89,done:81,skipped:7,percent:63,error:'El archivo ya está guardado; falta registrarlo en HAVANA NICE CLOUD. Se reintentará.'};
  assert.deepEqual(classify(status),{registrationPending:true,onlyRegistrationPending:true,awaitingConfirmation:true});
  assert.deepEqual(classify({...status,done:80}),{registrationPending:true,onlyRegistrationPending:false,awaitingConfirmation:true});
  assert.deepEqual(classify({...status,error:'Software caused connection abort'}),{registrationPending:false,onlyRegistrationPending:false,awaitingConfirmation:false});
  assert.equal(classify({...status,active:false}).registrationPending,false);
  assert.equal(classify({...status,done:undefined}).onlyRegistrationPending,false);
  assert.equal(classify(null).registrationPending,false);
  assert.equal(classify({...status,percent:100,error:'Drime: subida pendiente de confirmación.'}).awaitingConfirmation,true);
  assert.match(banner,/<strong>\{status.percent\}%\{awaitingConfirmation \? ' de datos' : ''\}<\/strong>/);
  assert.doesNotMatch(banner,/!awaitingConfirmation && \(\s*<div className="nativeUploadTrack"/);
});


test('technical notices remain visible and include plain Spanish, not guesses about lost data',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const source=read('src/services/cloudNoticeExplanation.ts');
 const {explainCloudNotice:explain}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
 for(const code of [400,401,403,404,408,409,410,413,422,429,500,502,503,504,507])assert.ok(explain('HTTP '+code),String(code));
 assert.match(explain('Drime: confirmación pendiente (HTTP 503).'),/no ha confirmado.*servicio no está disponible/);
 assert.match(explain('Catálogo: HTTP 503 · límite diario de Cloudflare'),/límite diario/);
 assert.match(explain('provider_http_429'),/límite temporal/);
 assert.match(explain('HTTP 404'),/no demuestra que se haya borrado/);
 assert.match(explain('drime_upload_reconciliation_required'),/evitar duplicados/);
 assert.match(explain('Software caused connection abort'),/comunicación se interrumpió/);
 assert.equal(explain('Subiendo 175 de 242 · 94%'),null);
 assert.equal(explain('153 archivos subidos'),null);
 const common=read('src/components/common/CloudStatus.tsx');
 assert.match(common,/\{children\}\{message&&<Suspense/);
 assert.match(read('src/components/common/CloudExplanation.tsx'),/explanation\?<small/);
 assert.match(offline,/!offlineMode && \(!info \|\| info.startsWith\('Sesión confirmada'\)\)/);
 assert.match(offline,/variant="error" detail=\{info\}/);
 assert.match(app,/\{uploadMessage\}\s*<Suspense fallback=\{null\}><CloudExplanation message=\{uploadMessage\}/);
});


test('native failures remain visible after resume and Drime details identify the correct provider',()=>{
 assert.match(observer,/status.hideNotice = !gallerySeen && !!status.completed && !status.active && !status.error && !\(status.skipped\?\?0\)/);
 assert.match(observer,/combined.audio.hideNotice = !audioSeen && !!combined.audio.completed && !combined.audio.active && !combined.audio.error/);
 const details=read('src/features/viewer/ViewerDetailsSheet.tsx');
 assert.match(details,/selectedMedia.storageProvider==='drime'\|\|selectedMedia.accountId==='drime:primary'/);
 assert.match(details,/isDrime\?'Drime Cloud':\x60Google Drive/);
 assert.match(app, /const AiReviewScreen=lazy\(/);
 assert.match(app, /const AiFeatureEntry=lazy\(\(\)=>import\('\.\.\/features\/ai\/AiFeatureEntry'\)\)/);
 assert.doesNotMatch(app, /from ['"]\.\.\/features\/ai\/(AiModulesPanel|SemanticSearch)['"]/);
 const aiEntry=read('src/features/ai/AiFeatureEntry.tsx');
 assert.match(aiEntry, /import AiModulesPanel from '\.\/AiModulesPanel'/);
 assert.match(aiEntry, /import SemanticSearch from '\.\/SemanticSearch'/);
 assert.match(app, /<AiFeatureEntry screen="modules"/);
 assert.match(app, /<AiFeatureEntry screen="semantic"/);
});
