import { spawn } from 'node:child_process';
import { startLocal } from './local.mjs';
const api = await startLocal();
console.log(`Local Postgres API is ready on ${api.port}.`);
const web = spawn('npm', ['run', 'dev', '--prefix', 'passenger-web', '--', '--host', '127.0.0.1'], {
  stdio: 'inherit',
  env: { ...process.env, TRIPSPLIT_API_PORT: String(api.port) },
});
async function stop() {
  web.kill('SIGTERM');
  await api.close();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
web.on('exit', async (code) => {
  await api.close();
  process.exit(code || 0);
});
