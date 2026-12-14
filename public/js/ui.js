// Small UI helpers shared by every page.
export const state = {
  user: null,
  lang: localStorage.getItem('sem_lang') || 'ar',
  theme: document.documentElement.dataset.theme || 'light',
};
export const L = (en, ar) => (state.lang === 'ar' ? ar : en);

export function setLang(lang) {
  state.lang = lang; localStorage.setItem('sem_lang', lang);
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
export function setTheme(theme) {
  state.theme = theme; localStorage.setItem('sem_theme', theme);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#15120D' : '#F2EAD3');
}

// h('div', {class:'x', onclick:fn}, child, 'text', [more])
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (typeof v === 'boolean' && (k.startsWith('aria-') || k.startsWith('data-'))) { e.setAttribute(k, String(v)); continue; }
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'value') e.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'readOnly') e[k] = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  const add = (c) => {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else e.append(c.nodeType ? c : document.createTextNode(String(c)));
  };
  kids.forEach(add);
  return e;
}
export function icon(name, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'i ' + cls); s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + name);
  s.append(u); return s;
}
export const mount = (parent, ...kids) => { parent.replaceChildren(...kids.flat().filter(Boolean)); };

export const money = (n) => (n === null || n === undefined || n === '' ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const intf = (n) => (n === null || n === undefined || n === '' ? '' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 3 }));
export const ltr = (text) => h('span', { class: 'num' }, text);
export const fullName = (a, b) => [a, b].filter(Boolean).join(' ');

