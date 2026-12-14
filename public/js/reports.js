// Report builder: choose a subject, columns, conditions, grouping, sorting; run, export, print, save.
import { L, h, icon, mount, get, post, state, inp, select, field, modal, guard, toast, ltr, money, intf, toCsv, download, dataTable, emptyState, ApiError } from './ui.js';

const today = () => new Date().toLocaleDateString('en-CA');
const KEY = 'sem_saved_reports';

const PRESETS = () => [
  { en: 'Sales per day', ar: 'المبيعات اليومية', spec: { subject: 'lines', mode: 'summary', group: ['l_date'], aggs: [{ fn: 'SUM', col: 'l_total' }, { fn: 'COUNT', col: '*' }], order: { idx: 0, dir: 'asc' } } },
  { en: 'Sales per employee', ar: 'المبيعات لكل موظف', spec: { subject: 'lines', mode: 'summary', group: ['l_emp'], aggs: [{ fn: 'SUM', col: 'l_total' }, { fn: 'COUNT', col: '*' }], order: { idx: 1, dir: 'desc' } } },
  { en: 'Salaries by role', ar: 'المرتبات حسب الوظيفة', spec: { subject: 'employees', mode: 'summary', group: ['e_role'], aggs: [{ fn: 'COUNT', col: '*' }, { fn: 'SUM', col: 'e_salary' }, { fn: 'AVG', col: 'e_salary' }, { fn: 'MAX', col: 'e_salary' }], order: { idx: 2, dir: 'desc' } } },
  { en: 'Stock value', ar: 'قيمة المخزون', spec: { subject: 'jewelry', mode: 'summary', group: ['j_metal', 'j_grade'], aggs: [{ fn: 'COUNT', col: '*' }, { fn: 'SUM', col: 'j_weight' }, { fn: 'SUM', col: 'j_value' }], filters: { logic: 'AND', rules: [{ col: 'j_status', op: '=', v: 'In Showcase' }] }, order: { idx: 4, dir: 'desc' } } },
  { en: 'Agency commissions', ar: 'عمولات الشركات', spec: { subject: 'invoices', mode: 'list', columns: ['s_no', 's_date', 's_agency', 's_comm_rate', 's_net', 's_commission'], filters: { logic: 'AND', rules: [{ col: 's_agency', op: 'IS NOT NULL' }] }, order: { idx: 1, dir: 'asc' }, totals: true } },
  { en: 'Drawer variances', ar: 'فروق الدُرج', spec: { subject: 'drawer', mode: 'list', columns: ['d_session', 'd_open', 'd_emp', 'd_cur', 'd_counted', 'd_expected', 'd_var'], filters: { logic: 'AND', rules: [{ col: 'd_var', op: '<>', v: '0' }] }, order: { idx: 0, dir: 'asc' } } },
  { en: 'Overdue orders', ar: 'الطلبات المتأخرة', spec: () => ({ subject: 'orders', mode: 'list', columns: ['o_id', 'o_cus', 'o_text', 'o_due', 'o_status'], filters: { logic: 'AND', rules: [{ col: 'o_due', op: '<', v: today() }, { col: 'o_status', op: '<>', v: 'Ready' }, { col: 'o_status', op: '<>', v: 'Delivered' }] }, order: { idx: 3, dir: 'asc' } }) },
  { en: 'Payments by currency', ar: 'المدفوعات حسب العملة', spec: { subject: 'payments', mode: 'summary', group: ['y_cur'], aggs: [{ fn: 'COUNT', col: '*' }, { fn: 'SUM', col: 'y_egp' }], order: { idx: 2, dir: 'desc' } } },
];

