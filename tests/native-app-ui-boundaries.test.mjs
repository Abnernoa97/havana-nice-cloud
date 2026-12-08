import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const app = read('src/app/App.tsx');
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
  assert.match(app, /<ProfileScreenFrame>\s*\{!showDuplicates && !showTrash && <NativeUploadBanner \/>\}/);
  assert.doesNotMatch(app.slice(app.indexOf('<main className={`shell cloudBrowser'),app.indexOf('<GalleryToolbar')), /<NativeUploadBanner/);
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
  assert.match(banner,/!awaitingConfirmation && \(\s*<div className="nativeUploadTrack"/);
});
