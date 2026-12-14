// Data management: Insert / Search / Update / Delete for all 24 tables.
import { L, h, icon, mount, get, post, put, del, dataTable, inp, select, field, modal, confirmBox, guard, toast, ltr, intf, ApiError } from './ui.js';

const AR = {
  CURRENCIES: 'العملات', EXCHANGE_RATES: 'أسعار الصرف', TRAVEL_AGENCIES: 'شركات السياحة', AGENCY_PHONES: 'هواتف الشركات', VISITS: 'الزيارات', CUSTOMERS: 'العملاء',
  CUSTOMER_PHONES: 'هواتف العملاء', CUSTOMIZED_ORDERS: 'الطلبات الخاصة', EMPLOYEES: 'الموظفون', EMPLOYEE_PHONES: 'هواتف الموظفين', CASH_DRAWER_SESSIONS: 'جلسات الدُرج',
  CASH_DRAWER_COUNTS: 'جرد الدُرج', SUPPLIERS: 'الموردون', SUPPLIER_PHONES: 'هواتف الموردين', PRODUCTS: 'المنتجات', METALS: 'المعادن', JEWELRY_ITEMS: 'قطع المجوهرات',
  ITEM_STONES: 'أحجار القطع', SALES: 'الفواتير', SALE_LINES: 'بنود الفواتير', PAYMENTS: 'المدفوعات', SUPPLIES: 'التوريد', INVOLVES: 'منتجات الطلبات', CRAFTS: 'تصنيع الطلبات',
};

