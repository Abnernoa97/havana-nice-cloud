import { readAppImplementation } from '../tests/helpers/app-source.mjs';
// Read-only dependency audit for the actual HAVANA CLOUD React source tree.
// No browser, Cloudflare credentials, private media or network calls.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const sourceExtensions = new Set(['.ts', '.tsx']);
const resolvedExtensions = ['.ts', '.tsx', '.js', '.mjs', '.css', '.json'];
const normalize = path => relative(root, path).replaceAll('\\', '/');

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : sourceExtensions.has(extname(path)) ? [path] : [];
  });
}

function findImports(content) {
  const refs = new Set();
  for (const re of [
    /\bfrom\s*['"](\.[^'"]+)['"]/g,
    /^\s*import\s*['"](\.[^'"]+)['"]/gm,
    /\bimport\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g,
    /\bnew\s+URL\s*\(\s*['"](\.[^'"]+\.(?:ts|tsx))['"]\s*,\s*import\.meta\.url\s*\)/g,
  ]) for (const match of content.matchAll(re)) refs.add(match[1]);
  return [...refs];
}

function resolveRelative(importer, specifier) {
  const target = resolve(dirname(importer), specifier);
  const candidates = extname(target)
    ? [target]
    : [...resolvedExtensions.map(ext => target + ext),
       ...resolvedExtensions.map(ext => join(target, 'index' + ext))];
  return candidates.find(existsSync) || null;
}

