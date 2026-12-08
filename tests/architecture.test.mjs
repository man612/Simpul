import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { legacyRecordKinds } from '../shared/contracts/record-kinds.js';
import { batchLimit, fileSlots, fileOwner } from '../shared/contracts/record-sync.js';
import { kinds } from '../src/model.js';
import { legacyKinds } from '../server/migration/legacy-contract.mjs';
import { maxBatchSize } from '../server/record-sync.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const posix = path => path.split(sep).join('/');
const sourceExtension = /\.(?:[cm]?js|jsx|[cm]?ts|tsx)$/;

async function sourceFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await sourceFiles(path));
    else if (entry.isFile() && sourceExtension.test(entry.name)) files.push(path);
  }
  return files;
}

// Parse syntax instead of searching comments or strings. Computed imports and
// package aliases are outside this first gate; extend when introducing them.
function moduleReferences(path, code) {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true);
  const imports = [];
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
        imports.push(node.moduleSpecifier.text);
      }
    } else if (ts.isCallExpression(node)
        && (node.expression.kind === ts.SyntaxKind.ImportKeyword
          || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
        && node.arguments.length === 1 && ts.isStringLiteralLike(node.arguments[0])) {
      imports.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return imports;
}

function boundaryViolation(layer, specifier, file) {
  const source = posix(relative(root, file));
  if (source.startsWith('src/domain/')) {
    if (!specifier.startsWith('.')) return 'pure domain imports external/runtime package';
    const target = posix(relative(root, resolve(dirname(file), specifier)));
    if (!target.startsWith('src/domain/') && !target.startsWith('shared/')) {
      return 'pure domain imports UI or infrastructure';
    }
  }
  // Vite resolves this exact existing IFC WASM asset to a URL, not a server module.
  // Retain the tested asset location until a synthetic IFC fixture can verify package-export migration.
  if (layer === 'src' && posix(relative(root, file)) === 'src/ifc-import.js'
      && specifier === '../node_modules/web-ifc/web-ifc.wasm?url') return null;
  if (!specifier.startsWith('.')) {
    if (layer === 'shared') return 'shared contract imports external/runtime package';
    if (layer === 'src' && /^(?:node:|pg(?:\/|$)|fastify(?:\/|$)|@fastify\/|drizzle-orm\/node-postgres|sharp(?:\/|$))/.test(specifier)) {
      return 'browser imports server dependency';
    }
    if (layer === 'server' && /^(?:react(?:\/|$)|react-dom(?:\/|$)|lucide-react(?:\/|$)|@capacitor\/|idb(?:\/|$))/.test(specifier)) {
      return 'server imports browser/UI dependency';
    }
    return null;
  }
  const target = posix(relative(root, resolve(dirname(file), specifier))).split('/')[0];
  const allowed = {
    src: ['src', 'shared', 'public'],
    server: ['server', 'shared'],
    shared: ['shared'],
  };
  return allowed[layer].includes(target) ? null : layer + ' imports outside its boundary: ' + target;
}

// Vite 7's default relative extension lookup; server/shared ESM must be explicit.
// This is a local-source audit, not a replacement for Vite/package resolution.
const viteExtensions = ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'];

async function resolveRelative(file, specifier, layer) {
  const base = resolve(dirname(file), specifier.split(/[?#]/, 1)[0]);
  const candidates = [base];
  if (layer === 'src') {
    candidates.push(...viteExtensions.map(ext => base + ext));
    candidates.push(...viteExtensions.map(ext => resolve(base, 'index' + ext)));
  }
  for (const candidate of candidates) {
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    }
  }
  return null;
}

// Strongly connected groups are diagnostic until existing cycles are reviewed.
// Literal lazy imports are included, so a group is not by itself a runtime error.
function cycleGroups(graph) {
  let next = 0;
  const indexes = new Map(), low = new Map();
  const stack = [], active = new Set(), groups = [];
  function visit(node) {
    indexes.set(node, next);
    low.set(node, next++);
    stack.push(node);
    active.add(node);
    for (const target of graph.get(node) || []) {
      if (!graph.has(target)) continue;
      if (!indexes.has(target)) {
        visit(target);
        low.set(node, Math.min(low.get(node), low.get(target)));
      } else if (active.has(target)) {
        low.set(node, Math.min(low.get(node), indexes.get(target)));
      }
    }
    if (low.get(node) !== indexes.get(node)) return;
    const group = [];
    let item;
    do {
      item = stack.pop();
      active.delete(item);
      group.push(item);
    } while (item !== node);
    if (group.length > 1 || graph.get(node).includes(node)) groups.push(group.sort());
  }
  for (const node of graph.keys()) if (!indexes.has(node)) visit(node);
  return groups.sort((a, b) => a[0].localeCompare(b[0]));
}

test('dependency cycle analysis finds direct and transitive cycles without flagging a chain', () => {
  const graph = new Map([
    ['a', ['b']], ['b', ['c']], ['c', ['a']],
    ['d', ['e']], ['e', []], ['f', ['f']],
  ]);
  assert.deepEqual(cycleGroups(graph), [['a', 'b', 'c'], ['f']]);
});

test('relative module resolution checks exact files and Vite extension lookup', async () => {
  const client = resolve(root, 'src', 'fixture.jsx');
  const server = resolve(root, 'server', 'fixture.mjs');
  assert.equal(await resolveRelative(client, './domain/geometry', 'src'),
    resolve(root, 'src', 'domain', 'geometry.js'));
  assert.equal(await resolveRelative(server, './record-files.mjs', 'server'),
    resolve(root, 'server', 'record-files.mjs'));
  assert.equal(await resolveRelative(server, './record-files', 'server'), null);
  assert.equal(await resolveRelative(client, './not-a-real-module', 'src'), null);
});

test('module reference scanner sees imports, re-exports, literal dynamic imports and require', () => {
  const code = [
    "import x from '../server/x.mjs';",
    "export { y } from '../shared/y.js';",
    "const lazy = () => import('../scripts/z.mjs');",
    "const a = require('../tests/a.cjs');",
    "// import './comment.js'",
    "const b = 'require(\"./string.js\")';",
  ].join('\n');
  assert.deepEqual(moduleReferences('fixture.jsx', code), [
    '../server/x.mjs', '../shared/y.js', '../scripts/z.mjs', '../tests/a.cjs',
  ]);
  const client = resolve(root, 'src', 'fixture.jsx');
  const server = resolve(root, 'server', 'fixture.mjs');
  assert.ok(boundaryViolation('src', '../server/x.mjs', client));
  assert.ok(boundaryViolation('server', '../src/x.js', server));
  assert.ok(boundaryViolation('server', '../scripts/x.mjs', server));
  assert.equal(boundaryViolation('src', '../shared/x.js', client), null);
  const domain = resolve(root, 'src', 'domain', 'fixture.js');
  assert.ok(boundaryViolation('src', 'react', domain));
  assert.ok(boundaryViolation('src', '../model.js', domain));
  assert.ok(boundaryViolation('src', '../store.js', domain));
  assert.equal(boundaryViolation('src', './geometry.js', domain), null);
  assert.equal(boundaryViolation('src', '../../shared/contracts/record-sync.js', domain), null);
  const ifc = resolve(root, 'src', 'ifc-import.js');
  const wasm = '../node_modules/web-ifc/web-ifc.wasm?url';
  assert.equal(boundaryViolation('src', wasm, ifc), null);
  assert.ok(boundaryViolation('src', wasm, client));
  assert.ok(boundaryViolation('src', '../node_modules/pg/index.js', ifc));
});

test('runtime imports respect boundaries and resolve; local cycles are reported', async t => {
  const violations = [];
  const graph = new Map();
  let relativeEdges = 0;
  for (const layer of ['src', 'server', 'shared']) {
    for (const file of (await sourceFiles(resolve(root, layer))).sort()) {
      const name = posix(relative(root, file));
      const edges = [];
      graph.set(name, edges);
      for (const specifier of moduleReferences(file, await readFile(file, 'utf8'))) {
        const problem = boundaryViolation(layer, specifier, file);
        if (problem) violations.push(name + ' -> ' + specifier + ': ' + problem);
        if (!specifier.startsWith('.')) continue;
        const target = await resolveRelative(file, specifier, layer);
        if (!target) {
          violations.push(name + ' -> ' + specifier + ': unresolved relative import');
          continue;
        }
        relativeEdges++;
        edges.push(posix(relative(root, target)));
      }
    }
  }
  const groups = cycleGroups(graph);
  t.diagnostic('Runtime source files: ' + graph.size + '; resolved relative references: ' + relativeEdges);
  t.diagnostic('Local literal-import cycle groups: ' + groups.length + (groups.length ? '\n' + groups.map(g => g.join(' -> ')).join('\n') : ''));
  assert.deepEqual(violations, [], violations.join('\n'));
  // PR #7 established a verified zero-cycle baseline for local literal imports.
  assert.deepEqual(groups, [], 'New local literal-import cycle group: ' + JSON.stringify(groups));
});

test('legacy kind identity and record-sync limits agree across runtimes', () => {
  assert.equal(legacyRecordKinds.length, 17);
  assert.deepEqual(Object.keys(kinds), [...legacyRecordKinds]);
  assert.deepEqual(legacyKinds, [...legacyRecordKinds]);
  assert.equal(batchLimit, 100);
  assert.equal(maxBatchSize, batchLimit);
  const record = { kind: 'floor', attachments: [{ url: 'original' }, null] };
  assert.deepEqual(fileSlots(record), [
    { field: 'background' }, { field: 'modelGLB' }, { field: 'url', index: 0 },
  ]);
  assert.equal(fileOwner(record), record);
  assert.equal(fileOwner(record, 0), record.attachments[0]);
});
