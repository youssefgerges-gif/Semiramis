import crypto from 'node:crypto';
import { Router } from 'express';
import { query, transaction, nextId } from '../db.js';
import { need, wrap, fail, today, pad, round2, isInt, isDate, intId, pickLatestRates, lineTotal } from '../util.js';

const r = Router();
const SELLERS = ['Manager', 'Cashier', 'Sales Consultant'];
export const METHODS = ['Cash', 'Visa', 'MasterCard'];

async function ratesNow(q = query) {
  return pickLatestRates(await q('SELECT cu_code, fx_rate_to_egp, fx_effective_date FROM EXCHANGE_RATES'));
}

// everything the "new sale" screen needs
r.get('/catalog', need(...SELLERS), wrap(async (_req, res) => {
  const items = await query(`SELECT j.j_id, j.j_tag_no, j.j_hallmark_no, j.j_gross_weight, p.p_id, p.p_name, p.p_category,
      m.m_name, m.m_purity_grade, m.m_sell_per_g
    FROM JEWELRY_ITEMS j JOIN PRODUCTS p ON p.p_id = j.p_id JOIN METALS m ON m.m_id = j.m_id
    WHERE j.j_status = 'In Showcase' ORDER BY j.j_tag_no`);
  const products = await query(`SELECT p_id, p_name, p_category, p_base_price, p_price_adj FROM PRODUCTS
    WHERE p_base_price > 0 ORDER BY p_category, p_name`);
  const rates = await ratesNow();
  const customers = await query('SELECT c_id, c_first_name, c_last_name, c_type FROM CUSTOMERS ORDER BY c_first_name');
  const visits = await query(`SELECT v.v_id, v.v_date, v.v_nationality, v.v_party_size, t.ta_name FROM VISITS v
    LEFT JOIN TRAVEL_AGENCIES t ON t.ta_id = v.ta_id ORDER BY v.v_date DESC`);
  res.json({
    items: items.map((i) => ({ ...i, metal_value: round2(Number(i.j_gross_weight) * Number(i.m_sell_per_g)) })),
    products: products.map((p) => ({ ...p, price: round2(Number(p.p_base_price) + Number(p.p_price_adj)) })),
    rates, customers, visits, methods: METHODS, today: today(),
  });
}));

async function totalsFor(rows) {
  const lines = await query('SELECT sl_id, sll_qty, sll_weight_g, sll_applied_rate, sll_making_charge FROM SALE_LINES');
  const pays = await query('SELECT sl_id, py_amount, py_exchange_rate FROM PAYMENTS');
  const gross = {}, paid = {};
  for (const l of lines) gross[l.sl_id] = (gross[l.sl_id] || 0) + lineTotal(l);
  for (const p of pays) paid[p.sl_id] = (paid[p.sl_id] || 0) + Number(p.py_amount) * Number(p.py_exchange_rate);
  return rows.map((s) => ({ ...s, subtotal: round2(gross[s.sl_id] || 0), net: round2((gross[s.sl_id] || 0) - Number(s.sl_discount)), paid_egp: round2(paid[s.sl_id] || 0) }));
}

