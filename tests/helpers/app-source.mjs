import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import assert from 'node:assert/strict';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const owners = JSON.parse(read('tests/helpers/app-owners.json'));
const appDirectory = 'src/app';

function rebase(target, owner) {
  if (!target.startsWith('.')) return target;
  const relative = posix.relative(appDirectory, posix.join(posix.dirname(owner), target));
  return relative.startsWith('.') ? relative : './' + relative;
}
function region(path, name) {
  const source = read(path);
  const start = '// region ' + name + '\n';
  const end = '// endregion ' + name + '\n';
  assert.equal(source.split(start).length, 2, 'one owner for ' + name);
  assert.equal(source.split(end).length, 2, 'one end for ' + name);
  return source.split(start)[1].split(end)[0].replace(/import\('([^']+)'\)/g,
    (_, target) => "import('" + rebase(target, path) + "')");
}

/**
 * Existing source-contract tests inspect the actual root and extracted implementations
 * in their execution order. No legacy implementation is stored or executed here.
 * Each projected fragment must have exactly one real owner and root invocation.
 */
function assertTupleWiring(entry) {
  if (entry.jsxPrefix || !entry.call || entry.region === 'native-bridges') return;
  const rootCall = entry.call.match(/\b(\w+)\(\[([\s\S]*?)\]\);/);
  const result = entry.call.match(/const \[([\s\S]*?)\]\s*=/);
  const owner = entry.path || 'src/app/navigation/cloudNavigationActions.ts';
  const name = entry.region || 'createCloudNavigationActions';
  const code = read(owner);
  const identifiers = value => value.split(',').map(x => x.trim()).filter(Boolean);
  if (rootCall) {
    const match = code.match(new RegExp('export function '+name+'\\(\\[([\\s\\S]*?)\\]:'));
    assert.ok(match, 'typed tuple owner: '+name);
    assert.deepEqual(identifiers(rootCall[2]), identifiers(match[1]), 'input wiring: '+name);
  }
  if (result) {
    const end = code.split('// endregion '+name+'\n')[1];
    const returned = end?.match(/return \[([\s\S]*?)\] as const;/);
    assert.ok(returned, 'typed tuple result: '+name);
    assert.deepEqual(identifiers(result[1]), identifiers(returned[1]), 'result wiring: '+name);
  }
}

export function readAppImplementation() {
  let app = read('src/app/App.tsx');
  for (const entry of owners) {
    if (entry.call) {
      assertTupleWiring(entry);
      assert.equal(app.split(entry.call).length, 2, 'one root call: ' + (entry.region ?? 'navigation actions'));
      let content = entry.path && !entry.projectionSkip ? region(entry.path, entry.region) : '';
      if (entry.jsxPrefix) content = entry.jsxPrefix + content.trimEnd() + entry.jsxSuffix;
      app = app.replace(entry.call, () => content);
    } else {
      const anchor = '  function authorizeFullDrive(';
      assert.equal(app.split(anchor).length, 2);
      app = app.replace(anchor, () => region(entry.path, entry.region) + anchor);
    }
  }
  // Include actual imports at their new owners for old import-boundary contracts.
  const actualImports = new Map();
  function collect(source, path) {
    for (const match of source.matchAll(/^import\s+(type\s+)?([^;]+?)\s+from\s+['"]([^'"]+)['"];$/gm)) {
      const [, qualifier = '', clause, target] = match;
      const canonical = rebase(target, path);
      if (canonical.startsWith('./navigation/') || canonical.startsWith('./coordination/')) continue;
      const named = clause.match(/\{([\s\S]*?)\}/);
      const defaultName = clause.split('{')[0].trim().replace(/,$/, '').trim();
      const key = qualifier + canonical;
      if (!actualImports.has(key)) actualImports.set(key, { qualifier, canonical, defaults: new Set(), names: new Set() });
      const item = actualImports.get(key);
      if (defaultName) item.defaults.add(defaultName);
      if (named) named[1].split(',').map(n => n.trim()).filter(Boolean).forEach(n => item.names.add(n));
    }
  }
  collect(app, 'src/app/App.tsx');
  for (const owner of new Set(owners.map(x => x.path).filter(Boolean))) collect(read(owner), owner);
  const imports = [...actualImports.values()].map(({ qualifier, canonical, defaults, names }) => {
    const clauses = [...defaults];
    if (names.size) clauses.push('{ ' + [...names].join(', ') + ' }');
    return 'import ' + qualifier + clauses.join(', ') + " from '" + canonical + "';";
  });
  app = app.replace(/^import\s+(?:type\s+)?[^;]+?\s+from\s+['"][^'"]+['"];\n/gm, '');
  return imports.join('\n') + '\n' + app;
}
