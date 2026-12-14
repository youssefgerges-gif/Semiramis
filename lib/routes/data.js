// Data management: Insert / Search / Update / Delete for all 24 tables (Manager only).
// The table and column names come from lib/schema.json (built from the CREATE TABLE script), never from the browser.
import { Router } from 'express';
import { query, run, classify } from '../db.js';
import { need, wrap, fail, isInt, isNum, isDate } from '../util.js';

import schema from '../schema.json' with { type: 'json' };
const r = Router();
r.use(need('Manager'));

const ENUMS = {
  'EMPLOYEES.e_role': { values: ['Manager', 'Cashier', 'Sales Consultant', 'Goldsmith'], strict: true },
  'CUSTOMERS.c_type': { values: ['International Tourist', 'Local', 'VIP'], strict: true },
  'JEWELRY_ITEMS.j_status': { values: ['In Showcase', 'Sold'], strict: true },
  'CUSTOMIZED_ORDERS.co_status': { values: ['Ingot Casting', 'Goldsmithing', 'Hallmarking', 'Ready', 'Delivered'], strict: true },
  'PAYMENTS.py_method': { values: ['Cash', 'Visa', 'MasterCard'], strict: true },
  'PRODUCTS.p_category': { values: ['Gold Jewelry', 'Silver', 'Platinum Jewelry', 'Alabaster', 'Papyrus'], strict: false },
  'SUPPLIERS.s_type': { values: ['Raw Bullion', 'Precious Stones', 'Silver', 'Papyrus', 'Alabaster', 'Packaging'], strict: false },
};

function table(req) {
  const t = schema[String(req.params.table).toUpperCase()];
  if (!t) fail(404, 'NOT_FOUND', 'Unknown table', 'جدول غير معروف');
  return t;
}
const col = (t, n) => t.columns.find((c) => c.name === n);

// column list + how to build input forms
r.get('/data', (_req, res) => {
  res.json(Object.values(schema).map((t) => ({ name: t.name, pk: t.pk, columns: t.columns.length })));
});
r.get('/data/:table/meta', wrap(async (req, res) => {
  const t = table(req);
  const refs = {};
  for (const fk of t.fks) {
    const p = schema[fk.table];
    const labelCols = p.columns.filter((c) => !c.pk && (c.type === 'VARCHAR' || c.type === 'CHAR')).slice(0, 2).map((c) => c.name);
    const rows = await query(`SELECT ${[fk.refCol, ...labelCols].join(', ')} FROM ${fk.table} ORDER BY ${fk.refCol}`);
    refs[fk.col] = rows.map((x) => ({ value: x[fk.refCol], label: [x[fk.refCol], ...labelCols.map((c) => x[c])].filter((v) => v !== null && v !== '').join(' · ') }));
  }
  const enums = {};
  for (const c of t.columns) { const e = ENUMS[`${t.name}.${c.name}`]; if (e) enums[c.name] = e; }
  const idCol = t.pk.length === 1 && col(t, t.pk[0]).type === 'INT' && !t.fks.some((f) => f.col === t.pk[0]) ? t.pk[0] : null;
  let nextId = null;
  if (idCol) nextId = Number((await query(`SELECT MAX(${idCol}) AS m FROM ${t.name}`))[0]?.m || 0) + 1;
  res.json({ ...t, refs, enums, nextId });
}));

function sortClause(t, req) {
  const s = col(t, String(req.query.sort || '')) ? String(req.query.sort) : t.pk[0];
  const d = String(req.query.dir).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  return ` ORDER BY ${s} ${d}`;
}
// Search: q = free text over every column, plus column filters f_<col>=value (contains)
r.get('/data/:table', wrap(async (req, res) => {
  const t = table(req);
  const where = [], params = [];
  const q = String(req.query.q || '').trim();
  if (q) {
    where.push('(' + t.columns.map((c) => `CAST(${c.name} AS VARCHAR(60)) LIKE ?`).join(' OR ') + ')');
    t.columns.forEach(() => params.push(`%${q}%`));
  }
  for (const c of t.columns) {
    const v = req.query['f_' + c.name];
    if (v !== undefined && String(v).trim() !== '') { where.push(`CAST(${c.name} AS VARCHAR(60)) LIKE ?`); params.push(`%${String(v).trim()}%`); }
  }
  const all = await query(`SELECT ${t.columns.map((c) => c.name).join(', ')} FROM ${t.name}${where.length ? ' WHERE ' + where.join(' AND ') : ''}${sortClause(t, req)}`, params);
  const size = Math.min(Math.max(Number(req.query.size) || 25, 1), 200);
  const page = Math.max(Number(req.query.page) || 1, 1);
  res.json({ total: all.length, page, size, rows: all.slice((page - 1) * size, page * size) });
}));

