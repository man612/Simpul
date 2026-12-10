import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { postgresWorkspace } from '../server/postgres-workspace.mjs';
import { installRecordSyncSchema } from '../server/record-sync-schema.mjs';
import { postgresRecordSync } from '../server/record-sync.mjs';
import { recordSyncRoutes } from '../server/record-sync-api.mjs';
import { planWorkspace } from '../server/migration/workspace-plan.mjs';
import { migrationFixture } from './migration-fixture.mjs';
import { seedIdentityFixture, assertIdentityFixture } from './identity-db.mjs';
import { testScopedRecords } from './scoped-record-db.mjs';

const encode = value => JSON.parse(JSON.stringify(value));
const change = (record, expectedVersion = null) => ({ id: record.id, expectedVersion, record });
const remove = (id, expectedVersion) => ({ id, expectedVersion, record: null });

async function failInsert(pool, table, run) {
  // Only test-owned tables are passed by this file. The trigger aborts after earlier writes in the transaction.
  await pool.query(`
    CREATE FUNCTION qa_fail_sync() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'synthetic write interruption'; END $$;
    CREATE TRIGGER qa_fail_sync BEFORE INSERT ON ${table}
      FOR EACH ROW EXECUTE FUNCTION qa_fail_sync()
  `);
  try {
    await assert.rejects(run, /synthetic write interruption/);
  } finally {
    await pool.query(`DROP TRIGGER qa_fail_sync ON ${table}; DROP FUNCTION qa_fail_sync()`);
  }
}

async function counts(pool) {
  const { rows: [result] } = await pool.query(`
    SELECT (SELECT count(*)::int FROM workspace_record_state) AS state,
           (SELECT count(*)::int FROM workspace_record) AS records,
           (SELECT count(*)::int FROM workspace_record_blob) AS blobs,
           (SELECT count(*)::int FROM workspace_record_batch) AS batches
  `);
  return result;
}

