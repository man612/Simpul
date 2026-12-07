import { fileURLToPath } from 'node:url';

export const browserRegressions = Object.freeze([
  'refined-ui-test.cjs',
  'industrial-motion-test.cjs',
  'technical-test.cjs',
  'palette-test.cjs',
]);

// One location for paths used by the runner and the standalone-safety test.
export function browserRegressionPath(name) {
  if (!browserRegressions.includes(name)) throw new Error('Unknown browser regression: ' + name);
  return fileURLToPath(new URL('./browser-regressions/' + name, import.meta.url));
}
