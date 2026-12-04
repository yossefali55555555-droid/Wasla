// Always produce an optimised production bundle, even if the hosting
// environment has NODE_ENV set to "development" (a value copied from
// .env.example would otherwise make Vite emit a large development build
// and disable production-only features such as the service worker).
// Runs through `npm run build`, so node_modules/.bin is already on PATH.
import { spawn } from 'node:child_process';

const child = spawn('vite', ['build', '--mode', 'production', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, NODE_ENV: 'production' }
});
child.on('error', (error) => {
  console.error('[build] could not start vite:', error.message);
  process.exit(1);
});
child.on('exit', (code) => process.exit(code ?? 1));
