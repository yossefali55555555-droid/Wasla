// Always produce an optimised production bundle, even if the hosting
// environment has NODE_ENV set to "development" (a value copied from
// .env.example would otherwise make Vite emit a large development build
// and disable production-only features such as the service worker).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const viteBin = require.resolve('vite/bin/vite.js');

const child = spawn(process.execPath, [viteBin, 'build', '--mode', 'production', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production' }
});
child.on('exit', (code) => process.exit(code ?? 1));