r.get('/sales', need(...SELLERS), wrap(async (req, res) => {
  const own = req.user.role !== 'Manager';
  const q = String(req.query.q || '').trim();
  let sql = `SELECT s.sl_id, s.sl_invoice_no, s.sl_date, s.sl_discount, s.c_id, s.e_id, c.c_first_name, c.c_last_name,
      e.e_first_name, e.e_second_name FROM SALES s LEFT JOIN CUSTOMERS c ON c.c_id = s.c_id JOIN EMPLOYEES e ON e.e_id = s.e_id WHERE 1 = 1`;
  const params = [];
  if (own) { sql += ' AND s.e_id = ?'; params.push(req.user.id); }
  if (q) { sql += ' AND (s.sl_invoice_no LIKE ? OR c.c_first_name LIKE ? OR c.c_last_name LIKE ?)'; params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  sql += ' ORDER BY s.sl_date DESC, s.sl_id DESC';
  res.json(await totalsFor(await query(sql, params)));
}));

export async function loadSale(id, t = { query }) {
  const h = (await t.query(`SELECT s.sl_id, s.sl_invoice_no, s.sl_date, s.sl_discount, s.c_id, s.e_id, s.v_id,
      c.c_first_name, c.c_last_name, c.c_type, c.c_nationality, e.e_first_name, e.e_second_name, e.e_role
    FROM SALES s LEFT JOIN CUSTOMERS c ON c.c_id = s.c_id JOIN EMPLOYEES e ON e.e_id = s.e_id WHERE s.sl_id = ?`, [id]))[0];
  if (!h) return null;
  const lines = await t.query(`SELECT l.sll_id, l.sll_tag_no, l.sll_qty, l.sll_weight_g, l.sll_applied_rate, l.sll_making_charge, l.p_id, p.p_name, p.p_category
    FROM SALE_LINES l LEFT JOIN PRODUCTS p ON p.p_id = l.p_id WHERE l.sl_id = ? ORDER BY l.sll_id`, [id]);
  const pays = await t.query('SELECT py_id, py_date, py_method, py_amount, py_exchange_rate, cu_code FROM PAYMENTS WHERE sl_id = ? ORDER BY py_id', [id]);
  const L = lines.map((l) => ({ ...l, total: round2(lineTotal(l)) }));
  const subtotal = round2(L.reduce((a, l) => a + l.total, 0));
  const P = pays.map((p) => ({ ...p, egp: round2(Number(p.py_amount) * Number(p.py_exchange_rate)) }));
  return { sale: h, lines: L, payments: P, subtotal, discount: Number(h.sl_discount), net: round2(subtotal - Number(h.sl_discount)), paid_egp: round2(P.reduce((a, p) => a + p.egp, 0)) };
}

r.get('/sales/:id', need(...SELLERS), wrap(async (req, res) => {
  const d = await loadSale(intId(req.params.id));
  if (!d) fail(404, 'NOT_FOUND', 'Invoice not found', 'الفاتورة غير موجودة');
  if (req.user.role !== 'Manager' && d.sale.e_id !== req.user.id) fail(403, 'FORBIDDEN', 'This invoice belongs to another employee', 'هذه الفاتورة تخص موظفًا آخر');
  res.json(d);
}));

r.post('/sales', need(...SELLERS), wrap(async (req, res) => {
  const b = req.body || {};
  const inLines = Array.isArray(b.lines) ? b.lines : [];
  const inPays = Array.isArray(b.payments) ? b.payments : [];
  if (!inLines.length) fail(400, 'NO_LINES', 'Add at least one item', 'أضف صنفًا واحدًا على الأقل');
  if (!inPays.length) fail(400, 'NO_PAYMENTS', 'Add at least one payment', 'أضف دفعة واحدة على الأقل');
  const discount = round2(Number(b.discount || 0));
  if (!(discount >= 0)) fail(400, 'BAD_DISCOUNT', 'Discount cannot be negative', 'الخصم لا يمكن أن يكون سالبًا');

  const id = await transaction(async (t) => {
    const rates = await ratesNow(t.query);
    const slId = await nextId(t, 'SALES', 'sl_id');
    let sllId = await nextId(t, 'SALE_LINES', 'sll_id');
    let pyId = await nextId(t, 'PAYMENTS', 'py_id');
    const date = today();
    const invoice = `INV-${date.slice(0, 4)}-${pad(slId, 4)}`;

    let customer = null;
    if (b.customer_id !== undefined && b.customer_id !== null && b.customer_id !== '') {
      if (!isInt(b.customer_id)) fail(400, 'BAD_INPUT', 'Invalid customer', 'عميل غير صحيح');
      const c = await t.query('SELECT c_id FROM CUSTOMERS WHERE c_id = ?', [Number(b.customer_id)]);
      if (!c.length) fail(400, 'BAD_INPUT', 'Customer not found', 'العميل غير موجود');
      customer = Number(b.customer_id);
    }
    let visit = null;
    if (b.visit_id !== undefined && b.visit_id !== null && b.visit_id !== '') {
      if (!isInt(b.visit_id)) fail(400, 'BAD_INPUT', 'Invalid visit', 'زيارة غير صحيحة');
      const v = await t.query('SELECT v_id FROM VISITS WHERE v_id = ?', [Number(b.visit_id)]);
      if (!v.length) fail(400, 'BAD_INPUT', 'Visit not found', 'الزيارة غير موجودة');
      visit = Number(b.visit_id);
    }

    // prices are always taken from the database, never from the browser
    const lines = []; const seenTags = new Set();
    for (const l of inLines) {
      if (l.tag) {
        const tag = String(l.tag);
        if (seenTags.has(tag)) fail(400, 'DUP_TAG', `Tag ${tag} is added twice`, `القطعة ${tag} مضافة مرتين`);
        seenTags.add(tag);
        const it = (await t.query(`SELECT j.j_id, j.j_gross_weight, j.j_status, j.p_id, m.m_sell_per_g FROM JEWELRY_ITEMS j
          JOIN METALS m ON m.m_id = j.m_id WHERE j.j_tag_no = ?`, [tag]))[0];
        if (!it) fail(400, 'NO_ITEM', `Tag ${tag} does not exist`, `القطعة ${tag} غير موجودة`);
        if (it.j_status !== 'In Showcase') fail(409, 'ITEM_SOLD', `Tag ${tag} is not available (${it.j_status})`, `القطعة ${tag} غير متاحة (${it.j_status})`);
        const making = round2(Number(l.making || 0));
        if (!(making >= 0)) fail(400, 'BAD_INPUT', 'Making charge cannot be negative', 'المصنعية لا يمكن أن تكون سالبة');
        lines.push({ tag, j_id: it.j_id, qty: 1, weight: Number(it.j_gross_weight), rate: Number(it.m_sell_per_g), making, p_id: it.p_id });
      } else {
        if (!isInt(l.product_id)) fail(400, 'BAD_INPUT', 'Invalid product', 'منتج غير صحيح');
        const qty = isInt(l.qty) ? Number(l.qty) : 1;
        if (qty < 1 || qty > 99) fail(400, 'BAD_INPUT', 'Quantity must be 1 to 99', 'الكمية من 1 إلى 99');
        const p = (await t.query('SELECT p_id, p_base_price, p_price_adj FROM PRODUCTS WHERE p_id = ?', [Number(l.product_id)]))[0];
        if (!p || Number(p.p_base_price) <= 0) fail(400, 'NO_ITEM', 'Product cannot be sold without a tag', 'هذا المنتج لا يُباع بدون قطعة موسومة');
        lines.push({ tag: null, qty, weight: 0, rate: 0, making: round2(Number(p.p_base_price) + Number(p.p_price_adj)), p_id: p.p_id });
      }
    }
    const subtotal = round2(lines.reduce((a, l) => a + (l.weight * l.rate + l.making) * l.qty, 0));
    if (discount > subtotal) fail(400, 'BAD_DISCOUNT', 'Discount is bigger than the total', 'الخصم أكبر من الإجمالي');
    const net = round2(subtotal - discount);

    const pays = [];
    for (const p of inPays) {
      const method = String(p.method || '');
      if (!METHODS.includes(method)) fail(400, 'BAD_PAYMENT', 'Unknown payment method', 'وسيلة دفع غير معروفة');
      const cur = rates[String(p.currency)];
      if (!cur) fail(400, 'BAD_PAYMENT', 'Unknown currency', 'عملة غير معروفة');
      const amount = round2(Number(p.amount));
      if (!(amount > 0)) fail(400, 'BAD_PAYMENT', 'Payment amount must be positive', 'مبلغ الدفعة يجب أن يكون أكبر من صفر');
      pays.push({ method, cu: String(p.currency), amount, rate: cur.rate, egp: round2(amount * cur.rate) });
    }
    const paid = round2(pays.reduce((a, p) => a + p.egp, 0));
    if (Math.abs(paid - net) > 1) fail(400, 'PAYMENT_MISMATCH', `Payments (${paid} EGP) must equal the invoice total (${net} EGP)`, `مجموع الدفعات (${paid} ج.م) يجب أن يساوي صافي الفاتورة (${net} ج.م)`, { paid, net });

    await t.run('INSERT INTO SALES (sl_id, sl_invoice_no, sl_date, sl_discount, c_id, e_id, v_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [slId, invoice, date, discount, customer, req.user.id, visit]);
    for (const l of lines) {
      await t.run(`INSERT INTO SALE_LINES (sll_id, sll_date, sll_tag_no, sll_qty, sll_weight_g, sll_applied_rate, sll_making_charge, sl_id, p_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [sllId++, date, l.tag, l.qty, l.weight, l.rate, l.making, slId, l.p_id]);
      if (l.tag) {
        const n = await t.run("UPDATE JEWELRY_ITEMS SET j_status = 'Sold' WHERE j_id = ? AND j_status = 'In Showcase'", [l.j_id]);
        if (n !== 1) fail(409, 'ITEM_SOLD', `Tag ${l.tag} was just sold`, `القطعة ${l.tag} اتباعت لتوها`);
      }
    }
    for (const p of pays) {
      await t.run(`INSERT INTO PAYMENTS (py_id, py_date, py_method, py_amount, py_exchange_rate, sl_id, cu_code) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [pyId++, date, p.method, p.amount, p.rate, slId, p.cu]);
    }
    return slId;
  });
  res.status(201).json({ id });
}));

/* ---------- authenticity certificates (Manager) ---------- */
export function verifyCode(tag, hallmark, invoice) {
  const h = crypto.createHash('sha256').update(`SEMIRAMIS|${tag}|${hallmark || ''}|${invoice}`).digest('hex').toUpperCase();
  return `${h.slice(0, 4)}-${h.slice(4, 8)}-${h.slice(8, 12)}`;
}
async function certRows(where = '', params = []) {
  const rows = await query(`SELECT l.sll_id, l.sll_tag_no, l.sll_weight_g, s.sl_id, s.sl_invoice_no, s.sl_date,
      j.j_id, j.j_hallmark_no, p.p_name, p.p_category, m.m_name, m.m_purity_grade, m.m_fineness,
      c.c_first_name, c.c_last_name
    FROM SALE_LINES l JOIN SALES s ON s.sl_id = l.sl_id JOIN JEWELRY_ITEMS j ON j.j_tag_no = l.sll_tag_no
    JOIN PRODUCTS p ON p.p_id = j.p_id JOIN METALS m ON m.m_id = j.m_id LEFT JOIN CUSTOMERS c ON c.c_id = s.c_id
    WHERE l.sll_tag_no IS NOT NULL ${where} ORDER BY s.sl_date DESC, l.sll_id DESC`, params);
  return rows.map((x) => ({ ...x, code: verifyCode(x.sll_tag_no, x.j_hallmark_no, x.sl_invoice_no) }));
}
r.get('/certificates', need('Manager'), wrap(async (_req, res) => res.json(await certRows())));
r.get('/certificates/:id', need('Manager'), wrap(async (req, res) => {
  const c = (await certRows('AND l.sll_id = ?', [intId(req.params.id)]))[0];
  if (!c) fail(404, 'NOT_FOUND', 'Certificate not found', 'الشهادة غير موجودة');
  c.stones = await query('SELECT st_name, st_carat_weight, st_clarity, st_color FROM ITEM_STONES WHERE j_id = ? ORDER BY st_id', [c.j_id]);
  res.json(c);
}));
// public check by code (no sign-in): shows only what the certificate itself shows
r.get('/verify/:code', wrap(async (req, res) => {
  const code = String(req.params.code || '').toUpperCase();
  const c = (await certRows()).find((x) => x.code === code);
  if (!c) return res.json({ valid: false });
  res.json({ valid: true, tag: c.sll_tag_no, product: c.p_name, metal: `${c.m_name} ${c.m_purity_grade}`, weight: c.sll_weight_g, date: c.sl_date, invoice: c.sl_invoice_no });
}));

export default r;
