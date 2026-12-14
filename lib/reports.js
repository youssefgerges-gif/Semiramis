// Report Builder definitions. The browser only ever sends column ids and operators from these lists;
// the server builds the SELECT from the expressions below and passes every value as a parameter.
const C = (id, expr, type, en, ar, sub = false) => ({ id, expr, type, en, ar, sub });
const LINE = '(l.sll_weight_g * l.sll_applied_rate + l.sll_making_charge) * l.sll_qty';
const SUBTOTAL = (alias) => `(SELECT SUM((x.sll_weight_g * x.sll_applied_rate + x.sll_making_charge) * x.sll_qty) FROM SALE_LINES x WHERE x.sl_id = ${alias}.sl_id)`;

export const SUBJECTS = {
  employees: {
    en: 'Employees', ar: 'الموظفون',
    from: 'EMPLOYEES e LEFT JOIN EMPLOYEES sup ON sup.e_id = e.supervisor_id',
    cols: [
      C('e_id', 'e.e_id', 'id', 'Employee ID', 'رقم الموظف'), C('e_first', 'e.e_first_name', 'text', 'First name', 'الاسم الأول'),
      C('e_second', 'e.e_second_name', 'text', 'Second name', 'باقي الاسم'), C('e_ssn', 'e.e_ssn', 'text', 'National ID', 'الرقم القومي'),
      C('e_role', 'e.e_role', 'text', 'Role', 'الوظيفة'), C('e_salary', 'e.e_salary', 'money', 'Salary', 'المرتب'),
      C('sup_id', 'e.supervisor_id', 'id', 'Supervisor ID', 'رقم المشرف'), C('sup_first', 'sup.e_first_name', 'text', 'Supervisor name', 'اسم المشرف'),
      C('e_invoices', '(SELECT COUNT(s.sl_id) FROM SALES s WHERE s.e_id = e.e_id)', 'num', 'Invoices issued', 'عدد الفواتير', true),
      C('e_phones', '(SELECT COUNT(p.e_phone_number) FROM EMPLOYEE_PHONES p WHERE p.e_id = e.e_id)', 'num', 'Phone numbers', 'عدد الأرقام', true),
    ],
  },
  invoices: {
    en: 'Invoices', ar: 'الفواتير',
    from: `SALES s JOIN EMPLOYEES e ON e.e_id = s.e_id LEFT JOIN CUSTOMERS c ON c.c_id = s.c_id
      LEFT JOIN VISITS v ON v.v_id = s.v_id LEFT JOIN TRAVEL_AGENCIES ta ON ta.ta_id = v.ta_id`,
    cols: [
      C('s_no', 's.sl_invoice_no', 'text', 'Invoice no.', 'رقم الفاتورة'), C('s_date', 's.sl_date', 'date', 'Invoice date', 'تاريخ الفاتورة'),
      C('s_discount', 's.sl_discount', 'money', 'Discount', 'الخصم'),
      C('s_emp_id', 'e.e_id', 'id', 'Employee ID', 'رقم الموظف'), C('s_emp', 'e.e_first_name', 'text', 'Employee', 'الموظف'), C('s_emp_role', 'e.e_role', 'text', 'Employee role', 'وظيفة الموظف'),
      C('s_cus', 'c.c_first_name', 'text', 'Customer first name', 'اسم العميل'), C('s_cus_last', 'c.c_last_name', 'text', 'Customer last name', 'لقب العميل'),
      C('s_cus_type', 'c.c_type', 'text', 'Customer type', 'نوع العميل'), C('s_cus_nat', 'c.c_nationality', 'text', 'Customer nationality', 'جنسية العميل'),
      C('s_visit_date', 'v.v_date', 'date', 'Visit date', 'تاريخ الزيارة'), C('s_party', 'v.v_party_size', 'num', 'Party size', 'حجم المجموعة'),
      C('s_agency', 'ta.ta_name', 'text', 'Travel agency', 'شركة السياحة'), C('s_comm_rate', 'ta.ta_commission_rate', 'num', 'Commission rate %', 'نسبة العمولة %'),
      C('s_subtotal', SUBTOTAL('s'), 'money', 'Subtotal (before discount)', 'الإجمالي قبل الخصم', true),
      C('s_net', `(${SUBTOTAL('s')} - s.sl_discount)`, 'money', 'Net total', 'صافي الفاتورة', true),
      C('s_lines', '(SELECT COUNT(y.sll_id) FROM SALE_LINES y WHERE y.sl_id = s.sl_id)', 'num', 'Number of lines', 'عدد البنود', true),
      C('s_paid', '(SELECT SUM(p.py_amount * p.py_exchange_rate) FROM PAYMENTS p WHERE p.sl_id = s.sl_id)', 'money', 'Paid (EGP)', 'المدفوع (ج.م)', true),
      C('s_commission', `((${SUBTOTAL('s')} - s.sl_discount) * COALESCE(ta.ta_commission_rate, 0) / 100)`, 'money', 'Agency commission (EGP)', 'عمولة الشركة (ج.م)', true),
    ],
  },
  lines: {
    en: 'Sale lines', ar: 'بنود المبيعات',
    from: `SALE_LINES l JOIN SALES s ON s.sl_id = l.sl_id JOIN EMPLOYEES e ON e.e_id = s.e_id
      LEFT JOIN CUSTOMERS c ON c.c_id = s.c_id LEFT JOIN PRODUCTS p ON p.p_id = l.p_id`,
    cols: [
      C('l_date', 'l.sll_date', 'date', 'Date', 'التاريخ'), C('l_tag', 'l.sll_tag_no', 'text', 'Tag no.', 'رقم القطعة'),
      C('l_qty', 'l.sll_qty', 'num', 'Quantity', 'الكمية'), C('l_weight', 'l.sll_weight_g', 'num', 'Weight (g)', 'الوزن (جم)'),
      C('l_rate', 'l.sll_applied_rate', 'money', 'Rate per gram', 'سعر الجرام'), C('l_making', 'l.sll_making_charge', 'money', 'Making charge / unit price', 'المصنعية / سعر الوحدة'),
      C('l_total', LINE, 'money', 'Line total', 'إجمالي البند'),
      C('l_metal', '(l.sll_weight_g * l.sll_applied_rate * l.sll_qty)', 'money', 'Metal value', 'قيمة المعدن'),
      C('l_inv', 's.sl_invoice_no', 'text', 'Invoice no.', 'رقم الفاتورة'), C('l_emp', 'e.e_first_name', 'text', 'Employee', 'الموظف'), C('l_emp_role', 'e.e_role', 'text', 'Employee role', 'وظيفة الموظف'),
      C('l_cus', 'c.c_first_name', 'text', 'Customer', 'العميل'), C('l_cus_type', 'c.c_type', 'text', 'Customer type', 'نوع العميل'),
      C('l_prod', 'p.p_name', 'text', 'Product', 'المنتج'), C('l_cat', 'p.p_category', 'text', 'Category', 'الفئة'), C('l_sku', 'p.p_sku', 'text', 'SKU', 'كود المنتج'),
    ],
  },
  payments: {
    en: 'Payments', ar: 'المدفوعات',
    from: `PAYMENTS y JOIN SALES s ON s.sl_id = y.sl_id JOIN CURRENCIES cu ON cu.cu_code = y.cu_code JOIN EMPLOYEES e ON e.e_id = s.e_id`,
    cols: [
      C('y_date', 'y.py_date', 'date', 'Payment date', 'تاريخ الدفع'), C('y_method', 'y.py_method', 'text', 'Method', 'الوسيلة'),
      C('y_amount', 'y.py_amount', 'money', 'Amount (original currency)', 'المبلغ بعملته'), C('y_rate', 'y.py_exchange_rate', 'num', 'Exchange rate', 'سعر الصرف'),
      C('y_egp', '(y.py_amount * y.py_exchange_rate)', 'money', 'Value in EGP', 'القيمة بالجنيه'),
      C('y_cur', 'y.cu_code', 'text', 'Currency', 'العملة'), C('y_cur_name', 'cu.cu_name', 'text', 'Currency name', 'اسم العملة'),
      C('y_inv', 's.sl_invoice_no', 'text', 'Invoice no.', 'رقم الفاتورة'), C('y_emp', 'e.e_first_name', 'text', 'Employee', 'الموظف'),
    ],
  },
  customers: {
    en: 'Customers', ar: 'العملاء',
    from: 'CUSTOMERS c',
    cols: [
      C('c_id', 'c.c_id', 'id', 'Customer ID', 'رقم العميل'), C('c_first', 'c.c_first_name', 'text', 'First name', 'الاسم الأول'), C('c_last', 'c.c_last_name', 'text', 'Last name', 'اللقب'),
      C('c_type', 'c.c_type', 'text', 'Type', 'النوع'), C('c_pass', 'c.c_passport_no', 'text', 'Passport no.', 'رقم الجواز'),
      C('c_nid', 'c.c_national_id', 'text', 'National ID', 'الرقم القومي'), C('c_nat', 'c.c_nationality', 'text', 'Nationality', 'الجنسية'),
      C('c_invoices', '(SELECT COUNT(s.sl_id) FROM SALES s WHERE s.c_id = c.c_id)', 'num', 'Invoices', 'عدد الفواتير', true),
      C('c_spent', `(SELECT SUM(${LINE.replace(/l\./g, 'z.')}) FROM SALE_LINES z JOIN SALES s ON s.sl_id = z.sl_id WHERE s.c_id = c.c_id)`, 'money', 'Total purchases (before discount)', 'إجمالي المشتريات (قبل الخصم)', true),
      C('c_orders', '(SELECT COUNT(o.co_id) FROM CUSTOMIZED_ORDERS o WHERE o.c_id = c.c_id)', 'num', 'Custom orders', 'الطلبات الخاصة', true),
    ],
  },
  products: {
    en: 'Products', ar: 'المنتجات',
    from: 'PRODUCTS p',
    cols: [
      C('p_id', 'p.p_id', 'id', 'Product ID', 'رقم المنتج'), C('p_sku', 'p.p_sku', 'text', 'SKU', 'الكود'), C('p_name', 'p.p_name', 'text', 'Name', 'الاسم'),
      C('p_cat', 'p.p_category', 'text', 'Category', 'الفئة'), C('p_base', 'p.p_base_price', 'money', 'Base price', 'السعر الأساسي'),
      C('p_adj', 'p.p_price_adj', 'money', 'Price adjustment', 'تعديل السعر'), C('p_price', '(p.p_base_price + p.p_price_adj)', 'money', 'Selling price', 'سعر البيع'),
      C('p_size', 'p.p_size', 'text', 'Size', 'المقاس'), C('p_color', 'p.p_color', 'text', 'Colour', 'اللون'),
      C('p_items', '(SELECT COUNT(j.j_id) FROM JEWELRY_ITEMS j WHERE j.p_id = p.p_id)', 'num', 'Tagged items', 'القطع الموسومة', true),
      C('p_sup', '(SELECT COUNT(u.s_id) FROM SUPPLIES u WHERE u.p_id = p.p_id)', 'num', 'Suppliers', 'عدد الموردين', true),
    ],
  },
  jewelry: {
    en: 'Jewelry items', ar: 'قطع المجوهرات',
    from: 'JEWELRY_ITEMS j JOIN PRODUCTS p ON p.p_id = j.p_id JOIN METALS m ON m.m_id = j.m_id',
    cols: [
      C('j_tag', 'j.j_tag_no', 'text', 'Tag no.', 'رقم القطعة'), C('j_hall', 'j.j_hallmark_no', 'text', 'Hallmark no.', 'رقم الدمغة'),
      C('j_weight', 'j.j_gross_weight', 'num', 'Gross weight (g)', 'الوزن القائم (جم)'), C('j_status', 'j.j_status', 'text', 'Status', 'الحالة'),
      C('j_prod', 'p.p_name', 'text', 'Product', 'المنتج'), C('j_cat', 'p.p_category', 'text', 'Category', 'الفئة'),
      C('j_metal', 'm.m_name', 'text', 'Metal', 'المعدن'), C('j_grade', 'm.m_purity_grade', 'text', 'Purity', 'العيار'), C('j_fine', 'm.m_fineness', 'num', 'Fineness', 'النقاء'),
      C('j_sell', 'm.m_sell_per_g', 'money', 'Sell price per g', 'سعر بيع الجرام'), C('j_buy', 'm.m_buy_per_g', 'money', 'Buy price per g', 'سعر شراء الجرام'),
      C('j_value', '(j.j_gross_weight * m.m_sell_per_g)', 'money', 'Metal value', 'قيمة المعدن'),
      C('j_pure', '(j.j_gross_weight * m.m_fineness / 1000)', 'num', 'Pure metal weight (g)', 'وزن المعدن الصافي (جم)'),
      C('j_stones', '(SELECT COUNT(t.st_id) FROM ITEM_STONES t WHERE t.j_id = j.j_id)', 'num', 'Stones', 'عدد الأحجار', true),
    ],
  },
  orders: {
    en: 'Custom orders', ar: 'الطلبات الخاصة',
    from: 'CUSTOMIZED_ORDERS o JOIN CUSTOMERS c ON c.c_id = o.c_id',
    cols: [
      C('o_id', 'o.co_id', 'id', 'Order ID', 'رقم الطلب'), C('o_text', 'o.co_engraved_text', 'text', 'Engraved text', 'النص المنقوش'),
      C('o_date', 'o.co_order_date', 'date', 'Order date', 'تاريخ الطلب'), C('o_due', 'o.co_due_date', 'date', 'Due date', 'تاريخ التسليم'),
      C('o_status', 'o.co_status', 'text', 'Status', 'الحالة'), C('o_cus', 'c.c_first_name', 'text', 'Customer', 'العميل'), C('o_cus_last', 'c.c_last_name', 'text', 'Customer last name', 'لقب العميل'),
      C('o_cus_type', 'c.c_type', 'text', 'Customer type', 'نوع العميل'),
      C('o_prods', '(SELECT COUNT(i.p_id) FROM INVOLVES i WHERE i.co_id = o.co_id)', 'num', 'Products', 'عدد المنتجات', true),
      C('o_crew', '(SELECT COUNT(k.e_id) FROM CRAFTS k WHERE k.co_id = o.co_id)', 'num', 'Goldsmiths assigned', 'الصاغة المسندون', true),
    ],
  },
  visits: {
    en: 'Agencies and visits', ar: 'الشركات والزيارات',
    from: 'VISITS v LEFT JOIN TRAVEL_AGENCIES ta ON ta.ta_id = v.ta_id',
    cols: [
      C('v_id', 'v.v_id', 'id', 'Visit ID', 'رقم الزيارة'), C('v_date', 'v.v_date', 'date', 'Visit date', 'تاريخ الزيارة'), C('v_time', 'v.v_arrival_time', 'text', 'Arrival time', 'وقت الوصول'),
      C('v_nat', 'v.v_nationality', 'text', 'Nationality', 'الجنسية'), C('v_party', 'v.v_party_size', 'num', 'Party size', 'حجم المجموعة'),
      C('v_agency', 'ta.ta_name', 'text', 'Agency', 'الشركة'), C('v_contact', 'ta.ta_contact_person', 'text', 'Contact person', 'المسؤول'), C('v_rate', 'ta.ta_commission_rate', 'num', 'Commission rate %', 'نسبة العمولة %'),
      C('v_invoices', '(SELECT COUNT(s.sl_id) FROM SALES s WHERE s.v_id = v.v_id)', 'num', 'Invoices', 'عدد الفواتير', true),
      C('v_sales', `(SELECT SUM(${LINE.replace(/l\./g, 'z.')}) FROM SALE_LINES z JOIN SALES s ON s.sl_id = z.sl_id WHERE s.v_id = v.v_id)`, 'money', 'Sales (before discount)', 'المبيعات (قبل الخصم)', true),
    ],
  },
  suppliers: {
    en: 'Suppliers', ar: 'الموردون',
    from: 'SUPPLIERS u',
    cols: [
      C('u_id', 'u.s_id', 'id', 'Supplier ID', 'رقم المورد'), C('u_name', 'u.s_name', 'text', 'Name', 'الاسم'), C('u_type', 'u.s_type', 'text', 'Type', 'النوع'), C('u_tax', 'u.s_tax_no', 'text', 'Tax no.', 'الرقم الضريبي'),
      C('u_prods', '(SELECT COUNT(x.p_id) FROM SUPPLIES x WHERE x.s_id = u.s_id)', 'num', 'Products supplied', 'المنتجات الموردة', true),
      C('u_phones', '(SELECT COUNT(x.s_phone_number) FROM SUPPLIER_PHONES x WHERE x.s_id = u.s_id)', 'num', 'Phone numbers', 'عدد الأرقام', true),
    ],
  },
  metals: {
    en: 'Metals', ar: 'المعادن',
    from: 'METALS m',
    cols: [
      C('m_id', 'm.m_id', 'id', 'Metal ID', 'رقم المعدن'), C('m_name', 'm.m_name', 'text', 'Metal', 'المعدن'), C('m_grade', 'm.m_purity_grade', 'text', 'Purity grade', 'العيار'),
      C('m_fine', 'm.m_fineness', 'num', 'Fineness', 'النقاء'), C('m_sell', 'm.m_sell_per_g', 'money', 'Sell per g', 'بيع الجرام'), C('m_buy', 'm.m_buy_per_g', 'money', 'Buy per g', 'شراء الجرام'),
      C('m_spread', '(m.m_sell_per_g - m.m_buy_per_g)', 'money', 'Spread per g', 'الفارق للجرام'), C('m_date', 'm.m_effective_date', 'date', 'Effective date', 'تاريخ السريان'),
      C('m_items', '(SELECT COUNT(j.j_id) FROM JEWELRY_ITEMS j WHERE j.m_id = m.m_id)', 'num', 'Jewelry items', 'قطع المجوهرات', true),
    ],
  },
  drawer: {
    en: 'Cash drawer counts', ar: 'جرد الدُرج',
    from: `CASH_DRAWER_COUNTS dc JOIN CASH_DRAWER_SESSIONS ds ON ds.ds_id = dc.ds_id JOIN CURRENCIES cu ON cu.cu_code = dc.cu_code LEFT JOIN EMPLOYEES e ON e.e_id = ds.e_id`,
    cols: [
      C('d_session', 'ds.ds_id', 'id', 'Session ID', 'رقم الجلسة'), C('d_open', 'ds.ds_opened_at', 'date', 'Opened', 'تاريخ الفتح'), C('d_close', 'ds.ds_closed_at', 'date', 'Closed', 'تاريخ الإغلاق'),
      C('d_float', 'ds.ds_opening_float', 'money', 'Opening float', 'رصيد الافتتاح'), C('d_emp', 'e.e_first_name', 'text', 'Cashier', 'الكاشير'),
      C('d_cur', 'dc.cu_code', 'text', 'Currency', 'العملة'), C('d_counted', 'dc.dc_counted_amount', 'money', 'Counted', 'المعدود'),
      C('d_expected', 'dc.dc_expected_amount', 'money', 'Expected', 'المتوقع'), C('d_var', '(dc.dc_counted_amount - dc.dc_expected_amount)', 'money', 'Variance', 'الفرق'),
    ],
  },
};

