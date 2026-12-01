import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';

const url = process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!url) throw new Error('POSTGRES_URL or DATABASE_URL is required');

const dir = path.resolve('supabase/migrations');
const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
const pool = new pg.Pool({
  connectionString: url,
  max: Number(process.env.PG_POOL_MAX || 10),
  connectionTimeoutMillis: 5_000,
});

// Serialize migration runners so two deploys cannot apply the same migration concurrently.
const LOCK_KEY = 8_391_204_117n;

try {
  const client = await pool.connect();
  try {
    await client.query('select pg_advisory_lock($1::bigint)', [LOCK_KEY.toString()]);
    await client.query(`
      create table if not exists schema_migrations (
        filename text primary key,
        checksum text not null,
        applied_at timestamptz not null default now()
      )
    `);

    for (const file of files) {
      const sql = await fs.readFile(path.join(dir, file), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');
      const existing = await client.query(
        'select checksum from schema_migrations where filename=$1',
        [file],
      );

      if (existing.rows[0]) {
        if (existing.rows[0].checksum !== checksum) {
          throw new Error(`Migration checksum changed after application: ${file}`);
        }
        console.log(`Skipping already applied ${file}`);
        continue;
      }

      console.log(`Applying ${file}`);
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query(
          'insert into schema_migrations(filename,checksum) values($1,$2)',
          [file, checksum],
        );
        await client.query('commit');
      } catch (error) {
        await client.query('rollback');
        throw error;
      }
    }

    console.log(`Migration scan complete (${files.length} file(s)).`);
    await client.query('select pg_advisory_unlock($1::bigint)', [LOCK_KEY.toString()]);
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
