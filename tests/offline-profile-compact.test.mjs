import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const ui=read('src/features/offline/OfflineProfileSection.tsx');
const styles=read('src/styles/offline/profile.css');
const engine=read('src/features/offline/engine.ts');
const coordinator=read('src/features/offline/runPhotoSync.ts');
const app=readAppImplementation();

test('Smart Offline Sync no longer renders the long instructional footer',()=>{
  assert.doesNotMatch(ui,/hnOfflineDisclaimer|Solo se guardan copias optimizadas|El acceso offline en este dispositivo debe protegerse/);
  assert.doesNotMatch(styles,/hnOfflineDisclaimer/);
  assert.match(ui,/<div className="hnOfflineCard">/);
  assert.match(ui,/Smart Offline Sync/);
  assert.match(ui,/role="progressbar"/);
  assert.match(ui,/actualStoredBytes/);
  assert.match(ui,/offlinePrefs.maxBytes/);
  assert.match(ui,/offlinePrefs.autoWifi/);
  assert.match(ui,/SINCRONIZAR AHORA/);
  assert.match(ui,/LIBERAR COPIAS/);
  assert.match(ui,/DESACTIVAR Y BORRAR COPIAS/);
  assert.match(ui,/role="status"/);
  assert.match(ui,/hnOfflineNote/);
});

test('Only dead footer CSS is deleted, real Offline controls and storage owners stay untouched',()=>{
  assert.match(styles,/\.hnOfflineHeading small, \.hnOfflineMeta,/);
  assert.match(styles,/\.hnOfflineIntro \{/);
  assert.match(styles,/\.hnOfflineNote \{/);
  assert.match(styles,/\.hnOfflineActions button/);
  assert.match(engine,/export const DATABASE = 'hn-cloud-private-offline-v1'/);
  assert.match(coordinator,/runOfflinePhotoSync/);
  assert.match(app,/onClearCopies: \(\) => \{/);
  assert.doesNotMatch(ui,/\bfetch\(|localStorage|indexedDB|caches\./);
});


test('compact maintenance stays behind one disclosure and native sync remains single owner',()=>{
 const start=ui.indexOf('<details className="hnOfflineTools">');
 const end=ui.indexOf('</details>',start);
 assert.ok(start>=0&&end>start);
 for(const text of ['LIBERAR COPIAS','DESACTIVAR Y BORRAR COPIAS','OfflineRetentionAuditPanel','Límite adicional de fotos nativas'])assert.ok(ui.slice(start,end).includes(text));
 assert.doesNotMatch(ui,/Prepara miniaturas y fotos optimizadas|Copias disponibles · preparación completa pendiente/);
 assert.equal((ui.match(/onClick=\{onSync\}/g)||[]).length,1);
 assert.match(app,/const ProfileOverview = lazy\(\(\) => import\('\.\/ProfileOverview'\)\)/);
});
