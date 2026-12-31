import { cp, mkdir, readFile, writeFile, stat, rm } from 'node:fs/promises';
import { resolve, join, basename } from 'node:path';

// Only a completed frontend build can be packaged. Do not embed worker code,
// secrets, node_modules or an unverified network-fetched shell.
const source = resolve(process.argv[2] || 'dist/client');
const target = resolve(process.argv[3] || 'android/app/src/main/assets/hn-cloud-shell');
if (!target.endsWith('/hn-cloud-shell') || target === source || target.startsWith(source + '/')) throw Error('invalid shell output');
const html = await readFile(join(source, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"'?#]+)["']/g)].map(match=>match[1]);
if (!refs.some(path=>path.endsWith('.js')) || !html.includes('id="root"')) throw Error('missing compiled Cloud entry');
for (const path of refs) {
  if (!/^\/assets\/[A-Za-z0-9_.@/-]+$/.test(path) || path.split('/').includes('..')) throw Error('invalid asset path');
  if (!(await stat(join(source, path.slice(1)))).isFile()) throw Error('missing asset: '+path);
}
if (!/<html\b/.test(html)) throw Error('missing html element');
await mkdir(target, { recursive: true });
await rm(target, { recursive: true, force: true });
// Cloudflare's deployment-only dotfile is not an Android asset.
await cp(source, target, { recursive: true, errorOnExist: true, force: false,
  filter: path => basename(path) !== '.assetsignore' });
await writeFile(join(target, 'index.html'), html.replace(/<html\b/, '<html data-hn-android-shell="1"'));
console.log('Original Cloud UI packaged, entry asset count:', refs.length);
