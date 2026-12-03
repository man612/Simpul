import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout } from 'node:timers/promises';
import pg from 'pg';

const exec = promisify(execFile);
const image = 'docker.io/library/postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9';

export async function withPostgres(engine, run) {
  if (!['docker', 'podman'].includes(engine)) throw new Error('Choose --engine=podman or --engine=docker');
  const id = randomUUID();
  const name = 'simpul-test-' + id;
  const database = 'simpul_test';
  const password = randomUUID();
  // Only this generated credential is passed to the container. No DATABASE_URL or .env is loaded.
  const env = { ...process.env, POSTGRES_PASSWORD: password };
  async function command(args, timeout = 120000) {
    try {
      return (await exec(engine, args, { env, timeout, windowsHide: true })).stdout.trim();
    } catch (error) {
      throw new Error(engine + ' ' + args[0] + ' failed: ' + (error.stderr?.trim() || error.code || error.signal));
    }
  }
  const container = await command([
    'create', '--rm', '--name', name, '--label', 'io.simpul.test=' + id,
    '--publish', '127.0.0.1::5432',
    '--tmpfs', '/var/lib/postgresql/data:rw',
    '-e', 'POSTGRES_DB=' + database, '-e', 'POSTGRES_USER=' + database,
    '-e', 'POSTGRES_PASSWORD', image,
  ]);
  if (!/^[a-f0-9]{64}$/.test(container)) throw new Error('Unexpected test container ID');
  try {
    await command(['start', container]);
    const binding = await command(['port', container, '5432/tcp']);
    const match = /^127\.0\.0\.1:(\d+)$/.exec(binding);
    if (!match) throw new Error('Expected a single loopback-only PostgreSQL binding');
    const connect = (dbName) => new pg.Pool({
      host: '127.0.0.1', port: Number(match[1]), user: database, database: dbName,
      password, ssl: false, connectionTimeoutMillis: 1500,
    });
    const newPool = () => connect(database);
    const pool = newPool();
    async function restoreBackup() {
      const restored = 'simpul_restore_' + randomUUID().replaceAll('-', '');
      const dump = '/tmp/' + restored + '.dump';
      await command(['exec', container, 'pg_dump', '-U', database, '-Fc', '-f', dump, database]);
      await command(['exec', container, 'createdb', '-U', database, restored]);
      await command(['exec', container, 'pg_restore', '-U', database, '-d', restored, '--exit-on-error', dump]);
      return connect(restored);
    }
    try {
      let version;
      // A TCP query from the host waits for the final server after initdb, not its temporary socket.
      for (let attempt = 0; attempt < 45; attempt++) {
        try {
          const check = await pool.query('SHOW server_version');
          version = check.rows[0].server_version;
          break;
        } catch {
          await setTimeout(1000);
        }
      }
      if (!version) throw new Error('Isolated PostgreSQL did not become reachable over loopback');
      console.log('PostgreSQL', version, 'engine', engine, 'image', image);
      await run(pool, newPool, { engine, version, image }, restoreBackup);
    } finally {
      await pool.end();
    }
  } finally {
    // --rm handles already-exited containers. Only ever stop the ID returned by this run.
    const active = await command(['ps', '-aq', '--filter', 'label=io.simpul.test=' + id], 15000);
    if (active) await command(['rm', '-f', container], 15000);
  }
}
