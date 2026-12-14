// customers, custom orders, stock, prices, dashboard
import { Router } from 'express';
import { query, transaction, nextId, classify } from '../db.js';
import { need, wrap, fail, today, round2, isInt, isDate, intId, text, pickLatestRates, lineTotal } from '../util.js';

const r = Router();
const ALL = ['Manager', 'Cashier', 'Sales Consultant', 'Goldsmith'];
const FRONT = ['Manager', 'Cashier', 'Sales Consultant'];
export const CUSTOMER_TYPES = ['International Tourist', 'Local', 'VIP'];
export const ORDER_STATUSES = ['Ingot Casting', 'Goldsmithing', 'Hallmarking', 'Ready', 'Delivered'];

/* ------------------------------ customers ------------------------------ */
function customerInput(b) {
  const first = text(b.first_name, 60), last = text(b.last_name, 60);
  if (!first || !last) fail(400, 'VALIDATION', 'First and last name are required', 'الاسم الأول والأخير مطلوبان');
  const type = String(b.type || '');
  if (!CUSTOMER_TYPES.includes(type)) fail(400, 'VALIDATION', 'Choose a customer type', 'اختر نوع العميل');
  const passport = text(b.passport_no, 20), nid = text(b.national_id, 20);
  if (type === 'International Tourist' && !passport) fail(400, 'VALIDATION', 'A tourist needs a passport number', 'السائح يحتاج رقم جواز سفر');
  if (type !== 'International Tourist' && !nid) fail(400, 'VALIDATION', 'A local or VIP customer needs a national ID', 'العميل المحلي أو VIP يحتاج رقمًا قوميًا');
  const phones = [...new Set((Array.isArray(b.phones) ? b.phones : []).map((p) => text(p, 25)).filter(Boolean))];
  return { first, last, type, passport, nid, nat: text(b.nationality, 60), phones };
}
r.get('/customers', need(...FRONT), wrap(async (req, res) => {
  const q = String(req.query.q || '').trim();
  let sql = 'SELECT c_id, c_first_name, c_last_name, c_type, c_passport_no, c_national_id, c_nationality FROM CUSTOMERS';
  const params = [];
  if (q) {
    sql += ` WHERE c_first_name LIKE ? OR c_last_name LIKE ? OR c_passport_no LIKE ? OR c_national_id LIKE ? OR c_nationality LIKE ?
      OR c_id IN (SELECT c_id FROM CUSTOMER_PHONES WHERE c_phone_number LIKE ?)`;
    for (let i = 0; i < 6; i++) params.push(`%${q}%`);
  }
  sql += ' ORDER BY c_id';
  const rows = await query(sql, params);
  const phones = await query('SELECT c_id, c_phone_number FROM CUSTOMER_PHONES ORDER BY c_phone_number');
  const by = {}; phones.forEach((p) => (by[p.c_id] ||= []).push(p.c_phone_number));
  res.json(rows.map((c) => ({ ...c, phones: by[c.c_id] || [] })));
}));
r.post('/customers', need(...FRONT), wrap(async (req, res) => {
  const c = customerInput(req.body || {});
  const id = await transaction(async (t) => {
    const id = await nextId(t, 'CUSTOMERS', 'c_id');
    await t.run(`INSERT INTO CUSTOMERS (c_id, c_first_name, c_last_name, c_type, c_passport_no, c_national_id, c_nationality) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, c.first, c.last, c.type, c.passport, c.nid, c.nat]);
    for (const p of c.phones) await t.run('INSERT INTO CUSTOMER_PHONES (c_id, c_phone_number) VALUES (?, ?)', [id, p]);
    return id;
  });
  res.status(201).json({ id });
}));
r.put('/customers/:id', need(...FRONT), wrap(async (req, res) => {
  const id = intId(req.params.id), c = customerInput(req.body || {});
  await transaction(async (t) => {
    const n = await t.run(`UPDATE CUSTOMERS SET c_first_name = ?, c_last_name = ?, c_type = ?, c_passport_no = ?, c_national_id = ?, c_nationality = ? WHERE c_id = ?`,
      [c.first, c.last, c.type, c.passport, c.nid, c.nat, id]);
    if (!n) fail(404, 'NOT_FOUND', 'Customer not found', 'العميل غير موجود');
    await t.run('DELETE FROM CUSTOMER_PHONES WHERE c_id = ?', [id]);
    for (const p of c.phones) await t.run('INSERT INTO CUSTOMER_PHONES (c_id, c_phone_number) VALUES (?, ?)', [id, p]);
  });
  res.json({ ok: true });
}));
r.delete('/customers/:id', need('Manager'), wrap(async (req, res) => {
  const id = intId(req.params.id);
  try {
    await transaction(async (t) => {
      await t.run('DELETE FROM CUSTOMER_PHONES WHERE c_id = ?', [id]);
      const n = await t.run('DELETE FROM CUSTOMERS WHERE c_id = ?', [id]);
      if (!n) fail(404, 'NOT_FOUND', 'Customer not found', 'العميل غير موجود');
    });
  } catch (e) {
    if (classify(e) === 'FK') fail(409, 'IN_USE', 'This customer has invoices or custom orders, so it cannot be deleted', 'لا يمكن حذف هذا العميل لأن عليه فواتير أو طلبات خاصة');
    throw e;
  }
  res.json({ ok: true });
}));

/* ------------------------------ custom orders ------------------------------ */
r.get('/orders', need(...ALL), wrap(async (req, res) => {
  const rows = await query(`SELECT o.co_id, o.co_engraved_text, o.co_order_date, o.co_due_date, o.co_status, o.c_id, c.c_first_name, c.c_last_name
    FROM CUSTOMIZED_ORDERS o JOIN CUSTOMERS c ON c.c_id = o.c_id ORDER BY o.co_due_date, o.co_id`);
  const prods = await query('SELECT i.co_id, p.p_id, p.p_name FROM INVOLVES i JOIN PRODUCTS p ON p.p_id = i.p_id ORDER BY p.p_name');
  const crew = await query('SELECT k.co_id, e.e_id, e.e_first_name, e.e_second_name FROM CRAFTS k JOIN EMPLOYEES e ON e.e_id = k.e_id ORDER BY e.e_first_name');
  const pb = {}, cb = {};
  prods.forEach((x) => (pb[x.co_id] ||= []).push({ id: x.p_id, name: x.p_name }));
  crew.forEach((x) => (cb[x.co_id] ||= []).push({ id: x.e_id, name: `${x.e_first_name} ${x.e_second_name}` }));
  const t0 = today();
  let out = rows.map((o) => ({ ...o, products: pb[o.co_id] || [], crew: cb[o.co_id] || [],
    overdue: o.co_due_date < t0 && !['Ready', 'Delivered'].includes(o.co_status) }));
  if (req.user.role === 'Goldsmith') out = out.filter((o) => o.crew.some((m) => m.id === req.user.id));
  res.json(out);
}));
r.get('/orders-lookups', need(...ALL), wrap(async (_req, res) => {
  res.json({
    statuses: ORDER_STATUSES,
    products: await query('SELECT p_id, p_name, p_category FROM PRODUCTS ORDER BY p_name'),
    goldsmiths: await query("SELECT e_id, e_first_name, e_second_name FROM EMPLOYEES WHERE e_role = 'Goldsmith' ORDER BY e_first_name"),
  });
}));
r.post('/orders', need('Manager', 'Sales Consultant'), wrap(async (req, res) => {
  const b = req.body || {};
  if (!isInt(b.customer_id)) fail(400, 'VALIDATION', 'Choose a customer', 'اختر العميل');
  if (!isDate(b.due_date)) fail(400, 'VALIDATION', 'Enter a due date', 'أدخل تاريخ التسليم');
  if (b.due_date < today()) fail(400, 'VALIDATION', 'Due date cannot be in the past', 'تاريخ التسليم لا يمكن أن يكون في الماضي');
  const txt = text(b.engraved_text, 200);
  const pids = [...new Set((Array.isArray(b.product_ids) ? b.product_ids : []).filter(isInt).map(Number))];
  if (!pids.length) fail(400, 'VALIDATION', 'Choose at least one product', 'اختر منتجًا واحدًا على الأقل');
  const id = await transaction(async (t) => {
    if (!(await t.query('SELECT c_id FROM CUSTOMERS WHERE c_id = ?', [Number(b.customer_id)])).length) fail(400, 'VALIDATION', 'Customer not found', 'العميل غير موجود');
    const id = await nextId(t, 'CUSTOMIZED_ORDERS', 'co_id');
    await t.run(`INSERT INTO CUSTOMIZED_ORDERS (co_id, co_engraved_text, co_order_date, co_due_date, co_status, c_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, txt, today(), b.due_date, 'Ingot Casting', Number(b.customer_id)]);
    for (const p of pids) {
      if (!(await t.query('SELECT p_id FROM PRODUCTS WHERE p_id = ?', [p])).length) fail(400, 'VALIDATION', 'Product not found', 'المنتج غير موجود');
      await t.run('INSERT INTO INVOLVES (co_id, p_id) VALUES (?, ?)', [id, p]);
    }
    return id;
  });
  res.status(201).json({ id });
}));
r.put('/orders/:id/status', need('Manager', 'Goldsmith'), wrap(async (req, res) => {
  const id = intId(req.params.id), status = String(req.body?.status || '');
  if (!ORDER_STATUSES.includes(status)) fail(400, 'VALIDATION', 'Unknown status', 'حالة غير معروفة');
  if (req.user.role === 'Goldsmith') {
    if (status === 'Delivered') fail(403, 'FORBIDDEN', 'Only the manager marks an order as delivered', 'المدير فقط يحدد الطلب كمُسلَّم');
    const mine = await query('SELECT e_id FROM CRAFTS WHERE co_id = ? AND e_id = ?', [id, req.user.id]);
    if (!mine.length) fail(403, 'FORBIDDEN', 'This order is not assigned to you', 'هذا الطلب غير مسند إليك');
  }
  const { run } = await import('../db.js');
  const n = await run('UPDATE CUSTOMIZED_ORDERS SET co_status = ? WHERE co_id = ?', [status, id]);
  if (!n) fail(404, 'NOT_FOUND', 'Order not found', 'الطلب غير موجود');
  res.json({ ok: true });
}));
r.put('/orders/:id/crew', need('Manager'), wrap(async (req, res) => {
  const id = intId(req.params.id);
  const ids = [...new Set((Array.isArray(req.body?.employee_ids) ? req.body.employee_ids : []).filter(isInt).map(Number))];
  await transaction(async (t) => {
    if (!(await t.query('SELECT co_id FROM CUSTOMIZED_ORDERS WHERE co_id = ?', [id])).length) fail(404, 'NOT_FOUND', 'Order not found', 'الطلب غير موجود');
    await t.run('DELETE FROM CRAFTS WHERE co_id = ?', [id]);
    for (const e of ids) {
      if (!(await t.query("SELECT e_id FROM EMPLOYEES WHERE e_id = ? AND e_role = 'Goldsmith'", [e])).length) fail(400, 'VALIDATION', 'Only goldsmiths can be assigned', 'يمكن إسناد الصاغة فقط');
      await t.run('INSERT INTO CRAFTS (e_id, co_id) VALUES (?, ?)', [e, id]);
    }
  });
  res.json({ ok: true });
}));

