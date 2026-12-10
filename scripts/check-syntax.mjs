import { readdir, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const extensions = /\.(?:[cm]?js|jsx|[cm]?ts|tsx)$/;

async function collect(directory, recursive = true) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory() && recursive) files.push(...await collect(path));
    else if (entry.isFile() && extensions.test(entry.name)) files.push(path);
  }
  return files.sort();
}

const files = [...await collect(root, false)];
for (const folder of ['src', 'server', 'shared', 'scripts', 'tests']) {
  files.push(...await collect(resolve(root, folder)));
}
let errors = 0, nativeChecks = 0;
for (const file of files) {
  const name = relative(root, file);
  const source = ts.createSourceFile(file, await readFile(file, 'utf8'), ts.ScriptTarget.Latest, true);
  for (const diagnostic of source.parseDiagnostics) {
    const { line, character } = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
    console.error(name + ':' + (line + 1) + ':' + (character + 1) + ' ' +
      ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    errors++;
  }
  // Node-native ESM/CJS checks also catch runtime grammar constraints not
  // necessarily reported by the TypeScript parser. Browser JSX uses the parser.
  if (['.js', '.mjs', '.cjs'].includes(extname(file)) && !name.split(/[\\/]/)[0].startsWith('src')) {
    nativeChecks++;
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (result.error || result.status !== 0) {
      console.error(name + ': ' + (result.error?.message || result.stderr || 'Node syntax check failed'));
      errors++;
    }
  }
}
console.log('Syntax gate: ' + files.length + ' parsed; ' + nativeChecks + ' Node checks; ' + errors + ' errors');
if (errors) process.exitCode = 1;
