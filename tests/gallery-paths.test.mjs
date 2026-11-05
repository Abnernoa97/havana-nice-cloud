import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFolderPath, buildDriveLocation, formatFolderDisplayPath } from '../src/gallery-paths-test-build.mjs';

const folders = [
  { key: 'root', name: 'Eventos', parentKey: null },
  { key: 'wedding', name: 'Boda', parentKey: 'root' },
  { key: 'photos', name: 'Fotos', parentKey: 'wedding' },
  { key: 'driveRoot', name: 'Drive 2026', parentKey: null, source: 'google-drive', sourceAccountId: 'x', sourceRemoteId: 'remote-parent' },
  { key: 'driveChild', name: 'Entrega', parentKey: 'driveRoot', source: 'google-drive', sourceAccountId: 'x', sourceRemoteId: 'remote-child' },
];
const accounts = [{ id: 'x', email: 'owner@example.test', rootRemoteId: 'remote-root' }];
const item = { accountId: 'x', accountEmail: 'fallback@example.test', remoteId: 'file-id', driveParentId: 'remote-child', source: 'google-drive' };

test('folder path displays the same nested breadcrumb and missing-folder fallback', () => {
  assert.equal(buildFolderPath('photos', folders), 'Álbumes / Eventos / Boda / Fotos');
  assert.equal(buildFolderPath('root', folders), 'Álbumes / Eventos');
  assert.equal(buildFolderPath(null, folders), 'Álbumes / Raíz');
  assert.equal(buildFolderPath('missing', folders), 'Álbumes / Raíz');
  assert.equal(buildFolderPath('photos', folders), buildFolderPath('photos', folders));
});

test('folder paths remain finite when a malformed catalog contains a cycle', () => {
  const cycle = [{ key: 'a', name: 'A', parentKey: 'b' }, { key: 'b', name: 'B', parentKey: 'a' }];
  assert.equal(buildFolderPath('a', cycle), 'Álbumes / B / A');
  assert.equal(buildFolderPath('b', cycle), 'Álbumes / A / B');
});

test('Drive display is derived from the matching account and indexed remote parent', () => {
  assert.deepEqual(buildDriveLocation(item, folders, accounts), {
    accountEmail: 'owner@example.test', folderPath: 'Drive 2026 / Entrega', remoteId: 'file-id',
  });
  assert.deepEqual(buildDriveLocation({ ...item, driveParentId: 'remote-root' }, folders, accounts), {
    accountEmail: 'owner@example.test', folderPath: 'Google Drive / Raíz', remoteId: 'file-id',
  });
  assert.deepEqual(buildDriveLocation({ ...item, driveParentId: 'unknown-parent' }, folders, accounts), {
    accountEmail: 'owner@example.test', folderPath: 'Ubicación de Drive pendiente de indexar', remoteId: 'file-id',
  });
});

test('local app-managed and unlinked Drive locations retain original fallback labels', () => {
  assert.deepEqual(buildDriveLocation({ ...item, source: 'app', driveParentId: null }, folders, accounts), {
    accountEmail: 'owner@example.test', folderPath: 'Google Drive / ubicación física administrada por HAVANA NICE CLOUD', remoteId: 'file-id',
  });
  assert.deepEqual(buildDriveLocation({ ...item, accountId: 'missing', driveParentId: 'unknown-parent' }, folders, accounts), {
    accountEmail: 'fallback@example.test', folderPath: 'Ubicación de Drive pendiente de indexar', remoteId: 'file-id',
  });
});

test('path labels never access network, storage or change folder arrays', () => {
  const source = readFileSync(new URL('../src/features/gallery/paths.ts', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /from '\.\.\/features\/gallery\/paths';/);
  assert.doesNotMatch(app, /function buildFolderPath|function buildDriveLocation/);
  assert.match(source, /export function buildFolderPath/);
  assert.match(source, /export function buildDriveLocation/);
  assert.doesNotMatch(source, /fetch\(|localStorage|sessionStorage|HavanaNative|setInterval|\/api\//);
  const original = folders.map(x => ({ ...x }));
  buildFolderPath('photos', folders);
  buildDriveLocation(item, folders, accounts);
  assert.deepEqual(folders, original);
});


test('album and Drive path formatting share one cycle-safe ancestor walk; App only adapts the callback', () => {
  const source=readFileSync(new URL('../src/features/gallery/paths.ts',import.meta.url),'utf8');
  const app=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  assert.equal((source.match(/while \(cursor && !visited\.has\(cursor\.key\)\)/g)||[]).length,1);
  assert.doesNotMatch(app,/function folderDisplayPath\(/);
  assert.equal(formatFolderDisplayPath(folders[2],folders),'Eventos / Boda / Fotos');
  assert.equal(formatFolderDisplayPath({key:'orphan',name:'Orphan',parentKey:'missing'},folders),'Orphan');
  assert.equal(buildFolderPath('photos',folders),'Álbumes / Eventos / Boda / Fotos');
  assert.equal(buildDriveLocation(item,folders,accounts).folderPath,'Drive 2026 / Entrega');
});
