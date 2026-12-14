// End-to-end API test against a SQLite copy of the same data. Run: npm test
import fs from 'node:fs';
import http from 'node:http';
process.env.DB_DRIVER = 'sqlite';
process.env.SQLITE_FILE = '/tmp/test-run.sqlite';
fs.copyFileSync(new URL('./semiramis.sqlite', import.meta.url).pathname, process.env.SQLITE_FILE);
const { default: app } = await import('../lib/app.js');
const srv = http.createServer(app).listen(0);
const base = `http://127.0.0.1:${srv.address().port}/api`;
let pass = 0, failn = 0;
const ok = (c, m) => { if (c) pass++; else { failn++; console.log('  FAIL:', m); } };

async function call(jar, method, url, body) {
  const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', cookie: jar.c || '' }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) jar.c = sc.split(';')[0];
  let j = null; try { j = await r.json(); } catch { /* */ }
  return { s: r.status, j };
}
async function login(id, pw) { const jar = {}; const r = await call(jar, 'POST', '/login', { id, password: pw }); return { jar, r }; }

const PW = { 1: '29001011201111', 2: '29505051201112', 3: '29908081201113', 4: '29203031201114', 5: '29707071201115' };
// find the ssn of each role from the DB so the test does not depend on guesses
const { query } = await import('../lib/db.js');
const emps = await query('SELECT e_id, e_ssn, e_role FROM EMPLOYEES');
const by = (role) => emps.find((e) => e.e_role === role);
const M = by('Manager'), CA = emps.find((e) => e.e_id === 251008718), SC = emps.find((e) => e.e_id === 251008620), GS = emps.find((e) => e.e_id === 251009021);

console.log('login');
let r = await login(M.e_id, 'wrong'); ok(r.r.s === 401, 'wrong password rejected');
const m = await login(M.e_id, M.e_ssn); ok(m.r.s === 200 && m.r.j.role === 'Manager', 'manager login');
const ca = await login(CA.e_id, CA.e_ssn); ok(ca.r.j.role === 'Cashier', 'cashier login');
const sc = await login(SC.e_id, SC.e_ssn); ok(sc.r.j.role === 'Sales Consultant', 'consultant login');
const gs = await login(GS.e_id, GS.e_ssn); ok(gs.r.j.role === 'Goldsmith', 'goldsmith login');
ok((await call({}, 'GET', '/stock')).s === 401, 'no cookie => 401');
const bad = { c: ca.jar.c.slice(0, -3) + 'xxx' }; ok((await call(bad, 'GET', '/stock')).s === 401, 'tampered cookie rejected');

console.log('permissions');
const cases = [
  [ca, 'GET', '/dashboard', 403], [ca, 'GET', '/data', 403], [ca, 'POST', '/report/run', 403], [gs, 'GET', '/catalog', 403], [gs, 'GET', '/customers', 403],
  [ca, 'GET', '/stock', 200], [gs, 'GET', '/stock', 200], [sc, 'GET', '/catalog', 200], [m.jar && m, 'GET', '/dashboard', 200], [ca, 'GET', '/certificates', 403],
  [ca, 'PUT', '/metals/1', 403], [sc, 'POST', '/orders', 400], [ca, 'POST', '/orders', 403],
];
for (const [u, meth, url, want] of cases) { const x = await call(u.jar || u, meth, url, meth === 'GET' ? undefined : {}); ok(x.s === want, `${meth} ${url} expected ${want} got ${x.s}`); }

console.log('stock/catalog');
const cat = (await call(ca.jar, 'GET', '/catalog')).j;
ok(cat.items.length >= 5 && cat.products.length >= 5 && cat.rates.USD, 'catalog has items, products and rates');
ok(cat.items.every((i) => i.j_gross_weight > 0), 'items have weight');

console.log('new sale');
const it = cat.items[0], prod = cat.products.find((p) => p.p_category === 'Papyrus');
const makingFee = 500;
const metalVal = Number(it.j_gross_weight) * Number(it.m_sell_per_g);
const net = metalVal + makingFee + prod.price * 2 - 100;
const usdRate = cat.rates.USD.rate;
// pay half in USD, rest in EGP
const usd = Math.round((net / 2 / usdRate) * 100) / 100;
const egpLeft = Math.round((net - usd * usdRate) * 100) / 100;
let s = await call(ca.jar, 'POST', '/sales', { lines: [{ tag: it.j_tag_no, making: makingFee }, { product_id: prod.p_id, qty: 2 }], discount: 100,
  customer_id: 1, payments: [{ method: 'Visa', currency: 'USD', amount: usd }, { method: 'Cash', currency: 'EGP', amount: egpLeft }] });
