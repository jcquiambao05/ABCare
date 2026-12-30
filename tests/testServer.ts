/** Starts the real server in the given folder, so it cannot read .env or write to uploads/. */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

export const JWT_SECRET = 'test-secret-that-is-longer-than-32-characters';

const freePort = () => new Promise<number>(resolve => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); });
});

export async function startTestServer(folder: string, databaseUrl: string, env: Record<string, string> = {}) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  let output = '';
  const server = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), path.resolve('server.ts')], {
    cwd: folder,
    env: {
      PATH: process.env.PATH, NODE_ENV: 'production', TZ: 'Asia/Manila', PORT: String(port), DATABASE_URL: databaseUrl,
      JWT_SECRET, SESSION_SECRET: JWT_SECRET, OLLAMA_HOST: 'http://127.0.0.1:1', ...env,
    },
  });
  server.stdout.on('data', d => { output += d; });
  server.stderr.on('data', d => { output += d; });
  const stop = async () => {
    if (server.exitCode !== null) return;
    server.kill();
    await new Promise(r => server.once('exit', r));
  };
  for (let tries = 0; ; tries++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* still starting */ }
    if (tries > 60 || server.exitCode !== null) { await stop(); throw new Error(`Server did not start:\n${output}`); }
    await new Promise(r => setTimeout(r, 500));
  }
  return { base, server, stop, output: () => output };
}
