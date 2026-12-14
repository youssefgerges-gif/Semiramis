import { L, h, icon, mount, get, put, post, state, dataTable, inp, select, field, modal, guard, toast, money, intf, ltr, statusLabel } from './ui.js';

export async function render(page) {
  const mgr = state.user.role === 'Manager';
  let tab = 'items', status = 'all', q = '';
  const box = h('div'), kpis = h('div', { class: 'cards' });
  const [stock, prices] = await Promise.all([get('/stock'), get('/prices')]);

  function draw() {
    const showcase = stock.items.filter((i) => i.j_status === 'In Showcase');
    mount(kpis,
      h('div', { class: 'card kpi' }, h('div', { class: 'v' }, showcase.length), h('div', { class: 'l' }, L('Items in the showcase', 'قطع في الفاترينة'))),
      h('div', { class: 'card kpi' }, h('div', { class: 'v' }, intf(showcase.reduce((a, i) => a + Number(i.j_gross_weight), 0))), h('div', { class: 'l' }, L('Grams on display', 'جرامات معروضة'))),
      mgr ? h('div', { class: 'card kpi gold' }, h('div', { class: 'v' }, ltr(Math.round(showcase.reduce((a, i) => a + i.value, 0)).toLocaleString('en-US'))), h('div', { class: 'l' }, L('Metal value (EGP)', 'قيمة المعدن (ج.م)'))) : null,
      h('div', { class: 'card kpi' }, h('div', { class: 'v' }, stock.items.length - showcase.length), h('div', { class: 'l' }, L('Sold items', 'قطع مباعة'))));
    const f = q.toLowerCase();
    if (tab === 'items') {
      const rows = stock.items.filter((i) => (status === 'all' || i.j_status === status) && (!f || [i.j_tag_no, i.p_name, i.m_name, i.m_purity_grade, i.j_hallmark_no].join(' ').toLowerCase().includes(f)));
      mount(box, dataTable([
        { label: L('Tag', 'الرقم'), render: (r) => h('b', null, ltr(r.j_tag_no)) }, { label: L('Product', 'المنتج'), key: 'p_name' },
        { label: L('Metal', 'المعدن'), render: (r) => `${r.m_name} ${r.m_purity_grade}` }, { label: L('Weight (g)', 'الوزن (جم)'), cls: 'n', render: (r) => ltr(intf(r.j_gross_weight)) },
        { label: L('Stones', 'الأحجار'), render: (r) => r.stones.join('، ') || '—' }, { label: L('Hallmark', 'الدمغة'), render: (r) => ltr(r.j_hallmark_no || '—') },
        mgr ? { label: L('Metal value', 'قيمة المعدن'), cls: 'n', render: (r) => ltr(money(r.value)) } : null,
        { label: L('Status', 'الحالة'), render: (r) => h('span', { class: 'badge ' + (r.j_status === 'Sold' ? '' : 'ok') }, statusLabel(r.j_status)) },
      ].filter(Boolean), rows));
    } else if (tab === 'products') {
      const rows = stock.products.filter((p) => !f || [p.p_name, p.p_category, p.p_sku].join(' ').toLowerCase().includes(f));
      mount(box, dataTable([
        { label: 'SKU', render: (r) => ltr(r.p_sku) }, { label: L('Product', 'المنتج'), key: 'p_name' }, { label: L('Category', 'الفئة'), key: 'p_category' },
        { label: L('Price (EGP)', 'السعر (ج.م)'), cls: 'n', render: (r) => (Number(r.p_base_price) > 0 ? ltr(money(Number(r.p_base_price) + Number(r.p_price_adj))) : L('By weight', 'بالوزن')) },
        { label: L('Size', 'المقاس'), render: (r) => r.p_size || '—' }, { label: L('Colour', 'اللون'), render: (r) => r.p_color || '—' }], rows));
    } else prices_();
  }
  function prices_() {
    const metals = dataTable([
      { label: L('Metal', 'المعدن'), render: (r) => h('b', null, `${r.m_name} ${r.m_purity_grade}`) }, { label: L('Fineness', 'النقاء'), cls: 'n', key: 'm_fineness' },
      { label: L('Sell / g', 'بيع الجرام'), cls: 'n', render: (r) => ltr(money(r.m_sell_per_g)) }, { label: L('Buy / g', 'شراء الجرام'), cls: 'n', render: (r) => ltr(money(r.m_buy_per_g)) },
      { label: L('Updated', 'التحديث'), render: (r) => ltr(r.m_effective_date) },
      mgr ? { label: '', render: (r) => h('button', { class: 'btn sm icon', 'aria-label': L('Edit', 'تعديل'), onclick: () => editMetal(r) }, icon('edit')) } : null].filter(Boolean), prices.metals);
    const latest = {}; prices.rates.forEach((r) => { if (!latest[r.cu_code] || r.fx_effective_date > latest[r.cu_code].fx_effective_date) latest[r.cu_code] = r; });
    const rates = dataTable([
      { label: L('Currency', 'العملة'), render: (r) => h('b', null, r.cu_code) }, { label: L('Name', 'الاسم'), render: (r) => prices.currencies.find((c) => c.cu_code === r.cu_code)?.cu_name },
      { label: L('EGP per unit', 'جنيه للوحدة'), cls: 'n', render: (r) => ltr(intf(r.fx_rate_to_egp)) }, { label: L('Since', 'منذ'), render: (r) => ltr(r.fx_effective_date) }], Object.values(latest).sort((a, b) => a.cu_code.localeCompare(b.cu_code)));
    mount(box, h('div', { class: 'stack' }, h('div', { class: 'row', style: 'align-items:center' }, h('h2', { style: 'flex:1' }, L('Metal prices', 'أسعار المعادن'))), metals,
      h('div', { class: 'row', style: 'align-items:center' }, h('h2', { style: 'flex:1' }, L('Exchange rates', 'أسعار الصرف')), mgr ? h('button', { class: 'btn', onclick: addRate }, icon('plus'), L('New rate', 'سعر جديد')) : null), rates));
  }
  function editMetal(m) {
    const sell = inp({ type: 'number', step: '0.01', min: 0, value: m.m_sell_per_g, inputmode: 'decimal' }), buy = inp({ type: 'number', step: '0.01', min: 0, value: m.m_buy_per_g, inputmode: 'decimal' });
    modal({ title: `${m.m_name} ${m.m_purity_grade}`, body: h('div', { class: 'grid2' }, field(L('Sell price per gram', 'سعر بيع الجرام'), sell), field(L('Buy price per gram', 'سعر شراء الجرام'), buy)),
      footer: (close) => [h('button', { class: 'btn', onclick: close }, L('Cancel', 'إلغاء')), h('button', { class: 'btn primary', onclick: async () => {
        if (await guard(() => put('/metals/' + m.m_id, { sell: Number(sell.value), buy: Number(buy.value) }))) { toast(L('Price updated', 'تم تحديث السعر'), 'ok'); close(); render(page); }
      } }, L('Save', 'حفظ'))] });
  }
  function addRate() {
    const c = select(prices.currencies.filter((x) => x.cu_code !== 'EGP').map((x) => [x.cu_code, `${x.cu_code} · ${x.cu_name}`]), 'USD'), r = inp({ type: 'number', step: '0.0001', min: 0, inputmode: 'decimal' }), d = inp({ type: 'date', value: new Date().toLocaleDateString('en-CA') });
    modal({ title: L('New exchange rate', 'سعر صرف جديد'), body: h('div', { class: 'grid2' }, field(L('Currency', 'العملة'), c), field(L('EGP per unit', 'جنيه للوحدة'), r), field(L('Effective date', 'تاريخ السريان'), d)),
      footer: (close) => [h('button', { class: 'btn', onclick: close }, L('Cancel', 'إلغاء')), h('button', { class: 'btn primary', onclick: async () => {
        if (await guard(() => post('/rates', { currency: c.value, rate: Number(r.value), date: d.value }))) { toast(L('Rate saved', 'تم حفظ السعر'), 'ok'); close(); render(page); }
      } }, L('Save', 'حفظ'))] });
  }
  const tabBtn = (k, label) => h('button', { class: 'tab', role: 'tab', 'aria-selected': tab === k, onclick: () => { tab = k; renderTabs(); draw(); } }, label);
  const tabsEl = h('div', { class: 'tabs', role: 'tablist' });
  const statusEl = h('div', { class: 'chips' });
  function renderTabs() {
    mount(tabsEl, tabBtn('items', L('Tagged items', 'القطع الموسومة')), tabBtn('products', L('Product catalog', 'كتالوج المنتجات')), tabBtn('prices', L('Prices', 'الأسعار')));
    mount(statusEl, tab === 'items' ? [['all', L('All', 'الكل')], ['In Showcase', statusLabel('In Showcase')], ['Sold', statusLabel('Sold')]].map(([k, label]) => h('button', { class: 'chip', 'aria-pressed': status === k, onclick: () => { status = k; renderTabs(); draw(); } }, label)) : null);
  }
  const s = inp({ type: 'search', placeholder: L('Search…', 'بحث…'), 'aria-label': L('Search', 'بحث'), oninput: () => { q = s.value.trim(); draw(); } });
  mount(page, h('div', { class: 'page-h' }, h('h1', null, L('Stock and prices', 'المخزون والأسعار')), state.user.role === 'Goldsmith' || !mgr ? h('span', { class: 'badge' }, L('View only', 'للعرض فقط')) : null), kpis, tabsEl, h('div', { class: 'stack' }, h('div', { class: 'row', style: 'align-items:center' }, s, statusEl), box));
  renderTabs(); draw();
}