ok(s.s === 201, 'sale created ' + JSON.stringify(s.j));
const sid = s.j.id;
const rec = (await call(ca.jar, 'GET', '/sales/' + sid)).j;
ok(Math.abs(rec.net - net) < 0.01, `net matches (${rec.net} vs ${net})`);
ok(Math.abs(rec.paid_egp - rec.net) <= 1, 'paid equals net');
ok(rec.sale.e_id === CA.e_id, 'invoice belongs to the cashier');
ok((await call(ca.jar, 'GET', '/catalog')).j.items.every((i) => i.j_tag_no !== it.j_tag_no), 'sold tag left the catalog');
ok((await call(ca.jar, 'POST', '/sales', { lines: [{ tag: it.j_tag_no }], payments: [{ method: 'Cash', currency: 'EGP', amount: 1 }] })).s === 409, 'selling same tag again is refused');
ok((await call(ca.jar, 'POST', '/sales', { lines: [{ product_id: prod.p_id, qty: 1 }], payments: [{ method: 'Cash', currency: 'EGP', amount: 5 }] })).j.error.code === 'PAYMENT_MISMATCH', 'under-payment refused');
ok((await call(sc.jar, 'GET', '/sales/' + sid)).s === 403, 'consultant cannot open the cashier invoice');
ok((await call(m.jar, 'GET', '/sales/' + sid)).s === 200, 'manager can open any invoice');
const failed = await call(ca.jar, 'POST', '/sales', { lines: [{ tag: cat.items[1].j_tag_no }, { product_id: 99999, qty: 1 }], payments: [{ method: 'Cash', currency: 'EGP', amount: 1 }] });
ok(failed.s === 400 && (await call(ca.jar, 'GET', '/catalog')).j.items.some((i) => i.j_tag_no === cat.items[1].j_tag_no), 'failed sale rolls back (tag still available)');

console.log('certificate');
const certs = (await call(m.jar, 'GET', '/certificates')).j;
ok(certs.length >= 6 && certs.every((c) => /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(c.code)), 'certificates have codes');
const v = (await call({}, 'GET', '/verify/' + certs[0].code)).j; ok(v.valid && v.tag === certs[0].sll_tag_no, 'public verify works');
ok(!(await call({}, 'GET', '/verify/AAAA-BBBB-CCCC')).j.valid, 'wrong code is invalid');

console.log('customers');
let c = await call(sc.jar, 'POST', '/customers', { first_name: 'Test', last_name: 'Tourist', type: 'International Tourist', nationality: 'Italy', phones: ['+391'] });
ok(c.s === 400, 'tourist without passport refused');
c = await call(sc.jar, 'POST', '/customers', { first_name: 'Test', last_name: 'Tourist', type: 'International Tourist', passport_no: 'X1', nationality: 'Italy', phones: ['+391', '+392'] });
ok(c.s === 201, 'tourist created'); const cid = c.j.id;
ok((await call(sc.jar, 'GET', '/customers?q=%2B392')).j.some((x) => x.c_id === cid), 'search by phone');
ok((await call(sc.jar, 'PUT', '/customers/' + cid, { first_name: 'Test2', last_name: 'Tourist', type: 'Local', national_id: '1234', phones: [] })).s === 200, 'update customer');
ok((await call(sc.jar, 'DELETE', '/customers/' + cid)).s === 403, 'consultant cannot delete');
ok((await call(m.jar, 'DELETE', '/customers/' + cid)).s === 200, 'manager deletes unused customer');
const del = await call(m.jar, 'DELETE', '/customers/1'); ok(del.s === 409 && del.j.error.code === 'IN_USE', 'customer with invoices cannot be deleted (friendly)');

console.log('orders');
const orders = (await call(m.jar, 'GET', '/orders')).j;
ok(orders.some((o) => o.overdue), 'an overdue order exists');
const mine = (await call(gs.jar, 'GET', '/orders')).j; ok(mine.length > 0 && mine.every((o) => o.crew.some((x) => x.id === GS.e_id)), 'goldsmith sees only his orders');
const other = orders.find((o) => !o.crew.some((x) => x.id === GS.e_id));
ok((await call(gs.jar, 'PUT', `/orders/${other.co_id}/status`, { status: 'Ready' })).s === 403, 'goldsmith cannot change others');
ok((await call(gs.jar, 'PUT', `/orders/${mine[0].co_id}/status`, { status: 'Hallmarking' })).s === 200, 'goldsmith changes own');
ok((await call(gs.jar, 'PUT', `/orders/${mine[0].co_id}/status`, { status: 'Delivered' })).s === 403, 'goldsmith cannot deliver');
const no = await call(sc.jar, 'POST', '/orders', { customer_id: 2, due_date: '2027-01-20', engraved_text: 'TEST', product_ids: [1, 2] }); ok(no.s === 201, 'consultant adds order');
ok((await call(m.jar, 'PUT', `/orders/${no.j.id}/crew`, { employee_ids: [GS.e_id] })).s === 200, 'manager assigns crew');
ok((await call(m.jar, 'PUT', `/orders/${no.j.id}/crew`, { employee_ids: [1] })).s === 400, 'cannot assign a non-goldsmith');

