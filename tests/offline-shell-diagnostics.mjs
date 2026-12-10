import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// Only runner-owned build assets are observed. No API bodies, headers, user
// records, credentials or URL query strings are recorded.
export function createOfflineShellDiagnostics(app) {
  const events = [];
  let recording = true;
  const add = (kind, data) => {
    if (recording && events.length < 1000) events.push({ kind, ...data });
  };
  function assetPath(url) {
    try {
      const path = new URL(url, 'http://127.0.0.1').pathname;
      return path === '/' || /^\/(?:assets\/|.*\.(?:js|css|html|svg|webp|woff2|woff|wasm|webmanifest)$)/.test(path)
        ? path : null;
    } catch { return null; }
  }
  app.addHook('onRequest', async request => {
    const path = assetPath(request.url);
    if (path && !path.startsWith('/api/')) add('server-request', { path });
  });
  app.addHook('onResponse', async (request, reply) => {
    const path = assetPath(request.url);
    if (path && !path.startsWith('/api/')) add('server-response', { path, status: reply.statusCode });
  });

  async function attach(context, page) {
    context.on('request', request => {
      const path = assetPath(request.url());
      if (path && !path.startsWith('/api/')) add('browser-request', { path, worker: Boolean(request.serviceWorker()) });
    });
    context.on('response', response => {
      const path = assetPath(response.url());
      if (path && !path.startsWith('/api/')) add('browser-response', { path, status: response.status(), worker: Boolean(response.request().serviceWorker()) });
    });
    context.on('requestfailed', request => {
      const path = assetPath(request.url());
      if (path && !path.startsWith('/api/')) add('browser-failed', { path, error: request.failure()?.errorText, worker: Boolean(request.serviceWorker()) });
    });
    context.on('serviceworker', worker => add('worker-created', { path: assetPath(worker.url()) }));
    // Chromium diagnostic protocol, best effort; never force updates or bypass
    // the browser's ordinary installation / activation lifecycle.
    try {
      const cdp = await context.newCDPSession(page);
      cdp.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
        for (const version of versions) add('worker-version', {
          path: assetPath(version.scriptURL), status: version.status, running: version.runningStatus,
        });
      });
      cdp.on('ServiceWorker.workerErrorReported', ({ errorMessage }) =>
        add('worker-error', { message: String(errorMessage.errorMessage).slice(0, 1000), line: errorMessage.lineNumber }));
      await cdp.send('ServiceWorker.enable');
    } catch { add('worker-protocol-unavailable', {}); }
  }

  async function report(dist) {
    recording = false;
    // Inspect the actual generated Workbox precache array without executing it.
    // HTTP injection checks build/static routing only, not real browser transport.
    const audit = { expected: null, failed: [], unavailable: false };
    try {
      const code = await readFile(new URL('sw.js', dist), 'utf8');
      const source = ts.createSourceFile('sw.js', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
      let manifest;
      function visit(node) {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
            && node.expression.name.text === 'precacheAndRoute' && ts.isArrayLiteralExpression(node.arguments[0])) {
          manifest = node.arguments[0];
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
      if (!manifest) throw new Error('Generated precache array not found');
      const paths = manifest.elements.map(entry => {
        if (!ts.isObjectLiteralExpression(entry)) throw new Error('Unexpected manifest entry');
        const property = entry.properties.find(p => ts.isPropertyAssignment(p)
          && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === 'url');
        if (!property || !ts.isStringLiteral(property.initializer)) throw new Error('Unexpected manifest URL');
        const raw = property.initializer.text;
        const url = new URL(raw, 'http://127.0.0.1/');
        if (url.origin !== 'http://127.0.0.1' || url.pathname.startsWith('/api/')) throw new Error('Unexpected precache origin or API');
        return url.pathname;
      });
      audit.expected = paths.length;
      for (const path of paths) {
        try {
          const response = await app.inject({ method: 'GET', url: path });
          const file = await readFile(new URL(path.slice(1), dist));
          if (response.statusCode !== 200 || !response.rawPayload.equals(file)) {
            audit.failed.push({ path, status: response.statusCode, servedBytes: response.rawPayload.length, expectedBytes: file.length });
          }
        } catch { audit.failed.push({ path, error: 'asset-check-failed' }); }
      }
    } catch { audit.unavailable = true; }
    return { events, audit };
  }
  return { attach, report, stop() { recording = false; }, restart() { events.length = 0; recording = true; } };
}
