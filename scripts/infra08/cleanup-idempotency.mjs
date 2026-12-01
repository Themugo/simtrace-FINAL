import pg from 'pg';
const { Pool } = pg;
const url = process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!url) throw new Error('POSTGRES_URL or DATABASE_URL is required');
const pool = new Pool({ connectionString: url });
try { const r = await pool.query("DELETE FROM idempotency_keys WHERE expires_at < now()"); console.log(`Removed ${r.rowCount ?? 0} expired idempotency records`); } finally { await pool.end(); }
