import express from 'express';
import { query, classify, driver } from './db.js';
import { sessionMiddleware, setSession, clearSession, ROLES } from './auth.js';
import { HttpError, wrap, fail, need, isInt } from './util.js';
import sales from './routes/sales.js';
import ops from './routes/ops.js';
import data from './routes/data.js';
import reports from './routes/reports.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '200kb' }));
app.use(sessionMiddleware);
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // mutating requests must be JSON (blocks cross-site form posts)
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method) && !String(req.headers['content-type'] || '').startsWith('application/json')) {
    return next(new HttpError(415, 'BAD_INPUT', 'JSON required', 'مطلوب JSON'));
  }
  next();
});

const api = express.Router();
api.get('/health', wrap(async (_req, res) => {
  const t = (await query('SELECT COUNT(e_id) AS n FROM EMPLOYEES'))[0];
  res.json({ ok: true, driver, employees: t.n });
}));

// failed logins are slowed down a little (serverless has no shared memory, so this is only a speed bump)
api.post('/login', wrap(async (req, res) => {
  const id = req.body?.id, ssn = String(req.body?.password ?? '').trim();
  if (!isInt(id) || !ssn) fail(400, 'BAD_LOGIN', 'Enter your employee number and national ID', 'أدخل رقم الموظف والرقم القومي');
  const u = (await query('SELECT e_id, e_first_name, e_second_name, e_role FROM EMPLOYEES WHERE e_id = ? AND e_ssn = ?', [Number(id), ssn]))[0];
  if (!u || !ROLES.includes(u.e_role)) { await new Promise((r) => setTimeout(r, 700)); fail(401, 'BAD_LOGIN', 'Wrong employee number or national ID', 'رقم الموظف أو الرقم القومي غير صحيح'); }
  const user = { id: u.e_id, role: u.e_role, name: `${u.e_first_name} ${u.e_second_name}`.trim() };
  setSession(res, req, user);
  res.json(user);
}));
api.post('/logout', (_req, res) => { clearSession(res); res.json({ ok: true }); });
api.get('/me', (req, res) => {
  res.json({ user: req.user ? { id: req.user.id, role: req.user.role, name: req.user.name } : null });
});

api.use(sales);
api.use(ops);
api.use(data);
api.use(reports);
api.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Not found', 'غير موجود')));
app.use('/api', api);

app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: { code: err.code, en: err.en, ar: err.ar, ...(err.extra || {}) } });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'BAD_INPUT', en: 'Invalid JSON', ar: 'JSON غير صالح' } });
  const c = classify(err);
  const known = {
    DB_NOT_CONFIGURED: ['The database connection is not configured (see the README)', 'لم يتم ضبط الاتصال بقاعدة البيانات (راجع README)'],
    DB_LOGIN: ['The database refused the login. Check DB_USER and DB_PASSWORD.', 'قاعدة البيانات رفضت الدخول. راجع DB_USER و DB_PASSWORD.'],
    DB_CONNECT: ['Cannot reach the database server. Check DB_SERVER and that remote access is allowed.', 'تعذّر الوصول إلى خادم قاعدة البيانات. راجع DB_SERVER وتأكد أن الاتصال الخارجي مسموح.'],
  }[c];
  console.error('[error]', err?.message);
  if (known) return res.status(503).json({ error: { code: c, en: known[0], ar: known[1] } });
  res.status(500).json({ error: { code: 'SERVER', en: 'Something went wrong on the server', ar: 'حدث خطأ في الخادم' } });
});
export default app;
