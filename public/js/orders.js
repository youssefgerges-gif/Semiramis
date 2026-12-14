import { L, h, icon, mount, get, post, put, state, modal, field, inp, select, guard, toast, ltr, emptyState, statusLabel, fullName } from './ui.js';

const FLOW = ['Ingot Casting', 'Goldsmithing', 'Hallmarking', 'Ready', 'Delivered'];

export async function render(page) {
  const role = state.user.role;
  const lk = await get('/orders-lookups');
  let orders = [], onlyLate = false;
  const board = h('div');

  async function load() { orders = (await guard(() => get('/orders'))) || []; draw(); }

  function card(o) {
    const canStatus = role === 'Manager' || role === 'Goldsmith';
    const opts = FLOW.filter((s) => role === 'Manager' || s !== 'Delivered');
    const sel = canStatus ? select(opts.map((s) => [s, statusLabel(s)]), o.co_status, { 'aria-label': L('Change status', 'تغيير الحالة'), onchange: async () => {
      if (await guard(() => put(`/orders/${o.co_id}/status`, { status: sel.value }))) { toast(L('Status updated', 'تم تحديث الحالة'), 'ok'); load(); } else sel.value = o.co_status;
    } }) : null;
    return h('div', { class: 'ord' + (o.overdue ? ' late' : '') },
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, h('b', null, '#', o.co_id, ' · ', fullName(o.c_first_name, o.c_last_name)), o.overdue ? h('span', { class: 'badge bad' }, L('Overdue', 'متأخر')) : null),
      o.co_engraved_text ? h('div', null, '“', o.co_engraved_text, '”') : null,
      h('div', { class: 'sm' }, o.products.map((p) => p.name).join('، ') || '—'),
      h('div', { class: 'sm mut' }, L('Due ', 'التسليم '), ltr(o.co_due_date)),
      h('div', { class: 'sm mut' }, L('Goldsmiths: ', 'الصاغة: '), o.crew.map((c) => c.name).join('، ') || L('not assigned', 'لم يُسنَد')),
      sel, role === 'Manager' ? h('button', { class: 'btn sm', onclick: () => assign(o) }, icon('users'), L('Assign goldsmiths', 'إسناد الصاغة')) : null);
  }
  function assign(o) {
    const chosen = new Set(o.crew.map((c) => c.id));
    modal({ title: L('Assign goldsmiths', 'إسناد الصاغة') + ` #${o.co_id}`, body: h('div', { class: 'stack' }, lk.goldsmiths.map((g) =>
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: chosen.has(g.e_id), onchange: (e) => (e.target.checked ? chosen.add(g.e_id) : chosen.delete(g.e_id)) }), fullName(g.e_first_name, g.e_second_name)))),
      footer: (close) => [h('button', { class: 'btn', onclick: close }, L('Cancel', 'إلغاء')), h('button', { class: 'btn primary', onclick: async () => { if (await guard(() => put(`/orders/${o.co_id}/crew`, { employee_ids: [...chosen] }))) { toast(L('Saved', 'تم الحفظ'), 'ok'); close(); load(); } } }, L('Save', 'حفظ'))] });
  }
  function draw() {
    const list = orders.filter((o) => !onlyLate || o.overdue);
    if (!orders.length) return mount(board, emptyState(role === 'Goldsmith' ? L('No orders are assigned to you', 'لا توجد طلبات مسندة إليك') : L('No custom orders yet', 'لا توجد طلبات خاصة بعد'), 'hammer'));
    mount(board, h('div', { class: 'board' }, FLOW.map((s) => {
      const items = list.filter((o) => o.co_status === s);
      return h('section', { class: 'col', 'aria-label': statusLabel(s) }, h('h3', null, statusLabel(s), h('span', { class: 'badge' }, items.length)), items.map(card));
    })));
  }
  async function newOrder() {
    const cs = await guard(() => get('/customers')); if (!cs) return;
    const cust = select(cs.map((c) => [c.c_id, fullName(c.c_first_name, c.c_last_name)]), cs[0]?.c_id);
    const due = inp({ type: 'date', min: new Date().toLocaleDateString('en-CA'), required: true });
    const txt = inp({ maxlength: 200, placeholder: L('e.g. names to engrave', 'مثال: الأسماء المراد نقشها') });
    const chosen = new Set();
    modal({ title: L('New custom order', 'طلب خاص جديد'), size: 'mid', body: [
      h('div', { class: 'grid2' }, field(L('Customer', 'العميل'), cust), field(L('Due date', 'تاريخ التسليم'), due)), field(L('Engraved text', 'النص المنقوش'), txt),
      h('div', null, h('div', { class: 'lbl' }, L('Products', 'المنتجات')), h('div', { class: 'grid2' }, lk.products.map((p) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? chosen.add(p.p_id) : chosen.delete(p.p_id)) }), p.p_name))))],
      footer: (close) => [h('button', { class: 'btn', onclick: close }, L('Cancel', 'إلغاء')), h('button', { class: 'btn primary', onclick: async () => {
        if (await guard(() => post('/orders', { customer_id: cust.value, due_date: due.value, engraved_text: txt.value, product_ids: [...chosen] }))) { toast(L('Order created', 'تم إنشاء الطلب'), 'ok'); close(); load(); }
      } }, icon('check'), L('Create order', 'إنشاء الطلب'))] });
  }
  const lateBtn = h('button', { class: 'chip', 'aria-pressed': 'false', onclick: () => { onlyLate = !onlyLate; lateBtn.setAttribute('aria-pressed', onlyLate); draw(); } }, L('Overdue only', 'المتأخرة فقط'));
  mount(page, h('div', { class: 'page-h' }, h('h1', null, role === 'Goldsmith' ? L('My orders', 'طلباتي') : L('Custom orders', 'الطلبات الخاصة')), lateBtn,
    (role === 'Manager' || role === 'Sales Consultant') ? h('button', { class: 'btn primary', onclick: newOrder }, icon('plus'), L('New order', 'طلب جديد')) : null), board);
  await load();
}