function coerce(t, values, { requireAll }) {
  const out = {}, errors = {};
  for (const c of t.columns) {
    if (!(c.name in values) && !requireAll) continue;
    let v = values[c.name];
    if (typeof v === 'string') v = v.trim();
    if (v === '' || v === undefined || v === null) {
      if (c.notNull) errors[c.name] = { en: 'Required', ar: 'مطلوب' }; else out[c.name] = null;
      continue;
    }
    const e = ENUMS[`${t.name}.${c.name}`];
    if (c.type === 'INT') { if (!isInt(v)) { errors[c.name] = { en: 'Whole number required', ar: 'يلزم رقم صحيح' }; continue; } v = Number(v); }
    else if (c.type === 'DECIMAL') {
      if (!isNum(v)) { errors[c.name] = { en: 'Number required', ar: 'يلزم رقم' }; continue; }
      v = Number(v);
      const [p, s] = c.size.split(',').map(Number);
      if (Math.abs(v) >= 10 ** (p - s)) { errors[c.name] = { en: 'Number is too large', ar: 'الرقم كبير جدًا' }; continue; }
    } else if (c.type === 'DATE') { if (!isDate(v)) { errors[c.name] = { en: 'Use YYYY-MM-DD', ar: 'استخدم الصيغة YYYY-MM-DD' }; continue; } }
    else { v = String(v); if (v.length > Number(c.size)) { errors[c.name] = { en: `Max ${c.size} characters`, ar: `الحد الأقصى ${c.size} حرفًا` }; continue; } }
    if (e?.strict && !e.values.includes(v)) { errors[c.name] = { en: 'Choose one of the listed values', ar: 'اختر قيمة من القائمة' }; continue; }
    out[c.name] = v;
  }
  if (t.name === 'CUSTOMERS' && !Object.keys(errors).length && requireAll) {
    if (out.c_type === 'International Tourist' && !out.c_passport_no) errors.c_passport_no = { en: 'A tourist needs a passport number', ar: 'السائح يحتاج رقم جواز' };
    if (out.c_type !== 'International Tourist' && !out.c_national_id) errors.c_national_id = { en: 'A local or VIP customer needs a national ID', ar: 'العميل المحلي أو VIP يحتاج رقمًا قوميًا' };
  }
  if (Object.keys(errors).length) fail(400, 'VALIDATION', 'Please fix the highlighted fields', 'من فضلك صحّح الحقول المظللة', { errors });
  return out;
}
function keyOf(t, src) {
  const k = [];
  for (const p of t.pk) {
    const c = col(t, p);
    const v = src?.[p];
    if (v === undefined || v === null || v === '') fail(400, 'BAD_INPUT', 'Missing key', 'المفتاح مفقود');
    k.push(c.type === 'INT' ? Number(v) : String(v));
  }
  return k;
}
const where = (t) => t.pk.map((p) => `${p} = ?`).join(' AND ');

function dbError(e, op) {
  const c = classify(e);
  if (c === 'FK') {
    if (op === 'delete') fail(409, 'IN_USE', 'This record is used by other records (for example invoices or orders), so it cannot be deleted. Delete or change those first.', 'لا يمكن حذف هذا السجل لأنه مستخدم في سجلات أخرى (مثل الفواتير أو الطلبات). احذف أو غيّر السجلات المرتبطة به أولًا.');
    fail(400, 'BAD_REF', 'One of the linked values does not exist in its parent table', 'إحدى القيم المرتبطة غير موجودة في الجدول الأصلي');
  }
  if (c === 'UNIQUE') fail(409, 'DUPLICATE', 'A record with the same key or a unique value already exists', 'يوجد سجل بنفس المفتاح أو بنفس القيمة الفريدة');
  if (c === 'NULL') fail(400, 'VALIDATION', 'A required value is missing', 'قيمة مطلوبة ناقصة');
  throw e;
}

r.post('/data/:table', wrap(async (req, res) => {
  const t = table(req);
  const v = coerce(t, req.body?.values || {}, { requireAll: true });
  const names = Object.keys(v);
  try { await run(`INSERT INTO ${t.name} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`, names.map((n) => v[n])); }
  catch (e) { dbError(e, 'insert'); }
  res.status(201).json({ ok: true });
}));
r.put('/data/:table', wrap(async (req, res) => {
  const t = table(req);
  const key = keyOf(t, req.body?.key);
  const v = coerce(t, req.body?.values || {}, { requireAll: true });
  const names = Object.keys(v).filter((n) => !t.pk.includes(n));
  if (!names.length) fail(400, 'BAD_INPUT', 'Nothing to update (this table only has key columns; delete and insert instead)', 'لا يوجد ما يُعدَّل (هذا الجدول كله مفاتيح؛ احذف وأضف بدلًا من ذلك)');
  let n = 0;
  try { n = await run(`UPDATE ${t.name} SET ${names.map((c) => `${c} = ?`).join(', ')} WHERE ${where(t)}`, [...names.map((c) => v[c]), ...key]); }
  catch (e) { dbError(e, 'update'); }
  if (!n) fail(404, 'NOT_FOUND', 'Record not found', 'السجل غير موجود');
  res.json({ ok: true });
}));
r.delete('/data/:table', wrap(async (req, res) => {
  const t = table(req);
  const key = keyOf(t, req.body?.key);
  let n = 0;
  try { n = await run(`DELETE FROM ${t.name} WHERE ${where(t)}`, key); }
  catch (e) { dbError(e, 'delete'); }
  if (!n) fail(404, 'NOT_FOUND', 'Record not found', 'السجل غير موجود');
  res.json({ ok: true });
}));

export default r;