console.log('prices');
ok((await call(m.jar, 'PUT', '/metals/1', { sell: 4000, buy: 3800 })).s === 200, 'manager sets metal price');
ok((await call(m.jar, 'PUT', '/metals/1', { sell: 100, buy: 200 })).s === 400, 'buy > sell refused');
ok((await call(m.jar, 'POST', '/rates', { currency: 'USD', rate: 49, date: '2026-12-14' })).s === 201, 'new rate');
ok((await call(m.jar, 'POST', '/rates', { currency: 'USD', rate: 49, date: '2026-12-14' })).s === 409, 'duplicate rate refused');
ok((await call(ca.jar, 'GET', '/catalog')).j.rates.USD.rate === 49, 'latest rate is used');

console.log('dashboard');
const d = (await call(m.jar, 'GET', '/dashboard')).j; ok(d.kpi.invoicesAll >= 13 && d.perDay.length === 14 && d.kpi.overdueCount >= 1, 'dashboard KPIs ' + JSON.stringify(d.kpi));

console.log('data management');
const tabs = (await call(m.jar, 'GET', '/data')).j; ok(tabs.length === 24, '24 tables');
for (const t of tabs) { const x = await call(m.jar, 'GET', `/data/${t.name}/meta`); const y = await call(m.jar, 'GET', `/data/${t.name}?size=5`); ok(x.s === 200 && y.s === 200 && y.j.total >= 10, `${t.name} meta+list (${y.j?.total})`); }
ok((await call(m.jar, 'GET', '/data/CUSTOMERS?q=Sophie')).j.total >= 1, 'search');
ok((await call(m.jar, 'GET', '/data/EMPLOYEES;DROP')).s === 404, 'unknown table refused');
ok((await call(m.jar, 'GET', '/data/EMPLOYEES?sort=e_id;DROP%20TABLE')).s === 200, 'bad sort is ignored');
let ins = await call(m.jar, 'POST', '/data/CURRENCIES', { values: { cu_code: 'JPY', cu_name: 'Japanese Yen' } }); ok(ins.s === 201, 'insert');
ok((await call(m.jar, 'POST', '/data/CURRENCIES', { values: { cu_code: 'JPY', cu_name: 'x' } })).j.error.code === 'DUPLICATE', 'duplicate key friendly');
ok((await call(m.jar, 'POST', '/data/CURRENCIES', { values: { cu_code: 'ZZ' } })).j.error.errors.cu_name, 'missing field flagged');
ok((await call(m.jar, 'PUT', '/data/CURRENCIES', { key: { cu_code: 'JPY' }, values: { cu_code: 'JPY', cu_name: 'Yen' } })).s === 200, 'update');
ok((await call(m.jar, 'DELETE', '/data/CURRENCIES', { key: { cu_code: 'JPY' } })).s === 200, 'delete');
const fk = await call(m.jar, 'DELETE', '/data/CURRENCIES', { key: { cu_code: 'EGP' } }); ok(fk.s === 409 && fk.j.error.code === 'IN_USE', 'delete blocked by FK is friendly');
ok((await call(m.jar, 'POST', '/data/EXCHANGE_RATES', { values: { fx_id: 99, fx_rate_to_egp: 1, fx_effective_date: '2026-12-01', cu_code: 'QQQ' } })).j.error.code === 'BAD_REF', 'bad FK on insert is friendly');
ok((await call(m.jar, 'POST', '/data/EMPLOYEES', { values: { e_id: 77, e_first_name: 'A', e_second_name: 'B', e_ssn: '7', e_role: 'King', e_salary: 1 } })).s === 400, 'role must be one of the 4');

