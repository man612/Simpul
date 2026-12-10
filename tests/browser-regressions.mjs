import { fileURLToPath } from 'node:url';

export const browserRegressions = Object.freeze([
  'refined-ui-test.cjs',
  'industrial-motion-test.cjs',
  'technical-test.cjs',
  'palette-test.cjs',
  'p0-foundations-test.cjs',
  'legacy-tab-fence-test.cjs',
]);

// One location for paths used by the runner and the standalone-safety test.
export function browserRegressionPath(name) {
  if (!browserRegressions.includes(name)) throw new Error('Unknown browser regression: ' + name);
  return fileURLToPath(new URL('./browser-regressions/' + name, import.meta.url));
}

// Explicitly registered manual tools are not part of the default regression suite.
export const manualBrowserScripts = Object.freeze([
  'adaptive-test.cjs',
  'context-debug.cjs',
  'context-live-test.cjs',
  'demo-test.cjs',
  'engineering-test.cjs',
  'ifc-test.cjs',
  'interaction-debug-css.cjs',
  'interaction-debug.cjs',
  'interaction-test.cjs',
  'motion-test.cjs',
  'mount-ui-test.cjs',
  'polish-test.cjs',
  'render-assets.cjs',
  'render-context-assets.cjs',
  'scene-expand-test.cjs',
  'scene-test.cjs',
  'smoke-test.cjs',
  'studio-test.cjs',
  'visual-debug.cjs',
  'visual-edit-test.cjs',
  'visual-test.cjs',
]);

export function browserScriptPath(name) {
  if (browserRegressions.includes(name)) return browserRegressionPath(name);
  if (manualBrowserScripts.includes(name)) {
    return fileURLToPath(new URL('./manual/' + name, import.meta.url));
  }
  throw new Error('Unknown browser script: ' + name);
}

export function browserScriptFixture(name) {
  browserScriptPath(name);
  return name === 'smoke-test.cjs' ? 'empty' : 'demo';
}
