// Stateless signed-cookie sessions (works on Vercel serverless: nothing is kept in memory).
import crypto from 'node:crypto';

const COOKIE = 'sem_session';
const TTL = 8 * 3600; // seconds
function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) {
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL) throw new Error('SESSION_SECRET_MISSING');
    return 'dev-only-secret-change-me-please';
  }
  return s;
}
const b64 = (b) => Buffer.from(b).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

export function makeToken(user) {
  const payload = b64(JSON.stringify({ id: user.id, role: user.role, name: user.name, exp: Math.floor(Date.now() / 1000) + TTL }));
  return payload + '.' + sign(payload);
}
export function readToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const good = sign(payload);
  const a = Buffer.from(sig), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!p.exp || p.exp < Date.now() / 1000) return null;
    return p;
  } catch { return null; }
}
export function parseCookies(header = '') {
  const out = {};
  header.split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
export function setSession(res, req, user) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', `${COOKIE}=${makeToken(user)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${TTL}${secure ? '; Secure' : ''}`);
}
export function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}
export function sessionMiddleware(req, _res, next) {
  req.user = readToken(parseCookies(req.headers.cookie || '')[COOKIE]);
  next();
}
export const ROLES = ['Manager', 'Cashier', 'Sales Consultant', 'Goldsmith'];
