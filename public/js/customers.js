import { L, h, icon, mount, get, post, put, del, state, dataTable, inp, select, field, modal, confirmBox, guard, toast, ltr, fullName, typeLabel, ApiError } from './ui.js';

const TYPES = ['International Tourist', 'Local', 'VIP'];

// create / edit form (also used from the sale screen)
export function customerForm(c, done) {
  const isNew = !c;
  const v = c || { c_first_name: '', c_last_name: '', c_type: 'International Tourist', c_passport_no: '', c_national_id: '', c_nationality: '', phones: [] };
  const f = inp({ value: v.c_first_name, maxlength: 60, required: true }), l = inp({ value: v.c_last_name, maxlength: 60, required: true });
  const t = select(TYPES.map((x) => [x, typeLabel(x)]), v.c_type);
  const pp = inp({ value: v.c_passport_no || '', maxlength: 20 }), nid = inp({ value: v.c_national_id || '', maxlength: 20, inputmode: 'numeric' });
  const nat = inp({ value: v.c_nationality || '', maxlength: 60 });
  const phones = [...v.phones];
  const phBox = h('div', { class: 'stack' });
  const msg = h('p', { class: 'err', role: 'alert' });
  const drawPh = () => mount(phBox, phones.map((p, i) => h('div', { class: 'row', style: 'align-items:center;flex-wrap:nowrap' },
    inp({ value: p, maxlength: 25, inputmode: 'tel', 'aria-label': L('Phone', 'الهاتف'), oninput: (e) => { phones[i] = e.target.value; } }),
    h('button', { class: 'btn icon ghost', 'aria-label': L('Remove', 'حذف'), onclick: () => { phones.splice(i, 1); drawPh(); } }, icon('x')))),
    h('button', { class: 'btn sm', onclick: () => { phones.push(''); drawPh(); } }, icon('plus'), L('Add phone', 'إضافة هاتف')));
  drawPh();
  const ppF = field(L('Passport no.', 'رقم الجواز'), pp), nidF = field(L('National ID', 'الرقم القومي'), nid);
  const sync = () => { const tour = t.value === 'International Tourist'; ppF.querySelector('label').textContent = L('Passport no.', 'رقم الجواز') + (tour ? ' *' : ''); nidF.querySelector('label').textContent = L('National ID', 'الرقم القومي') + (tour ? '' : ' *'); };
  t.addEventListener('change', sync); sync();
  modal({ title: isNew ? L('New customer', 'عميل جديد') : L('Edit customer', 'تعديل العميل'), size: 'mid',
    body: [h('div', { class: 'grid2' }, field(L('First name', 'الاسم الأول'), f), field(L('Last name', 'اللقب'), l), field(L('Type', 'النوع'), t), field(L('Nationality', 'الجنسية'), nat), ppF, nidF),
      h('div', null, h('div', { class: 'lbl' }, L('Phone numbers', 'أرقام الهاتف')), phBox), msg],
    footer: (close) => [h('button', { class: 'btn', onclick: close }, L('Cancel', 'إلغاء')), h('button', { class: 'btn primary', onclick: async () => {
      msg.textContent = '';
      const body = { first_name: f.value, last_name: l.value, type: t.value, passport_no: pp.value, national_id: nid.value, nationality: nat.value, phones: phones.filter((x) => x.trim()) };
      try { const r = isNew ? await post('/customers', body) : await put('/customers/' + c.c_id, body); toast(L('Saved', 'تم الحفظ'), 'ok'); close(); done?.(isNew ? r.id : c.c_id); }
      catch (e) { msg.textContent = e.message; }
    } }, icon('check'), L('Save', 'حفظ'))] });
}

export async function render(page) {
  const box = h('div'); let q = '';
  async function load() {
    const rows = await guard(() => get('/customers?q=' + encodeURIComponent(q))); if (!rows) return;
    const mgr = state.user.role === 'Manager';
    mount(box, dataTable([
      { label: L('Name', 'الاسم'), render: (r) => h('b', null, fullName(r.c_first_name, r.c_last_name)) },
      { label: L('Type', 'النوع'), render: (r) => h('span', { class: 'badge ' + (r.c_type === 'VIP' ? 'gold' : '') }, typeLabel(r.c_type)) },
      { label: L('Passport / National ID', 'الجواز / الرقم القومي'), render: (r) => ltr(r.c_passport_no || r.c_national_id || '—') },
      { label: L('Nationality', 'الجنسية'), key: 'c_nationality' },
      { label: L('Phones', 'الهاتف'), render: (r) => r.phones.map((p) => ltr(p)).flatMap((x, i) => (i ? [', ', x] : [x])) },
      { label: '', render: (r) => h('div', { class: 'acts' },
        h('button', { class: 'btn sm icon', 'aria-label': L('Edit', 'تعديل'), onclick: () => customerForm(r, load) }, icon('edit')),
        mgr ? h('button', { class: 'btn sm icon danger', 'aria-label': L('Delete', 'حذف'), onclick: async () => {
          if (!(await confirmBox(L(`Delete ${fullName(r.c_first_name, r.c_last_name)}?`, `حذف ${fullName(r.c_first_name, r.c_last_name)}؟`)))) return;
          if (await guard(() => del('/customers/' + r.c_id))) { toast(L('Deleted', 'تم الحذف'), 'ok'); load(); }
        } }, icon('trash')) : null) },
    ], rows, { empty: L('No customers found', 'لا يوجد عملاء') }));
  }
  const s = inp({ type: 'search', placeholder: L('Search by name, phone, passport, ID or nationality…', 'ابحث بالاسم أو الهاتف أو الجواز أو الرقم القومي أو الجنسية…'), 'aria-label': L('Search', 'بحث'), oninput: () => { q = s.value.trim(); clearTimeout(s.t); s.t = setTimeout(load, 250); } });
  mount(page, h('div', { class: 'page-h' }, h('h1', null, L('Customers', 'العملاء')), h('button', { class: 'btn primary', onclick: () => customerForm(null, load) }, icon('plus'), L('New customer', 'عميل جديد'))), h('div', { class: 'stack' }, s, box));
  await load();
}