export function auditReactGraph() {
  const files = walk(src).sort();
  const nodes = new Set(files.map(normalize));
  const edges = new Map();
  const failures = [];
  const crossFeature = [];
  let references = 0;
  let externalCss = 0;

  for (const file of files) {
    const owner = normalize(file);
    const imports = findImports(readFileSync(file, 'utf8'));
    const destinations = new Set();
    for (const specifier of imports) {
      const target = resolveRelative(file, specifier);
      references++;
      if (!target) {
        failures.push(owner + ': unresolved import ' + specifier);
        continue;
      }
      const id = normalize(target);
      if (id.endsWith('.css')) externalCss++;
      if (nodes.has(id)) destinations.add(id);
      // Cross-layer import direction is also protected; a shared service must
      // never begin owning feature-local state or bootstrap code.
      const fromLayer = owner.match(/^src\/(app|components|features|hooks|services)\//)?.[1];
      const toLayer = id.match(/^src\/(app|components|features|hooks|services)\//)?.[1];
      if (fromLayer === 'services' && toLayer === 'features')
        failures.push('Shared service imports internal feature: ' + owner + ' → ' + id);
      if (fromLayer === 'features' && toLayer === 'app')
        failures.push('Feature imports root App/bootstrap: ' + owner + ' → ' + id);
      if (fromLayer === 'components' && toLayer === 'app')
        failures.push('Component imports root App/bootstrap: ' + owner + ' → ' + id);
      if (fromLayer === 'hooks' && toLayer === 'app')
        failures.push('Shared hook imports root App/bootstrap: ' + owner + ' → ' + id);
      const fromFeature = owner.match(/^src\/features\/([^/]+)\//)?.[1];
      const toFeature = id.match(/^src\/features\/([^/]+)\//)?.[1];
      if (fromFeature && toFeature && fromFeature !== toFeature) {
        crossFeature.push(owner + ' → ' + id);
      }
    }
    edges.set(owner, destinations);
  }

  const visited = new Set();
  const active = new Map();
  const cycles = [];
  function visit(path, stack) {
    if (active.has(path)) {
      cycles.push(stack.slice(active.get(path)).concat(path).join(' → '));
      return;
    }
    if (visited.has(path)) return;
    active.set(path, stack.length);
    const nextStack = stack.concat(path);
    for (const target of edges.get(path) || []) visit(target, nextStack);
    active.delete(path);
    visited.add(path);
  }
  for (const node of nodes) visit(node, []);

  // Static, read-only reachability inventory. A candidate is NOT proof of dead
  // code: browser workers, native bridges or test-only modules need human review.
  // Include the Worker backend as an external consumer of shared src services.
  const externalRuntimeRoots = [];
  for (const workerEntry of walk(join(root, 'worker'))) {
    for (const specifier of findImports(readFileSync(workerEntry, 'utf8'))) {
      const target = resolveRelative(workerEntry, specifier);
      if (target && nodes.has(normalize(target))) externalRuntimeRoots.push(normalize(target));
    }
  }
  const reachableRuntime = new Set();
  const pendingRuntime = ['src/app/main.tsx', ...externalRuntimeRoots];
  while (pendingRuntime.length > 0) {
    const current = pendingRuntime.pop();
    if (!nodes.has(current) || reachableRuntime.has(current)) continue;
    reachableRuntime.add(current);
    for (const dependency of edges.get(current) || []) pendingRuntime.push(dependency);
  }
  // TypeScript's ambient Vite declarations are consumed at type-check time,
  // not through JavaScript imports; they are not runtime orphan candidates.
  const possibleUnreferenced = [...nodes]
    .filter(path => !path.endsWith('.d.ts') && !reachableRuntime.has(path))
    .sort();

  // Extend the SAME import audit to the private provider and Worker. The
  // three roots are independent deployment entry points, not extra owners.
  // Use tracked files only: CI-generated esbuild artifacts are not sources.
  const tracked = execFileSync('git', ['ls-files', '--', 'src', 'worker', 'integrations'], {
    cwd: root, encoding: 'utf8',
  }).split(/\r?\n/).filter(path => /\.(?:ts|tsx|mjs|js)$/.test(path));
  const trackedModules = new Set(tracked);
  const drimeModules = tracked.filter(path =>
    /^integrations\/drime\//.test(path) ||
    /^src\/features\/drime\//.test(path) ||
    /^src\/services\/drime-/.test(path) ||
    path === 'src/hooks/useDrimeRemoteImage.ts' ||
    path === 'src/features/viewer/DrimeDisplayLayer.tsx').sort();
  const drimeSet = new Set(drimeModules);
  const providerEdges = new Map();
  for (const path of tracked) {
    const file = join(root,path);
    const dependencies = new Set();
    for (const specifier of findImports(readFileSync(file,'utf8'))) {
      const target = resolveRelative(file,specifier);
      if (!target) {
        if (drimeSet.has(path)) failures.push(path + ': unresolved Drime import ' + specifier);
        continue;
      }
      const targetId = normalize(target);
      if (trackedModules.has(targetId)) dependencies.add(targetId);
      if (path.startsWith('integrations/drime/') &&
          /^src\/(?:features|app|components|hooks)\//.test(targetId))
        failures.push('Drime backend imports PWA implementation: ' + path + ' → ' + targetId);
    }
    providerEdges.set(path, dependencies);
  }
  const roots = ['src/app/main.tsx', 'worker/index.ts', 'integrations/drime/worker.mjs'];
  const reachable = new Set();
  const pending = [...roots];
  while (pending.length) {
    const path = pending.pop();
    if (reachable.has(path) || !trackedModules.has(path)) continue;
    reachable.add(path);
    pending.push(...(providerEdges.get(path) || []));
  }
  const drimeOrphans = drimeModules.filter(path => !reachable.has(path));
  for (const path of drimeOrphans) failures.push('Unreferenced Drime module: ' + path);
  const drimeCycles = [];
  const drimeVisited = new Set();
  function visitDrime(path, stack=[]) {
    const pos=stack.indexOf(path);
    if(pos>=0){drimeCycles.push(stack.slice(pos).concat(path).join(' → '));return;}
    if(drimeVisited.has(path))return;
    for(const target of providerEdges.get(path)||[])
      if(drimeSet.has(target))visitDrime(target,stack.concat(path));
    drimeVisited.add(path);
  }
  for(const path of drimeModules)visitDrime(path);
  for(const cycle of drimeCycles)failures.push('Drime dependency cycle: '+cycle);
  const drimeGraph = {
    roots, modules: drimeModules.length,
    reachable: drimeModules.length - drimeOrphans.length,
    orphans: drimeOrphans, cycles: drimeCycles,
    edges: Object.fromEntries(drimeModules.map(path =>
      [path, [...(providerEdges.get(path)||[])].sort()])),
  };

  const bootstrap = readFileSync(join(src, 'app/main.tsx'), 'utf8');
  const app = readAppImplementation();
  const visualAnalysis = readFileSync(join(src, 'features/ai/visual-analysis.ts'), 'utf8');
  const visualFingerprint = readFileSync(join(src, 'features/ai/visual-fingerprint.ts'), 'utf8');
  const driveHook = readFileSync(join(src, 'features/drive/useDriveInteractionActivity.ts'), 'utf8');
  const entry = readFileSync(join(root, 'index.html'), 'utf8');

  const count = (body, re) => [...body.matchAll(re)].length;
  const constraints = {
    uniqueBootstrap: !existsSync(join(src, 'main.tsx')) &&
      count(bootstrap, /\bcreateRoot\(/g) === 1 && count(app, /\bcreateRoot\(/g) === 0 &&
      count(bootstrap, /navigator\.serviceWorker\.register\(/g) === 1,
    entry: entry.includes('src="/src/app/main.tsx"') &&
      !entry.includes('src="/src/main.tsx"'),
    cssOrder: count(bootstrap, /^import '\.\.\/styles\/[^']+\.css';$/gm) === 42 &&
      bootstrap.includes("import '../styles/profile/galaxy-profile.css';\nimport '../styles/profile/provider-breakdown.css';") &&
      bootstrap.includes("import '../styles/gallery/list.css';\nimport '../styles/gallery/album-separators.css';\nimport '../styles/gallery/folder-selection.css';"),
    historyCleanup: count(app, /addEventListener\(['"]popstate['"]/g) === 1 &&
      count(app, /removeEventListener\(['"]popstate['"]/g) === 1,
    aiWorkers: count(visualAnalysis, /new URL\('\.\/ai-similarity\.worker\.ts', import\.meta\.url\)/g) === 1 &&
      count(visualFingerprint, /new URL\('\.\/ai-similarity\.worker\.ts', import\.meta\.url\)/g) === 1 &&
      visualAnalysis.includes("import('./visual-fingerprint')") &&
      count(app, /new Worker\(/g) === 0,
    driveClock: count(app, /useDriveInteractionActivity\(lastUserInteractionRef\)/g) === 1 &&
      count(driveHook, /addEventListener\('pointerdown', noteInteraction/g) === 1 &&
      count(driveHook, /removeEventListener\('pointerdown', noteInteraction/g) === 1,
  };
  if (existsSync(join(src, 'catalog-conditional-version.ts')) ||
      !existsSync(join(src, 'services/catalog-conditional-version.ts'))) {
    failures.push('Conditional catalog read contract must have one canonical shared service owner');
  }
  if (existsSync(join(src, 'features/gallery/types.ts')) ||
      !existsSync(join(src, 'services/folder-types.ts'))) {
    failures.push('Shared gallery folder DTO must have a single canonical services owner');
  }
  if (crossFeature.some(edge => edge.endsWith('/gallery/types.ts'))) {
    failures.push('Cross-feature consumer imports Gallery feature-internal DTO');
  }
  if (existsSync(join(src, 'features/drive/types.ts')) ||
      !existsSync(join(src, 'services/drive-types.ts'))) {
    failures.push('Cross-feature Google Drive account DTO must be owned by shared services');
  }
  if (crossFeature.some(edge => edge.endsWith('/drive/types.ts'))) {
    failures.push('Cross-feature consumer imports Drive feature-internal DTO');
  }
  if (existsSync(join(src, 'features/duplicates/types.ts')) ||
      !existsSync(join(src, 'services/duplicate-types.ts'))) {
    failures.push('Cross-feature duplicate DTO must have its canonical shared service owner');
  }
  if (crossFeature.some(edge => edge.endsWith('/duplicates/types.ts'))) {
    failures.push('Cross-feature consumer imports a duplicate feature-internal DTO');
  }
  if (existsSync(join(src, 'features/media/types.ts')) ||
      !existsSync(join(src, 'services/media-types.ts'))) {
    failures.push('Shared media DTO types must be owned by the canonical service');
  }
  if (crossFeature.some(edge => edge.endsWith('/media/types.ts'))) {
    failures.push('Cross-feature consumers still import a feature-internal media DTO');
  }
  if (existsSync(join(src, 'local-first-cache.ts')) ||
      existsSync(join(src, 'local-first-thumbnails.ts')) ||
      !existsSync(join(src, 'features/offline/cache.ts')) ||
      !existsSync(join(src, 'features/offline/thumbnails.ts'))) {
    failures.push('Offline cache reader and thumbnail manager must have unique feature owners');
  }
  if (existsSync(join(src, 'auto-drive-sync-schedule.ts')) ||
      !existsSync(join(src, 'features/drive/schedule.ts'))) {
    failures.push('Drive automatic sync policy must live in its canonical Drive feature');
  }
  if (existsSync(join(src, 'features/media/utilities.ts')) ||
      !existsSync(join(src, 'services/media-utilities.ts'))) {
    failures.push('Shared media utility service must have one canonical owner');
  }
  if (crossFeature.some(edge => edge.endsWith('/media/utilities.ts'))) {
    failures.push('Cross-feature components still import old internal media utility');
  }
  // The gallery exposes these three reusable presentation components as its
  // explicit public surface. No other cross-feature internal import is allowed.
  // Sheets are UI-only; the thumbnail keeps its one authorized local-photo reader.
  const sharedPresentation = new Set([
    'src/features/audio/AudioLibraryScreen.tsx → src/features/gallery/MoveMediaSheet.tsx',
    'src/features/audio/AudioLibraryScreen.tsx → src/features/gallery/DeleteMediaSheet.tsx',
    'src/features/books/BooksScreen.tsx → src/features/gallery/GalleryThumbnail.tsx',
  ]);
  for (const edge of crossFeature) {
    if (!sharedPresentation.has(edge)) failures.push('Cross-feature internal dependency: ' + edge);
  }
  for (const edge of sharedPresentation) {
    if (!crossFeature.includes(edge)) failures.push('Stale shared presentation contract: ' + edge);
  }
  for (const sheet of ['MoveMediaSheet.tsx', 'DeleteMediaSheet.tsx']) {
    const body = readFileSync(join(src, 'features/gallery', sheet), 'utf8');
    if (/\b(?:fetch|XMLHttpRequest|indexedDB|localStorage|sessionStorage|useEffect)\b|window\.history/.test(body))
      failures.push('Shared presentation sheet acquired storage or lifecycle state: ' + sheet);
  }
  const ownedLifecycleHooks = [
    'features/viewer/usePauseHiddenViewerVideo.ts',
    'features/gallery/useDragTouchGuard.ts',
    'features/profile/useInstallHelp.ts',
  ];
  for (const owner of ownedLifecycleHooks) if (!existsSync(join(src, owner)))
    failures.push('Feature lifecycle owner missing: ' + owner);
  const sharedPhotoHook = join(src, 'hooks/useLocalPhotoReadAccess.ts');
  if (!existsSync(sharedPhotoHook)) failures.push('Missing real shared photo reader hook');
  else {
    const hookSource = readFileSync(sharedPhotoHook, 'utf8');
    if (count(hookSource, /\buseMemo\(/g) !== 1 ||
        count(hookSource, /\breadLocalPhotoObjectUrl\(/g) !== 1 ||
        count(hookSource, /\bsameLocalPhotoVersion\(/g) !== 1) {
      failures.push('Shared photo hook must own one authorization and one read implementation');
    }
  }
  for (const [name, valid] of Object.entries(constraints))
    if (!valid) failures.push('Lifecycle contract failed: ' + name);

  return {
    files: files.length,
    imports: references,
    cssReferences: externalCss,
    runtimeReachableModules: reachableRuntime.size,
    possibleUnreferenced,
    drimeGraph,
    cycles,
    crossFeature: [...new Set(crossFeature)].sort(),
    constraints,
    failures,
  };
}

const report = auditReactGraph();
assert.deepEqual(report.failures, [], 'All local React imports must resolve and lifecycle owners stay unique');
assert.deepEqual(report.cycles, [], 'React source imports must have no dependency cycles');
console.log('REACT ARCHITECTURE AUDIT: ' + JSON.stringify(report));

/**
 * Advisory internal-symbol scan across the PWA and backend. TypeScript knows
 * scopes and references; a grep/name-only match would incorrectly flag React
 * closures, methods and dynamic paths. Never delete declarations automatically.
 * Exported APIs, native bridges and dynamically consumed symbols also require
 * an explicit consumer audit before removal.
 */
function unusedDeclarationCandidates(configPath) {
  // Call the SAME tsc CLI already validated in CI. TypeScript 7's programmatic
  // loader lacks some host helpers; the CLI is the stable project contract.
  const compiler = join(root, 'node_modules/.bin/tsc');
  let stdout = '';
  try {
    stdout = execFileSync(compiler, [
      '--noEmit', '--noUnusedLocals', '--allowUnreachableCode', 'false',
      '--allowUnusedLabels', 'false', '--pretty', 'false', '--project', configPath,
    ], { cwd: root, encoding: 'utf8', maxBuffer: 5 * 1024 * 1024 });
  } catch (error) {
    stdout = String(error.stdout || '');
    const unexpected = stdout.split(/\r?\n/).filter(line =>
      /error TS\d+/.test(line) && !/error TS(?:6133|6192|6196|7027|7028):/.test(line));
    if (unexpected.length) throw Error('TypeScript diagnostic audit failed:\n' +
      unexpected.slice(0, 10).join('\n'));
  }
  return stdout.split(/\r?\n/).filter(line =>
    /error TS(?:6133|6192|6196|7027|7028):/.test(line))
    .map(line => ({ diagnostic: line.trim() }));
}

const internalUnused = {
  pwa: unusedDeclarationCandidates('tsconfig.app.json'),
  backend: unusedDeclarationCandidates('tsconfig.worker.json'),
};
console.log('INTERNAL UNUSED OR UNREACHABLE DECLARATION CANDIDATES (REVIEW ONLY): ' +
  JSON.stringify({count: internalUnused.pwa.length + internalUnused.backend.length,
    pwaCount: internalUnused.pwa.length, backendCount: internalUnused.backend.length,
    candidates: [...internalUnused.pwa, ...internalUnused.backend].slice(0, 100)}));
