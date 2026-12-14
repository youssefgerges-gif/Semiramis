import { L, h, icon, mount, get, post, guard, modal, field, inp, select, money, intf, ltr, toast, emptyState, fullName, typeLabel, methodLabel } from './ui.js';
import { showReceipt } from './receipt.js';
import { customerForm } from './customers.js';

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

// money fields: no minus, plus or exponent characters (typed or pasted)
function noNeg(el) {
  el.addEventListener('beforeinput', (e) => { if (e.data && /[-+eE]/.test(e.data)) e.preventDefault(); });
  el.addEventListener('keydown', (e) => { if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault(); });
  el.addEventListener('change', () => { if (Number(el.value) < 0 || el.value === '-') { el.value = '0'; el.dispatchEvent(new Event('input')); } });
  return el;
}
export async function render(page) {
  const cat = await get('/catalog');
  const cart = []; // {kind:'item', it, making} | {kind:'prod', p, qty}
  const pays = [{ method: 'Cash', currency: 'EGP', amount: '' }];
  let tab = 'items', q = '';
  const cur = Object.keys(cat.rates).sort((a, b) => (a === 'EGP' ? -1 : b === 'EGP' ? 1 : a.localeCompare(b)));

  const pickBox = h('div'), cartBox = h('div', { class: 'stack' }), payBox = h('div', { class: 'stack' }), totBox = h('div');
  const discIn = noNeg(inp({ type: 'number', min: 0, step: '0.01', value: '0', inputmode: 'decimal', oninput: totals }));
  let cust = select([], '');
  const custSel = () => {
    const s = select([['', L('Walk-in customer', 'عميل عابر')], ...cat.customers.map((c) => [c.c_id, `${fullName(c.c_first_name, c.c_last_name)} · ${typeLabel(c.c_type)}`])], cust.value || '', { 'aria-label': L('Customer', 'العميل') });
    cust.replaceWith(s); cust = s; s.style.flex = '1';
  };
  const visitSel = select([['', L('Not part of a tour group', 'ليست ضمن مجموعة سياحية')], ...cat.visits.map((v) => [v.v_id, `${v.v_date} · ${v.ta_name || v.v_nationality || ''} · ${v.v_party_size}`])], '', { 'aria-label': L('Tour visit', 'زيارة المجموعة') });

  const subtotal = () => r2(cart.reduce((a, l) => a + (l.kind === 'item' ? Number(l.it.j_gross_weight) * Number(l.it.m_sell_per_g) + Number(l.making || 0) : l.p.price * l.qty), 0));
  const net = () => r2(subtotal() - Number(discIn.value || 0));
  const paid = () => r2(pays.reduce((a, p) => a + r2(Number(p.amount || 0) * cat.rates[p.currency].rate), 0));

  function drawPicker() {
    const f = q.trim().toLowerCase();
    const inCart = new Set(cart.filter((l) => l.kind === 'item').map((l) => l.it.j_tag_no));
    let list;
    if (tab === 'items') {
      const items = cat.items.filter((i) => !f || [i.j_tag_no, i.p_name, i.m_name, i.m_purity_grade].join(' ').toLowerCase().includes(f));
      list = items.length ? h('div', { class: 'pick' }, items.map((i) => h('button', { class: 'item' + (inCart.has(i.j_tag_no) ? ' added' : ''), disabled: inCart.has(i.j_tag_no), onclick: () => addItem(i) },
        h('span', { class: 'tag' }, ltr(i.j_tag_no)), h('b', null, i.p_name), h('span', { class: 'sm' }, `${i.m_name} ${i.m_purity_grade} · ${intf(i.j_gross_weight)} ${L('g', 'جم')}`),
        h('span', { class: 'sm' }, L('Metal value', 'قيمة المعدن'), ' ', ltr(money(i.metal_value)))))) : emptyState(L('No tagged item matches', 'لا توجد قطع مطابقة'), 'eye');
    } else {
      const ps = cat.products.filter((p) => !f || [p.p_name, p.p_category].join(' ').toLowerCase().includes(f));
      list = ps.length ? h('div', { class: 'pick' }, ps.map((p) => h('button', { class: 'item', onclick: () => addProd(p) },
        h('span', { class: 'tag' }, p.p_category), h('b', null, p.p_name), h('span', null, ltr(money(p.price)), ' ', L('EGP', 'ج.م'))))) : emptyState(L('No product matches', 'لا توجد منتجات مطابقة'), 'lotus');
    }
    mount(pickBox, list);
  }
  function addItem(it) {
    cart.push({ kind: 'item', it, making: Math.round((Number(it.metal_value) * 0.08) / 10) * 10 });
    drawCart(); drawPicker();
  }
  function addProd(p) {
    const ex = cart.find((l) => l.kind === 'prod' && l.p.p_id === p.p_id);
    if (ex) ex.qty = Math.min(99, ex.qty + 1); else cart.push({ kind: 'prod', p, qty: 1 });
    drawCart();
  }
  function drawCart() {
    if (!cart.length) { mount(cartBox, h('p', { class: 'hint' }, L('Choose items from the list.', 'اختر الأصناف من القائمة.'))); totals(); return; }
    mount(cartBox, cart.map((l, i) => {
      const x = h('button', { class: 'btn sm icon ghost x', 'aria-label': L('Remove', 'حذف'), onclick: () => { cart.splice(i, 1); drawCart(); drawPicker(); } }, icon('x'));
      if (l.kind === 'item') {
        const mk = noNeg(inp({ type: 'number', min: 0, step: '1', value: l.making, inputmode: 'decimal', 'aria-label': L('Making charge', 'المصنعية'), oninput: () => { l.making = Number(mk.value || 0); totals(); } }));
        return h('div', { class: 'line' }, h('div', null, h('b', null, l.it.p_name), h('div', { class: 'sm mut' }, ltr(l.it.j_tag_no), ' · ', intf(l.it.j_gross_weight), L(' g × ', ' جم × '), money(l.it.m_sell_per_g))),
          x, field(L('Making charge (EGP)', 'المصنعية (ج.م)'), mk));
      }
      const qty = inp({ type: 'number', min: 1, max: 99, step: 1, value: l.qty, inputmode: 'numeric', 'aria-label': L('Quantity', 'الكمية'), oninput: () => { l.qty = Math.max(1, Math.min(99, Number(qty.value || 1))); totals(); } });
      return h('div', { class: 'line' }, h('div', null, h('b', null, l.p.p_name), h('div', { class: 'sm mut' }, ltr(money(l.p.price)), ' ', L('EGP each', 'ج.م للوحدة'))), x, field(L('Quantity', 'الكمية'), qty));
    }));
    totals();
  }
  function drawPays() {
    mount(payBox, pays.map((p, i) => {
      const m = select(cat.methods.map((x) => [x, methodLabel(x)]), p.method, { 'aria-label': L('Method', 'الوسيلة'), onchange: () => { p.method = m.value; } });
      const c = select(cur, p.currency, { 'aria-label': L('Currency', 'العملة'), onchange: () => { p.currency = c.value; totals(); } });
      const a = noNeg(inp({ type: 'number', min: 0, step: '0.01', value: p.amount, inputmode: 'decimal', 'aria-label': L('Amount', 'المبلغ'), oninput: () => { p.amount = a.value; totals(); } }));
      const fill = h('button', { class: 'btn sm', title: L('Fill the remaining amount', 'املأ المتبقي'), onclick: () => {
        const others = pays.reduce((s, q2, j) => s + (j === i ? 0 : r2(Number(q2.amount || 0) * cat.rates[q2.currency].rate)), 0);
        const left = Math.max(0, net() - others); p.amount = r2(left / cat.rates[p.currency].rate); drawPays(); totals();
      } }, L('Rest', 'المتبقي'));
      return h('div', null, h('div', { class: 'pay' }, field(L('Method', 'الوسيلة'), m), field(L('Currency', 'العملة'), c), field(L('Amount', 'المبلغ'), a),
        h('div', { class: 'acts' }, fill, pays.length > 1 ? h('button', { class: 'btn sm icon ghost', 'aria-label': L('Remove', 'حذف'), onclick: () => { pays.splice(i, 1); drawPays(); totals(); } }, icon('x')) : null)),
        p.currency !== 'EGP' ? h('div', { class: 'hint' }, `1 ${p.currency} = ${intf(cat.rates[p.currency].rate)} ${L('EGP', 'ج.م')} (${cat.rates[p.currency].date})`) : null);
    }), h('button', { class: 'btn sm', onclick: () => { pays.push({ method: 'Cash', currency: 'EGP', amount: '' }); drawPays(); } }, icon('plus'), L('Add payment', 'إضافة دفعة')));
  }
  function totals() {
    const n = net(), pd = paid(), diff = r2(n - pd);
    const ok = Math.abs(diff) <= 1 && n > 0;
    mount(totBox,
      h('div', { class: 'tot' }, h('span', null, L('Subtotal', 'الإجمالي')), ltr(money(subtotal()))),
      h('div', { class: 'tot big' }, h('span', null, L('Net total (EGP)', 'الصافي (ج.م)')), ltr(money(n))),
      h('div', { class: 'tot' }, h('span', null, L('Paid (EGP)', 'المدفوع (ج.م)')), ltr(money(pd))),
      h('div', { class: 'tot' }, h('b', null, diff > 1 ? L('Still to pay', 'متبقي للدفع') : diff < -1 ? L('Overpaid by', 'زيادة في الدفع') : L('Settled', 'مسدَّدة')),
        h('span', { class: 'badge ' + (ok ? 'ok' : 'bad') }, ltr(money(Math.abs(diff))))));
    submit.disabled = !ok || discIn.value < 0;
  }
  const submit = h('button', { class: 'btn primary', style: 'min-height:52px;font-size:18px', onclick: async () => {
    submit.disabled = true;
    const res = await guard(() => post('/sales', {
      customer_id: cust.value || null, visit_id: visitSel.value || null, discount: Number(discIn.value || 0),
      lines: cart.map((l) => (l.kind === 'item' ? { tag: l.it.j_tag_no, making: l.making } : { product_id: l.p.p_id, qty: l.qty })),
      payments: pays.filter((p) => Number(p.amount) > 0).map((p) => ({ method: p.method, currency: p.currency, amount: Number(p.amount) })),
    }));
    if (!res) { submit.disabled = false; return; }
    toast(L('Sale completed', 'تم البيع'), 'ok');
    showReceipt(res.id);
    render(page); // fresh catalog and an empty cart
  } }, icon('check'), L('Complete sale', 'إتمام البيع'));

  const tabBtn = (k, label) => h('button', { class: 'tab', role: 'tab', 'aria-selected': tab === k, onclick: () => { tab = k; tabs.replaceChildren(tabBtn('items', L('Tagged jewelry', 'المجوهرات الموسومة')), tabBtn('prods', L('Souvenirs and priced items', 'الهدايا والأصناف المسعّرة'))); drawPicker(); } }, label);
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, tabBtn('items', L('Tagged jewelry', 'المجوهرات الموسومة')), tabBtn('prods', L('Souvenirs and priced items', 'الهدايا والأصناف المسعّرة')));
  const search = inp({ type: 'search', placeholder: L('Search by tag, name or metal…', 'ابحث بالرقم أو الاسم أو المعدن…'), 'aria-label': L('Search', 'بحث'), oninput: () => { q = search.value; drawPicker(); } });

  mount(page,
    h('div', { class: 'page-h' }, h('h1', null, L('New sale', 'بيع جديد'))),
    h('div', { class: 'split' },
      h('div', { class: 'stack' }, tabs, search, pickBox),
      h('div', { class: 'card stack' },
        h('h2', null, L('Invoice', 'الفاتورة')), cartBox,
        h('div', { class: 'row' }, field(L('Customer', 'العميل'), cust), h('button', { class: 'btn icon', 'aria-label': L('New customer', 'عميل جديد'), onclick: () => customerForm(null, async (id) => { const c = await get('/catalog'); cat.customers = c.customers; cust.value = id; custSel(); cust.value = id; }) }, icon('plus'))),
        field(L('Tour group (optional)', 'المجموعة السياحية (اختياري)'), visitSel),
        field(L('Discount (EGP)', 'الخصم (ج.م)'), discIn),
        h('h3', null, L('Payment', 'الدفع')), payBox, totBox, submit)));
  custSel(); drawPicker(); drawCart(); drawPays();
}
