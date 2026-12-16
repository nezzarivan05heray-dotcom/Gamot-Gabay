/**
 * Starts the API (http://localhost:5000) and the React client (http://localhost:5173)
 * together in one terminal. Ctrl+C stops both.
 *
 *   npm run dev        (from the project root)
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const procs = [
  { name: 'api', cwd: join(root, 'server'), color: '\x1b[36m' },
  { name: 'web', cwd: join(root, 'client'), color: '\x1b[35m' },
].map(({ name, cwd, color }) => {
  // Windows needs a shell to launch npm.cmd; pass one fixed command string (no user input).
  const child = process.platform === 'win32'
    ? spawn(`${npm} run dev`, { cwd, shell: true, env: process.env })
    : spawn(npm, ['run', 'dev'], { cwd, env: process.env });
  const prefix = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, out) => stream.on('data', (buf) => {
    for (const line of buf.toString().split(/\r?\n/)) if (line.trim()) out.write(prefix + line + '\n');
  });
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.log(`${prefix}exited with code ${code}`);
    shutdown();
  });
  return child;
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  for (const p of procs) {
    if (p.exitCode !== null) continue;
    // On Windows kill() only ends the cmd.exe wrapper; taskkill /T ends the whole tree.
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
    else p.kill();
  }
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
