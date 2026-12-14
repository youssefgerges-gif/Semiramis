import { L, h, icon, mount, get, guard, modal, dataTable, inp, ltr, intf, fullName } from './ui.js';
import { docHeader } from './receipt.js';

export function certDoc(c) {
  const kv = (k, v) => h('div', null, h('b', null, k), v || '—');
  const verifyUrl = `${location.origin}/#/verify/${c.code}`;
  return h('div', { class: 'doc cert' },
    docHeader(''), h('div', { class: 'cart' }, L('Certificate of Authenticity', 'شهادة أصالة')),
    h('p', null, L('We certify that the piece described below was sold by Semiramis 1 Luxor Bazaar and carries the hallmark and weight recorded here.',
      'نشهد بأن القطعة الموصوفة أدناه بيعت من بازار سميراميس 1 – الأقصر، وأنها تحمل الدمغة والوزن المسجّلين هنا.')),
    h('div', { class: 'kv' }, kv(L('Piece', 'القطعة'), c.p_name), kv(L('Tag no.', 'رقم القطعة'), ltr(c.sll_tag_no)), kv(L('Hallmark no.', 'رقم الدمغة'), ltr(c.j_hallmark_no)),
      kv(L('Metal', 'المعدن'), `${c.m_name} ${c.m_purity_grade}`), kv(L('Fineness', 'النقاء'), ltr(c.m_fineness + '‰')), kv(L('Weight', 'الوزن'), `${intf(c.sll_weight_g)} ${L('g', 'جم')}`),
      kv(L('Stones', 'الأحجار'), (c.stones || []).map((s) => `${s.st_name} ${intf(s.st_carat_weight)}ct${s.st_clarity ? ' ' + s.st_clarity : ''}`).join('، ') || L('None', 'لا يوجد')),
      kv(L('Invoice', 'الفاتورة'), ltr(c.sl_invoice_no)), kv(L('Sale date', 'تاريخ البيع'), ltr(c.sl_date)), kv(L('Customer', 'العميل'), c.c_first_name ? fullName(c.c_first_name, c.c_last_name) : L('Walk-in', 'عميل عابر'))),
    h('div', null, h('div', { class: 'sm' }, L('Verification code', 'رمز التحقق')), h('div', { class: 'code' }, c.code)),
    h('p', { class: 'sm' }, L('Check this code at: ', 'تحقق من الرمز على: '), ltr(verifyUrl)),
    h('div', { class: 'row', style: 'justify-content:space-around;margin-block-start:24px' }, h('div', { class: 'sm' }, '__________________', h('br'), L('Manager signature', 'توقيع المدير')), h('div', { class: 'sm' }, '__________________', h('br'), L('Stamp', 'الختم'))));
}

export async function render(page) {
  const rows = await get('/certificates');
  let q = '';
  const box = h('div');
  function draw() {
    const f = q.toLowerCase();
    mount(box, dataTable([
      { label: L('Tag', 'الرقم'), render: (r) => h('b', null, ltr(r.sll_tag_no)) }, { label: L('Piece', 'القطعة'), key: 'p_name' }, { label: L('Metal', 'المعدن'), render: (r) => `${r.m_name} ${r.m_purity_grade}` },
      { label: L('Weight (g)', 'الوزن (جم)'), cls: 'n', render: (r) => ltr(intf(r.sll_weight_g)) }, { label: L('Invoice', 'الفاتورة'), render: (r) => ltr(r.sl_invoice_no) }, { label: L('Date', 'التاريخ'), render: (r) => ltr(r.sl_date) },
      { label: L('Code', 'الرمز'), render: (r) => ltr(r.code) },
      { label: '', render: (r) => h('button', { class: 'btn sm primary', onclick: () => show(r) }, icon('print'), L('Certificate', 'الشهادة')) }],
      rows.filter((r) => !f || [r.sll_tag_no, r.p_name, r.sl_invoice_no, r.code, r.c_first_name, r.c_last_name].join(' ').toLowerCase().includes(f))));
  }
  async function show(r) {
    const c = await guard(() => get('/certificates/' + r.sll_id)); if (!c) return;
    modal({ title: L('Certificate', 'الشهادة') + ' ' + c.sll_tag_no, size: 'mid', printable: true, body: certDoc(c),
      footer: (close) => [h('button', { class: 'btn', onclick: close }, L('Close', 'إغلاق')), h('button', { class: 'btn primary', onclick: () => window.print() }, icon('print'), L('Print / save as PDF', 'طباعة / حفظ PDF'))] });
  }
  const s = inp({ type: 'search', placeholder: L('Search by tag, piece, invoice, customer or code…', 'ابحث بالرقم أو القطعة أو الفاتورة أو العميل أو الرمز…'), 'aria-label': L('Search', 'بحث'), oninput: () => { q = s.value.trim(); draw(); } });
  mount(page, h('div', { class: 'page-h' }, h('h1', null, L('Authenticity certificates', 'شهادات الأصالة'))),
    h('p', { class: 'hint', style: 'margin-block-end:12px' }, L('One certificate for every sold tagged piece. The code is derived from the tag, hallmark and invoice, and anyone can check it on the public verify page.', 'شهادة لكل قطعة موسومة مباعة. الرمز مشتق من رقم القطعة والدمغة والفاتورة، ويمكن لأي شخص التحقق منه في صفحة التحقق العامة.')),
    h('div', { class: 'stack' }, s, box));
  draw();
}
