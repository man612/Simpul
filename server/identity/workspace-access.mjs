/** @typedef {{userId: string}} Principal */
/** @typedef {{role: string, active: boolean}} Membership */
/** @typedef {(userId: string, workspaceId: string) => Promise<Membership | null>} LookupMembership */

export class WorkspaceAccessError extends Error {
  /** @param {'access-denied'|'access-unavailable'} code */
  constructor(code) {
    super(code);
    this.name = 'WorkspaceAccessError';
    this.code = code;
  }
}

/**
 * Experimental coarse-grained workspace policy. The principal MUST originate
 * from trusted server authentication, never a request body or decoded token.
 * Membership is read from the authoritative store; client roles are ignored.
 * No object/project-level access, permission administration or route wiring.
 * @param {LookupMembership} lookupMembership
 * @returns {(principal: Principal | null | undefined, workspaceId: unknown, action: unknown) => Promise<void>}
 */
export function createWorkspaceAccess(lookupMembership) {
  if (typeof lookupMembership !== 'function') {
    throw new Error('Invalid workspace access configuration');
  }

  return async (principal, workspaceId, action) => {
    const userId = principal?.userId;
    if (typeof userId !== 'string' || !userId.trim() ||
        typeof workspaceId !== 'string' || !workspaceId.trim() ||
        (action !== 'read' && action !== 'write')) {
      throw new WorkspaceAccessError('access-denied');
    }

    /** @type {Membership | null} */
    let membership;
    try {
      membership = await lookupMembership(userId, workspaceId);
    } catch {
      throw new WorkspaceAccessError('access-unavailable');
    }

    if (membership?.active !== true ||
        (membership.role !== 'owner' && membership.role !== 'editor' &&
          !(membership.role === 'viewer' && action === 'read'))) {
      throw new WorkspaceAccessError('access-denied');
    }
  };
}
