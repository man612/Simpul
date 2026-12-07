import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { pgTable, text, integer, jsonb, timestamp } from 'drizzle-orm/pg-core';

const table = pgTable('workspace', {
  id: text('id').primaryKey(),
  revision: integer('revision').notNull(),
  data: jsonb('data').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
});

export async function postgresWorkspace(pool) {
  await pool.query("CREATE TABLE IF NOT EXISTS workspace (id text PRIMARY KEY,revision integer NOT NULL,data jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now())");
  await pool.query("INSERT INTO workspace(id,revision,data) VALUES('local',0,'[]') ON CONFLICT DO NOTHING");
  const db = drizzle(pool);
  const local = eq(table.id, 'local');
  return {
    database: 'postgresql',
    ping: () => pool.query('SELECT 1'),
    async read() {
      const [row] = await db.select().from(table).where(local);
      return row;
    },
    async write(revision, data) {
      const [row] = await db.update(table)
        .set({ revision: revision + 1, data, updatedAt: new Date() })
        .where(and(local, eq(table.revision, revision)))
        .returning();
      return row;
    },
  };
}
