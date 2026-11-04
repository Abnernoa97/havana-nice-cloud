import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = name => readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('HAVANA NICE APP is a single entry in the existing authenticated Profile',()=>{
 const app=read('src/app/App.tsx'),panel=read('src/features/profile/HavanaNiceAppProfile.tsx');
 assert.equal((app.match(/<HavanaNiceAppProfile\s*\/>/g)||[]).length,1);
 assert.ok(app.indexOf('<HavanaNiceAppProfile />')>app.indexOf('{showStorageInfo && ('));
 assert.ok(app.indexOf('<HavanaNiceAppProfile />')<app.indexOf('<CloudflareUsage />'));
 assert.match(panel,/HAVANA NICE APP/);
 assert.match(panel,/<details className="hnAppProfileCard"/);
 assert.match(panel,/Fotografías/);
 assert.match(panel,/Videos/);
 assert.match(panel,/Aún sin medición/);
 assert.match(panel,/\/api\/havana-nice-app\/status/);
 assert.match(panel,/credentials:'same-origin'/);
 assert.doesNotMatch(panel,/localStorage|googleapis|setInterval|useEffect/);
});
test('Reserved panel cannot mutate HAVANA CLOUD private account, storage or uploads',()=>{
 const panel=read('src/features/profile/HavanaNiceAppProfile.tsx');
 assert.doesNotMatch(panel,/\bPOST\b|\bDELETE\b|drive\.google|upload\(/i);
 assert.match(panel,/method:'GET'/);
 assert.match(panel,/Este apartado no crea carpetas ni modifica archivos de Google Drive/);
 assert.match(panel,/siguen\s+desactivados/);
});
