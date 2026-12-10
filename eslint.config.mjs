import globals from 'globals';

export default [
  { ignores: ['src/generated-scene-meshes.js', 'src/mobile/**', 'dist/**', 'test-results/**'] },
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: globals.browser,
    },
    rules: { 'no-undef': 'error' },
  },
  {
    files: ['server/**/*.{js,mjs}', 'shared/**/*.{js,mjs}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.nodeBuiltin },
    rules: { 'no-undef': 'error' },
  },
  {
    // Expand by reviewed module, not a sweeping baseline suppression.
    files: [
      'src/visual-3d.jsx',
      'src/features/visual/scene/camera-controller.js',
      'src/features/visual/scene/scene-painter.js',
    ],
    rules: { 'no-unused-vars': 'error' },
  },
  {
    files: [
      'server/record-sync.mjs',
      'server/record-sync/authority-operations.mjs',
      'server/record-sync/record-reads.mjs',
      'server/record-sync/record-writes.mjs',
      'server/record-sync/attachment-operations.mjs',
    ],
    rules: { 'no-unused-vars': 'error' },
  },
  {
    files: [
      'src/record-sync/record-store.js',
      'src/record-sync/workspace-transaction.js',
      'src/record-sync/local-edits.js',
      'src/record-sync/replication-state.js',
    ],
    rules: { 'no-unused-vars': 'error' },
  },
];
