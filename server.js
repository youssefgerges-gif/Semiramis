// Local server: static files + API. (On Vercel the static files are served by the platform and api/index.js handles /api.)
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from './lib/app.js';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = express();
root.use(app);
root.use(express.static(path.join(here, 'public')));
const port = process.env.PORT || 3000;
root.listen(port, () => console.log(`Semiramis running on http://localhost:${port}  (database: ${process.env.DB_DRIVER || (process.env.DB_SERVER ? 'mssql' : 'sqlite')})`));
