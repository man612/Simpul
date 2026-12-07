import assert from 'node:assert/strict';

export async function testWorkspaceApi({ app, database }, initialData) {
  const health = await app.inject('/api/health');
  assert.deepEqual(health.json(), { ok: true, database });
  const read = await app.inject('/api/workspace');
  assert.equal(read.statusCode, 200);
  assert.equal(read.headers['cache-control'], 'no-store');
  const { revision, data } = read.json();
  assert.deepEqual(data, initialData);

  const put = (payload) => app.inject({ method: 'PUT', url: '/api/workspace', payload });
  const record = { id: 'qa-api', kind: 'note', name: 'Catatan sintetis', legacy: { preserved: [0, null] } };
  assert.equal((await put({ revision, data: [{ id: 'qa-missing' }] })).statusCode, 400);
  assert.equal((await put({ revision, data: [record, record] })).statusCode, 400);
  assert.equal((await app.inject('/api/workspace')).json().revision, revision);
  const results = await Promise.all([
    put({ revision, data: [...data, record] }),
    put({ revision, data: [...data, { ...record, name: 'Catatan sintetis 2' }] }),
  ]);
  assert.deepEqual(results.map(result => result.statusCode).sort(), [200, 409]);
  const saved = results.find(result => result.statusCode === 200).json();
  assert.equal(saved.revision, revision + 1);
  assert.deepEqual(saved.data.at(-1).legacy, record.legacy);
  assert.deepEqual((await app.inject('/api/workspace')).json(), saved);
  assert.equal((await app.inject('/api/unknown')).statusCode, 404);
  assert.equal((await app.inject('/api/test-instance')).statusCode, 404);
  console.log('API PASS: validation, duplicate IDs, concurrent revision conflict, unknown fields and readback');
  return saved;
}
