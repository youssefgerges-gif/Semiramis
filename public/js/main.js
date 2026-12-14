import { state, L, h, icon, mount, get, post, setLang, setTheme, roleLabel, toast, fail, field, inp, ApiError } from './ui.js';

const ALL = ['Manager', 'Cashier', 'Sales Consultant', 'Goldsmith'];
const FRONT = ['Manager', 'Cashier', 'Sales Consultant'];
export const ROUTES = {
  dashboard: { roles: ['Manager'], ic: 'chart', en: 'Dashboard', ar: 'لوحة المتابعة', load: () => import('./dashboard.js') },
  sale: { roles: FRONT, ic: 'cart', en: 'New sale', ar: 'بيع جديد', load: () => import('./sale.js') },
  invoices: { roles: FRONT, ic: 'receipt', en: 'Invoices', ar: 'الفواتير', load: () => import('./invoices.js') },
  customers: { roles: FRONT, ic: 'users', en: 'Customers', ar: 'العملاء', load: () => import('./customers.js') },
  orders: { roles: ALL, ic: 'hammer', en: 'Custom orders', ar: 'الطلبات الخاصة', load: () => import('./orders.js') },
  stock: { roles: ALL, ic: 'box', en: 'Stock and prices', ar: 'المخزون والأسعار', load: () => import('./stock.js') },
  certs: { roles: ['Manager'], ic: 'cert', en: 'Certificates', ar: 'شهادات الأصالة', load: () => import('./certs.js') },
  data: { roles: ['Manager'], ic: 'db', en: 'Data management', ar: 'إدارة البيانات', load: () => import('./data.js') },
  reports: { roles: ['Manager'], ic: 'report', en: 'Report builder', ar: 'منشئ التقارير', load: () => import('./reports.js') },
};
const HOME = { Manager: 'dashboard', Cashier: 'sale', 'Sales Consultant': 'sale', Goldsmith: 'orders' };
const root = document.getElementById('app');

export const go = (path) => { if (location.hash === '#/' + path) route(); else location.hash = '#/' + path; };
const parse = () => { const [name, ...rest] = (location.hash.replace(/^#\/?/, '') || '').split('/'); return { name, args: rest }; };

/* ---------- login ---------- */
function lotusArt() {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 200 140'); s.setAttribute('class', 'big'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<g fill="currentColor"><path d="M100 8C72 38 70 96 100 132 130 96 128 38 100 8Z"/><path d="M52 34C34 70 52 112 94 132 70 100 62 66 52 34Z"/><path d="M148 34C166 70 148 112 106 132 130 100 138 66 148 34Z"/><path d="M8 66C18 104 56 126 92 134 62 112 36 96 8 66Z"/><path d="M192 66C182 104 144 126 108 134 138 112 164 96 192 66Z"/></g>';
  return s;
}
function toolButtons(onChange) {
  return h('div', { class: 'tools' },
    h('button', { class: 'btn icon ghost', 'aria-label': L('Switch language', 'تبديل اللغة'), onclick: () => { setLang(state.lang === 'ar' ? 'en' : 'ar'); onChange(); } }, state.lang === 'ar' ? 'EN' : 'عربي'),
    h('button', { class: 'btn icon ghost', 'aria-label': state.theme === 'dark' ? L('Light theme', 'الثيم الفاتح') : L('Dark theme', 'الثيم الغامق'), onclick: () => { setTheme(state.theme === 'dark' ? 'light' : 'dark'); onChange(); } }, icon(state.theme === 'dark' ? 'sun' : 'moon')));
}
function showLogin() {
  const idIn = inp({ type: 'text', inputmode: 'numeric', autocomplete: 'username', name: 'id', required: true });
  const pwIn = inp({ type: 'password', autocomplete: 'current-password', name: 'password', required: true });
  const msg = h('p', { class: 'err', role: 'alert' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, L('Sign in', 'دخول'));
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault(); msg.textContent = ''; btn.disabled = true;
    try { state.user = await post('/login', { id: idIn.value.trim(), password: pwIn.value }); location.hash = '#/' + HOME[state.user.role]; boot(); }
    catch (err) { msg.textContent = err.message; btn.disabled = false; pwIn.select(); }
  } },
    field(L('Employee number', 'رقم الموظف'), idIn), field(L('National ID', 'الرقم القومي'), pwIn), msg, btn);
  mount(root, h('div', { class: 'login' },
    h('section', { class: 'art' },
      h('div', { class: 'mark', style: 'background:var(--gold);color:var(--gold-tx);width:56px;height:56px' }, icon('ankh')),
      h('div', { class: 'stack' }, lotusArt(), h('h1', null, L('Semiramis 1', 'سميراميس 1'), h('br'), L('Luxor', 'الأقصر')), h('p', null, L('Sales, workshop and stock in one place.', 'المبيعات والورشة والمخزون في مكان واحد.'))),
      h('div', { class: 'band', style: 'position:absolute;inset-inline:0;inset-block-end:0;background:var(--gold)' })),
    h('section', { class: 'form' },
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, h('h2', null, L('Welcome', 'أهلًا بك')), toolButtons(showLogin)),
      form,
      h('a', { class: 'btn', href: '#/verify' }, icon('cert'), L('Verify a certificate', 'تحقّق من شهادة أصالة')))));
  idIn.focus();
}