/* ---------- API ---------- */
export class ApiError extends Error {
  constructor(status, e) { super(e?.[state.lang] || e?.en || 'Error'); this.status = status; this.code = e?.code; this.errors = e?.errors; this.data = e; }
}
export async function api(method, url, body) {
  let r;
  try {
    r = await fetch('/api' + url, { method, headers: body !== undefined || method !== 'GET' ? { 'content-type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  } catch { throw new ApiError(0, { code: 'NETWORK', en: 'No connection to the server', ar: 'لا يوجد اتصال بالخادم' }); }
  let j = null; try { j = await r.json(); } catch { /* empty */ }
  if (!r.ok) {
    if (r.status === 401 && url !== '/login') { state.user = null; window.dispatchEvent(new Event('sem-auth')); }
    throw new ApiError(r.status, j?.error || { code: 'HTTP', en: 'Request failed (' + r.status + ')', ar: 'فشل الطلب (' + r.status + ')' });
  }
  return j;
}
export const get = (u) => api('GET', u);
export const post = (u, b) => api('POST', u, b ?? {});
export const put = (u, b) => api('PUT', u, b ?? {});
export const del = (u, b) => api('DELETE', u, b);

export function toast(msg, kind = '') {
  const t = h('div', { class: 'toast ' + kind, role: kind === 'bad' ? 'alert' : 'status' }, msg);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), kind === 'bad' ? 7000 : 3500);
}
export const fail = (e) => toast(e?.message || String(e), 'bad');
// run an async action and show errors as a toast
export async function guard(fn) { try { return await fn(); } catch (e) { fail(e); return undefined; } }

/* ---------- modal ---------- */
export function modal({ title, body, footer, size = '', printable = false, onClose }) {
  const prev = document.activeElement;
  const ov = h('div', { class: 'ov', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc); onClose?.(); prev?.focus?.(); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const dlg = h('div', { class: `dlg ${size} ${printable ? 'printable' : ''}` },
    h('header', null, h('h2', null, title), h('button', { class: 'btn ghost icon', 'aria-label': L('Close', 'إغلاق'), onclick: close }, icon('x'))),
    h('div', { class: 'bd' }, body),
    footer ? h('footer', null, typeof footer === 'function' ? footer(close) : footer) : null);
  ov.append(dlg);
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', esc);
  document.body.append(ov);
  (dlg.querySelector('input,select,textarea,.btn.primary') || dlg.querySelector('button'))?.focus();
  return { close, el: dlg, ov };
}
export function confirmBox(message, { danger = true, ok } = {}) {
  return new Promise((res) => {
    let done = false;
    const m = modal({
      title: L('Please confirm', 'من فضلك أكّد'), body: h('p', null, message),
      footer: (close) => [
        h('button', { class: 'btn', onclick: () => { done = true; close(); res(false); } }, L('Cancel', 'إلغاء')),
        h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => { done = true; close(); res(true); } }, ok || L('Yes', 'نعم')),
      ],
      onClose: () => { if (!done) res(false); },
    });
  });
}

export function field(label, input, { hint, error, id } = {}) {
  const fid = id || 'f' + Math.random().toString(36).slice(2, 8);
  if (input.setAttribute && !input.id) input.id = fid;
  const w = h('div', { class: 'field' }, h('label', { for: input.id }, label), input, hint ? h('span', { class: 'hint' }, hint) : null);
  if (error) { input.classList?.add('bad'); w.append(h('span', { class: 'err', role: 'alert' }, error)); }
  return w;
}
export const inp = (props = {}) => h('input', { class: 'inp', ...props });
export function select(options, value, props = {}) {
  const s = h('select', { class: 'inp', ...props });
  options.forEach((o) => { const [v, label] = Array.isArray(o) ? o : [o, o]; s.append(h('option', { value: v, selected: String(v) === String(value) }, label)); });
  return s;
}
export function emptyState(msg, ic = 'lotus') { return h('div', { class: 'empty' }, icon(ic), h('p', null, msg)); }

export function download(name, content, type = 'text/csv;charset=utf-8') {
  const a = h('a', { href: URL.createObjectURL(new Blob([content], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}
export function toCsv(headers, rows) {
  const q = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + [headers, ...rows].map((r) => r.map(q).join(',')).join('\r\n');
}
// sortable table helper. cols: [{key|get, label, cls, render}], rows: array of objects
export function dataTable(cols, rows, { onRow, empty, foot } = {}) {
  if (!rows.length) return emptyState(empty || L('Nothing to show', 'لا توجد بيانات'));
  const t = h('table', null,
    h('thead', null, h('tr', null, cols.map((c) => h('th', { class: c.cls || '' }, c.label)))),
    h('tbody', null, rows.map((r, i) => h('tr', { class: onRow ? 'click' : '', tabindex: onRow ? 0 : null, onclick: onRow ? () => onRow(r) : null,
      onkeydown: onRow ? (e) => { if (e.key === 'Enter') onRow(r); } : null },
      cols.map((c) => h('td', { class: c.cls || '' }, c.render ? c.render(r, i) : r[c.key]))))),
    foot ? h('tfoot', null, foot) : null);
  return h('div', { class: 'tw' }, t);
}
export const statusLabel = (s) => ({
  'In Showcase': L('In showcase', 'في الفاترينة'), Sold: L('Sold', 'مباعة'),
  'Ingot Casting': L('Ingot casting', 'سبك السبائك'), Goldsmithing: L('Goldsmithing', 'التصنيع'), Hallmarking: L('Hallmarking', 'الدمغ'), Ready: L('Ready', 'جاهز'), Delivered: L('Delivered', 'تم التسليم'),
}[s] || s);
export const roleLabel = (r) => ({ Manager: L('Manager', 'المدير'), Cashier: L('Cashier', 'كاشير'), 'Sales Consultant': L('Sales consultant', 'مستشار مبيعات'), Goldsmith: L('Goldsmith', 'صائغ') }[r] || r);
export const typeLabel = (r) => ({ 'International Tourist': L('International tourist', 'سائح أجنبي'), Local: L('Local', 'محلي'), VIP: 'VIP' }[r] || r);
export const methodLabel = (r) => ({ Cash: L('Cash', 'نقدًا'), Visa: 'Visa', MasterCard: 'MasterCard' }[r] || r);
