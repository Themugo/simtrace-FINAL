import pg from 'pg';

const url = process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!url) {
  console.log('INFRA-03 database validation skipped: POSTGRES_URL/DATABASE_URL is not configured.');
  process.exit(0);
}

const pool = new pg.Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 5_000 });
const requiredTables = [
  'organizations','users','organization_memberships','roles','role_permissions',
  'cases','evidence','devices','sims','telecom_records','locations','alerts',
  'investigations','reports','subscriptions','audit_events','intelligence_entities',
  'intelligence_events','risk_assessments','anomalies','recommendations',
  'ai_model_logs','notifications','system_events','user_presence',
];

try {
  const tables = await pool.query(
    `select tablename from pg_tables where schemaname='public' and tablename = any($1::text[])`,
    [requiredTables],
  );
  const present = new Set(tables.rows.map((r) => r.tablename));
  const missing = requiredTables.filter((t) => !present.has(t));
  if (missing.length) throw new Error(`Missing canonical tables: ${missing.join(', ')}`);

  const rls = await pool.query(
    `select c.relname as table_name, c.relrowsecurity as rls_enabled
       from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname = any($1::text[])`,
    [requiredTables.filter((t) => !['permissions','subscription_plans'].includes(t))],
  );
  const disabled = rls.rows.filter((r) => !r.rls_enabled).map((r) => r.table_name);
  if (disabled.length) throw new Error(`RLS disabled on canonical tables: ${disabled.join(', ')}`);

  const migration = await pool.query(
    `select filename,checksum,applied_at from schema_migrations order by filename`,
  );
  console.log(`INFRA-03 database validation passed: ${present.size} canonical tables present; ${rls.rows.length} checked for RLS; ${migration.rows.length} migrations recorded.`);
} finally {
  await pool.end();
}
