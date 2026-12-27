import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readAppImplementation();
const overview=readFileSync('src/app/ProfileOverview.tsx','utf8');
test('one profile screen renders Offline, Drive, Admin and logout from named props',()=>{
  assert.equal((app.match(/<ProfileOverview\b/g)||[]).length,1);
  for(const comp of ['ProfileHeader','ProfileStorageCard','OfflineProfileSection','CloudflareUsage','ProfileAdminPanel','DriveSyncRow','DriveAccountsSection','ProfileLogoutCard']){
    assert.equal((overview.match(new RegExp('<'+comp+'\\b','g'))||[]).length,1,comp);
  }
  assert.match(app,/onToggleEnabled: \(enabled\) => \{ void setOfflineEnabled\(enabled\); \}/);
  assert.match(app,/onLogout=\{\(\) => void logout\(\)\}/);
  assert.doesNotMatch(overview,/fetch\(|window\.|localStorage|sessionStorage|addEventListener\(|IndexedDB/);
});


test('opening profile or SQL monitor alone does not request the full trash catalog',()=>{
 const effect=app.slice(app.indexOf('// Opening the profile/SQL monitor'),app.indexOf('}, [showStorageInfo, showTrash, loadTrashItems]);')+ '}, [showStorageInfo, showTrash, loadTrashItems]);'.length);
 assert.match(effect,/if \(!showStorageInfo \|\| !showTrash\) return;\s*void loadTrashItems\(\);/);
 assert.doesNotMatch(app,/if \(!showStorageInfo\) return;\s*void loadTrashItems\(\);/);
 assert.match(app,/onTrash: \(\) => \{ setShowDuplicates\(false\); setShowTrash\(true\); \}/);
 const admin=readFileSync('src/features/profile/ProfileAdminPanel.tsx','utf8');
 assert.match(admin,/<b>Papelera<\/b>\s*<small>Consultar archivos<\/small>/);
 assert.doesNotMatch(admin,/trashItems|fetch\(/);
});

test('provider quota breakdown is collapsed, uses existing confirmed totals and never queries SQL',()=>{
 const card=readFileSync('src/features/profile/ProfileStorageCard.tsx','utf8');
 const breakdown=readFileSync('src/features/profile/ProfileProviderBreakdown.tsx','utf8');
 assert.match(overview,/providerSummary=\{<ProfileProviderBreakdown google=\{storage\} drime=\{connectedDrime\}/);
 assert.match(card,/\{providerSummary\}/);
 assert.doesNotMatch(overview,/Google Drive:.*formatStorage/);
 assert.match(breakdown,/<details className="hnProviderBreakdown">/);
 assert.match(breakdown,/total=\{google.connectedBytes\} used=\{google.usedBytes\} free=\{google.availableBytes\}/);
 assert.match(breakdown,/total=\{drime.totalBytes\} used=\{drime.usedBytes\} free=\{drime.availableBytes\}/);
 assert.doesNotMatch(breakdown,/GoogleAccount|accounts\.map|account\.email|hnProviderAccount/);
 assert.match(overview,/<DriveAccountsSection \{\.\.\.drive\}/);
 const accounts=readFileSync('src/features/drive/DriveAccountsSection.tsx','utf8');
 assert.match(accounts,/googleAccounts\.map/);
 assert.match(breakdown,/Capacidad sin confirmar/);
 assert.doesNotMatch(breakdown,/fetch\(|useEffect|localStorage|sessionStorage|addEventListener\(|IndexedDB/);
});

 test('provider styles have an explicit isolated owner without modifying the original profile stylesheet',()=>{
 const css=readFileSync('src/styles/profile/provider-breakdown.css','utf8');
 const original=readFileSync('src/styles/profile/galaxy-profile.css','utf8');
 const main=readFileSync('src/app/main.tsx','utf8');
 assert.match(css,/\.hnProviderBreakdown\[open\]/);
 assert.doesNotMatch(original,/\.hnProviderBreakdown/);
 assert.ok(main.includes("import '../styles/profile/galaxy-profile.css';\nimport '../styles/profile/provider-breakdown.css';"));
 });

test('duplicate review UI is loaded on demand without changing mutation ownership',()=>{
 assert.match(app,/const DuplicatesScreen = lazy\(\(\) => import\('\.\.\/features\/duplicates\/DuplicatesScreen'\)\)/);
 assert.doesNotMatch(app,/import DuplicatesScreen from/);
 const section=app.slice(app.indexOf('{showDuplicates ? ('),app.indexOf(') : !showTrash ? ('));
 assert.match(section,/<Suspense fallback=/);
 assert.match(section,/closeHistoryLayer\('hnDuplicates', \(\) => setShowDuplicates\(false\)\)/);
 assert.equal((section.match(/<DuplicatesScreen\b/g)||[]).length,1);
 assert.match(section,/onMoveCopiesToTrash=\{trashExactDuplicateCopies\}/);
});
