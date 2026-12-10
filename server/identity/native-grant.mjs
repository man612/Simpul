import { IdentityResolutionError } from './resolve-principal.mjs';
import { RequestIdentityError } from './request-context.mjs';
import { postgresIdentity } from './postgres-identity.mjs';

const scopePattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const validId = (value) =>
  typeof value === 'string' && value === value.trim() && scopePattern.test(value);
const bearerPattern = /^Bearer +([A-Za-z0-9._~+/-]+=*)$/i;
export const maxNativeLeaseMs = 15 * 60 * 1000;

// Native bootstrap is a fresh online authorization, not an offline token.
// Resolver must independently verify bearer audience/issuer/type/signature and
// return the internal ID plus verified credential expiry in epoch milliseconds.
export function createNativeGrant({
  deployment,
  resolveExpiringPrincipal,
  lookupMembership,
  now = Date.now,
}) {
  if (
    !validId(deployment) ||
    typeof resolveExpiringPrincipal !== 'function' ||
    typeof lookupMembership !== 'function' ||
    typeof now !== 'function'
  ) {
    throw new Error('Invalid native grant configuration');
  }
  return async (headers) => {
    const authorization = headers.authorization;
    const match =
      typeof authorization === 'string' && authorization.length <= 8192
        ? bearerPattern.exec(authorization)
        : null;
    if (!match || match[0] !== authorization)
      throw new RequestIdentityError(401, 'invalid-credential');
    const workspace = headers['x-simpul-workspace'];
    if (!validId(workspace)) throw new RequestIdentityError(400, 'invalid-scope');
    if (workspace === 'local') throw new RequestIdentityError(403, 'access-denied');
    let principal;
    try {
      principal = await resolveExpiringPrincipal(match[1]);
    } catch (error) {
      if (error instanceof IdentityResolutionError && error.code !== 'identity-unavailable')
        throw new RequestIdentityError(401, 'invalid-credential');
      throw new RequestIdentityError(503, 'identity-unavailable');
    }
    const validPrincipal = () =>
      validId(principal?.userId) &&
      Number.isSafeInteger(principal.expiresAt) &&
      principal.expiresAt > now();
    if (!validPrincipal()) throw new RequestIdentityError(401, 'invalid-credential');
    // No client-asserted account or role participates in permission selection.
    let membership;
    try {
      membership = await lookupMembership(principal.userId, workspace);
    } catch {
      throw new RequestIdentityError(503, 'access-unavailable');
    }
    const remaining = principal.expiresAt - now();
    if (!Number.isSafeInteger(remaining) || remaining <= 0)
      throw new RequestIdentityError(401, 'invalid-credential');
    if (membership?.active !== true || !['owner', 'editor'].includes(membership.role))
      throw new RequestIdentityError(403, 'access-denied');
    return {
      deployment,
      user: principal.userId,
      workspace,
      role: membership.role,
      active: true,
      ttlMs: Math.min(maxNativeLeaseMs, remaining),
    };
  };
}

// Only registered on the explicitly configured authenticated rehearsal app.
export function registerNativeGrantRoute(app, pool, options) {
  const grant = createNativeGrant({
    deployment: options.deployment,
    resolveExpiringPrincipal: options.resolveExpiringPrincipal,
    lookupMembership: postgresIdentity(pool).lookupMembership,
  });
  app.get('/api/native/session-grant', { config: { nativeGrant: true } }, async (request) =>
    grant(request.headers),
  );
}
