import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readFileSync('src/app/App.tsx','utf8');
const overview=readFileSync('src/features/profile/ProfileOverview.tsx','utf8');
test('one profile screen renders Offline, Drive, Admin and logout from named props',()=>{
  assert.equal((app.match(/<ProfileOverview\b/g)||[]).length,1);
  for(const comp of ['ProfileHeader','ProfileStorageCard','OfflineProfileSection','CloudflareUsage','ProfileAdminPanel','DriveSyncRow','DriveAccountsSection','ProfileLogoutCard']){
    assert.equal((overview.match(new RegExp('<'+comp+'\\b','g'))||[]).length,1,comp);
  }
  assert.match(app,/onToggleEnabled: \(enabled\) => \{ void setOfflineEnabled\(enabled\); \}/);
  assert.match(app,/onLogout=\{\(\) => void logout\(\)\}/);
  assert.doesNotMatch(overview,/fetch\(|window\.|localStorage|sessionStorage|addEventListener\(|IndexedDB/);
});
