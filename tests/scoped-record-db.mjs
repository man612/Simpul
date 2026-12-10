import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { testAuthenticatedApi } from './authenticated-api-db.mjs';
import { postgresScopedRecordSyncForRehearsal } from '../server/record-sync.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const alpha = 'qa-scope-alpha';
const beta = 'qa-scope-beta';
const sourceA = digest('synthetic-alpha-source');
const sourceB = digest('synthetic-beta-source');
const owner = { userId: 'qa-owner' };
const other = { userId: 'qa-other' };
const viewer = { userId: 'qa-viewer' };
const change = (name, expectedVersion = null) => ({
  id: 'same-id', expectedVersion, record: { id: 'same-id', kind: 'note', name },
});
const request = (sourceHash, name, expectedVersion = null) => ({
  operationId: 'same-operation', sourceHash, changes: [change(name, expectedVersion)],
});
const deny = promise => assert.rejects(promise, error => error.code === 'access-denied');
const missing = (promise, message) => assert.rejects(promise, error => error.statusCode === 404 && error.message === message);

// Restored disposable DB only. Seed empty record generations explicitly;
// deliberately do not generalize the legacy local-only migration planner.
export async function testScopedRecords(db) {
  for (const [workspace, source] of [[alpha, sourceA], [beta, sourceB]]) {
    await db.query("INSERT INTO workspace(id,revision,data) VALUES ($1,0,'[]')", [workspace]);
    await db.query(
      'INSERT INTO workspace_record_state(workspace_id,source_revision,source_hash,next_position) VALUES ($1,0,$2,0)',
      [workspace, source],
    );
    await db.query("UPDATE workspace SET sync_authority='records' WHERE id=$1", [workspace]);
  }
  await db.query(`
    INSERT INTO simpul_workspace_membership(workspace_id,user_id,role,active) VALUES
      ($1,'qa-owner','owner',true), ($1,'qa-viewer','viewer',true),
      ($2,'qa-other','editor',true)
  `, [alpha, beta]);

  const scoped = (workspaceId, principal) => postgresScopedRecordSyncForRehearsal(db, { workspaceId, principal });
  const a = scoped(alpha, owner), b = scoped(beta, other), v = scoped(alpha, viewer);
  const outsider = scoped(beta, owner);
  assert.throws(() => scoped(undefined, owner), /Explicit non-local/);
  assert.throws(() => scoped('local', owner), /Explicit non-local/);
  assert.throws(() => scoped(alpha, null), /Explicit non-local/);
  assert.deepEqual(Object.keys(a).sort(), ['apply','changesSince','file','mode','readRecord','snapshot','upload'].sort());
  assert.equal((await a.mode()).mode, 'records');
  assert.equal((await a.snapshot()).cursor, 0);
  const opA = request(sourceA, 'Alpha only');
  const opB = request(sourceB, 'Beta only');
  const expected = { cursor: 1, versions: [{ id: 'same-id', version: 1 }] };
  assert.deepEqual(await a.apply(opA), expected);
  assert.deepEqual(await b.apply(opB), expected);
  assert.deepEqual(await a.apply(opA), expected);
  assert.deepEqual(await b.apply(opB), expected);
  assert.equal((await v.readRecord('same-id')).record.name, 'Alpha only');
  assert.equal((await b.readRecord('same-id')).record.name, 'Beta only');
  assert.equal((await a.snapshot()).records[0].record.name, 'Alpha only');
  assert.equal((await b.changesSince(0, 20)).batches[0].changes[0].record.name, 'Beta only');
  assert.equal((await a.changesSince(0, 20)).batches[0].changes[0].record.name, 'Alpha only');
  await assert.rejects(a.apply(opB), /workspace-source-changed/);
  await deny(v.apply(opA)); // Even replay receipts need write permission.
  await deny(outsider.mode());
  await deny(outsider.snapshot());
  await deny(outsider.readRecord('same-id'));
  await deny(outsider.changesSince(0,20));
  await deny(outsider.apply(opB));

  const bytes = Buffer.from('alpha-private-file');
  const hash = digest(bytes);
  await a.upload(hash, bytes, sourceA);
  assert.deepEqual(await v.file(hash, 'raw'), bytes);
  assert.equal(await v.file(hash, 'head'), null);
  for (const variant of ['head','raw','thumbnail']) {
    await deny(outsider.file(hash, variant));
    await missing(b.file(hash, variant), 'file-not-found');
  }
  // Real synthetic raster, no customer file. A read grant must not mutate
  // the thumbnail cache; decoding runs after the read transaction closes.
  const image = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#345678' } }).png().toBuffer();
  const imageHash = digest(image);
  await a.upload(imageHash, image, sourceA);
  const thumb = await v.file(imageHash, 'thumbnail');
  assert.equal((await sharp(thumb).metadata()).format, 'webp');
  await missing(b.file(imageHash, 'thumbnail'), 'file-not-found');
  const {rows:[cache]} = await db.query(
    'SELECT thumbnail FROM workspace_record_blob WHERE workspace_id=$1 AND hash=$2', [alpha,imageHash],
  );
  assert.equal(cache.thumbnail, null);
  await testAuthenticatedApi(db,{alpha,beta,opA,opB,hash,imageHash,bytes,image,sourceA,sourceB});
  await deny(v.upload(hash, bytes, sourceA));
  await deny(outsider.upload(hash, bytes, sourceB));
  const attached = {
    operationId: 'attach', sourceHash: sourceB,
    changes: [{ ...change('Beta attachment', 1), record: { ...change('Beta attachment',1).record,
      attachments: [{name:'private.txt',type:'text/plain'}] },
      files: [{field:'url',index:0,hash,prefix:'data:text/plain;base64,'}] }],
  };
  // Use the canonical file-link shape from the local protocol. A known hash
  // does not permit linking bytes uploaded solely to another workspace.
  await assert.rejects(b.apply(attached), /file-not-uploaded/);
  await b.upload(hash, bytes, sourceB);
  assert.deepEqual(await b.file(hash,'raw'), bytes);
  assert.equal((await a.snapshot()).cursor,1);
  assert.equal((await b.snapshot()).cursor,1);
  assert.deepEqual(await b.apply(attached), { cursor: 2, versions: [{ id: 'same-id', version: 2 }] });
  assert.equal((await b.readRecord('same-id')).record.attachments[0].url, 'data:text/plain;base64,' + bytes.toString('base64'));
  assert.equal((await a.readRecord('same-id')).record.name, 'Alpha only');
  const split = await b.readRecord('same-id', true);
  assert.equal(split.files[0].hash, hash);
  assert.equal(split.record.attachments[0].url, undefined);
  await b.apply({ operationId: 'delete-beta', sourceHash: sourceB, changes: [{ id: 'same-id', expectedVersion: 2, record: null }] });
  assert.equal((await b.readRecord('same-id')).record, null);
  assert.equal((await a.readRecord('same-id')).record.name, 'Alpha only');

  // Verify the actual write transaction holds both membership and account
  // row locks. A competing UPDATE on either row must fail under a short
  // lock timeout. Use a second transaction and rollback; no timing sleeps.
  let locked = false;
  const probePool = {
    async connect() {
      const client = await db.connect();
      return {
        async query(sql, params) {
          const result = await client.query(sql, params);
          if (sql.includes('FOR SHARE OF m, u')) {
            assert.equal(locked, false);
            locked = true;
            for (const [statement, values] of [
              ['UPDATE simpul_workspace_membership SET active=false WHERE workspace_id=$1 AND user_id=$2', [alpha, owner.userId]],
              ['UPDATE simpul_user SET active=false WHERE id=$1', [owner.userId]],
            ]) {
              const contender = await db.connect();
              try {
                await contender.query('BEGIN');
                await contender.query("SET LOCAL lock_timeout = '200ms'");
                await assert.rejects(contender.query(statement, values), error => error.code === '55P03');
              } finally {
                try { await contender.query('ROLLBACK'); } finally { contender.release(); }
              }
            }
          }
          return result;
        },
        release(discard) { client.release(discard); },
      };
    },
  };
  const lockedWriter = postgresScopedRecordSyncForRehearsal(probePool, {workspaceId:alpha, principal:owner});
  assert.deepEqual(await lockedWriter.apply({
    operationId: 'locked-update', sourceHash: sourceA, changes: [change('Alpha updated', 1)],
  }), { cursor: 2, versions: [{id:'same-id',version:2}] });
  assert.equal(locked, true);

  // Membership is read each time, not cached on the repository instance.
  await db.query("UPDATE simpul_workspace_membership SET active=false WHERE workspace_id=$1 AND user_id='qa-owner'", [alpha]);
  await deny(a.snapshot());
  await deny(a.apply(opA));
  assert.equal((await b.readRecord('same-id')).record,null);
  assert.equal((await v.readRecord('same-id')).record.name,'Alpha updated');
  console.log('SCOPED RECORD PASS: overlapping record/operation IDs and cursors, file isolation, replay denial and membership revocation');
}
