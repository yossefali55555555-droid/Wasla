// Vercel only discovers Serverless Functions inside the project-root `api/` folder.
// This file forwards to the real backend entry point at backend/api/index.js,
// so the whole app (React static build + Express API) ships as ONE Vercel project.
import app from '../backend/api/index.js';

export default app;
