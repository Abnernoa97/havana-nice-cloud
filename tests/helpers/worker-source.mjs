import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const manifest = JSON.parse(readFileSync(new URL('./worker-owners.json', import.meta.url), 'utf8'));
const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
function section(path, name) {
  const source = read(path);
  const start = '// region '+name+'\n', end = '// endregion '+name;
  assert.equal(source.split(start).length, 2, path+': '+name);
  const body = source.split(start)[1];
  assert.ok(body.includes(end), path+': '+name);
  return body.split(end)[0];
}
// Regression tests that execute individual methods or inspect route ordering use
// the real owner bodies, in their original order. No baseline code is copied.
export function readWorkerImplementation() {
  const entry = read('worker/index.ts');
  const files = [...new Set([...manifest.storage, ...manifest.routes].map(([path])=>path))];
  const imports = [...new Set(files.flatMap(path=>read(path).split('\n').filter(line=>line.startsWith('import '))))];
  const audioStart = entry.indexOf("    if (url.pathname === '/api/audio' ||");
  const audioEnd = entry.indexOf("    if (path === '/api/media'", audioStart);
  assert.ok(audioStart>=0 && audioEnd>audioStart);
  return [
    ...imports, read('worker/contracts/env.ts'), read('worker/storage/keys.ts'),
    ...manifest.storage.map(([path,name])=>section(path,name)),
    section('worker/catalog/trash-routes.ts','trash-selection').replace('export function','function'),
    section('worker/media/delivery-routes.ts','media-helpers'),
    read('worker/storage/lookup.ts').replace(/^import .*\n\n/m, '').replace('export function','function'),
    entry.slice(entry.indexOf('const httpSqlAudit'),entry.indexOf('    const path = url.pathname;')),
    ...manifest.routes.map(([path,name,handler])=>handler?section(path,name):entry.slice(audioStart,audioEnd)),
    entry.slice(entry.indexOf("    return new Response('Not found'")),
  ].join('\n');
}
export function assertWorkerOwnership() {
  const entry=read('worker/index.ts'), rpc=read('worker/storage/rpc.ts');
  const gate=entry.indexOf("if (!authenticated) {");
  assert.ok(gate>=0);
  for (const [path,name,handler] of manifest.routes) {
    if(!handler) continue;
    assert.ok(read(path).includes('export async function '+handler+'('));
    assert.equal(entry.split('await '+handler+'(').length,2);
    assert.ok(entry.indexOf('await '+handler+'(')>gate);
    section(path,name);
  }
  for (const [name,owner,args] of manifest.rpc) {
    assert.ok(rpc.includes('return this.'+owner+'.'+name+'('+args.join(', ')+');'),name);
  }
  assert.equal(new Set(manifest.rpc.map(([name])=>name)).size,manifest.rpc.length);
  assert.equal(rpc.match(/new SqlAudit\(/g)?.length,1);
  assert.equal(rpc.match(/new \w+Store\(ctx, env, audit\)/g)?.length,5);
  assert.ok(entry.includes("export { GoogleAccountStore } from './storage/rpc';"));
}
