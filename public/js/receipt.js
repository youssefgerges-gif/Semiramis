import { L, h, icon, modal, get, guard, money, intf, ltr, fullName, methodLabel, typeLabel } from './ui.js';

export const SHOP = () => L('Semiramis 1 Luxor Bazaar', 'بازار سميراميس 1 – الأقصر');

export function docHeader(title, sub) {
  return [
    h('div', { class: 'bandd' }),
    h('div', { class: 'hd' }, h('span', { class: 'mark' }, icon('ankh')),
      h('div', null, h('h2', null, SHOP()), h('div', { class: 'sm' }, sub || L('Gold, silver and Egyptian crafts', 'ذهب وفضة وحرف مصرية')))),
    h('h3', null, title),
  ];
}

export function receiptDoc(d) {
  const s = d.sale;
  const kv = (k, v) => h('div', null, h('b', null, k), v || '—');
  return h('div', { class: 'doc' },
    docHeader(L('Sales invoice', 'فاتورة بيع')),
    h('div', { class: 'kv' },
      kv(L('Invoice no.', 'رقم الفاتورة'), ltr(s.sl_invoice_no)), kv(L('Date', 'التاريخ'), ltr(s.sl_date)),
      kv(L('Served by', 'البائع'), fullName(s.e_first_name, s.e_second_name)),
      kv(L('Customer', 'العميل'), s.c_first_name ? `${fullName(s.c_first_name, s.c_last_name)} (${typeLabel(s.c_type)})` : L('Walk-in customer', 'عميل عابر'))),
    h('table', null,
      h('thead', null, h('tr', null, h('th', null, L('Item', 'الصنف')), h('th', { class: 'n' }, L('Qty', 'الكمية')), h('th', { class: 'n' }, L('Total (EGP)', 'الإجمالي (ج.م)')))),
      h('tbody', null, d.lines.map((l) => h('tr', null,
        h('td', null, h('b', null, l.p_name || '—'), l.sll_tag_no ? h('div', { class: 'sm' }, ltr(l.sll_tag_no), ' · ',
          L(`${intf(l.sll_weight_g)} g × ${money(l.sll_applied_rate)} + making ${money(l.sll_making_charge)}`, `${intf(l.sll_weight_g)} جم × ${money(l.sll_applied_rate)} + مصنعية ${money(l.sll_making_charge)}`)) :
          h('div', { class: 'sm' }, L(`Unit price ${money(l.sll_making_charge)}`, `سعر الوحدة ${money(l.sll_making_charge)}`))),
        h('td', { class: 'n' }, l.sll_qty), h('td', { class: 'n' }, ltr(money(l.total))))))),
    h('div', { class: 'sum' },
      h('div', { class: 'tot' }, h('span', null, L('Subtotal', 'الإجمالي')), ltr(money(d.subtotal))),
      d.discount ? h('div', { class: 'tot' }, h('span', null, L('Discount', 'الخصم')), ltr('− ' + money(d.discount))) : null,
      h('div', { class: 'tot big' }, h('span', null, L('Net total (EGP)', 'الصافي (ج.م)')), ltr(money(d.net)))),
    h('h3', null, L('Payments', 'المدفوعات')),
    h('table', null,
      h('thead', null, h('tr', null, [L('Method', 'الوسيلة'), L('Currency', 'العملة'), L('Amount', 'المبلغ'), L('Rate', 'السعر'), L('In EGP', 'بالجنيه')].map((x, i) => h('th', { class: i > 1 ? 'n' : '' }, x)))),
      h('tbody', null, d.payments.map((p) => h('tr', null, h('td', null, methodLabel(p.py_method)), h('td', null, p.cu_code),
        h('td', { class: 'n' }, ltr(money(p.py_amount))), h('td', { class: 'n' }, ltr(intf(p.py_exchange_rate))), h('td', { class: 'n' }, ltr(money(p.egp))))))),
    h('p', { class: 'sm', style: 'text-align:center' }, L('Thank you for visiting Semiramis 1.', 'شكرًا لزيارتكم سميراميس 1.')),
    h('div', { class: 'bandd' }));
}

export async function showReceipt(id) {
  const d = await guard(() => get('/sales/' + id));
  if (!d) return;
  modal({ title: L('Invoice', 'الفاتورة') + ' ' + d.sale.sl_invoice_no, size: 'mid', printable: true, body: receiptDoc(d),
    footer: (close) => [h('button', { class: 'btn', onclick: close }, L('Close', 'إغلاق')), h('button', { class: 'btn primary', onclick: () => window.print() }, icon('print'), L('Print / save as PDF', 'طباعة / حفظ PDF'))] });
}
