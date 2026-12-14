// Public page: check a certificate code (no sign-in needed).
import { L, h, icon, mount, get, field, inp, ltr, intf, guard, state, setLang, setTheme } from './ui.js';

export async function render(container, args, signedIn) {
  const code = inp({ value: args?.[0] || '', placeholder: 'XXXX-XXXX-XXXX', maxlength: 14, dir: 'ltr', autocomplete: 'off' });
  const out = h('div', { 'aria-live': 'polite' });
  async function check() {
    const c = code.value.trim().toUpperCase(); if (!c) return;
    const r = await guard(() => get('/verify/' + encodeURIComponent(c))); if (!r) return;
    mount(out, r.valid
      ? h('div', { class: 'card stack' }, h('span', { class: 'badge ok', style: 'align-self:flex-start' }, icon('check'), ' ', L('Genuine certificate', 'شهادة أصلية')), h('h2', null, r.product),
        h('div', { class: 'grid2' }, h('div', null, h('b', null, L('Tag', 'رقم القطعة')), h('div', null, ltr(r.tag))), h('div', null, h('b', null, L('Metal', 'المعدن')), h('div', null, r.metal)),
          h('div', null, h('b', null, L('Weight', 'الوزن')), h('div', null, intf(r.weight), ' ', L('g', 'جم'))), h('div', null, h('b', null, L('Sold on', 'تاريخ البيع')), h('div', null, ltr(r.date)))))
      : h('div', { class: 'card' }, h('span', { class: 'badge bad' }, icon('x'), ' ', L('No certificate has this code', 'لا توجد شهادة بهذا الرمز'))));
  }
  const body = h('div', { class: 'stack', style: 'max-width:560px;margin:0 auto;padding:24px' },
    h('div', { class: 'row', style: 'align-items:center;justify-content:space-between' }, h('h1', null, L('Verify a certificate', 'التحقق من شهادة أصالة')),
      signedIn ? null : h('div', { class: 'tools' },
        h('button', { class: 'btn ghost', onclick: () => { setLang(state.lang === 'ar' ? 'en' : 'ar'); render(container, args, signedIn); } }, state.lang === 'ar' ? 'EN' : 'عربي'),
        h('button', { class: 'btn icon ghost', 'aria-label': L('Theme', 'الثيم'), onclick: () => { setTheme(state.theme === 'dark' ? 'light' : 'dark'); render(container, args, signedIn); } }, icon(state.theme === 'dark' ? 'sun' : 'moon')))),
    h('p', null, L('Type the code printed on the certificate of authenticity.', 'اكتب الرمز المطبوع على شهادة الأصالة.')),
    h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); check(); } }, field(L('Verification code', 'رمز التحقق'), code), h('button', { class: 'btn primary', type: 'submit' }, icon('search'), L('Check', 'تحقق'))),
    out, signedIn ? null : h('a', { class: 'btn', href: '#/' }, L('Back to sign in', 'العودة لتسجيل الدخول')));
  mount(container, body);
  if (code.value) check();
}