/* ---------- shell ---------- */
let pageEl, sideEl, cleanup;
function showShell() {
  const u = state.user;
  const nav = Object.entries(ROUTES).filter(([, r]) => r.roles.includes(u.role)).map(([k, r]) =>
    h('a', { class: 'nav', href: '#/' + k, 'data-k': k, onclick: () => sideEl.classList.remove('open') }, icon(r.ic), L(r.en, r.ar)));
  pageEl = h('main', { class: 'main', id: 'page', tabindex: -1 });
  sideEl = h('nav', { class: 'side', 'aria-label': L('Main menu', 'القائمة الرئيسية') }, nav);
  mount(root, h('div', { class: 'shell' },
    h('header', { class: 'top' },
      h('button', { class: 'btn icon ghost menu-btn', 'aria-label': L('Menu', 'القائمة'), onclick: () => sideEl.classList.toggle('open') }, icon('menu')),
      h('a', { class: 'brand', href: '#/' + HOME[u.role] }, h('span', { class: 'mark' }, icon('ankh')), h('span', null, L('Semiramis 1', 'سميراميس 1'))),
      h('div', { class: 'grow' }),
      toolButtons(() => { showShell(); route(); }),
      h('div', { class: 'userchip' }, h('b', null, u.name), h('span', null, roleLabel(u.role))),
      h('button', { class: 'btn icon ghost', 'aria-label': L('Sign out', 'تسجيل الخروج'), onclick: async () => { try { await post('/logout'); } catch { /* */ } state.user = null; location.hash = '#/'; showLogin(); } }, icon('logout'))),
    sideEl, pageEl));
}
async function route() {
  document.querySelectorAll('.ov').forEach((o) => o.remove());
  const { name, args } = parse();
  if (name === 'verify') { cleanup?.(); const m = await import('./verify.js'); return m.render(state.user ? pageEl : root, args, !!state.user); }
  if (!state.user) return showLogin();
  if (!pageEl?.isConnected) showShell();
  const key = ROUTES[name] && ROUTES[name].roles.includes(state.user.role) ? name : HOME[state.user.role];
  if (key !== name) { location.hash = '#/' + key; return; }
  sideEl.querySelectorAll('.nav').forEach((a) => (a.dataset.k === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  cleanup?.(); cleanup = null;
  mount(pageEl, h('p', { class: 'mut' }, L('Loading…', 'جارٍ التحميل…')));
  try {
    const mod = await ROUTES[key].load();
    mount(pageEl);
    cleanup = (await mod.render(pageEl, args)) || null;
    document.title = L(ROUTES[key].en, ROUTES[key].ar) + ' · ' + L('Semiramis 1', 'سميراميس 1');
  } catch (e) { mount(pageEl, h('div', { class: 'card' }, h('h2', null, L('Something went wrong', 'حدث خطأ')), h('p', null, e.message))); }
}
window.addEventListener('hashchange', route);
window.addEventListener('sem-auth', () => { state.user = null; showLogin(); toast(L('Please sign in again', 'من فضلك سجّل الدخول من جديد'), 'bad'); });

async function boot() {
  try { state.user = (await get('/me')).user; } catch (e) { state.user = null; if (e.status >= 500 || e.status === 0) toast(e.message, 'bad'); }
  if (state.user) { showShell(); route(); } else if (parse().name === 'verify') route(); else showLogin();
}
boot();