export const OPS = ['=', '<>', '>', '<', '>=', '<=', 'BETWEEN', 'LIKE', 'IN', 'IS NULL', 'IS NOT NULL'];
export const AGGS = ['COUNT', 'SUM', 'AVG', 'MIN', 'MAX'];
const NUMERIC = new Set(['num', 'money', 'id']);
export const ROW_CAP = 5000;

export function describe() {
  return Object.entries(SUBJECTS).map(([key, s]) => ({
    key, en: s.en, ar: s.ar,
    columns: s.cols.map((c) => ({ id: c.id, type: c.type, en: c.en, ar: c.ar, sub: c.sub })),
  }));
}

class Bad extends Error { constructor(m) { super(m); this.bad = true; } }
function value(c, v) {
  if (v === undefined || v === null || String(v).trim() === '') throw new Bad(`Value missing for "${c.en}"`);
  const s = String(v).trim();
  if (NUMERIC.has(c.type)) { if (!Number.isFinite(Number(s))) throw new Bad(`"${c.en}" needs a number`); return Number(s); }
  if (c.type === 'date') { if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Bad(`"${c.en}" needs a date (YYYY-MM-DD)`); return s; }
  return s;
}

// spec -> { sql, params, outCols }
export function build(spec) {
  const subj = SUBJECTS[spec?.subject];
  if (!subj) throw new Bad('Unknown subject');
  const byId = Object.fromEntries(subj.cols.map((c) => [c.id, c]));
  const get = (id) => { const c = byId[id]; if (!c) throw new Bad('Unknown column'); return c; };

  const group = (spec.group || []).map((id) => get(id));
  const aggs = (spec.aggs || []).map((a) => {
    if (!AGGS.includes(a.fn)) throw new Bad('Unknown function');
    if (a.col === '*' || a.col === undefined) { if (a.fn !== 'COUNT') throw new Bad(`${a.fn} needs a column`); return { fn: 'COUNT', c: null, expr: 'COUNT(*)', label: { en: 'Count', ar: 'العدد' } }; }
    const c = get(a.col);
    if (c.sub) throw new Bad(`"${c.en}" is a calculated-from-other-tables column and cannot be summarised; use the table it comes from as the subject`);
    if ((a.fn === 'SUM' || a.fn === 'AVG') && !['num', 'money'].includes(c.type)) throw new Bad(`${a.fn} needs a numeric column`);
    return { fn: a.fn, c, expr: `${a.fn}(${c.expr})`, label: { en: `${a.fn} of ${c.en}`, ar: `${{ COUNT: 'عدد', SUM: 'مجموع', AVG: 'متوسط', MIN: 'أقل', MAX: 'أكبر' }[a.fn]} ${c.ar}` } };
  });
  group.forEach((c) => { if (c.sub) throw new Bad(`"${c.en}" cannot be used for grouping`); });
  const grouped = group.length > 0 || aggs.length > 0;
  if (aggs.length && !group.length && (spec.columns || []).length) throw new Bad('When you only summarise, choose no plain columns');

  const out = [], selects = [];
  if (grouped) {
    group.forEach((c) => { out.push({ en: c.en, ar: c.ar, type: c.type }); selects.push(c.expr); });
    aggs.forEach((a) => { out.push({ en: a.label.en, ar: a.label.ar, type: a.fn === 'COUNT' ? 'num' : (a.c && ['MIN', 'MAX'].includes(a.fn) ? a.c.type : (a.c?.type === 'money' ? 'money' : 'num')) }); selects.push(a.expr); });
    if (!selects.length) throw new Bad('Choose what to show');
  } else {
    const cols = (spec.columns || []).map((id) => get(id));
    if (!cols.length) throw new Bad('Choose at least one column');
    cols.forEach((c) => { out.push({ en: c.en, ar: c.ar, type: c.type }); selects.push(c.expr); });
  }

  const params = [];
  const conds = [];
  for (const r of spec.filters?.rules || []) {
    const c = get(r.col);
    if (!OPS.includes(r.op)) throw new Bad('Unknown operator');
    if (r.op === 'IS NULL' || r.op === 'IS NOT NULL') conds.push(`${c.expr} ${r.op}`);
    else if (r.op === 'BETWEEN') { conds.push(`${c.expr} BETWEEN ? AND ?`); params.push(value(c, r.v), value(c, r.v2)); }
    else if (r.op === 'IN') {
      const list = String(r.v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      if (!list.length || list.length > 50) throw new Bad('IN needs 1 to 50 values separated by commas');
      conds.push(`${c.expr} IN (${list.map(() => '?').join(', ')})`); list.forEach((x) => params.push(value(c, x)));
    } else if (r.op === 'LIKE') {
      const raw = String(r.v ?? '').trim(); if (!raw) throw new Bad('LIKE needs text');
      const mode = r.mode || 'contains';
      const p = mode === 'starts' ? `${raw}%` : mode === 'ends' ? `%${raw}` : mode === 'pattern' ? raw : `%${raw}%`;
      conds.push(`CAST(${c.expr} AS VARCHAR(200)) LIKE ?`); params.push(p);
    } else { conds.push(`${c.expr} ${r.op} ?`); params.push(value(c, r.v)); }
  }
  const logic = spec.filters?.logic === 'OR' ? ' OR ' : ' AND ';

  let having = '';
  if (grouped && (spec.having || []).length) {
    const hs = [];
    for (const h of spec.having) {
      const a = aggs[Number(h.agg)];
      if (!a) throw new Bad('Unknown summary in HAVING');
      if (!['=', '<>', '>', '<', '>=', '<='].includes(h.op)) throw new Bad('Unknown operator');
      if (!Number.isFinite(Number(h.v))) throw new Bad('HAVING needs a number');
      hs.push(`${a.expr} ${h.op} ?`); params.push(Number(h.v));
    }
    having = ` HAVING ${hs.join(' AND ')}`;
  }
  const order = (spec.order || []).map((o) => {
    const i = Number(o.idx);
    if (!Number.isInteger(i) || i < 0 || i >= selects.length) throw new Bad('Bad sort column');
    return `${i + 1} ${String(o.dir).toLowerCase() === 'desc' ? 'DESC' : 'ASC'}`;
  });

  // every output column gets its own alias (SQL Server merges unnamed columns otherwise)
  const sql = `SELECT ${!grouped && spec.distinct ? 'DISTINCT ' : ''}${selects.map((x, i) => `${x} AS c${i}`).join(', ')} FROM ${subj.from}`
    + (conds.length ? ` WHERE ${conds.join(logic)}` : '')
    + (group.length ? ` GROUP BY ${group.map((c) => c.expr).join(', ')}` : '')
    + having + (order.length ? ` ORDER BY ${order.join(', ')}` : '');
  return { sql, params, out };
}
export { Bad };
