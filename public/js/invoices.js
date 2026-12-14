import { L, h, mount, get, state, dataTable, inp, money, ltr, fullName, guard } from './ui.js';
import { showReceipt } from './receipt.js';

export async function render(page, args) {
  const box = h('div');
  let q = '';
  async function load() {
    const rows = await guard(() => get('/sales?q=' + encodeURIComponent(q)));
    if (!rows) return;
    const mgr = state.user.role === 'Manager';
    mount(box, dataTable([
      { label: L('Invoice', 'الفاتورة'), render: (r) => ltr(r.sl_invoice_no) }, { label: L('Date', 'التاريخ'), render: (r) => ltr(r.sl_date) },
      { label: L('Customer', 'العميل'), render: (r) => (r.c_first_name ? fullName(r.c_first_name, r.c_last_name) : L('Walk-in', 'عميل عابر')) },
      mgr ? { label: L('Served by', 'البائع'), render: (r) => r.e_first_name } : null,
      { label: L('Net (EGP)', 'الصافي (ج.م)'), cls: 'n', render: (r) => ltr(money(r.net)) },
      { label: L('Paid (EGP)', 'المدفوع (ج.م)'), cls: 'n', render: (r) => ltr(money(r.paid_egp)) },
    ].filter(Boolean), rows, { onRow: (r) => showReceipt(r.sl_id), empty: L('No invoices yet', 'لا توجد فواتير بعد') }));
  }
  const s = inp({ type: 'search', placeholder: L('Search by invoice number or customer…', 'ابحث برقم الفاتورة أو العميل…'), 'aria-label': L('Search', 'بحث'), oninput: () => { q = s.value.trim(); clearTimeout(s.t); s.t = setTimeout(load, 250); } });
  mount(page, h('div', { class: 'page-h' }, h('h1', null, state.user.role === 'Manager' ? L('All invoices', 'كل الفواتير') : L('My invoices', 'فواتيري'))), h('div', { class: 'stack' }, s, box));
  await load();
  if (args?.[0]) showReceipt(args[0]);
}
