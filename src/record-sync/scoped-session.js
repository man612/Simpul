import { createRecordApi } from './record-api.js';
import { openRecordWorkspace } from './record-store.js';
import { syncRecords } from './session.js';
import { createScopedPreview } from './scoped-preview.js';
import { validateFeed } from './incoming-records.js';

// Rehearsal only. A trusted caller must establish deployment and identity.
// Persist only the stable partition, never the credential or session lifetime.
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const credentialPattern = /^[A-Za-z0-9._~+/-]+=*$/;

export function offlineScope({ deploymentId, accountId, workspaceId }) {
  for (const value of [deploymentId, accountId, workspaceId]) {
    if (typeof value !== 'string' || !idPattern.test(value) || value !== value.trim()) {
      throw new Error('Invalid offline scope');
    }
  }
  if (workspaceId === 'local') throw new Error('Local workspace is not an authenticated scope');
  const key = JSON.stringify([deploymentId, accountId, workspaceId]);
  return Object.freeze({ deploymentId, accountId, workspaceId, key, databaseName: 'simpul-scoped-records-v1:' + key });
}

export async function openScopedSession(identity, credential, { fetcher = globalThis.fetch } = {}) {
  const scope = offlineScope(identity);
  if (typeof credential !== 'string' || credential.length > 8185 || credential !== credential.trim()
      || !credentialPattern.test(credential)) throw new Error('Invalid rehearsal credential');
  const locks = globalThis.navigator?.locks;
  if (!locks?.request) throw new Error('Scoped sync requires Web Locks');
  const lifetime = new AbortController();
  const guard = () => lifetime.signal.throwIfAborted();
  const raw = await openRecordWorkspace(scope.databaseName, { scopeKey: scope.key });
  const active = new Set();
  let closing = null;
  let syncing = null;
  // Every read and write is pinned to this handle. A started transaction may
  // commit in its OLD partition; close must never delete unacknowledged data.
  function bound(method, ...args) {
    guard();
    const work = Promise.resolve(raw[method](...args));
    active.add(work);
    return work.then(value => { guard(); return value; }).finally(() => active.delete(work));
  }
  const store = Object.fromEntries(['state', 'view', 'mutate', 'resolve', 'prepare',
    'acknowledge', 'reject', 'applyPage', 'cachedFile', 'cacheFile',
    'readDraft', 'writeDraft', 'discardDraft'].map(method =>
    [method, (...args) => bound(method, ...args)]));
  store.initialize = snapshot => bound('initialize', snapshot, null);

  async function fetchFile(path, options = {}) {
    guard();
    const headers = new Headers(options.headers);
    headers.set('Authorization', 'Bearer ' + credential);
    headers.set('X-Simpul-Account', scope.accountId);
    headers.set('X-Simpul-Workspace', scope.workspaceId);
    const response = await fetcher(path, { ...options, headers, cache: 'no-store',
      credentials: 'omit', redirect: 'error',
      signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(12000), ...(options.signal ? [options.signal] : [])]) });
    guard();
    if (response.status === 401 || response.status === 403) {
      lifetime.abort(new Error('Scoped session denied'));
      throw Object.assign(new Error('Scoped session denied'), { status: response.status });
    }
    return response;
  }
  async function jsonRequest(path, options) {
    const response = await fetchFile(path, options);
    const body = await response.json().catch(error => {
      guard();
      if (response.ok) throw error;
      return {};
    });
    guard();
    if (!response.ok) throw Object.assign(new Error(body.error || 'Server tidak tersedia'), { status: response.status });
    return body;
  }
  async function request(path, options) {
    const body = await jsonRequest('/api/records/' + path, options);
    if (path.startsWith('changes?')) {
      // Reject a foreign generation BEFORE reconstructEntries can read/cache files.
      const { sourceHash } = await store.state();
      guard();
      if (!sourceHash || body.sourceHash !== sourceHash) throw new Error('Sumber sinkronisasi berubah.');
    }
    return body;
  }
  const api = createRecordApi(request, fetchFile, { signal: lifetime.signal });
  api.verifySource = async (cursor, sourceHash) => {
    const page = await request('changes?files=separate&after=' + cursor);
    validateFeed(cursor, page);
    if (page.sourceHash !== sourceHash || !Number.isSafeInteger(page.head) || page.head < cursor) {
      throw new Error('Sumber sinkronisasi berubah.');
    }
  };
  async function readMode() {
    const mode = await jsonRequest('/api/workspace/mode');
    guard();
    if (mode.mode !== 'records' && mode.mode !== 'legacy') throw new Error('Invalid workspace mode');
    // Observation only: never select a local workspace or reconcile legacy data.
    return { mode: mode.mode, rollbackCursor: mode.rollbackCursor ?? null, rollbackSource: mode.rollbackSource ?? null };
  }
  const readThumbnail = createScopedPreview(fetchFile, lifetime.signal);
  function sync() {
    guard();
    if (!syncing) {
      // Serialize only this stable partition across tabs; local edits still use
      // IndexedDB transactions, and other account/workspace scopes remain independent.
      syncing = locks.request('simpul-sync-v1:' + scope.key, { signal: lifetime.signal }, async () => {
        guard();
        await syncRecords(store, api);
      }).finally(() => { syncing = null; });
    }
    return syncing;
  }
  function close() {
    lifetime.abort();
    if (!closing) {
      // Network fakes or a server may ignore abort. Do not wait on network;
      // the guard prevents future transactions and stale results.
      closing = Promise.allSettled([...active]).then(() => raw.close());
    }
    return closing;
  }
  return Object.freeze({ scope, view: store.view, mutate: store.mutate, resolve: store.resolve,
    readDraft: store.readDraft, writeDraft: store.writeDraft, discardDraft: store.discardDraft,
    readMode, readThumbnail, sync, close });
}
