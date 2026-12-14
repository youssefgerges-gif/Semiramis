export class HttpError extends Error {
  constructor(status, code, en, ar, extra) { super(en); this.status = status; this.code = code; this.en = en; this.ar = ar || en; this.extra = extra; }
}
export const fail = (status, code, en, ar, extra) => { throw new HttpError(status, code, en, ar, extra); };
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
export const pad = (n, w) => String(n).padStart(w, '0');
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function need(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'AUTH_REQUIRED', 'Please sign in', 'من فضلك سجّل الدخول'));
    if (roles.length && !roles.includes(req.user.role)) return next(new HttpError(403, 'FORBIDDEN', 'Your role cannot do this', 'صلاحيتك لا تسمح بهذا الإجراء'));
    next();
  };
}

export const isInt = (v) => v !== '' && v !== null && v !== undefined && /^-?\d+$/.test(String(v).trim());
export const isNum = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v));
export const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const text = (v, max = 255) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (!s) return null;
  return s.slice(0, max);
};
export function intId(v, name = 'id') {
  if (!isInt(v)) fail(400, 'BAD_INPUT', `Invalid ${name}`, `قيمة غير صحيحة: ${name}`);
  return Number(v);
}

// latest exchange rate per currency (rows are small, so this is done in JS)
export function pickLatestRates(rows) {
  const out = {};
  for (const r of rows) {
    const cur = out[r.cu_code];
    if (!cur || r.fx_effective_date > cur.date) out[r.cu_code] = { rate: Number(r.fx_rate_to_egp), date: r.fx_effective_date };
  }
  return out;
}
export const lineTotal = (l) => (Number(l.sll_weight_g) * Number(l.sll_applied_rate) + Number(l.sll_making_charge)) * Number(l.sll_qty);