console.log('report builder');
const meta = (await call(m.jar, 'GET', '/report/subjects')).j; ok(meta.subjects.length === 12, '12 subjects');
const run = async (spec) => call(m.jar, 'POST', '/report/run', spec);
let x = await run({ subject: 'employees', columns: ['e_id', 'e_first', 'e_role', 'e_salary'], filters: { logic: 'AND', rules: [{ col: 'e_salary', op: '>=', v: 9000 }] }, order: [{ idx: 3, dir: 'desc' }] });
ok(x.s === 200 && x.j.rows.length > 0 && x.j.rows.every((r) => r[3] >= 9000) && x.j.rows[0][3] >= x.j.rows.at(-1)[3], 'filter + sort');
x = await run({ subject: 'employees', group: ['e_role'], aggs: [{ fn: 'COUNT', col: '*' }, { fn: 'AVG', col: 'e_salary' }, { fn: 'MAX', col: 'e_salary' }], order: [{ idx: 1, dir: 'desc' }] });
ok(x.s === 200 && x.j.rows.length === 4 && x.j.rows.reduce((a, r) => a + r[1], 0) === 12, 'group by with COUNT/AVG/MAX');
x = await run({ subject: 'lines', group: ['l_emp'], aggs: [{ fn: 'SUM', col: 'l_total' }], having: [{ agg: 0, op: '>', v: 1000 }] });
ok(x.s === 200 && x.j.rows.every((r) => r[1] > 1000), 'HAVING');
x = await run({ subject: 'invoices', columns: ['s_no', 's_net', 's_paid', 's_commission'], filters: { logic: 'OR', rules: [{ col: 's_agency', op: 'IS NOT NULL' }, { col: 's_discount', op: '>', v: 250 }] } });
ok(x.s === 200 && x.j.rows.length >= 3, 'OR + IS NOT NULL + computed columns ' + (x.j.error?.en || ''));
const inv = await run({ subject: 'invoices', columns: ['s_no', 's_net', 's_paid'] });
ok(inv.j.rows.every((r) => Math.abs(r[1] - r[2]) <= 1.01), 'invoice net = paid for all invoices (including the new one)');
x = await run({ subject: 'customers', columns: ['c_first', 'c_nat'], filters: { logic: 'AND', rules: [{ col: 'c_first', op: 'LIKE', v: 'a', mode: 'starts' }, { col: 'c_id', op: 'BETWEEN', v: 1, v2: 8 }, { col: 'c_type', op: 'IN', v: 'Local,VIP' }] } });
ok(x.s === 200, 'LIKE + BETWEEN + IN');
x = await run({ subject: 'orders', columns: ['o_id', 'o_due', 'o_status'], filters: { rules: [{ col: 'o_due', op: '<', v: '2026-12-14' }, { col: 'o_status', op: '<>', v: 'Ready' }] } });
ok(x.s === 200 && x.j.rows.length >= 1, 'overdue preset');
x = await run({ subject: 'drawer', columns: ['d_session', 'd_cur', 'd_var'], filters: { rules: [{ col: 'd_var', op: '<>', v: 0 }] } }); ok(x.s === 200, 'drawer variance');
x = await run({ subject: 'jewelry', group: ['j_status'], aggs: [{ fn: 'SUM', col: 'j_value' }, { fn: 'COUNT', col: '*' }] }); ok(x.s === 200 && x.j.rows.length === 2, 'stock value by status');
x = await run({ subject: 'employees', columns: ['e_first'], filters: { rules: [{ col: 'e_first; DROP TABLE EMPLOYEES', op: '=', v: 'x' }] } }); ok(x.s === 400, 'unknown column rejected');
x = await run({ subject: 'employees', columns: ['e_first'], filters: { rules: [{ col: 'e_first', op: 'OR 1=1 --', v: 'x' }] } }); ok(x.s === 400, 'unknown operator rejected');
x = await run({ subject: 'employees', columns: ['e_first'], filters: { rules: [{ col: 'e_first', op: '=', v: "x' OR '1'='1" }] } }); ok(x.s === 200 && x.j.rows.length === 0, 'injection text is just a value');
x = await run({ subject: 'invoices', group: ['s_emp'], aggs: [{ fn: 'SUM', col: 's_net' }] }); ok(x.s === 400, 'cannot SUM a cross-table calculated column');
x = await run({ subject: 'nope', columns: ['a'] }); ok(x.s === 400, 'unknown subject');
x = await run({ subject: 'employees', columns: ['e_first'], filters: { rules: [{ col: 'e_salary', op: '>', v: 'abc' }] } }); ok(x.s === 400, 'non-numeric value for a number column');

console.log(`\n${pass} passed, ${failn} failed`);
srv.close();
process.exit(failn ? 1 : 0);
