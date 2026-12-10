import Fastify from 'fastify';
import { recordSyncRoutes } from '../record-sync-api.mjs';
import { postgresScopedRecordSyncForRehearsal } from '../record-sync.mjs';
import { workspaceBodyLimit } from '../workspace-limits.mjs';
import { WorkspaceAccessError } from './workspace-access.mjs';
import { RequestIdentityError, resolveRequestContext } from './request-context.mjs';
import { registerNativeGrantRoute } from './native-grant.mjs';

// Isolated injection rehearsal. Never imported by server/runtime.mjs.
// No static fallback, legacy data routes, operator endpoints or cookie auth.
// Caller owns pool; verifier must validate credentials on every invocation.
export async function createAuthenticatedAppForRehearsal(pool, { resolvePrincipal, nativeGrant } = {}) {
  if (typeof pool?.connect !== 'function' || typeof resolvePrincipal !== 'function') {
    throw new Error('Explicit pool and trusted principal resolver required');
  }
  const app = Fastify({ logger: false, bodyLimit: workspaceBodyLimit });
  const contexts = new WeakMap();
  const repositoryFor = request => {
    const context = contexts.get(request);
    if (!context) throw new RequestIdentityError(401, 'invalid-credential');
    return postgresScopedRecordSyncForRehearsal(pool, context);
  };

  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!request.routeOptions.config?.nativeGrant) {
      contexts.set(request, await resolveRequestContext(request.headers, resolvePrincipal));
    }
  });
  app.setErrorHandler((error, _request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (error instanceof RequestIdentityError) {
      if (error.statusCode === 401) reply.header('WWW-Authenticate', 'Bearer realm="simpul"');
      return reply.code(error.statusCode).send({ error: error.message });
    }
    if (error instanceof WorkspaceAccessError) {
      return error.code === 'access-denied'
        ? reply.code(403).send({ error: 'access-denied' })
        : reply.code(503).send({ error: 'access-unavailable' });
    }
    if (error.validation) return reply.code(400).send({ error: 'invalid-request' });
    if ([400, 413, 415].includes(error.statusCode)) {
      return reply.code(error.statusCode).send({ error: 'invalid-request' });
    }
    return reply.code(500).send({ error: 'internal-error' });
  });
  app.setNotFoundHandler((_request, reply) => reply.header('Cache-Control', 'no-store')
    .code(404).send({ error: 'not-found' }));
  app.get('/api/workspace/mode', async request => repositoryFor(request).mode());
  if (nativeGrant) registerNativeGrantRoute(app, pool, nativeGrant);
  await app.register(recordSyncRoutes, { repositoryFor });
  return app;
}
