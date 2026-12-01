import type { PoolClient } from 'pg';
import { getPostgresPool } from '../db/postgres.js';

/** Use for domain operations that must commit atomically. */
export async function withTransaction<T>(fn:(client:PoolClient)=>Promise<T>):Promise<T>{
  const client=await getPostgresPool().connect();
  try { await client.query('BEGIN'); const result=await fn(client); await client.query('COMMIT'); return result; }
  catch(error){ try{await client.query('ROLLBACK');}catch{} throw error; }
  finally{client.release();}
}
