import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// One .env file lives in the repository root and is shared by frontend and backend.
// Only variables prefixed with VITE_ are ever exposed to the browser bundle.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, rootDir, 'VITE_');
  const backendPort = process.env.PORT || loadEnv(mode, rootDir, '').PORT || '3000';

  return {
    envDir: rootDir,
    plugins: [react()],
    // Base path is configurable (VITE_BASE_PATH) so the app does not assume it
    // lives at the domain root. Default "/" is what Vercel serves.
    base: env.VITE_BASE_PATH || '/',
    define: {
      __API_URL__: JSON.stringify(env.VITE_API_URL || '/api'),
      // Different on every build, so the entry file gets a new name each deploy
      // and no browser can keep using a broken cached copy of an old name.
      __BUILD_ID__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now()))
    },
    server: {
      port: 5173,
      strictPort: false,
      proxy: {
        // Local development: forward /api to the Express server so the browser
        // sees one origin, exactly like production on Vercel.
        '/api': {
          target: `http://localhost:${backendPort}`,
          changeOrigin: false
        }
      }
    },
    preview: {
      port: 4173,
      proxy: {
        '/api': {
          target: `http://localhost:${backendPort}`,
          changeOrigin: false
        }
      }
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: false,
      target: 'es2019'
    }
  };
});
