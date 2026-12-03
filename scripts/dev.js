// Runs the Express API and the Vite dev server together for local development.
// Usage: npm run dev   (from the repository root)
import { spawn } from 'node:child_process';

const isWindows = process.platform === 'win32';
const npmCmd = isWindows ? 'npm.cmd' : 'npm';

const processes = [
  { name: 'backend', color: '\x1b[36m', args: ['run', 'dev', '--prefix', 'backend'] },
  { name: 'frontend', color: '\x1b[33m', args: ['run', 'dev', '--prefix', 'frontend'] }
];

const children = processes.map(({ name, color, args }) => {
  const child = spawn(npmCmd, args, { stdio: ['inherit', 'pipe', 'pipe'], shell: isWindows });
  const prefix = `${color}[${name}]\x1b[0m `;
  const pipe = (stream, target) => {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      chunk
        .split('\n')
        .filter((line) => line.length > 0)
        .forEach((line) => target.write(prefix + line + '\n'));
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    process.stdout.write(`${prefix}exited with code ${code}\n`);
    shutdown(code ?? 0);
  });
  return child;
});

let shuttingDown = false;
function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  children.forEach((child) => {
    if (!child.killed) child.kill('SIGTERM');
  });
  setTimeout(() => process.exit(code), 300);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