export async function testRecordSync(pool, newPool, _connectionInfo, restoreBackup) {
  const legacy = await postgresWorkspace(pool);
  const initial = migrationFixture().data;
  const source = encode(await legacy.write(0, initial));
  const { manifest } = planWorkspace(source);
  await installRecordSyncSchema(pool);
  await installRecordSyncSchema(pool);
  const repository = postgresRecordSync(pool, { rehearsal: true });
  await assert.rejects(repository.snapshot(), /workspace-not-staged/);
  await assert.rejects(repository.stage(0), /source-revision-changed/);

  await failInsert(pool, 'workspace_record', () => repository.stage(source.revision));
  assert.deepEqual(await counts(pool), { state: 0, records: 0, blobs: 0, batches: 0 });
  assert.deepEqual(encode(await legacy.read()), source);
  const staged = await Promise.all([repository.stage(source.revision), repository.stage(source.revision)]);
  assert.deepEqual(staged.map(result => result.alreadyStaged).sort(), [false, true]);

  const before = await repository.snapshot();
  assert.equal(before.cursor, 0);
  assert.equal(before.sourceRevision, source.revision);
  assert.equal(before.sourceHash, manifest.sourceHash);
  assert.deepEqual(before.records, initial.map((record, position) => ({ id: record.id, version: 1, position, record })));
  const baselineCounts = { state: 1, records: initial.length, blobs: Object.keys(manifest.blobs).length, batches: 0 };
  assert.deepEqual(await counts(pool), baselineCounts);
  console.log('STAGE PASS: legacy revision fence, interrupted transaction, concurrent retry, ordered rows and exact files');

  const note = initial.find(record => record.kind === 'note' && !record.attachments?.length);
  const camera = initial.find(record => record.kind === 'device');
  const updated = { ...note, notes: 'one changed record', metadata: { future: [null, false, 0] } };
  const payload = { operationId: 'qa-edit', changes: [change(updated, 1)] };
  const draftWithFile = {
    id: 'qa-new', kind: 'note', name: 'New synthetic file',
    attachments: [
      { type: 'text/plain', url: 'data:text/plain;base64,YXQtb21pYw==', name: 'one.txt' },
      { type: 'text/plain', url: 'data:text/plain;BASE64,YXQtb21pYw==', name: 'two.txt' },
    ],
  };
  const batch = { operationId: 'qa-atomic', changes: [change(draftWithFile), remove(camera.id, 1)] };
  await failInsert(pool, 'workspace_record_batch', () => repository.apply(batch));
  assert.deepEqual(await counts(pool), baselineCounts);
  assert.deepEqual(await repository.snapshot(), before);

  const app = Fastify({ bodyLimit: 25 * 1024 * 1024 });
  await app.register(recordSyncRoutes, { repository });
  const post = body => app.inject({ method: 'POST', url: '/api/records/operations', payload: body });
  const getRecord = id => app.inject('/api/records/item?id=' + encodeURIComponent(id));
  const getFeed = async (after, limit) => {
    const response = await app.inject('/api/records/changes?after=' + after + '&limit=' + limit);
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.headers['cache-control'], 'no-store');
    return response.json();
  };
  try {
    const wrongSource = await post({ ...payload, sourceHash: '0'.repeat(64) });
    assert.equal(wrongSource.statusCode, 409);
    assert.equal(wrongSource.json().error, 'workspace-source-changed');
    const edit = await post(payload);
    assert.equal(edit.statusCode, 200, edit.body);
    const ack = edit.json();
    const edited = await getRecord(note.id);
    assert.equal(edited.statusCode, 200);
    assert.deepEqual(edited.json(), {
      id: note.id, version: 2, position: initial.indexOf(note), record: updated,
    });
    assert.equal((await getRecord('missing')).statusCode, 404);
    assert.deepEqual(ack, { cursor: 1, versions: [{ id: note.id, version: 2 }] });
    const editBytes = Buffer.byteLength(JSON.stringify(payload));
    const snapshotBytes = Buffer.byteLength(JSON.stringify(initial));
    assert.ok(editBytes < snapshotBytes / 100, 'A one-record request should contain only the changed record');

    const reordered = { ...payload, changes: [{ record: updated, expectedVersion: 1, id: note.id }] };
    assert.deepEqual((await post(reordered)).json(), ack);
    const changedReplay = await post({ ...payload, changes: [change({ ...updated, notes: 'different' }, 1)] });
    assert.equal(changedReplay.statusCode, 409);
    assert.equal(changedReplay.json().error, 'operation-id-reused');
    const invalid = await post({ operationId: 'invalid', changes: [change(updated, 2), change(updated, 2)] });
    assert.equal(invalid.statusCode, 400);
    assert.equal((await app.inject('/api/records/changes?after=99')).statusCode, 409);

    const rejectedBatch = await post({ ...batch, changes: [change(draftWithFile), remove(camera.id, 99)] });
    assert.equal(rejectedBatch.statusCode, 409);
    assert.deepEqual(rejectedBatch.json(), {
      error: 'record-version-conflict', conflicts: [{ id: camera.id, version: 1, deleted: false }],
    });
    assert.deepEqual(await counts(pool), { ...baselineCounts, batches: 1 });
    const committed = await post(batch);
    assert.equal(committed.statusCode, 200, committed.body);
    assert.deepEqual(committed.json(), {
      cursor: 2, versions: [{ id: draftWithFile.id, version: 1 }, { id: camera.id, version: 2 }],
    });
    assert.deepEqual(await counts(pool), { state: 1, records: initial.length + 1, blobs: baselineCounts.blobs + 1, batches: 2 });
    const oldPage = await getFeed(0, 1);
    assert.deepEqual([oldPage.head, oldPage.cursor, oldPage.batches.length], [2, 1, 1]);
    assert.deepEqual(oldPage.batches[0].changes[0].record, updated);
    const { rows: [stored] } = await pool.query(
      'SELECT payload, files FROM workspace_record WHERE workspace_id = $1 AND record_id = $2',
      ['local', draftWithFile.id],
    );
    assert.ok(stored.payload.attachments.every(file => !Object.hasOwn(file, 'url')));
    assert.equal(stored.files.length, 2);
    assert.equal(stored.files[0].hash, stored.files[1].hash);
    const nextPage = await getFeed(1, 1);
    assert.deepEqual([nextPage.head, nextPage.cursor, nextPage.batches.length], [2, 2, 1]);
    assert.deepEqual(nextPage.batches[0].changes.map(record => record.record), [draftWithFile, null]);
    assert.deepEqual((await getRecord(camera.id)).json(), {
      id: camera.id, version: 2, position: initial.indexOf(camera), record: null,
    });
    assert.deepEqual(await getFeed(2, 1), { head: 2, sourceHash: manifest.sourceHash, cursor: 2, batches: [] });
    assert.equal((await post({ operationId: 'qa-blind-recreate', changes: [change(camera)] })).statusCode, 409);

    const requests = ['one', 'two'].map(label => post({
      operationId: 'qa-race-' + label, changes: [change({ ...updated, notes: label }, 2)],
    }));
    const statuses = (await Promise.all(requests)).map(result => result.statusCode).sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.equal((await repository.snapshot()).cursor, 3);

    const unique = n => ({ id: 'qa-disjoint-' + n, kind: 'note', name: 'Concurrent create' });
    const different = await Promise.all([1, 2].map(n => post({
      operationId: 'qa-disjoint-' + n, changes: [change(unique(n))],
    })));
    assert.deepEqual(different.map(result => result.statusCode), [200, 200]);
    assert.deepEqual(different.map(result => result.json().cursor).sort(), [4, 5]);

    const largeNote = 'a'.repeat(2100000);
    for (const n of [1, 2]) {
      const large = await post({
        operationId: 'qa-large-' + n,
        changes: [change({ id: 'qa-large-' + n, kind: 'note', name: 'Large synthetic payload', notes: largeNote })],
      });
      assert.equal(large.statusCode, 200, large.body);
    }
    const bounded = await getFeed(5, 20);
    assert.deepEqual([bounded.head, bounded.cursor, bounded.batches.length], [7, 6, 1]);
    const snapshotResponse = await app.inject('/api/records/snapshot');
    assert.equal(snapshotResponse.statusCode, 200, snapshotResponse.body.slice(0, 100));
    const final = snapshotResponse.json();
    assert.equal(final.records.find(record => record.id === camera.id).record, null);
    const replayed = await repository.stage(source.revision);
    assert.deepEqual([replayed.alreadyStaged, replayed.cursor], [true, 7]);
    assert.deepEqual(encode(await legacy.read()), source);
    console.log('SYNC API PASS: replay, rollback, conflicts, concurrency, tombstones, atomic/keyset pages and blob dedup');
    console.log('One-record request', editBytes, 'bytes vs', snapshotBytes, 'bytes for the fixture array');

    const reconnect = newPool();
    try {
      const reopened = postgresRecordSync(reconnect, { rehearsal: true });
      assert.deepEqual(await reopened.snapshot(), final);
      assert.deepEqual(await reopened.apply(payload), ack);
      assert.deepEqual(await reopened.changesSince(1, 1), { ...nextPage, head: final.cursor });
    } finally {
      await reconnect.end();
    }

    await seedIdentityFixture(pool);
    const restored = await restoreBackup();
    try {
      await assertIdentityFixture(restored);
      console.log('IDENTITY RESTORE PASS: pre-linked identities and membership decisions preserved by pg_dump/pg_restore');
      const restoredRepository = postgresRecordSync(restored, { rehearsal: true });
      assert.deepEqual(await restoredRepository.snapshot(), final);
      assert.deepEqual(await restoredRepository.changesSince(1, 1), { ...nextPage, head: final.cursor });
      assert.deepEqual(await restoredRepository.apply(payload), ack);
      const restoredLegacy = await postgresWorkspace(restored);
      assert.deepEqual(encode(await restoredLegacy.read()), source);

      // A disconnected reader can rebuild from its old snapshot by applying every committed batch.
      const replica = new Map(before.records.map(record => [record.id, record]));
      let cursor = before.cursor;
      while (cursor < final.cursor) {
        const page = await restoredRepository.changesSince(cursor, 2);
        assert.ok(page.cursor > cursor);
        for (const batch of page.batches) {
          for (const entry of batch.changes) replica.set(entry.id, entry);
        }
        cursor = page.cursor;
      }
      assert.deepEqual([...replica.values()].sort((a, b) => a.position - b.position), final.records);
      assert.deepEqual(await restoredRepository.apply({
        operationId: 'qa-recover-camera', changes: [change(camera, 2)],
      }), { cursor: 8, versions: [{ id: camera.id, version: 3 }] });
      assert.deepEqual(await restoredRepository.readRecord(camera.id), {
        id: camera.id, version: 3, position: initial.indexOf(camera), record: camera,
      });

      // Pause a real read transaction immediately after its authority SELECT,
      // commit a write on another pooled connection, then resume the read.
      // The earlier read must retain its original snapshot; a new read sees
      // the committed update. This uses only the restored synthetic database.
      let injected = false;
      const readPool = {
        async connect() {
          const client = await restored.connect();
          return {
            async query(sql, params) {
              const result = await client.query(sql, params);
              if (!injected && sql.includes('FROM workspace WHERE id = $1')) {
                injected = true;
                await restoredRepository.apply({
                  operationId: 'qa-read-snapshot-race',
                  changes: [change({ ...camera, notes: 'committed during read' }, 3)],
                });
              }
              return result;
            },
            release(discard) { client.release(discard); },
          };
        },
      };
      const reader = postgresRecordSync(readPool, { rehearsal: true });
      const earlier = await reader.readRecord(camera.id);
      assert.equal(injected, true);
      assert.equal(earlier.version, 3);
      assert.deepEqual(earlier.record, camera);
      assert.equal((await restoredRepository.readRecord(camera.id)).version, 4);
      assert.equal((await restoredRepository.readRecord(camera.id)).record.notes, 'committed during read');
      const feed = await reader.changesSince(8, 1);
      assert.equal(feed.cursor, 9);
      assert.equal(feed.batches[0].changes[0].version, 4);
      console.log('READ CONSISTENCY PASS: authority, record and feed share a repeatable read snapshot');
      await testScopedRecords(restored);
    } finally {
      await restored.end();
    }
    const advanced = await legacy.write(source.revision, initial);
    await assert.rejects(repository.stage(source.revision), /source-revision-changed/);
    await assert.rejects(repository.stage(advanced.revision), /staged-source-differs/);
    assert.deepEqual(await repository.snapshot(), final);
    console.log('RECOVERY PASS: new connection and pg_dump/pg_restore preserved legacy data, records, blobs, tombstones, cursor and replay receipt');
  } finally {
    await app.close();
  }
}