export async function render(page) {
  const tables = await get('/data');
  let cur = tables[0].name, meta, state = { q: '', page: 1, sort: null, dir: 'asc', f: {}, showF: false };
  const side = h('div', { class: 'stack', style: 'gap:6px' }), main = h('div', { class: 'stack' });

  const fmt = (c, v) => {
    if (v === null || v === undefined || v === '') return h('span', { class: 'mut' }, '—');
    const ref = meta.refs[c.name]?.find((r) => String(r.value) === String(v));
    if (ref) return h('span', null, ltr(v), ' · ', ref.label.split(' · ').slice(1).join(' '));
    if (c.type === 'INT' || c.type === 'DECIMAL' || c.type === 'DATE') return ltr(c.type === 'DECIMAL' ? intf(v) : v);
    return String(v);
  };

  function drawSide() {
    mount(side, tables.map((t) => h('button', { class: 'nav', style: 'border:0;cursor:pointer;width:100%;text-align:start;background:' + (t.name === cur ? 'var(--prim)' : 'transparent') + ';color:' + (t.name === cur ? 'var(--prim-tx)' : 'inherit'),
      onclick: () => { cur = t.name; state = { q: '', page: 1, sort: null, dir: 'asc', f: {}, showF: false }; drawSide(); load(); } },
      h('span', { style: 'flex:1;line-height:1.3' }, h('span', null, L(t.name.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), AR[t.name])), h('br'), h('span', { class: 'sm', style: 'opacity:.75' }, t.name)))));
  }

  async function load() {
    meta = await guard(() => get(`/data/${cur}/meta`)); if (!meta) return;
    await draw();
  }
  async function draw() {
    const qs = new URLSearchParams({ q: state.q, page: state.page, size: 15, dir: state.dir });
    if (state.sort) qs.set('sort', state.sort);
    Object.entries(state.f).forEach(([k, v]) => v && qs.set('f_' + k, v));
    const res = await guard(() => get(`/data/${cur}?${qs}`)); if (!res) return;
    const pages = Math.max(1, Math.ceil(res.total / res.size));
    const keyOf = (r) => Object.fromEntries(meta.pk.map((k) => [k, r[k]]));
    const onlyKeys = meta.columns.every((c) => c.pk);
    const search = inp({ type: 'search', value: state.q, placeholder: L('Search in every column…', 'ابحث في كل الأعمدة…'), 'aria-label': L('Search', 'بحث'), oninput: () => { state.q = search.value.trim(); state.page = 1; clearTimeout(search.t); search.t = setTimeout(draw, 300); } });
    const heads = meta.columns.map((c) => h('th', { class: c.type === 'DECIMAL' || c.type === 'INT' ? '' : '' }, h('button', { onclick: () => { state.dir = state.sort === c.name && state.dir === 'asc' ? 'desc' : 'asc'; state.sort = c.name; draw(); } },
      c.name, state.sort === c.name ? (state.dir === 'asc' ? ' ▲' : ' ▼') : '')));
    const filterRow = state.showF ? h('tr', null, meta.columns.map((c) => h('th', { style: 'padding:4px' }, inp({ value: state.f[c.name] || '', 'aria-label': L('Filter ', 'تصفية ') + c.name, style: 'min-height:34px;padding:2px 8px;font-weight:400',
      oninput: (e) => { state.f[c.name] = e.target.value; state.page = 1; clearTimeout(draw.t); draw.t = setTimeout(draw, 350); } })), h('th'))) : null;
    const tbl = res.rows.length ? h('div', { class: 'tw' }, h('table', null,
      h('thead', null, h('tr', null, heads, h('th')), filterRow),
      h('tbody', null, res.rows.map((r) => h('tr', null, meta.columns.map((c) => h('td', null, fmt(c, r[c.name]))),
        h('td', null, h('div', { class: 'acts' },
          onlyKeys ? null : h('button', { class: 'btn sm icon', 'aria-label': L('Edit', 'تعديل'), onclick: () => form(r) }, icon('edit')),
          h('button', { class: 'btn sm icon danger', 'aria-label': L('Delete', 'حذف'), onclick: async () => {
            if (!(await confirmBox(L('Delete this record from ' + cur + '?', 'حذف هذا السجل من ' + (AR[cur] || cur) + '؟')))) return;
            if (await guard(() => del('/data/' + cur, { key: keyOf(r) }))) { toast(L('Deleted', 'تم الحذف'), 'ok'); load(); }
          } }, icon('trash'))))))))) : h('div', { class: 'empty' }, icon('lotus'), h('p', null, L('No records match', 'لا توجد سجلات مطابقة')));
    mount(main,
      h('div', { class: 'row', style: 'align-items:center' }, h('h2', { style: 'flex:1' }, L(cur, AR[cur] + ' · ' + cur), ' ', h('span', { class: 'badge' }, res.total)),
        h('button', { class: 'btn' + (state.showF ? ' gold' : ''), onclick: () => { state.showF = !state.showF; draw(); } }, icon('search'), L('Column filters', 'تصفية الأعمدة')),
        h('button', { class: 'btn primary', onclick: () => form(null) }, icon('plus'), L('Add record', 'إضافة سجل'))),
      search, tbl,
      h('div', { class: 'row', style: 'align-items:center;justify-content:center' },
        h('button', { class: 'btn sm', disabled: state.page <= 1, onclick: () => { state.page--; draw(); } }, L('Previous', 'السابق')),
        h('span', { class: 'sm' }, L(`Page ${res.page} of ${pages}`, `صفحة ${res.page} من ${pages}`)),
        h('button', { class: 'btn sm', disabled: state.page >= pages, onclick: () => { state.page++; draw(); } }, L('Next', 'التالي'))));
    if (state.q || Object.values(state.f).some(Boolean)) main.querySelector('input[type=search]')?.setSelectionRange?.(999, 999);
  }

  function form(row) {
    const isNew = !row, inputs = {}, errs = {};
    const fields = meta.columns.map((c) => {
      const val = row ? row[c.name] : (c.pk && c.name === meta.pk[0] && meta.nextId ? meta.nextId : '');
      const en = meta.enums[c.name], ref = meta.refs[c.name];
      let el;
      if (ref) el = select([['', '—'], ...ref.map((r) => [r.value, r.label])], val ?? '');
      else if (en?.strict) el = select([...(c.notNull ? [] : [['', '—']]), ...en.values.map((v) => [v, v])], val ?? (c.notNull ? en.values[0] : ''));
      else if (c.type === 'DATE') el = inp({ type: 'date', value: val ?? '' });
      else if (c.type === 'INT') el = inp({ type: 'number', step: 1, value: val ?? '', inputmode: 'numeric' });
      else if (c.type === 'DECIMAL') el = inp({ type: 'number', step: 'any', value: val ?? '', inputmode: 'decimal' });
      else { el = inp({ value: val ?? '', maxlength: c.size }); if (en) { const id = 'dl_' + c.name; el.setAttribute('list', id); el = h('div', null, el, h('datalist', { id }, en.values.map((v) => h('option', { value: v })))); } }
      const control = el.matches?.('input,select') ? el : el.querySelector('input');
      if (!isNew && c.pk) control.disabled = true;
      inputs[c.name] = control;
      const holder = h('div', { class: 'field' }, h('label', { for: control.id || (control.id = 'df_' + c.name) }, `${c.name}${c.notNull ? ' *' : ''}`, h('span', { class: 'hint' }, ` ${c.type}${c.size ? '(' + c.size + ')' : ''}`)), el);
      errs[c.name] = holder; return holder;
    });
    const msg = h('p', { class: 'err', role: 'alert' });
    modal({ title: (isNew ? L('Add to ', 'إضافة إلى ') : L('Edit in ', 'تعديل في ')) + (L(cur, AR[cur])), size: 'mid', body: [h('div', { class: 'grid2' }, fields), h('p', { class: 'hint' }, L('* required', '* مطلوب')), msg],
      footer: (close) => [h('button', { class: 'btn', onclick: close }, L('Cancel', 'إلغاء')), h('button', { class: 'btn primary', onclick: async () => {
        msg.textContent = ''; Object.values(errs).forEach((f) => { f.querySelector('.err')?.remove(); f.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad')); });
        const values = Object.fromEntries(meta.columns.map((c) => [c.name, inputs[c.name].value]));
        try {
          if (isNew) await post('/data/' + cur, { values }); else await put('/data/' + cur, { key: Object.fromEntries(meta.pk.map((k) => [k, row[k]])), values });
          toast(L('Saved', 'تم الحفظ'), 'ok'); close(); load();
        } catch (e) {
          msg.textContent = e.message;
          Object.entries(e.errors || {}).forEach(([name, m]) => { inputs[name]?.classList.add('bad'); errs[name]?.append(h('span', { class: 'err' }, m[document.documentElement.lang] || m.en)); });
        }
      } }, icon('check'), L('Save', 'حفظ'))] });
  }

  mount(page, h('div', { class: 'page-h' }, h('h1', null, L('Data management', 'إدارة البيانات'))),
    h('p', { class: 'hint', style: 'margin-block-end:12px' }, L('Insert, search, update and delete records in all 24 tables of the database.', 'إضافة وبحث وتعديل وحذف السجلات في كل جداول قاعدة البيانات الـ 24.')),
    h('div', { class: 'datalay' }, h('div', { class: 'card', style: 'padding:10px;max-height:78vh;overflow:auto' }, side), main));
  drawSide(); await load();
}
