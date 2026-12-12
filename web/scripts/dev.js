import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const children = [
  // STORMY_DEV_TOOLS serves development-only tools such as the Bot lab.
  spawn(process.execPath, ['--watch', 'server.js'], { cwd: root, stdio: 'inherit', env: { ...process.env, STORMY_DEV_TOOLS: '1' } }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host'], { cwd: root, stdio: 'inherit' }),
];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (!child.killed) child.kill('SIGTERM');
  process.exitCode = code;
}
for (const child of children) {
  child.on('error', error => { console.error('Unable to start development server:', error.message); stop(1); });
  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(`Development process exited (${signal || code}); stopping the others.`);
      stop(code || 1);
    }
  });
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
