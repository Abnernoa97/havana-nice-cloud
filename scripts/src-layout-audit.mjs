// HAVANA CLOUD — read-only physical source layout and exact-duplicate audit.
// This deliberately does not claim that two differently written modules share no logic.
// Never touches private photos, session data, cache storage or Cloudflare resources.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
// Test jobs generate temporary esbuild .mjs under src/. Audit only real tracked
// source files, not ephemeral build outputs or preview artifacts.
const tracked = new Set(execFileSync('git', ['ls-files', '--', 'src', 'integrations/drime'], {
  cwd: root, encoding: 'utf8',
}).split(/\r?\n/).filter(Boolean));
const permitted = new Set(['app','components','features','hooks','services','styles']);
const permittedRoots = new Set(['ARCHITECTURE.md', 'vite-env.d.ts']);
const suspicious = /^(?:old|legacy|backup|backups|copies|copy|tmp|temp|misc|v2|fix)$/i;
const failures = [];
const directories = [];
const files = [];

function walk(path) {
  const entries = readdirSync(path);
  if (entries.length === 0) failures.push('Empty directory: ' + relative(root,path));
  for (const entry of entries) {
    const absolute = join(path,entry);
    const stat = statSync(absolute);
    const rel = relative(root,absolute).split(sep).join('/');
    if (suspicious.test(entry)) failures.push('Obsolete/ambiguous source name: ' + rel);
    if (stat.isDirectory()) {
      directories.push(rel);
      walk(absolute);
    } else if (stat.isFile()) {
      if (!tracked.has(rel)) continue;
      files.push({path:rel, bytes:stat.size});
      if (stat.size === 0) failures.push('Blank source file: ' + rel);
      const remainder = rel.slice('src/'.length);
      if (!remainder.includes('/')) {
        if (!permittedRoots.has(remainder)) failures.push('Unowned file in src root: ' + rel);
      } else if (!permitted.has(remainder.split('/')[0])) {
        failures.push('Noncanonical source top-level folder: ' + rel);
      }
      if (/(?:^|\/)\.(?:gitkeep|keep)$/.test(rel)) failures.push('Placeholder: ' + rel);
    }
  }
}
walk(src);
// Private Drime provider modules participate in the same physical audit,
// while keeping their existing independent folder and deployment entry.
const providerFiles = [...tracked].filter(path=>path.startsWith('integrations/drime/')).sort();
for(const path of providerFiles){
 const absolute=join(root,path);
 if(!existsSync(absolute))continue;
 const bytes=statSync(absolute).size;
 if(!bytes)failures.push('Blank source file: '+path);
 if(path.split('/').some(part=>suspicious.test(part)))failures.push('Obsolete/ambiguous source name: '+path);
 files.push({path,bytes});
}
for (const path of tracked) if (!existsSync(join(root,path)))
  failures.push('Tracked source file is missing: ' + path);

for (const mandatory of ['src/app/main.tsx','src/app/App.tsx',
 'src/services/catalog-conditional-version.ts','src/services/folder-types.ts',
 'src/services/drive-types.ts','src/services/duplicate-types.ts',
 'src/services/media-types.ts']) {
  if (!existsSync(join(root,mandatory))) failures.push('Missing canonical module: ' + mandatory);
}
for (const obsolete of ['src/main.tsx','src/offline.ts','src/catalog-conditional-version.ts',
 'src/features/gallery/types.ts','src/features/drive/types.ts',
 'src/features/duplicates/types.ts','src/features/media/types.ts']) {
  if (existsSync(join(root,obsolete))) failures.push('Obsolete duplicate owner remains: ' + obsolete);
}

// Exact identical source bytes, not inferred functional equivalence.
// Keep this check restricted to application source, not generated build outputs.
const contentHashes = new Map();
let applicationFiles = 0;
for (const file of files) {
  if (!/\.(?:ts|tsx|css|mjs)$/.test(file.path)) continue;
  applicationFiles++;
  const digest = createHash('sha256').update(readFileSync(join(root,file.path))).digest('hex');
  const existing = contentHashes.get(digest);
  if (existing) failures.push('Byte-identical source files: ' + existing + ' / ' + file.path);
  else contentHashes.set(digest,file.path);
}
const report = {
  files:files.length, modules:applicationFiles, folders:directories.length,
  blank:files.filter(file=>file.bytes===0).length,
  exactDuplicates:failures.filter(error=>error.startsWith('Byte-identical')).length,
  rootFiles:files.filter(file=>file.path.startsWith('src/')&&file.path.slice(4).indexOf('/')===-1).map(file=>file.path),
  drimeProviderFiles:providerFiles.length,
  failures,
};
assert.deepEqual(failures,[], 'HAVANA CLOUD src layout must stay canonical and copy-free');
console.log('HAVANA CLOUD SOURCE LAYOUT AUDIT: ' + JSON.stringify(report));
