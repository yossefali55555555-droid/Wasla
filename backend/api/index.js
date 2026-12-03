// Vercel Serverless Function entry point for the Express API.
// The project-root api/index.js re-exports this file (Vercel only scans the
// root api/ folder). No app.listen() here — Vercel invokes the app per request.
import app from '../src/app.js';

export default app;
