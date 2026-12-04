import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readFileSync('src/app/App.tsx','utf8');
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