export async function render(page) {
  const meta = await get('/report/subjects');
  const subj = (k) => meta.subjects.find((s) => s.key === k);
  const blank = (subject) => ({ subject, mode: 'list', columns: subj(subject).columns.filter((c) => !c.sub).slice(0, 5).map((c) => c.id), group: [], aggs: [{ fn: 'COUNT', col: '*' }], filters: { logic: 'AND', rules: [] }, having: [], order: null, distinct: false, totals: false, title: '' });
  const nm = (o) => (state.lang === 'ar' ? o.ar : o.en);
  let spec = blank('invoices'), result = null;
  const builder = h('div', { class: 'stack' }), out = h('div', { class: 'stack' }), savedBox = h('div', { class: 'chips' });

  const colOptions = (s, filter = () => true) => s.columns.filter(filter).map((c) => [c.id, nm(c) + (c.sub ? ' ◦' : '')]);
  const opLabel = { 'IS NULL': L('is empty', 'فارغ'), 'IS NOT NULL': L('is not empty', 'غير فارغ'), BETWEEN: L('between', 'بين'), LIKE: L('contains / like', 'يحتوي / LIKE'), IN: L('is one of (IN)', 'ضمن (IN)') };

  function outputLabels() {
    const s = subj(spec.subject), by = Object.fromEntries(s.columns.map((c) => [c.id, c]));
    if (spec.mode === 'summary') return [...spec.group.map((g) => nm(by[g])), ...spec.aggs.map((a) => `${a.fn}(${a.col === '*' ? '*' : nm(by[a.col])})`)];
    return spec.columns.map((c) => nm(by[c]));
  }

  function draw() {
    const s = subj(spec.subject), by = Object.fromEntries(s.columns.map((c) => [c.id, c]));
    const sum = spec.mode === 'summary';
    const subjSel = select(meta.subjects.map((x) => [x.key, nm(x)]), spec.subject, { 'aria-label': L('Report on', 'التقرير عن'), onchange: () => { spec = blank(subjSel.value); draw(); } });
    const modeBtn = (m, label) => h('button', { class: 'tab', role: 'tab', 'aria-selected': spec.mode === m, onclick: () => { spec.mode = m; spec.order = null; draw(); } }, label);
    const toggle = (arr, id) => { const i = arr.indexOf(id); if (i < 0) arr.push(id); else arr.splice(i, 1); spec.order = null; draw(); };

    // 1. what to show
    let show;
    if (!sum) show = h('div', { class: 'stack' }, h('div', { class: 'lbl' }, L('Columns to show', 'الأعمدة المطلوبة')),
      h('div', { class: 'chips' }, s.columns.map((c) => h('button', { class: 'chip', 'aria-pressed': spec.columns.includes(c.id), onclick: () => toggle(spec.columns, c.id) }, nm(c), c.sub ? ' ◦' : ''))),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => { spec.columns = s.columns.map((c) => c.id); draw(); } }, L('Select all', 'تحديد الكل')), h('button', { class: 'btn sm', onclick: () => { spec.columns = []; draw(); } }, L('Clear', 'مسح')),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: spec.distinct, onchange: (e) => { spec.distinct = e.target.checked; } }), L('Remove duplicate rows (DISTINCT)', 'حذف الصفوف المكررة (DISTINCT)'))));
    else show = h('div', { class: 'stack' }, h('div', { class: 'lbl' }, L('Group by (GROUP BY)', 'التجميع حسب (GROUP BY)')),
      h('div', { class: 'chips' }, s.columns.filter((c) => !c.sub).map((c) => h('button', { class: 'chip', 'aria-pressed': spec.group.includes(c.id), onclick: () => toggle(spec.group, c.id) }, nm(c)))),
      h('div', { class: 'lbl' }, L('Summaries', 'الملخصات')),
      spec.aggs.map((a, i) => {
        const fn = select(meta.aggs.map((x) => [x, x]), a.fn, { 'aria-label': L('Function', 'الدالة'), onchange: () => { a.fn = fn.value; if (a.fn !== 'COUNT' && a.col === '*') a.col = s.columns.find((c) => !c.sub && ['num', 'money'].includes(c.type))?.id; spec.order = null; draw(); } });
        const cols = [...(a.fn === 'COUNT' ? [['*', L('all rows (*)', 'كل الصفوف (*)')]] : []), ...colOptions(s, (c) => !c.sub && (['SUM', 'AVG'].includes(a.fn) ? ['num', 'money'].includes(c.type) : true))];
        const cs = select(cols, a.col, { 'aria-label': L('Column', 'العمود'), onchange: () => { a.col = cs.value; spec.order = null; } });
        return h('div', { class: 'row', style: 'align-items:center;flex-wrap:nowrap' }, fn, cs, h('button', { class: 'btn icon ghost', 'aria-label': L('Remove', 'حذف'), onclick: () => { spec.aggs.splice(i, 1); spec.having = spec.having.filter((x) => x.agg !== i).map((x) => (x.agg > i ? { ...x, agg: x.agg - 1 } : x)); spec.order = null; draw(); } }, icon('x')));
      }),
      h('div', null, h('button', { class: 'btn sm', onclick: () => { spec.aggs.push({ fn: 'COUNT', col: '*' }); draw(); } }, icon('plus'), L('Add summary', 'إضافة ملخص'))));

    // 2. conditions
    const rules = spec.filters.rules.map((r, i) => {
      const c = by[r.col] || s.columns[0]; if (!by[r.col]) r.col = c.id;
      const colSel = select(colOptions(s), r.col, { 'aria-label': L('Column', 'العمود'), onchange: () => { r.col = colSel.value; r.v = ''; r.v2 = ''; draw(); } });
      const opSel = select(meta.ops.map((o) => [o, opLabel[o] || o]), r.op, { 'aria-label': L('Operator', 'العامل'), onchange: () => { r.op = opSel.value; draw(); } });
      const t = ['num', 'money', 'id'].includes(c.type) ? 'number' : c.type === 'date' ? 'date' : 'text';
      const valIn = (key, ph) => inp({ type: r.op === 'LIKE' || r.op === 'IN' ? 'text' : t, step: 'any', value: r[key] ?? '', placeholder: ph || '', 'aria-label': L('Value', 'القيمة'), oninput: (e) => { r[key] = e.target.value; } });
      const noVal = r.op === 'IS NULL' || r.op === 'IS NOT NULL';
      const mode = r.op === 'LIKE' ? select([['contains', L('contains', 'يحتوي')], ['starts', L('starts with', 'يبدأ بـ')], ['ends', L('ends with', 'ينتهي بـ')], ['pattern', L('my own pattern (% _)', 'نمط خاص (% _)')]], r.mode || 'contains', { 'aria-label': 'LIKE', onchange: (e) => { r.mode = e.target.value; } }) : null;
      return h('div', { class: 'rule' }, colSel, opSel, noVal ? h('span') : valIn('v', r.op === 'IN' ? 'a, b, c' : ''), r.op === 'BETWEEN' ? valIn('v2') : (mode || h('span')),
        h('button', { class: 'btn icon ghost', 'aria-label': L('Remove condition', 'حذف الشرط'), onclick: () => { spec.filters.rules.splice(i, 1); draw(); } }, icon('x')));
    });
    const logic = h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'sm' }, L('Match', 'طابق')),
      ...['AND', 'OR'].map((x) => h('button', { class: 'chip', 'aria-pressed': spec.filters.logic === x, onclick: () => { spec.filters.logic = x; draw(); } }, x === 'AND' ? L('all conditions (AND)', 'كل الشروط (AND)') : L('any condition (OR)', 'أي شرط (OR)'))));
    const cond = h('div', { class: 'stack' }, h('div', { class: 'lbl' }, L('Conditions (WHERE)', 'الشروط (WHERE)')), spec.filters.rules.length > 1 ? logic : null, rules,
      h('div', null, h('button', { class: 'btn sm', onclick: () => { spec.filters.rules.push({ col: s.columns[0].id, op: '=', v: '', v2: '' }); draw(); } }, icon('plus'), L('Add condition', 'إضافة شرط'))));

    // 3. HAVING + sort
    const having = sum && spec.aggs.length ? h('div', { class: 'stack' }, h('div', { class: 'lbl' }, L('Filter the summaries (HAVING)', 'تصفية الملخصات (HAVING)')),
      spec.having.map((x, i) => {
        const a = select(spec.aggs.map((g, j) => [j, `${g.fn}(${g.col === '*' ? '*' : nm(by[g.col])})`]), x.agg, { onchange: (e) => { x.agg = Number(e.target.value); } });
        const o = select(['=', '<>', '>', '<', '>=', '<='].map((v) => [v, v]), x.op, { onchange: (e) => { x.op = e.target.value; } });
        const v = inp({ type: 'number', step: 'any', value: x.v, oninput: (e) => { x.v = e.target.value; } });
        return h('div', { class: 'row', style: 'align-items:center;flex-wrap:nowrap' }, a, o, v, h('button', { class: 'btn icon ghost', 'aria-label': L('Remove', 'حذف'), onclick: () => { spec.having.splice(i, 1); draw(); } }, icon('x')));
      }), h('div', null, h('button', { class: 'btn sm', onclick: () => { spec.having.push({ agg: 0, op: '>', v: '' }); draw(); } }, icon('plus'), L('Add', 'إضافة')))) : null;
    const labels = outputLabels();
    const sortSel = select([['', L('No sorting', 'بدون ترتيب')], ...labels.map((l, i) => [i, l])], spec.order ? spec.order.idx : '', { 'aria-label': L('Sort by', 'ترتيب حسب'), onchange: () => { spec.order = sortSel.value === '' ? null : { idx: Number(sortSel.value), dir: spec.order?.dir || 'asc' }; draw(); } });
    const dirSel = select([['asc', L('Ascending', 'تصاعدي')], ['desc', L('Descending', 'تنازلي')]], spec.order?.dir || 'asc', { 'aria-label': L('Direction', 'الاتجاه'), disabled: !spec.order, onchange: () => { if (spec.order) spec.order.dir = dirSel.value; } });
    const title = inp({ value: spec.title, placeholder: L('Report title (for print)', 'عنوان التقرير (للطباعة)'), oninput: (e) => { spec.title = e.target.value; } });

    mount(builder,
      h('div', { class: 'card stack' },
        h('div', { class: 'row' }, field(L('Report on', 'التقرير عن'), subjSel), h('div', { class: 'field' }, h('span', { class: 'lbl' }, L('Style', 'الشكل')), h('div', { class: 'tabs', role: 'tablist', style: 'margin:0' }, modeBtn('list', L('List rows', 'عرض الصفوف')), modeBtn('summary', L('Summarize (GROUP BY)', 'تلخيص (GROUP BY)'))))),
        h('p', { class: 'hint' }, L('◦ = calculated from other tables; it can be shown, filtered and sorted but not grouped or summed.', '◦ = محسوب من جداول أخرى؛ يمكن عرضه وتصفيته وترتيبه لكن لا يمكن تجميعه أو جمعه.')),
        show, cond, having,
        h('div', { class: 'row' }, field(L('Sort by', 'ترتيب حسب'), sortSel), field(L('Direction', 'الاتجاه'), dirSel), field(L('Title', 'العنوان'), title)),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: spec.totals, onchange: (e) => { spec.totals = e.target.checked; } }), L('Show column totals', 'إظهار مجاميع الأعمدة')),
        h('div', { class: 'row', style: 'align-items:center' }, h('button', { class: 'btn primary', onclick: run }, icon('play'), L('Run report', 'تشغيل التقرير')),
          h('button', { class: 'btn', onclick: saveDlg }, icon('save'), L('Save this report', 'حفظ التقرير')),
          h('button', { class: 'btn ghost', onclick: () => { spec = blank(spec.subject); result = null; mount(out); draw(); } }, L('Reset', 'إعادة ضبط')))));
  }

  const payload = () => ({ subject: spec.subject, columns: spec.mode === 'list' ? spec.columns : [], group: spec.mode === 'summary' ? spec.group : [], aggs: spec.mode === 'summary' ? spec.aggs : [],
    filters: spec.filters, having: spec.mode === 'summary' ? spec.having : [], order: spec.order ? [spec.order] : [], distinct: spec.mode === 'list' && spec.distinct });

  async function run() {
    const res = await guard(() => post('/report/run', payload())); if (!res) return;
    result = res; showResult();
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const cell = (c, v) => (v === null || v === undefined ? h('span', { class: 'mut' }, '—') : c.type === 'money' ? ltr(money(v)) : c.type === 'num' ? ltr(intf(v)) : c.type === 'date' || c.type === 'id' ? ltr(v) : String(v));
  function table(r) {
    const cols = r.columns;
    const foot = spec.totals ? h('tr', null, cols.map((c, i) => h('td', { class: 'n' }, i === 0 ? L('Total', 'الإجمالي') : ['money', 'num'].includes(c.type) ? ltr((c.type === 'money' ? money : intf)(r.rows.reduce((a, x) => a + Number(x[i] || 0), 0))) : ''))) : null;
    return dataTable(cols.map((c, i) => ({ label: nm(c), cls: ['money', 'num'].includes(c.type) ? 'n' : '', render: (row) => cell(c, row[i]) })), r.rows.map((x) => x), { empty: L('No rows match these conditions', 'لا توجد صفوف تطابق هذه الشروط'), foot });
  }
  function showResult() {
    const r = result;
    mount(out, h('div', { class: 'card stack' },
      h('div', { class: 'row', style: 'align-items:center' }, h('h2', { style: 'flex:1' }, spec.title || L('Result', 'النتيجة'), ' ', h('span', { class: 'badge' }, r.total)),
        h('button', { class: 'btn', onclick: () => download((spec.title || 'report').replace(/[^\w؀-ۿ-]+/g, '_') + '.csv', toCsv(r.columns.map(nm), r.rows)) }, icon('download'), 'CSV'),
        h('button', { class: 'btn', onclick: preview }, icon('print'), L('Print / PDF', 'طباعة / PDF'))),
      r.truncated ? h('p', { class: 'err' }, L(`Only the first ${meta.cap} rows are shown.`, `تظهر أول ${meta.cap} صف فقط.`)) : null, table(r)));
  }
  function preview() {
    modal({ title: spec.title || L('Report', 'تقرير'), size: 'wide', printable: true,
      body: h('div', { class: 'doc' }, h('div', { class: 'bandd' }), h('h2', null, spec.title || nm(subj(spec.subject))), h('div', { class: 'sm' }, L('Semiramis 1 Luxor Bazaar · ', 'بازار سميراميس 1 – الأقصر · '), ltr(today()), ' · ', state.user.name), table(result)),
      footer: (close) => [h('button', { class: 'btn', onclick: close }, L('Close', 'إغلاق')), h('button', { class: 'btn primary', onclick: () => window.print() }, icon('print'), L('Print / save as PDF', 'طباعة / حفظ PDF'))] });
  }

  /* saved reports (kept in this browser; export/import as a file) */
  const loadSaved = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
  const store = (a) => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { toast(L('Cannot save in this browser', 'لا يمكن الحفظ في هذا المتصفح'), 'bad'); } };
  function drawSaved() {
    const a = loadSaved();
    mount(savedBox, a.length ? a.map((s, i) => h('span', { class: 'row', style: 'gap:2px;flex-wrap:nowrap;align-items:center' },
      h('button', { class: 'chip', onclick: () => { spec = { ...blank(s.spec.subject), ...structuredClone(s.spec) }; draw(); run(); } }, s.name),
      h('button', { class: 'btn sm icon ghost', 'aria-label': L('Delete saved report', 'حذف التقرير المحفوظ'), onclick: () => { a.splice(i, 1); store(a); drawSaved(); } }, icon('x')))) : h('span', { class: 'hint' }, L('Nothing saved yet.', 'لا توجد تقارير محفوظة.')));
  }
  function saveDlg() {
    const n = inp({ value: spec.title, maxlength: 60 });
    modal({ title: L('Save this report', 'حفظ التقرير'), body: field(L('Name', 'الاسم'), n), footer: (close) => [h('button', { class: 'btn', onclick: close }, L('Cancel', 'إلغاء')), h('button', { class: 'btn primary', onclick: () => {
      if (!n.value.trim()) return; const a = loadSaved().filter((x) => x.name !== n.value.trim()); a.push({ name: n.value.trim(), spec: { ...spec, title: spec.title || n.value.trim() } }); store(a); drawSaved(); close(); toast(L('Saved in this browser', 'تم الحفظ في هذا المتصفح'), 'ok');
    } }, L('Save', 'حفظ'))] });
  }
  const importIn = h('input', { type: 'file', accept: '.json,application/json', class: 'sr', onchange: async (e) => {
    try { const j = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(j) || j.some((x) => !x.name || !x.spec?.subject)) throw 0; store([...loadSaved().filter((x) => !j.some((y) => y.name === x.name)), ...j]); drawSaved(); toast(L('Imported', 'تم الاستيراد'), 'ok'); }
    catch { toast(L('This is not a saved-reports file', 'هذا ليس ملف تقارير محفوظة'), 'bad'); } e.target.value = '';
  } });

  const presets = h('div', { class: 'chips' }, PRESETS().map((p) => h('button', { class: 'chip', onclick: () => { const sp = typeof p.spec === 'function' ? p.spec() : structuredClone(p.spec); spec = { ...blank(sp.subject), ...sp, title: nm(p) }; draw(); run(); } }, nm(p))));
  mount(page, h('div', { class: 'page-h' }, h('h1', null, L('Report builder', 'منشئ التقارير'))),
    h('div', { class: 'stack' },
      h('div', { class: 'card stack' }, h('h2', null, L('Ready-made reports', 'تقارير جاهزة')), presets),
      builder, out,
      h('div', { class: 'card stack' }, h('h2', null, L('Saved reports', 'التقارير المحفوظة')), savedBox,
        h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => download('semiramis-reports.json', JSON.stringify(loadSaved(), null, 1), 'application/json') }, icon('download'), L('Export', 'تصدير')),
          h('button', { class: 'btn sm', onclick: () => importIn.click() }, L('Import', 'استيراد')), importIn))));
  draw(); drawSaved();
}
