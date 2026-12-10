import { IdentityResolutionError } from './resolve-principal.mjs';

export class RequestIdentityError extends Error {
  constructor(statusCode, code) {
    super(code);
    this.statusCode = statusCode;
  }
}

// Rehearsal wire contract only. Bound opaque identifiers for safe headers;
// no normalization or fallback to local. Not a production ID migration.
const scopePattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const bearerPattern = /^Bearer +([A-Za-z0-9._~+/-]+=*)$/i;

export async function resolveRequestContext(headers, resolvePrincipal) {
  const authorization = headers.authorization;
  const match = typeof authorization === 'string' && authorization.length <= 8192
    ? bearerPattern.exec(authorization) : null;
  if (!match) throw new RequestIdentityError(401, 'invalid-credential');

  let principal;
  try {
    principal = await resolvePrincipal(match[1]);
  } catch (error) {
    if (error instanceof IdentityResolutionError && error.code !== 'identity-unavailable') {
      throw new RequestIdentityError(401, 'invalid-credential');
    }
    throw new RequestIdentityError(503, 'identity-unavailable');
  }
  if (typeof principal?.userId !== 'string' || !scopePattern.test(principal.userId)) {
    throw new RequestIdentityError(401, 'invalid-credential');
  }

  const workspaceId = headers['x-simpul-workspace'];
  const intendedAccount = headers['x-simpul-account'];
  if (typeof workspaceId !== 'string' || !scopePattern.test(workspaceId) ||
      typeof intendedAccount !== 'string' || !scopePattern.test(intendedAccount)) {
    throw new RequestIdentityError(400, 'invalid-scope');
  }
  // Intended account is a consistency assertion, NOT authentication.
  if (workspaceId === 'local' || intendedAccount !== principal.userId) {
    throw new RequestIdentityError(403, 'access-denied');
  }
  return Object.freeze({ workspaceId, principal: Object.freeze({ userId: principal.userId }) });
}
