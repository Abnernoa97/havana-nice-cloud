// HAVANA CLOUD — read-only CSS ownership and selector inventory.
// All uncertain selectors stay in place. This audit never deletes CSS or user data.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceExt = /\.(?:tsx?|jsx?|mjs|html|kt|java|xml)$/i;

function walk(start) {
  const files = [];
  const pending = [start];
  while (pending.length) {
    const at = pending.pop();
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const target = join(at, entry.name);
      if (entry.isDirectory()) pending.push(target);
      else if (entry.isFile()) files.push(target);
    }
  }
  return files;
}

function nameFor(absolute) {
  return relative(root, absolute).split(sep).join('/');
}

function styleRefs(path, body) {
  const results = [];
  for (const match of body.matchAll(/(?:\bimport\s*['"]([^'"]+\.css)['"]|(?:\bhref|\bsrc)=['"]([^'"]+\.css)['"])/g)) {
    const ref = match[1] || match[2];
    if (/^https?:\/\//.test(ref)) continue;
    const resolved = ref.startsWith('/')
      ? join(root, 'public', ref.replace(/^\/+/, ''))
      : resolve(dirname(path), ref);
    results.push(nameFor(resolved));
  }
  return results;
}

// Only inspect the selector header before opening braces: a dot in a URL, decimal
// value or CSS comment is not a class selector. This is still static analysis.
function classSelectors(css) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const classes = new Set();
  let start = 0;
  let quoted = null;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '\\') { i++; continue; }
      if (ch === quoted) quoted = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quoted = ch; continue; }
    if (ch === '{') {
      const header = source.slice(start, i).trim();
      if (!header.startsWith('@')) {
        for (const match of header.matchAll(/(?<![\w-])\.([a-zA-Z_][\w-]*)/g)) classes.add(match[1]);
      }
      start = i + 1;
    } else if (ch === ';' || ch === '}') start = i + 1;
  }
  return classes;
}

export function auditCssSources() {
  const cssFiles = [...walk(join(root, 'src')), ...walk(join(root, 'public'))]
    .filter(path => path.endsWith('.css'));
  const runtimeFiles = [
    ...walk(join(root, 'src')),
    ...walk(join(root, 'worker')),
    ...walk(join(root, 'public')),
    ...walk(join(root, 'android')),
    join(root, 'index.html'),
  ].filter(path => sourceExt.test(path));
  const runtime = runtimeFiles.map(path => ({ path, body: readFileSync(path, 'utf8') }));
  const combinedSources = runtime.map(x => x.body).join('\n');
  const referenceCount = new Map();
  const repeatedImportsWithinOneFile = [];
  for (const item of runtime) {
    const refs = styleRefs(item.path, item.body);
    for (const ref of refs) referenceCount.set(ref, (referenceCount.get(ref) || 0) + 1);
    if (new Set(refs).size !== refs.length)
      repeatedImportsWithinOneFile.push(nameFor(item.path));
  }
  const unreferencedCssFiles = cssFiles.map(nameFor).filter(path => !referenceCount.has(path));
  const missingReferencedCssFiles = [...referenceCount.keys()].filter(path =>
    !cssFiles.some(actual => nameFor(actual) === path)
  );
  const classFiles = new Map();
  const perModule = cssFiles.map(path => {
    const body = readFileSync(path, 'utf8');
    const classes = classSelectors(body);
    for (const name of classes) {
      if (!classFiles.has(name)) classFiles.set(name, []);
      classFiles.get(name).push(nameFor(path));
    }
    return {
      file: nameFor(path),
      lines: body.split('\n').length,
      bytes: Buffer.byteLength(body, 'utf8'),
      classes: classes.size,
      important: (body.match(/!important/g) || []).length,
      media: (body.match(/@media\s*\(/g) || []).length,
    };
  }).sort((a, b) => b.lines - a.lines);
  const dynamicClassPrefixes = ['albumCover-'];
  const potentialOrphans = [...classFiles].filter(([name]) => {
    if (combinedSources.includes(name)) return false;
    return !dynamicClassPrefixes.some(prefix => name.startsWith(prefix) && combinedSources.includes(prefix));
  }).map(([name, files]) => ({ name, files })).sort((a, b) => a.name.localeCompare(b.name));
  return {
    cssFileCount: cssFiles.length,
    runtimeSourceCount: runtimeFiles.length,
    totalCssLines: perModule.reduce((a, x) => a + x.lines, 0),
    uniqueClasses: classFiles.size,
    importantOverrides: perModule.reduce((a, x) => a + x.important, 0),
    importedCssCount: referenceCount.size,
    missingReferencedCssFiles,
    unreferencedCssFiles,
    repeatedImportsWithinOneFile,
    potentialOrphans,
    modules: perModule,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = auditCssSources();
  const summary = {
    cssFileCount: report.cssFileCount,
    runtimeSourceCount: report.runtimeSourceCount,
    totalCssLines: report.totalCssLines,
    uniqueClasses: report.uniqueClasses,
    importantOverrides: report.importantOverrides,
    importedCssCount: report.importedCssCount,
    missingReferencedCssFiles: report.missingReferencedCssFiles,
    unreferencedCssFiles: report.unreferencedCssFiles,
    potentialOrphansCount: report.potentialOrphans.length,
    potentialOrphans: report.potentialOrphans.slice(0, 60),
    largestModules: report.modules.slice(0, 12),
  };
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
}
