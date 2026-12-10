// Test-only recovery for one evidenced initial browser transport interruption.
// Never retry an offline write, sync operation, failed install, or arbitrary timeout.
export function canRetryShellBootstrap(attempt, state, evidence) {
  if (attempt !== 0 || state?.secureContext !== true || state.controlled !== false) return false;
  if (state.installing !== null || state.waiting !== null || state.active !== null) return false;
  if (state.cacheCount !== 0) return false;
  const { audit, events } = evidence ?? {};
  if (!audit || audit.unavailable !== false || !(audit.expected > 0)) return false;
  if (!Array.isArray(audit.failed) || audit.failed.length !== 0) return false;
  if (!Array.isArray(events)) return false;
  const failures = events.filter((event) => event.kind === 'browser-failed');
  if (failures.some((event) => event.error !== 'net::ERR_NETWORK_CHANGED')) return false;
  if (events.some((event) => event.kind === 'worker-error')) return false;
  return failures.some((event) => event.path === '/registerSW.js' && event.worker === false);
}
