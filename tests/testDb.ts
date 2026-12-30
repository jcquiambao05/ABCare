/** Starts an empty PostgreSQL in Docker with the real schema, or an older one. Never uses DATABASE_URL. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim();

export async function startTestDb(schema = 'database/full_schema.sql') {
  const id = docker('run', '-d', '--rm', '-e', 'POSTGRES_PASSWORD=test', '-p', '127.0.0.1::5432', 'postgres:15-alpine');
  const stop = () => { docker('stop', '-t', '1', id); };
  try {
    const url = `postgresql://postgres:test@127.0.0.1:${docker('port', id, '5432/tcp').split(':').pop()}/postgres`;
    const pool = new pg.Pool({ connectionString: url, options: '-c timezone=Asia/Manila' });
    pool.on('error', () => { /* the container stops before the pool closes */ });
    for (let tries = 0; ; tries++) {
      try { await pool.query('SELECT 1'); break; }
      catch (err) { if (tries > 60) throw err; await new Promise(r => setTimeout(r, 500)); }
    }
    await pool.query(readFileSync(path.resolve(schema), 'utf8'));
    return { url, pool, stop: async () => { await pool.end(); stop(); } };
  } catch (err) { stop(); throw err; }
}