/* ------------------------------ stock + prices ------------------------------ */
r.get('/stock', need(...ALL), wrap(async (_req, res) => {
  const items = await query(`SELECT j.j_id, j.j_tag_no, j.j_hallmark_no, j.j_gross_weight, j.j_status, p.p_name, p.p_category,
      m.m_name, m.m_purity_grade, m.m_sell_per_g FROM JEWELRY_ITEMS j JOIN PRODUCTS p ON p.p_id = j.p_id JOIN METALS m ON m.m_id = j.m_id
      ORDER BY j.j_status ASC, j.j_tag_no`);
  const stones = await query('SELECT j_id, st_name, st_carat_weight FROM ITEM_STONES ORDER BY st_id');
  const sb = {}; stones.forEach((s) => (sb[s.j_id] ||= []).push(`${s.st_name} ${s.st_carat_weight}ct`));
  const products = await query('SELECT p_id, p_sku, p_name, p_category, p_base_price, p_price_adj, p_size, p_color FROM PRODUCTS ORDER BY p_category, p_name');
  res.json({
    items: items.map((i) => ({ ...i, stones: sb[i.j_id] || [], value: round2(Number(i.j_gross_weight) * Number(i.m_sell_per_g)) })),
    products,
  });
}));
r.get('/prices', need(...ALL), wrap(async (_req, res) => {
  res.json({
    metals: await query('SELECT m_id, m_name, m_purity_grade, m_fineness, m_sell_per_g, m_buy_per_g, m_effective_date FROM METALS ORDER BY m_name, m_fineness'),
    rates: await query('SELECT fx_id, cu_code, fx_rate_to_egp, fx_effective_date FROM EXCHANGE_RATES ORDER BY cu_code, fx_effective_date DESC'),
    currencies: await query('SELECT cu_code, cu_name FROM CURRENCIES ORDER BY cu_code'),
  });
}));
r.put('/metals/:id', need('Manager'), wrap(async (req, res) => {
  const id = intId(req.params.id), sell = Number(req.body?.sell), buy = Number(req.body?.buy);
  if (!(sell > 0) || !(buy > 0)) fail(400, 'VALIDATION', 'Prices must be positive numbers', 'الأسعار يجب أن تكون أرقامًا موجبة');
  if (buy > sell) fail(400, 'VALIDATION', 'Buy price cannot be higher than the sell price', 'سعر الشراء لا يزيد عن سعر البيع');
  const { run } = await import('../db.js');
  const n = await run('UPDATE METALS SET m_sell_per_g = ?, m_buy_per_g = ?, m_effective_date = ? WHERE m_id = ?', [sell, buy, today(), id]);
  if (!n) fail(404, 'NOT_FOUND', 'Metal not found', 'المعدن غير موجود');
  res.json({ ok: true });
}));
r.post('/rates', need('Manager'), wrap(async (req, res) => {
  const cu = String(req.body?.currency || ''), rate = Number(req.body?.rate), date = req.body?.date || today();
  if (!(rate > 0)) fail(400, 'VALIDATION', 'Rate must be a positive number', 'السعر يجب أن يكون رقمًا موجبًا');
  if (!isDate(date)) fail(400, 'VALIDATION', 'Invalid date', 'تاريخ غير صحيح');
  try {
    await transaction(async (t) => {
      if (!(await t.query('SELECT cu_code FROM CURRENCIES WHERE cu_code = ?', [cu])).length) fail(400, 'VALIDATION', 'Unknown currency', 'عملة غير معروفة');
      const id = await nextId(t, 'EXCHANGE_RATES', 'fx_id');
      await t.run('INSERT INTO EXCHANGE_RATES (fx_id, fx_rate_to_egp, fx_effective_date, cu_code) VALUES (?, ?, ?, ?)', [id, rate, date, cu]);
    });
  } catch (e) {
    if (classify(e) === 'UNIQUE') fail(409, 'DUPLICATE', 'This currency already has a rate on that date', 'هذه العملة لها سعر بالفعل في هذا التاريخ');
    throw e;
  }
  res.status(201).json({ ok: true });
}));

