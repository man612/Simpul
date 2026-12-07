// Legacy non-negative numeric coercion. Preserve existing input semantics.
export const num = value => Math.max(0, Number(value) || 0);
