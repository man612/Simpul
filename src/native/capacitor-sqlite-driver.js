const chunkBytes = 64 * 1024;
// Kept standalone for direct execution of this exact module in androidTest.
// Limits mirror ScopedRecordGateway / ScopedFileCache and record-sync contract.
const fileLimit = 25 * 1024 * 1024;
const messageLimit = 1024 * 1024;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hashPattern = /^[a-f0-9]{64}$/;
const nativeCodes = ['session-closed', 'session-busy', 'invalid-command', 'operation-failed'];
const failure = (code) => Object.assign(Error(code), { code });
const bytes = (value) => new TextEncoder().encode(value).byteLength;
const fits = (value) => value.length <= messageLimit && bytes(value) <= messageLimit;
const exact = (value, keys) =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
const textOrNull = (value) => value === null || (typeof value === 'string' && value.length > 0);
const validHash = (hash) => typeof hash === 'string' && hashPattern.test(hash);
async function digest(data) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
function encodeChunk(part) {
  let binary = '';
  for (let i = 0; i < part.length; i += 8192)
    binary += String.fromCharCode(...part.subarray(i, i + 8192));
  return btoa(binary);
}

// Unmounted adapter: the trusted owner supplies an already-bound plugin and
// account lifetime. Closing this JS handle does NOT close the native owner.
export function createCapacitorSqliteDriver({ plugin, session, signal, page = globalThis.window }) {
  if (
    typeof plugin?.command !== 'function' ||
    typeof session !== 'string' ||
    !uuid.test(session) ||
    !(signal instanceof AbortSignal)
  )
    throw failure('invalid-session');
  const send = plugin.command.bind(plugin);
  const lifetime = new AbortController();
  let closedError;
  const guard = () => {
    if (closedError) throw closedError;
  };
  let busy = false;
  // Keep the first sanitized cause. Native WebView abort messages vary and
  // must not replace the actual rejection with a generic cancellation.
  function closeWith(code) {
    if (closedError) return;
    closedError = Object.assign(Error(code), { name: 'AbortError', code });
    lifetime.abort(closedError);
    signal.removeEventListener('abort', invalidate);
    page?.removeEventListener('pagehide', onPageHide);
  }
  function invalidate() {
    closeWith('session-closed');
  }
  const onPageHide = () => closeWith('document-closed');
  signal.addEventListener('abort', invalidate, { once: true });
  page?.addEventListener('pagehide', onPageHide, { once: true });
  if (signal.aborted) invalidate();

  async function command(request) {
    guard();
    const message = JSON.stringify(request);
    if (!fits(message)) throw failure('invalid-command');
    let timer;
    let onAbort;
    try {
      const stopped = new Promise((_, reject) => {
        onAbort = () => reject(closedError);
        lifetime.signal.addEventListener('abort', onAbort, { once: true });
        timer = setTimeout(() => closeWith('command-timeout'), 30000);
      });
      const pending = Promise.resolve().then(() => {
        guard();
        return send({ session, message });
      });
      const result = await Promise.race([pending, stopped]);
      guard();
      if (
        !result ||
        typeof result !== 'object' ||
        Array.isArray(result) ||
        !fits(JSON.stringify(result))
      ) {
        closeWith('invalid-response');
        guard();
      }
      return result;
    } catch (error) {
      guard();
      if (error?.code === 'session-closed') invalidate();
      else if (!nativeCodes.includes(error?.code)) closeWith('transport-failed');
      guard();
      throw failure(error.code);
    } finally {
      clearTimeout(timer);
      lifetime.signal.removeEventListener('abort', onAbort);
    }
  }
  function requireReply(condition) {
    if (!condition) {
      closeWith('invalid-response');
      guard();
    }
  }
  async function run(operation) {
    guard();
    if (busy) throw failure('session-busy');
    busy = true;
    try {
      const value = await operation();
      guard();
      return value;
    } finally {
      busy = false;
      guard();
    }
  }
  async function empty(request) {
    requireReply(exact(await command(request), []));
  }
  async function transfer(operation) {
    let token;
    try {
      return await operation((value) => {
        requireReply(typeof value === 'string' && uuid.test(value));
        token = value;
        return token;
      });
    } catch (error) {
      if (token && !closedError) {
        try {
          await empty({ op: 'abort', token });
        } catch {
          closeWith('transfer-cleanup-failed');
        }
      } else if (!['session-busy', 'invalid-command'].includes(error?.code)) {
        closeWith('transfer-failed');
      }
      throw error;
    }
  }
  return Object.freeze({
    signal: lifetime.signal,
    invalidate,
    close: invalidate,
    snapshot: () =>
      run(async () => {
        const result = await command({ op: 'snapshot' });
        requireReply(
          exact(result, ['token', 'rows']) &&
            textOrNull(result.token) &&
            Array.isArray(result.rows) &&
            result.rows.length <= 1024 &&
            result.rows.every((row) => exact(row, ['bucket', 'key', 'payload'])),
        );
        return result;
      }),
    commit: (expected, changes) =>
      run(async () => {
        if (!Array.isArray(changes) || changes.length < 1 || changes.length > 1024)
          throw failure('invalid-command');
        const result = await command({ op: 'commit', expected, changes });
        requireReply(exact(result, ['committed']) && typeof result.committed === 'boolean');
        return result.committed;
      }),
    readDraft: (key) =>
      run(async () => {
        const result = await command({ op: 'readDraft', key });
        requireReply(exact(result, ['payload']) && textOrNull(result.payload));
        return result.payload;
      }),
    commitDraft: (key, expected, payload) =>
      run(async () => {
        const result = await command({ op: 'commitDraft', key, expected, payload });
        requireReply(exact(result, ['committed']) && typeof result.committed === 'boolean');
        return result.committed;
      }),
    writeFile: (hash, source) =>
      run(async () => {
        if (!validHash(hash) || !(source instanceof Uint8Array) || source.length > fileLimit)
          throw failure('invalid-command');
        const data = Uint8Array.from(source);
        if ((await digest(data)) !== hash) throw failure('invalid-command');
        guard();
        await transfer(async (acceptToken) => {
          const result = await command({ op: 'beginWrite', hash, size: data.length });
          requireReply(exact(result, ['token']));
          const token = acceptToken(result.token);
          for (let offset = 0; offset < data.length; offset += chunkBytes) {
            const part = data.subarray(offset, offset + chunkBytes);
            const encoded = encodeChunk(part);
            await empty({ op: 'append', token, offset, data: encoded });
          }
          await empty({ op: 'finishWrite', token });
        });
      }),
    readFile: (hash) =>
      run(async () => {
        if (!validHash(hash)) throw failure('invalid-command');
        return transfer(async (acceptToken) => {
          const result = await command({ op: 'beginRead', hash });
          if (exact(result, ['found']) && result.found === false) return null;
          requireReply(
            exact(result, ['found', 'token', 'size']) &&
              result.found === true &&
              Number.isInteger(result.size) &&
              result.size >= 0 &&
              result.size <= fileLimit,
          );
          const token = acceptToken(result.token);
          const data = new Uint8Array(result.size);
          for (let offset = 0; offset < data.length; offset += chunkBytes) {
            const part = await command({ op: 'read', token, offset });
            requireReply(
              exact(part, ['data']) &&
                typeof part.data === 'string' &&
                part.data.length === Math.ceil(Math.min(chunkBytes, data.length - offset) / 3) * 4,
            );
            const decoded = atob(part.data);
            requireReply(
              btoa(decoded) === part.data &&
                decoded.length === Math.min(chunkBytes, data.length - offset),
            );
            for (let i = 0; i < decoded.length; i++) data[offset + i] = decoded.charCodeAt(i);
          }
          await empty({ op: 'finishRead', token });
          requireReply((await digest(data)) === hash);
          return data;
        });
      }),
  });
}