/* ------------------------------ dashboard ------------------------------ */
r.get('/dashboard', need('Manager'), wrap(async (_req, res) => {
  const t0 = today();
  const sales = await query(`SELECT s.sl_id, s.sl_invoice_no, s.sl_date, s.sl_discount, s.e_id, e.e_first_name, e.e_second_name
    FROM SALES s JOIN EMPLOYEES e ON e.e_id = s.e_id`);
  const lines = await query('SELECT sl_id, sll_qty, sll_weight_g, sll_applied_rate, sll_making_charge FROM SALE_LINES');
  const pays = await query('SELECT cu_code, py_amount, py_exchange_rate FROM PAYMENTS');
  const gross = {}; lines.forEach((l) => (gross[l.sl_id] = (gross[l.sl_id] || 0) + lineTotal(l)));
  const S = sales.map((s) => ({ ...s, net: round2((gross[s.sl_id] || 0) - Number(s.sl_discount)) }));
  const day30 = new Date(Date.now() - 29 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const rev = (arr) => round2(arr.reduce((a, s) => a + s.net, 0));
  const last30 = S.filter((s) => s.sl_date >= day30);
  // revenue per day (last 14 days, zero-filled)
  const perDay = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const day = S.filter((s) => s.sl_date === d);
    perDay.push({ date: d, total: rev(day), count: day.length });
  }
  const byEmp = {};
  S.forEach((s) => { const k = s.e_id; (byEmp[k] ||= { id: k, name: `${s.e_first_name} ${s.e_second_name}`, total: 0, count: 0 }); byEmp[k].total += s.net; byEmp[k].count++; });
  const byCur = {};
  pays.forEach((p) => (byCur[p.cu_code] = (byCur[p.cu_code] || 0) + Number(p.py_amount) * Number(p.py_exchange_rate)));
  const stock = await query(`SELECT j.j_status, j.j_gross_weight, m.m_name, m.m_purity_grade, m.m_sell_per_g FROM JEWELRY_ITEMS j JOIN METALS m ON m.m_id = j.m_id`);
  const showcase = stock.filter((x) => x.j_status === 'In Showcase');
  const byMetal = {};
  showcase.forEach((x) => { const k = `${x.m_name} ${x.m_purity_grade}`; byMetal[k] = (byMetal[k] || 0) + Number(x.j_gross_weight) * Number(x.m_sell_per_g); });
  const orders = await query(`SELECT o.co_id, o.co_due_date, o.co_status, c.c_first_name, c.c_last_name FROM CUSTOMIZED_ORDERS o JOIN CUSTOMERS c ON c.c_id = o.c_id`);
  const overdue = orders.filter((o) => o.co_due_date < t0 && !['Ready', 'Delivered'].includes(o.co_status));
  const byStatus = {}; orders.forEach((o) => (byStatus[o.co_status] = (byStatus[o.co_status] || 0) + 1));
  res.json({
    today: t0,
    kpi: {
      revenue30: rev(last30), invoices30: last30.length, revenueAll: rev(S), invoicesAll: S.length,
      avgInvoice: S.length ? round2(rev(S) / S.length) : 0,
      showcaseCount: showcase.length, showcaseValue: round2(showcase.reduce((a, x) => a + Number(x.j_gross_weight) * Number(x.m_sell_per_g), 0)),
      openOrders: orders.filter((o) => !['Ready', 'Delivered'].includes(o.co_status)).length, overdueCount: overdue.length,
    },
    perDay,
    topEmployees: Object.values(byEmp).map((x) => ({ ...x, total: round2(x.total) })).sort((a, b) => b.total - a.total).slice(0, 6),
    byCurrency: Object.entries(byCur).map(([k, v]) => ({ code: k, egp: round2(v) })).sort((a, b) => b.egp - a.egp),
    stockByMetal: Object.entries(byMetal).map(([k, v]) => ({ name: k, value: round2(v) })).sort((a, b) => b.value - a.value),
    ordersByStatus: ORDER_STATUSES.map((s) => ({ status: s, count: byStatus[s] || 0 })),
    overdue: overdue.map((o) => ({ id: o.co_id, due: o.co_due_date, status: o.co_status, customer: `${o.c_first_name} ${o.c_last_name}` })),
  });
}));

export default r;
