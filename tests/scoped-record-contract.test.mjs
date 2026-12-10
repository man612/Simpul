import assert from 'node:assert/strict';
import { test } from 'node:test';
import { postgresScopedRecordSyncForRehearsal } from '../server/record-sync.mjs';

const workspaceId = 'qa-alpha';
const principal = {userId:'qa-user'};
const hash = 'a'.repeat(64);
const entry = {id:'qa-record',version:1,position:0,record:{id:'qa-record',kind:'note',name:'Synthetic'},files:[]};
const state = {cursor:1,sourceRevision:0,sourceHash:hash,nextPosition:1,retired:false};

function fakePool(role = 'viewer') {
  const calls = [];
  const db = {
    async query(sql, params) {
      calls.push({sql,params});
      if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)) return {rows:[]};
      if (sql.includes('FROM simpul_workspace_membership')) return {rows: role ? [{role,active:true}] : []};
      if (sql.includes('FROM workspace WHERE')) return {rows:[{mode:'records'}]};
      if (sql.includes('LEFT JOIN workspace_record AS item')) return {rows:[entry]};
      if (sql.includes('FROM workspace_record_state WHERE')) return {rows:[state]};
      if (sql.includes('FROM workspace_record WHERE')) return {rows:[entry]};
      if (sql.includes('WITH candidates AS')) return {rows:[{cursor:1,changes:[entry]}]};
      if (sql.startsWith('SELECT 1 FROM workspace_record_blob')) return {rowCount:1,rows:[{}]};
      throw new Error('Unexpected query: '+sql);
    },
    release(discard) { calls.push({sql:'release',discard}); },
  };
  return {calls, pool:{async connect(){return db;}}};
}
const denied = promise => assert.rejects(promise,error=>error.code==='access-denied');

test('scoped data factory binds every read to the exact authorized workspace and does not expose operator methods', async () => {
  const {pool,calls}=fakePool();
  const input={...principal};
  const repo=postgresScopedRecordSyncForRehearsal(pool,{workspaceId,principal:input});
  input.userId='different-user'; // bind immutable identity at construction
  assert.equal((await repo.mode()).mode,'records');
  assert.equal((await repo.snapshot(true)).records[0],entry);
  assert.equal(await repo.readRecord('qa-record',true),entry);
  assert.equal((await repo.changesSince(0,20,true)).batches[0].changes[0],entry);
  assert.equal(await repo.file(hash,'head'),null);
  assert.equal(repo.stage,undefined);
  assert.equal(repo.activate,undefined);
  assert.equal(repo.rollback,undefined);
  assert.equal(Object.isFrozen(repo),true);
  assert.equal(calls.filter(c=>c.sql==='BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY').length,5);
  assert.equal(calls.filter(c=>c.sql==='COMMIT').length,5);
  for(const call of calls.filter(c=>c.params)){
    if(call.sql.includes('FROM simpul_workspace_membership')){
      assert.deepEqual(call.params,[principal.userId,workspaceId]);
      assert.ok(!call.sql.includes('FOR SHARE'));
    } else assert.equal(call.params[0],workspaceId);
  }
});

test('nonmember reads fail before any workspace data query; viewer writes acquire membership lock then deny', async () => {
  const {pool,calls}=fakePool(null);
  const repo=postgresScopedRecordSyncForRehearsal(pool,{workspaceId,principal});
  await denied(repo.mode());await denied(repo.snapshot());await denied(repo.readRecord('qa-record'));
  await denied(repo.changesSince(0,20));await denied(repo.file(hash,'head'));
  assert.equal(calls.filter(c=>c.sql==='ROLLBACK').length,5);
  assert.ok(calls.filter(c=>c.params).every(c=>c.sql.includes('FROM simpul_workspace_membership')));
  const viewer=fakePool();
  const v=postgresScopedRecordSyncForRehearsal(viewer.pool,{workspaceId,principal});
  await denied(v.apply({operationId:'qa-op',sourceHash:hash,changes:[{id:'qa-record',expectedVersion:null,record:entry.record}]}));
  assert.equal(viewer.calls[0].sql,'BEGIN ISOLATION LEVEL READ COMMITTED');
  const queries=viewer.calls.filter(c=>c.params);
  assert.equal(queries.length,1);
  assert.match(queries[0].sql,/FOR SHARE OF m, u/);
  assert.deepEqual(queries[0].params,[principal.userId,workspaceId]);
});

test('no implicit or local workspace scope is accepted by rehearsal factory', () => {
  for(const id of [undefined,null,'',' ','local',' qa-alpha',42]){
    assert.throws(()=>postgresScopedRecordSyncForRehearsal({}, {workspaceId:id,principal}),/Explicit non-local/);
  }
  assert.throws(()=>postgresScopedRecordSyncForRehearsal({}, {workspaceId,principal:null}),/Explicit non-local/);
});
