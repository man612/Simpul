// Server-only configuration. Never expose DATABASE_URL through Vite or logs.
export function readServerConfig(env) {
  const databaseUrl = env.DATABASE_URL;
  if (typeof databaseUrl !== 'string' || !databaseUrl || databaseUrl !== databaseUrl.trim()) {
    throw new Error('DATABASE_URL must be an explicit PostgreSQL connection URL.');
  }
  try {
    const parsed = new URL(databaseUrl);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname || parsed.pathname.length < 2 || parsed.hash) {
      throw new Error('invalid URL');
    }
  } catch {
    // Do not propagate URL parser errors: they may contain credentials.
    throw new Error('DATABASE_URL must be an explicit PostgreSQL connection URL.');
  }

  const host = env.SIMPUL_BIND_HOST ?? '127.0.0.1';
  if (!['127.0.0.1', '::1', '0.0.0.0'].includes(host)) {
    throw new Error('SIMPUL_BIND_HOST must be 127.0.0.1, ::1 or explicit container bind 0.0.0.0.');
  }
  const rawPort = env.SIMPUL_PORT ?? '4290';
  if (typeof rawPort !== 'string' || !/^[0-9]{1,5}$/.test(rawPort) ||
      Number(rawPort) < 1 || Number(rawPort) > 65535) {
    throw new Error('SIMPUL_PORT must be an integer from 1 to 65535.');
  }

  // Preserve the original connection string, including provider TLS options.
  return { databaseUrl, host, port: Number(rawPort) };
}
