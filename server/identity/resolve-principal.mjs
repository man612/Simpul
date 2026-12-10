/**
 * The provider adapter must verify signature, algorithm, issuer, audience,
 * token type, expiry, revocation/session policy and any required nonce before
 * returning this proof. Never pass a decoded-but-unverified token here.
 * @typedef {{issuer: string, subject: string, expiresAt: number}} VerifiedIdentity
 * @typedef {{userId: string, active: boolean}} IdentityMapping
 * @typedef {{userId: string}} Principal
 * @typedef {{
 *   issuer: string,
 *   verifyCredential: (credential: string) => Promise<VerifiedIdentity | null>,
 *   lookupIdentity: (issuer: string, subject: string) => Promise<IdentityMapping | null>,
 *   now?: () => number
 * }} PrincipalDependencies
 */

export class IdentityResolutionError extends Error {
  /** @param {'invalid-credential'|'identity-unlinked'|'identity-inactive'|'identity-unavailable'} code */
  constructor(code) {
    super(code);
    this.name = 'IdentityResolutionError';
    this.code = code;
  }
}

/**
 * Experimental server-only contract, not registered in any route.
 * lookupIdentity must read an existing mapping and current account status
 * together. It must not create, link or reactivate accounts as a side effect.
 * The returned userId does not grant any workspace permissions.
 * @param {PrincipalDependencies} dependencies
 * @returns {(credential: unknown) => Promise<Principal & {expiresAt: number}>}
 */
export function createExpiringPrincipalResolver({ issuer, verifyCredential, lookupIdentity, now = Date.now }) {
  if (typeof issuer !== 'string' || !issuer || issuer !== issuer.trim() ||
      typeof verifyCredential !== 'function' || typeof lookupIdentity !== 'function' ||
      typeof now !== 'function') {
    throw new Error('Invalid identity adapter configuration');
  }

  return async credential => {
    if (typeof credential !== 'string' || !credential.trim()) {
      throw new IdentityResolutionError('invalid-credential');
    }
    /** @type {VerifiedIdentity | null} */
    let proof;
    try {
      proof = await verifyCredential(credential);
    } catch {
      throw new IdentityResolutionError('identity-unavailable');
    }
    // Exact issuer and opaque subject: do not lowercase, trim or match email.
    if (!proof || proof.issuer !== issuer || typeof proof.subject !== 'string' ||
        !proof.subject.trim() || !Number.isSafeInteger(proof.expiresAt) ||
        !Number.isFinite(now()) || proof.expiresAt <= now()) {
      throw new IdentityResolutionError('invalid-credential');
    }
    /** @type {IdentityMapping | null} */
    let mapping;
    try {
      mapping = await lookupIdentity(issuer, proof.subject);
    } catch {
      throw new IdentityResolutionError('identity-unavailable');
    }
    // A session may expire during the database lookup.
    const checkedAt = now();
    if (!Number.isFinite(checkedAt) || proof.expiresAt <= checkedAt) {
      throw new IdentityResolutionError('invalid-credential');
    }
    if (!mapping) throw new IdentityResolutionError('identity-unlinked');
    if (mapping.active !== true) throw new IdentityResolutionError('identity-inactive');
    if (typeof mapping.userId !== 'string' || !mapping.userId.trim()) {
      throw new IdentityResolutionError('identity-unavailable');
    }
    return { userId: mapping.userId, expiresAt: proof.expiresAt };
  };
}

/** Preserve the existing principal-only contract for record routes.
 * @param {PrincipalDependencies} dependencies
 * @returns {(credential: unknown) => Promise<Principal>}
 */
export function createPrincipalResolver(dependencies) {
  const resolve = createExpiringPrincipalResolver(dependencies);
  return async credential => {
    const { userId } = await resolve(credential);
    return { userId };
  };
}
