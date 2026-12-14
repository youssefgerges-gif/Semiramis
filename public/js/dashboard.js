import { L, h, icon, mount, get, money, ltr, statusLabel, emptyState } from './ui.js';

const short = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n)));

function hbar(rows, fmt = (v) => ltr(money(v))) {
  const max = Math.max(...rows.map((r) => r.v), 1);
  return h('div', null, rows.map((r) => h('div', { class: 'hb' }, h('span', { class: 'sm' }, r.label), h('div', { class: 't' }, h('i', { style: `width:${Math.max(2, (r.v / max) * 100)}%` })), h('b', { class: 'sm' }, fmt(r.v)))));
}

export async function render(page) {
  const d = await get('/dashboard');
  const k = d.kpi;
  const maxDay = Math.max(...d.perDay.map((x) => x.total), 1);
  const best = d.perDay.reduce((a, x) => (x.total > a.total ? x : a), d.perDay[0]);
  const bars = h('div', { class: 'bars', role: 'img', 'aria-label': L('Revenue per day for the last 14 days', 'الإيراد اليومي لآخر 14 يومًا') },
    d.perDay.map((x) => h('div', { class: 'bar' + (x === best && x.total > 0 ? ' top' : '') },
      x.total > 0 ? h('em', null, short(x.total)) : null, h('i', { style: `height:${(x.total / maxDay) * 150}px` }), h('span', null, x.date.slice(8)))));
  mount(page,
    h('div', { class: 'page-h' }, h('h1', null, L('Dashboard', 'لوحة المتابعة')), h('span', { class: 'badge' }, ltr(d.today))),
    h('div', { class: 'cards' },
      h('div', { class: 'card kpi gold' }, h('div', { class: 'v' }, ltr(Math.round(k.revenue30).toLocaleString('en-US'))), h('div', { class: 'l' }, L(`Revenue, last 30 days (EGP) · ${k.invoices30} invoices`, `إيراد آخر 30 يومًا (ج.م) · ${k.invoices30} فاتورة`))),
      h('div', { class: 'card kpi' }, h('div', { class: 'v' }, ltr(Math.round(k.revenueAll).toLocaleString('en-US'))), h('div', { class: 'l' }, L(`All-time revenue (EGP) · ${k.invoicesAll} invoices`, `إجمالي الإيراد (ج.م) · ${k.invoicesAll} فاتورة`))),
      h('div', { class: 'card kpi' }, h('div', { class: 'v' }, ltr(Math.round(k.avgInvoice).toLocaleString('en-US'))), h('div', { class: 'l' }, L('Average invoice (EGP)', 'متوسط الفاتورة (ج.م)'))),
      h('div', { class: 'card kpi' }, h('div', { class: 'v' }, k.showcaseCount), h('div', { class: 'l' }, L(`Items in showcase · ${Math.round(k.showcaseValue).toLocaleString('en-US')} EGP metal value`, `قطع في الفاترينة · قيمة المعدن ${Math.round(k.showcaseValue).toLocaleString('en-US')} ج.م`))),
      h('div', { class: 'card kpi' + (k.overdueCount ? ' warn' : '') }, h('div', { class: 'v' }, k.overdueCount), h('div', { class: 'l' }, L(`Overdue custom orders · ${k.openOrders} open`, `طلبات خاصة متأخرة · ${k.openOrders} مفتوح`)))),
    h('div', { class: 'split' },
      h('div', { class: 'card stack' }, h('h2', null, L('Revenue per day', 'الإيراد اليومي')), bars, h('p', { class: 'hint' }, L('Net of discounts, EGP. The darkest bar is the best day.', 'بعد الخصم بالجنيه. العمود الأغمق هو أفضل يوم.'))),
      h('div', { class: 'card stack' }, h('h2', null, L('Overdue orders', 'الطلبات المتأخرة')),
        d.overdue.length ? d.overdue.map((o) => h('div', { class: 'row', style: 'align-items:center;justify-content:space-between' }, h('span', null, `#${o.id} · ${o.customer}`), h('span', { class: 'badge bad' }, ltr(o.due)), h('span', { class: 'badge' }, statusLabel(o.status)))) : emptyState(L('Nothing is late', 'لا يوجد تأخير'), 'check'))),
    h('div', { class: 'cards', style: 'margin-block-start:20px' },
      h('div', { class: 'card stack' }, h('h2', null, L('Top employees', 'أفضل الموظفين')), hbar(d.topEmployees.map((e) => ({ label: e.name.split(' ')[0], v: e.total })))),
      h('div', { class: 'card stack' }, h('h2', null, L('Payments by currency', 'المدفوعات حسب العملة')), hbar(d.byCurrency.map((c) => ({ label: c.code, v: c.egp }))), h('p', { class: 'hint' }, L('Value in EGP.', 'القيمة بالجنيه.'))),
      h('div', { class: 'card stack' }, h('h2', null, L('Showcase value by metal', 'قيمة الفاترينة حسب المعدن')), hbar(d.stockByMetal.map((m) => ({ label: m.name, v: m.value })))),
      h('div', { class: 'card stack' }, h('h2', null, L('Custom orders by stage', 'الطلبات الخاصة حسب المرحلة')), hbar(d.ordersByStatus.map((s) => ({ label: statusLabel(s.status), v: s.count })), (v) => v))));
}
