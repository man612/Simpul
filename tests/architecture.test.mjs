import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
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
const sourceExtension = /\.(?:[cm]?js|jsx|tsx?)$/;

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
  const ifc = resolve(root, 'src', 'ifc-import.js');
  const wasm = '../node_modules/web-ifc/web-ifc.wasm?url';
  assert.equal(boundaryViolation('src', wasm, ifc), null);
  assert.ok(boundaryViolation('src', wasm, client));
  assert.ok(boundaryViolation('src', '../node_modules/pg/index.js', ifc));
});

test('client, server and shared contracts do not cross forbidden runtime boundaries', async () => {
  const violations = [];
  for (const layer of ['src', 'server', 'shared']) {
    for (const file of await sourceFiles(resolve(root, layer))) {
      for (const specifier of moduleReferences(file, await readFile(file, 'utf8'))) {
        const problem = boundaryViolation(layer, specifier, file);
        if (problem) violations.push(posix(relative(root, file)) + ' -> ' + specifier + ': ' + problem);
      }
    }
  }
  assert.deepEqual(violations, [], violations.join('\n'));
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
