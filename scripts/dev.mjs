import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function startProcess(label, args, cwd) {
  const proc = spawn(process.execPath, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, FORCE_COLOR: '1' },
  });
  proc.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${label}] exited with code ${code}`);
    }
  });
  return proc;
}

const serverProc = startProcess(
  'server',
  [path.join(rootDir, 'node_modules/tsx/dist/cli.mjs'), 'watch', 'src/index.ts'],
  path.join(rootDir, 'server')
);

const clientProc = startProcess(
  'client',
  [path.join(rootDir, 'node_modules/vite/bin/vite.js')],
  path.join(rootDir, 'client')
);

function shutdown() {
  serverProc.kill();
  clientProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
