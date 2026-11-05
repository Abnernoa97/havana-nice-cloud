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


// Read-only candidate inventory. CSS selectors and nested scopes are walked
// without rewriting them; repeated selectors are NOT automatically redundant.
function splitSelectorList(header) {
  const parts = [];
  let start = 0, depth = 0, bracket = 0, quote = null;
  for (let i = 0; i < header.length; i++) {
    const ch = header[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket--;
    else if (ch === ',' && depth === 0 && bracket === 0) {
      parts.push(header.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(header.slice(start).trim());
  return parts.filter(Boolean);
}

function declaredRules(file, css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [], stack = [];
  let start = 0, quote = null;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '{') {
      const header = src.slice(start, i).trim();
      const scope = stack.filter(x => x.header.startsWith('@')).map(x => x.header).join(' && ');
      stack.push({ header, opened: i, scope });
      start = i + 1;
    } else if (ch === '}') {
      const rule = stack.pop();
      if (rule && !rule.header.startsWith('@') &&
          !stack.some(x => /@(?:-webkit-)?keyframes\b/i.test(x.header))) {
        const body = src.slice(rule.opened + 1, i);
        if (!body.includes('{')) {
          const declarations = [...body.matchAll(/(?:^|;)\s*([-\w]+)\s*:\s*([^;{}]+)/g)]
            .map(match => ({ property: match[1], value: match[2].trim().replace(/\s+/g, ' ') }));
          for (const selector of splitSelectorList(rule.header)) {
            if (declarations.length) rules.push({ file, selector, scope: rule.scope, declarations });
          }
        }
      }
      start = i + 1;
    } else if (ch === ';' && (!stack.length || stack[stack.length - 1].header.startsWith('@'))) {
      start = i + 1;
    }
  }
  return rules;
}

// Specificity is a triage hint only: complex :is/:not/:has and CSS nesting
// require computed-style/browser validation before any rule is deleted.
function approximateSpecificity(selector) {
  const cleaned = selector.replace(/:where\([^)]*\)/g, '').replace(/::[\w-]+/g, '');
  const ids = (cleaned.match(/#[\w-]+/g) || []).length;
  const classes = (cleaned.match(/\.[\w-]+/g) || []).length +
    (cleaned.match(/\[[^\]]+\]/g) || []).length +
    (cleaned.match(/:(?!:)[\w-]+/g) || []).length;
  const elements = (cleaned.match(/(?:^|[\s>+~])(?:[a-zA-Z][\w-]*)(?=[\s.#[:>+~]|$)/g) || []).length +
    (selector.match(/::[\w-]+/g) || []).length;
  return [ids, classes, elements];
}

// Every shared selector receives a conservative, reproducible decision.
// No static classification authorizes deletion: browser states and cascade
// priority must be verified before moving it to 'borrar comprobado'.
function candidateDisposition(candidate) {
  if (candidate.sharedPropertyCount === 0) return {
    status: 'conservar',
    reason: 'Selector compartido, propiedades complementarias; no son declaraciones duplicadas',
    next: 'Mantener ambas hojas mientras los módulos conserven sus responsabilidades',
  };
  if (candidate.differingValues.length > 0) return {
    status: 'investigar',
    reason: 'Valores de la misma propiedad difieren: puede ser cascada de tema, estado o legado',
    next: 'Comparar propiedad computada por breakpoint, estado y !important antes de consolidar',
  };
  return {
    status: 'investigar',
    reason: 'Valores sintácticamente iguales, pero orden, !important y estados pueden importar',
    next: 'Verificar especificidad y consumidores antes de decidir conservar o consolidar',
  };
}

function repeatedSelectorCandidates(rules) {
  const grouped = new Map();
  for (const rule of rules) {
    const key = rule.scope + '\0' + rule.selector;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(rule);
  }
  const candidates = [];
  for (const matches of grouped.values()) {
    const files = [...new Set(matches.map(x => x.file))];
    if (files.length < 2) continue;
    const properties = new Map();
    for (const rule of matches) for (const declaration of rule.declarations) {
      if (!properties.has(declaration.property)) properties.set(declaration.property, []);
      properties.get(declaration.property).push({ file: rule.file, value: declaration.value });
    }
    const sharedProperties = [...properties].filter(([, entries]) =>
      new Set(entries.map(x => x.file)).size > 1);
    const differingValues = sharedProperties.filter(([, entries]) =>
      new Set(entries.map(x => x.value)).size > 1).map(([name]) => name);
    const sameValueProperties = sharedProperties.filter(([, entries]) =>
      new Set(entries.map(x => x.value)).size === 1).map(([name]) => name);
    candidates.push({
      selector: matches[0].selector,
      specificityHint: approximateSpecificity(matches[0].selector),
      scope: matches[0].scope,
      files,
      sharedPropertyCount: sharedProperties.length,
      sameValueProperties,
      differingValues,
      ...candidateDisposition({ sharedPropertyCount: sharedProperties.length, differingValues }),
    });
  }
  return candidates.sort((a, b) =>
    b.differingValues.length - a.differingValues.length ||
    b.files.length - a.files.length ||
    a.selector.localeCompare(b.selector));
}

// Same selector in the same file/scope is not necessarily a duplicate: a later
// block may add properties while preserving the earlier cascade. Report both
// complementary blocks and real property overlaps without deleting either.
export function classifyWithinFileSelectorRepetitions(rules) {
  const groups = new Map();
  for (const rule of rules) {
    const key = [rule.file, rule.scope, rule.selector].join('\0');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(rule);
  }
  const findings = [];
  for (const matches of groups.values()) {
    if (matches.length < 2) continue;
    const properties = new Map();
    for (const [ruleIndex, rule] of matches.entries()) {
      for (const { property, value } of rule.declarations) {
        if (!properties.has(property)) properties.set(property, []);
        properties.get(property).push({ ruleIndex, value });
      }
    }
    const overlapping = [...properties].filter(([, declarations]) =>
      new Set(declarations.map(x => x.ruleIndex)).size > 1);
    const differingValues = overlapping
      .filter(([, declarations]) => new Set(declarations.map(x => x.value)).size > 1)
      .map(([property]) => property);
    const repeatedProperties = overlapping.map(([property]) => property);
    findings.push({
      file: matches[0].file,
      selector: matches[0].selector,
      scope: matches[0].scope,
      ruleCount: matches.length,
      repeatedProperties,
      differingValues,
      status: !repeatedProperties.length ? 'complementary' :
        differingValues.length ? 'different-values' : 'same-values',
    });
  }
  return findings.sort((a, b) =>
    a.file.localeCompare(b.file) || a.scope.localeCompare(b.scope) ||
    a.selector.localeCompare(b.selector));
}

// Fully matching individual selector/declaration sets are inventory candidates
// only: the cascade can still depend on rule order, selector groups and states.
// In particular this cannot justify automatic deletion of CSS.
export function classifyExactCssRuleRepetitions(rules) {
  const groups = new Map();
  for (const rule of rules) {
    const declarations = rule.declarations
      .map(({ property, value }) => property + ':' + value).join(';');
    const key = [rule.scope, rule.selector, declarations].join('\0');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(rule);
  }
  return [...groups.values()]
    .filter(matches => matches.length > 1)
    .map(matches => ({
      selector: matches[0].selector,
      scope: matches[0].scope,
      files: [...new Set(matches.map(x => x.file))].sort(),
      appearances: matches.length,
    }))
    .sort((a, b) => a.selector.localeCompare(b.selector) ||
      a.scope.localeCompare(b.scope));
}

export function auditCssSources() {
  const cssFiles = [...walk(join(root, 'src')), ...walk(join(root, 'public'))]
    .filter(path => path.endsWith('.css'));
  const unownedCssFiles = cssFiles.map(nameFor).filter(path =>
    !path.startsWith('src/styles/') && path !== 'public/cloud-info.css');
  const obsoletePatchCssFiles = cssFiles.map(nameFor).filter(path =>
    /(?:^|\/)(?:core-polish-\d+|polish-\d+|list-trash|fix-final(?:-[\w-]+)?|legacy-override(?:-[\w-]+)?)\.css$/i.test(path));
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
  const selectorRules = [];
  const filesByExactText = new Map();
  const perModule = cssFiles.map(path => {
    const body = readFileSync(path, 'utf8');
    if (!filesByExactText.has(body)) filesByExactText.set(body, []);
    filesByExactText.get(body).push(nameFor(path));
    const classes = classSelectors(body);
    selectorRules.push(...declaredRules(nameFor(path), body));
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
    exactDuplicateCssGroups: [...filesByExactText.values()].filter(group => group.length > 1),
    unownedCssFiles,
    obsoletePatchCssFiles,
    runtimeSourceCount: runtimeFiles.length,
    totalCssLines: perModule.reduce((a, x) => a + x.lines, 0),
    uniqueClasses: classFiles.size,
    importantOverrides: perModule.reduce((a, x) => a + x.important, 0),
    importedCssCount: referenceCount.size,
    missingReferencedCssFiles,
    unreferencedCssFiles,
    repeatedImportsWithinOneFile,
    potentialOrphans,
    selectorRuleCount: selectorRules.length,
    repeatedSelectors: repeatedSelectorCandidates(selectorRules),
    withinFileSelectorRepetitions: classifyWithinFileSelectorRepetitions(selectorRules),
    exactRuleRepetitions: classifyExactCssRuleRepetitions(selectorRules),
    modules: perModule,
  };
}

function printableCell(value) {
  return String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
}

export function auditMarkdown(report) {
  const counts = report.repeatedSelectors.reduce((acc, candidate) => {
    acc[candidate.status] = (acc[candidate.status] || 0) + 1;
    return acc;
  }, {});
  const lines = [
    '# HAVANA CLOUD — clasificación CSS de solo lectura',
    '',
    'Cada fila es un selector repetido en dos o más hojas y mismo ámbito; no significa que sea basura.',
    '**Cualquier estado investigar conserva su CSS actual. Cero eliminaciones automáticas.**',
    '',
    'Total: **' + report.repeatedSelectors.length + '**; conservar: **' + (counts.conservar || 0) +
      '**; investigar: **' + (counts.investigar || 0) + '**.',
    '',
    '| Selector | Ámbito | Hojas | Propiedades compartidas | Valores distintos | Estado | Justificación |',
    '|---|---|---|---:|---|---|---|',
  ];
  for (const c of report.repeatedSelectors) lines.push('| ' + [
    printableCell(c.selector),
    printableCell(c.scope || 'global'),
    printableCell(c.files.join(', ')),
    c.sharedPropertyCount,
    printableCell(c.differingValues.join(', ') || '—'),
    printableCell(c.status),
    printableCell(c.reason),
  ].join(' | ') + ' |');
  const internal = report.withinFileSelectorRepetitions.filter(item => item.repeatedProperties.length > 0);
  lines.push('', '## Propiedades compartidas dentro de la misma hoja', '',
    'Son candidatos de CASCADA, no declaraciones automáticamente inútiles. Si los valores cambian por diseño/estado, se conservan hasta QA computada y física.',
    '',
    'Total con propiedades solapadas: **' + internal.length + '**.',
    '',
    '| Hoja | Selector | Ámbito | Propiedades superpuestas | Valores diferentes | Clasificación |',
    '|---|---|---|---|---|---|');
  for (const c of internal) lines.push('| ' + [
    printableCell(c.file), printableCell(c.selector), printableCell(c.scope || 'global'),
    printableCell(c.repeatedProperties.join(', ')), printableCell(c.differingValues.join(', ') || '—'),
    printableCell(c.status),
  ].join(' | ') + ' |');
  lines.push('', '## Reglas literalmente iguales entre hojas', '',
    'La igualdad de contenido NO justifica borrar una regla cuando se sirve desde hojas de distinto punto de entrada (por ejemplo, páginas HTML públicas frente a PWA).',
    '',
    'Total: **' + report.exactRuleRepetitions.length + '**.',
    '',
    '| Selector | Ámbito | Hojas | Apariciones |',
    '|---|---|---|---:|');
  for(const c of report.exactRuleRepetitions) lines.push('| ' + [
    printableCell(c.selector), printableCell(c.scope || 'global'),
    printableCell(c.files.join(', ')), c.appearances,
  ].join(' | ') + ' |');
  return lines.join('\n') + '\n';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = auditCssSources();
  if (process.argv.includes('--triage-md')) {
    process.stdout.write(auditMarkdown(report));
    process.exit(0);
  }
  const summary = {
    cssFileCount: report.cssFileCount,
    exactDuplicateCssGroups: report.exactDuplicateCssGroups,
    unownedCssFiles: report.unownedCssFiles,
    obsoletePatchCssFiles: report.obsoletePatchCssFiles,
    runtimeSourceCount: report.runtimeSourceCount,
    totalCssLines: report.totalCssLines,
    uniqueClasses: report.uniqueClasses,
    importantOverrides: report.importantOverrides,
    importedCssCount: report.importedCssCount,
    missingReferencedCssFiles: report.missingReferencedCssFiles,
    unreferencedCssFiles: report.unreferencedCssFiles,
    potentialOrphansCount: report.potentialOrphans.length,
    selectorRuleCount: report.selectorRuleCount,
    sameFileRepeatedSelectors: report.withinFileSelectorRepetitions.length,
    sameFileComplementarySelectors: report.withinFileSelectorRepetitions.filter(x => x.status === 'complementary').length,
    sameFileRepeatedPropertySelectors: report.withinFileSelectorRepetitions.filter(x => x.repeatedProperties.length > 0).length,
    exactRepeatedRules: report.exactRuleRepetitions.length,
    topWithinFileCandidates: report.withinFileSelectorRepetitions.slice(0, 20),
    topExactRuleCandidates: report.exactRuleRepetitions.slice(0, 20),
    sameScopeSharedSelectors: report.repeatedSelectors.length,
    sameScopeRepeatedSameValueProperties: report.repeatedSelectors.filter(x => x.sameValueProperties.length).length,
    topSharedSameValueCandidates: report.repeatedSelectors.filter(x => x.sameValueProperties.length).slice(0,12),
    sameScopeConflictingSelectors: report.repeatedSelectors.filter(x => x.differingValues.length).length,
    topSharedSelectorCandidates: report.repeatedSelectors.slice(0, 12),
    potentialOrphans: report.potentialOrphans.slice(0, 60),
    largestModules: report.modules.slice(0, 12),
  };
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
}
