'use strict';
/* Toyxona CRM — интерфейс (чистый JS, без сборки). Тексты — через t() из i18n.js */
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const money = (n) => Math.round(n || 0).toLocaleString('ru-RU') + ' ' + t('сум');
const moneyBig = (n) => `${Math.round(n || 0).toLocaleString('ru-RU')} <small>${t('сум')}</small>`;
const stat = (ic, label, value, sub = '', cls = '') => `<div class="card stat ${cls}"><div class="ic">${icon(ic)}</div><div class="l">${label}</div><div class="v ${cls === 'ok' || cls === 'err' ? cls : ''}">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
// аватар: фото, если есть, иначе инициалы
const avatar = (name, src, cls = 'av') => (src ? `<img class="${cls}" src="${esc(src)}" alt="">` : `<div class="${cls}">${esc(initials(name))}</div>`);
const fmtWhen = (s) => (s ? `${fmtDate(s.slice(0, 10))}${s.length > 10 ? ', ' + s.slice(11, 16) : ''}` : '—');
// уменьшаем фото в браузере до 256×256 (обрезка по центру) — в базу уходит ~20 КБ
function readAvatar(file) {
  return new Promise((res, rej) => {
    if (!file || !/^image\//.test(file.type)) return rej(new Error(t('Выберите изображение')));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const n = 256, c = document.createElement('canvas'), k = Math.min(img.naturalWidth, img.naturalHeight);
      c.width = c.height = n;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
      g.drawImage(img, (img.naturalWidth - k) / 2, (img.naturalHeight - k) / 2, k, k, 0, 0, n, n);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error(t('Не удалось прочитать изображение'))); };
    img.src = url;
  });
}
const longDate = (d = new Date()) => (LANG === 'uz' ? `${d.getDate()}-${UZ_MONTHS[d.getMonth()]}, ${d.getFullYear()}` : d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }));
// Названия месяцев по-узбекски задаём сами: браузеры часто не знают их и пишут «M12»
const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const UZ_MON = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
const monShort = (d) => (LANG === 'uz' ? UZ_MON[d.getMonth()] : d.toLocaleDateString('ru-RU', { month: 'short' }));
const fmtDate = (s) => { const d = parse(s); return LANG === 'uz' ? `${d.getDate()}-${UZ_MON[d.getMonth()]}, ${d.getFullYear()}` : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }); };
const fmtMonth = (m) => { const [y, mo] = m.split('-').map(Number); const s = LANG === 'uz' ? `${UZ_MONTHS[mo - 1]} ${y}` : new Date(y, mo - 1, 1).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };
const addMonth = (m, k) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + k, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };

// Значения хранятся в базе по-русски, на экран выводятся через t()
const SLOTS = { day: 'День', evening: 'Вечер', full: 'Весь день' };
const STATUS = { lead: 'Заявка', confirmed: 'Подтверждено', done: 'Проведено', cancelled: 'Отменено' };
const EVENT_TYPES = ['Свадьба', 'Никох', 'Помолвка (фотиха)', 'Юбилей', 'Корпоратив', 'Другое'];
const METHODS = { cash: 'Наличные', card: 'Карта', transfer: 'Перечисление' };
const EXP_CATS = ['Продукты', 'Зарплата', 'Коммунальные', 'Декор', 'Аренда', 'Ремонт', 'Реклама', 'Другое'];

const ICONS = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14.8c2 .6 3.2 2.3 3.5 5.2"/>',
  money: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
};
Object.assign(ICONS, {
  out: '<path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  wallet: '<path d="M3 7.5A2.5 2.5 0 015.5 5H18a2 2 0 012 2v1"/><rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M16.5 14h.01"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16h.01"/>',
  out2: '<path d="M21 12H9M17 8l4 4-4 4"/><path d="M13 4H6a2 2 0 00-2 2v12a2 2 0 002 2h7"/>',
  ring: '<circle cx="9" cy="14" r="6"/><circle cx="15" cy="14" r="6"/><path d="M10 4l2 3 2-3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13" r="3.5"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/>',
});
const icon = (n) => `<svg viewBox="0 0 24 24">${ICONS[n]}</svg>`;
const NAV = [['dashboard', 'Главная', 'home'], ['calendar', 'Календарь', 'cal'], ['bookings', 'Брони', 'list'], ['clients', 'Клиенты', 'users'], ['finance', 'Финансы', 'money', true], ['settings', 'Настройки', 'cog']];
const ROLES = { admin: 'Администратор', manager: 'Менеджер' };
const isAdmin = () => S.role === 'admin';
const navItems = () => NAV.filter((n) => !n[3] || isAdmin());

/* ---------- state & api ---------- */
const S = { token: localStorage.getItem('token') || '', user: '', role: '', userId: 0, me: {}, halls: [], calMonth: today().slice(0, 7), finMonth: today().slice(0, 7), calHall: '', bookFilter: { q: '', status: '', hall_id: '', period: 'upcoming' } };

async function api(method, url, body, raw) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.token }, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401 && url !== '/api/login') { logoutLocal(); throw new Error(t('Требуется вход')); }
  if (raw && res.ok) return res.blob();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(tErr(data.error) || t('Ошибка'));
  return data;
}
function toast(msg, isErr) {
  const el = $('#toast'); el.textContent = msg; el.className = 'show' + (isErr ? ' err' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.className = ''), 3000);
}
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, true); } };
function logoutLocal() { localStorage.removeItem('token'); S.token = ''; S.role = ''; renderLogin(); }
const doLogout = guard(async () => { await api('POST', '/api/logout').catch(() => {}); logoutLocal(); });

/* ---------- language ---------- */
const langSwitch = () => `<div class="lang" role="group" aria-label="${t('Язык')}">${Object.keys(LANGS).map((l) =>
  `<button type="button" data-lang="${l}" class="${l === LANG ? 'on' : ''}" title="${LANGS[l]}">${l.toUpperCase()}</button>`).join('')}</div>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lang]'); if (!b || b.dataset.lang === LANG) return;
  setLang(b.dataset.lang);
  closeModal();
  if (S.token && $('#view')) { renderShell(); router(); } else renderLogin();
});

/* ---------- modal ---------- */
function openModal(html, { small = false, onMount } = {}) {
  closeModal();
  const root = $('#modal-root');
  root.innerHTML = `<div class="overlay"><div class="modal ${small ? 'sm' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  const ov = $('.overlay', root);
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) closeModal(); });
  document.body.style.overflow = 'hidden';
  const m = $('.modal', root);
  onMount && onMount(m);
  const f = $('input:not([type=hidden]), select', m); f && !matchMedia('(max-width:860px)').matches && f.focus();
  return m;
}
function closeModal() { $('#modal-root').innerHTML = ''; document.body.style.overflow = ''; }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
const confirmBox = (text, okLabel = t('Удалить')) => new Promise((res) => {
  openModal(`<h2>${esc(text)}</h2><div class="actions"><button class="btn line" data-a="no">${t('Отмена')}</button><button class="btn danger" data-a="yes">${esc(okLabel)}</button></div>`, {
    small: true, onMount: (m) => m.addEventListener('click', (e) => { const a = e.target.dataset.a; if (a) { closeModal(); res(a === 'yes'); } }),
  });
});

/* ---------- shell ---------- */
function renderLogin() {
  $('#app').innerHTML = `<div class="login"><form class="card" id="lf">
    <div class="row" style="justify-content:flex-end;margin:-12px -12px 4px 0">${langSwitch()}</div>
    <img src="/icon.svg" alt=""><h1>Toyxona</h1><div class="orn">✦ CRM ✦</div><div class="sub">${t('Войдите, чтобы продолжить')}</div>
    <div class="field"><label>${t('Логин')}</label><input name="username" autocomplete="username" value="admin" required></div>
    <div class="field"><label>${t('Пароль')}</label><input name="password" type="password" autocomplete="current-password" required></div>
    <button class="btn" style="width:100%;justify-content:center">${t('Войти')}</button></form></div>`;
  $('#lf').addEventListener('submit', guard(async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    const r = await api('POST', '/api/login', fd);
    S.token = r.token; S.user = r.username; localStorage.setItem('token', r.token);
    boot();
  }));
}
function renderShell() {
  $('#app').innerHTML = `<div class="shell">
    <aside class="side"><div class="brand"><img src="/icon.svg" alt=""><div><b>Toyxona</b><small>CRM</small></div></div>
      <nav class="nav">${navItems().map(([k, l, i]) => `<a href="#/${k}" data-k="${k}">${icon(i)}${t(l)}</a>`).join('')}</nav>
      <div class="spacer"></div><div class="me"><a class="me-link" href="#/profile" data-k="profile" title="${t('Мой профиль')}">${avatar(S.user, S.me.avatar)}<div class="who"><b>${esc(S.user)}</b><span>${esc(S.me.position || t(ROLES[S.role] || S.role))}</span></div></a><button class="out" id="logout" title="${t('Выйти')}" aria-label="${t('Выйти')}">${icon('out2')}</button></div></aside>
    <main class="main" id="view"></main></div>
    <nav class="mobbar">${navItems().map(([k, l, i]) => `<a href="#/${k}" data-k="${k}">${icon(i)}${t(l)}</a>`).join('')}</nav>`;
  $('#logout').addEventListener('click', (e) => { e.preventDefault(); doLogout(); });
}

const VIEWS = { dashboard: viewDashboard, calendar: viewCalendar, bookings: viewBookings, clients: viewClients, finance: viewFinance, settings: viewSettings, profile: viewProfile };
async function router() {
  if (!S.token) return;
  const key = (location.hash.replace(/^#\//, '') || 'dashboard').split('?')[0];
  const k = VIEWS[key] && (key !== 'finance' || isAdmin()) ? key : 'dashboard';
  document.querySelectorAll('[data-k]').forEach((a) => a.classList.toggle('on', a.dataset.k === k));
  const view = $('#view'); if (!view) return;
  view.innerHTML = `<div class="empty">${t('Загрузка…')}</div>`;
  try { await VIEWS[k](view); } catch (e) { view.innerHTML = `<div class="empty err-t">${esc(e.message)}</div>`; }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', router);
const refresh = () => router();
const head = (title, right = '', { kicker = '', lead = '' } = {}) => `<div class="topbar"><div>${kicker ? `<div class="kicker">${kicker}</div>` : ''}<h1>${title}</h1>${lead ? `<div class="lead">${lead}</div>` : ''}</div><div class="row">${right}${langSwitch()}<a href="#/profile" class="top-av" title="${t('Мой профиль')}">${avatar(S.user, S.me.avatar)}</a></div></div>`;
const badge = (s) => `<span class="badge b-${s}">${t(STATUS[s])}</span>`;

/* ---------- dashboard ---------- */
function bookingItem(b) {
  const d = parse(b.date), left = b.total - b.paid;
  return `<div class="item" data-open="${b.id}">
    <div class="date-chip"><b>${d.getDate()}</b><span>${monShort(d)}</span></div>
    <div><div class="t">${esc(b.client_name)} · ${esc(t(b.event_type))}</div>
      <div class="s"><span class="hall-dot" style="background:${esc(b.hall_color)}"></span>${esc(b.hall_name)} · ${t(SLOTS[b.slot])} · ${t('{0} гостей', b.guests)}</div></div>
    <div class="r">${badge(b.status)}<div class="${left > 0 ? 'err-t' : 'ok-t'}" style="margin-top:4px">${left > 0 ? t('долг {0}', money(left)) : t('оплачено')}</div></div></div>`;
}
function bindOpen(root) { root.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => showBooking(+el.dataset.open))); }

async function viewDashboard(v) {
  const d = await api('GET', '/api/dashboard');
  const m = d.month;
  v.innerHTML = head(t('Добро пожаловать, {0}', esc(S.user)), `<button class="btn" id="nb">${t('+ Новая бронь')}</button>`, { kicker: esc(longDate()) }) + `
  <div class="grid ${m ? 'g4' : 'g2'}">
    ${stat('cal', t('Ближайшие 30 дней'), d.upcoming_count, t('заявок: {0}', d.leads), 'gold')}
    ${m ? stat('wallet', t('Поступления за месяц'), moneyBig(m.income), fmtMonth(m.month), 'ok') + stat('trend', t('Прибыль за месяц'), moneyBig(m.profit), t('расходы {0}', money(m.expenses)), m.profit < 0 ? 'err' : '') : ''}
    ${stat('alert', t('Ждём оплат'), moneyBig(d.debt_total), t('по подтверждённым'), d.debt_total > 0 ? 'err' : 'ok')}
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div>
      ${d.today_events.length ? `<div class="card"><h3>${t('Сегодня')}</h3><div class="list" id="l0">${d.today_events.map(bookingItem).join('')}</div></div>` : ''}
      <div class="card"><h3>${t('Ближайшие мероприятия')}</h3><div class="list" id="l1">${d.upcoming.map(bookingItem).join('') || `<div class="empty">${t('Нет ближайших броней')}</div>`}</div></div>
    </div>
    <div class="card"><h3>${t('Остатки к оплате')}</h3><div class="list" id="l2">${d.debts.map(bookingItem).join('') || `<div class="empty">${t('Долгов нет 🎉')}</div>`}</div></div>
  </div>`;
  $('#nb').addEventListener('click', () => bookingForm());
  bindOpen(v);
}

/* ---------- calendar ---------- */
async function viewCalendar(v) {
  const m = S.calMonth;
  const [list, halls] = await Promise.all([api('GET', '/api/calendar?month=' + m), api('GET', '/api/halls')]);
  S.halls = halls;
  const shown = list.filter((b) => !S.calHall || String(b.hall_id) === S.calHall);
  const [y, mo] = m.split('-').map(Number);
  const first = new Date(y, mo - 1, 1), offset = (first.getDay() + 6) % 7, days = new Date(y, mo, 0).getDate();
  const byDay = {}; shown.forEach((b) => (byDay[b.date] ||= []).push(b));
  let cells = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => `<div class="dow">${t(d)}</div>`).join('');
  for (let i = 0; i < offset; i++) cells += '<div></div>';
  for (let d = 1; d <= days; d++) {
    const ds = `${m}-${pad(d)}`, items = byDay[ds] || [], dow = (offset + d - 1) % 7;
    cells += `<div class="day ${ds === today() ? 'today' : ''} ${dow >= 5 ? 'we' : ''} ${items.length ? 'busy' : ''}" data-d="${ds}"><div class="n"><span>${d}</span></div>${items.map((b) =>
      `<span class="chip ${b.status}" data-open="${b.id}" style="--c:${esc(b.hall_color)}" title="${esc(b.client_name)} · ${esc(b.hall_name)} · ${t(SLOTS[b.slot])}">${b.slot === 'day' ? '☀' : b.slot === 'evening' ? '☾' : '●'} <span class="cn">${esc(b.client_name)}</span></span>`).join('')}</div>`;
  }
  v.innerHTML = head(t('Календарь'), `<button class="btn" id="nb">${t('+ Новая бронь')}</button>`) + `<div class="card">
    <div class="cal-head"><div class="row"><button class="btn line sm" id="pm" aria-label="‹">‹</button><h3>${fmtMonth(m)}</h3><button class="btn line sm" id="nm" aria-label="›">›</button><button class="btn ghost sm" id="tm">${t('Сегодня')}</button></div>
    <select id="hf" style="width:auto"><option value="">${t('Все залы')}</option>${halls.map((h) => `<option value="${h.id}" ${S.calHall == h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}</select></div>
    <div class="cal">${cells}</div>
    <div class="legend">${halls.map((h) => `<span><span class="hall-dot" style="background:${esc(h.color)}"></span>${esc(h.name)}</span>`).join('')}<span>${t('☀ день')}</span><span>${t('☾ вечер')}</span><span>${t('● весь день')}</span><span>${t('пунктир — заявка')}</span></div></div>`;
  $('#pm').onclick = () => { S.calMonth = addMonth(m, -1); refresh(); };
  $('#nm').onclick = () => { S.calMonth = addMonth(m, 1); refresh(); };
  $('#tm').onclick = () => { S.calMonth = today().slice(0, 7); refresh(); };
  $('#hf').onchange = (e) => { S.calHall = e.target.value; refresh(); };
  $('#nb').onclick = () => bookingForm();
  v.querySelectorAll('.day').forEach((el) => el.addEventListener('click', (e) => { if (!e.target.closest('[data-open]')) bookingForm({ date: el.dataset.d, hall_id: S.calHall }); }));
  v.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => showBooking(+el.dataset.open)));
}

/* ---------- bookings list ---------- */
async function viewBookings(v) {
  const f = S.bookFilter;
  const halls = (S.halls = await api('GET', '/api/halls'));
  v.innerHTML = head(t('Брони'), `${isAdmin() ? `<a class="btn ghost" id="csv" href="#">${t('Экспорт CSV')}</a>` : ''}<button class="btn" id="nb">${t('+ Новая бронь')}</button>`) + `
  <div class="filters">
    <input class="grow" id="fq" placeholder="${t('Поиск: имя или телефон')}" value="${esc(f.q)}">
    <select id="fs"><option value="">${t('Все статусы')}</option>${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select>
    <select id="fh"><option value="">${t('Все залы')}</option>${halls.map((h) => `<option value="${h.id}" ${f.hall_id == h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}</select>
    <select id="fp">${[['upcoming', 'Предстоящие'], ['past', 'Прошедшие'], ['all', 'Все']].map(([k, l]) => `<option value="${k}" ${f.period === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select>
  </div><div class="card" id="bl"></div>`;
  const load = guard(async () => {
    const p = new URLSearchParams();
    if (f.q) p.set('q', f.q); if (f.status) p.set('status', f.status); if (f.hall_id) p.set('hall_id', f.hall_id);
    if (f.period === 'upcoming') p.set('from', today()); if (f.period === 'past') { p.set('to', ymd(new Date(Date.now() - 864e5))); p.set('order', 'desc'); }
    const rows = await api('GET', '/api/bookings?' + p);
    $('#bl').innerHTML = rows.length ? `<div class="list">${rows.map(bookingItem).join('')}</div>` : `<div class="empty">${t('Ничего не найдено')}</div>`;
    bindOpen($('#bl'));
  });
  let tm; $('#fq').oninput = (e) => { f.q = e.target.value; clearTimeout(tm); tm = setTimeout(load, 250); };
  $('#fs').onchange = (e) => { f.status = e.target.value; load(); };
  $('#fh').onchange = (e) => { f.hall_id = e.target.value; load(); };
  $('#fp').onchange = (e) => { f.period = e.target.value; load(); };
  $('#nb').onclick = () => bookingForm();
  if ($('#csv')) $('#csv').onclick = guard(async (e) => { e.preventDefault(); download(await api('GET', '/api/export/bookings.csv?lang=' + LANG, null, true), 'bookings.csv'); });
  load();
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

/* ---------- booking detail ---------- */
const showBooking = guard(async (id) => {
  const b = await api('GET', '/api/bookings/' + id);
  const left = b.total - b.paid, pct = b.total ? Math.min(100, Math.round((b.paid / b.total) * 100)) : 0;
  openModal(`
    <div class="row between"><h2 style="margin:0">${esc(b.client_name)}</h2>${badge(b.status)}</div>
    <div class="sub" style="margin:2px 0 14px">${esc(t(b.event_type))} · ${fmtDate(b.date)}</div>
    <dl class="kv">
      <dt>${t('Зал')}</dt><dd><span class="hall-dot" style="background:${esc(b.hall_color)}"></span>${esc(b.hall_name)}</dd>
      <dt>${t('Время')}</dt><dd>${t(SLOTS[b.slot])}</dd>
      <dt>${t('Телефон')}</dt><dd>${b.client_phone ? `<a href="tel:${esc(b.client_phone)}">${esc(b.client_phone)}</a>` : '—'}</dd>
      <dt>${t('Гостей')}</dt><dd>${b.guests} × ${money(b.price_per_guest)}</dd>
      ${b.extra ? `<dt>${t('Доп. услуги')}</dt><dd>${money(b.extra)}</dd>` : ''}${b.discount ? `<dt>${t('Скидка')}</dt><dd>−${money(b.discount)}</dd>` : ''}
      <dt>${t('Итого')}</dt><dd><b>${money(b.total)}</b></dd>
      ${b.note ? `<dt>${t('Заметка')}</dt><dd>${esc(b.note)}</dd>` : ''}
      ${b.created_by_name ? `<dt>${t('Создал(а)')}</dt><dd>${esc(b.created_by_name)}</dd>` : ''}
    </dl>
    <div class="pay-box">
      <div class="row between"><b>${t('Оплачено {0}', money(b.paid))}</b><b class="${left > 0 ? 'err-t' : 'ok-t'}">${left > 0 ? t('Остаток {0}', money(left)) : left < 0 ? t('Переплата {0}', money(-left)) : t('Оплачено полностью')}</b></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div style="margin-top:10px">${b.payments.map((p) => `<div class="row between" style="padding:5px 0;border-bottom:1px solid var(--line)"><span>${fmtDate(p.date)} · ${t(METHODS[p.method])}${p.note ? ' · ' + esc(t(p.note)) : ''}${p.created_by_name ? ' · ' + esc(p.created_by_name) : ''}</span><span><b>${money(p.amount)}</b>${isAdmin() ? ` <button class="btn danger sm" data-delpay="${p.id}" title="${t('Удалить платёж')}">✕</button>` : ''}</span></div>`).join('') || `<div class="sub">${t('Платежей пока нет')}</div>`}</div>
      <form id="pf" class="row" style="margin-top:12px;flex-wrap:nowrap"><input name="amount" type="number" min="1" placeholder="${t('Сумма')}" required style="flex:1.2">
        <select name="method" style="flex:1">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${t(l)}</option>`).join('')}</select><button class="btn sm">${t('+ Платёж')}</button></form>
    </div>
    <div class="actions" style="justify-content:space-between">
      <div class="row">${isAdmin() ? `<button class="btn danger sm" data-a="del">${t('Удалить')}</button>` : ''}<button class="btn line sm" data-a="print">${t('Печать')}</button></div>
      <div class="row">${b.status === 'lead' ? `<button class="btn ghost sm" data-s="confirmed">${t('Подтвердить')}</button>` : ''}${b.status === 'confirmed' ? `<button class="btn ghost sm" data-s="done">${t('Проведено')}</button>` : ''}${b.status !== 'cancelled' && b.status !== 'done' ? `<button class="btn line sm" data-s="cancelled">${t('Отменить бронь')}</button>` : ''}${b.status === 'cancelled' ? `<button class="btn ghost sm" data-s="lead">${t('Вернуть')}</button>` : ''}<button class="btn sm" data-a="edit">${t('Изменить')}</button><button class="btn line sm" data-a="close">${t('Закрыть')}</button></div>
    </div>`, {
    onMount: (m) => {
      m.addEventListener('click', guard(async (e) => {
        const el = e.target.closest('button'); if (!el) return;
        if (el.dataset.delpay) { if (await confirmBox(t('Удалить платёж?'))) { await api('DELETE', '/api/payments/' + el.dataset.delpay); toast(t('Платёж удалён')); showBooking(id); refreshIfBg(); } else showBooking(id); }
        else if (el.dataset.s) { await api('PUT', `/api/bookings/${id}/status`, { status: el.dataset.s }); toast(t('Статус обновлён')); showBooking(id); refreshIfBg(); }
        else if (el.dataset.a === 'edit') bookingForm(b);
        else if (el.dataset.a === 'close') closeModal();
        else if (el.dataset.a === 'print') printBooking(b);
        else if (el.dataset.a === 'del') { if (await confirmBox(t('Удалить бронь и все её платежи?'))) { await api('DELETE', '/api/bookings/' + id); closeModal(); toast(t('Бронь удалена')); refresh(); } else showBooking(id); }
      }));
      $('#pf', m).addEventListener('submit', guard(async (e) => {
        e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target));
        await api('POST', `/api/bookings/${id}/payments`, { ...fd, date: today() });
        toast(t('Платёж добавлен')); showBooking(id); refreshIfBg();
      }));
    },
  });
});
const refreshIfBg = () => router();

function printBooking(b) {
  const el = document.createElement('div'); el.id = 'print-area';
  el.innerHTML = `<h1>${t('Бронь №{0}', b.id)}</h1><p>${esc(t(b.event_type))} — ${fmtDate(b.date)}, ${t(SLOTS[b.slot])}</p>
    <table class="table"><tr><th>${t('Клиент')}</th><td>${esc(b.client_name)} ${esc(b.client_phone)}</td></tr><tr><th>${t('Зал')}</th><td>${esc(b.hall_name)}</td></tr>
    <tr><th>${t('Гостей')}</th><td>${b.guests} × ${money(b.price_per_guest)}</td></tr><tr><th>${t('Доп. услуги')}</th><td>${money(b.extra)}</td></tr><tr><th>${t('Скидка')}</th><td>${money(b.discount)}</td></tr>
    <tr><th>${t('Итого')}</th><td><b>${money(b.total)}</b></td></tr><tr><th>${t('Оплачено')}</th><td>${money(b.paid)}</td></tr><tr><th>${t('Остаток')}</th><td><b>${money(b.total - b.paid)}</b></td></tr></table>
    <h3 style="margin-top:20px">${t('Платежи')}</h3>${b.payments.map((p) => `<div>${fmtDate(p.date)} — ${money(p.amount)} (${t(METHODS[p.method])})</div>`).join('') || '—'}
    ${b.note ? `<p>${t('Заметка')}: ${esc(b.note)}</p>` : ''}<p style="margin-top:50px">${t('Подпись клиента')}: ____________ &nbsp;&nbsp; ${t('Администратор')}: ____________</p>`;
  document.body.appendChild(el); window.print(); setTimeout(() => el.remove(), 500);
}

/* ---------- booking form ---------- */
async function bookingForm(b = {}) {
  const [halls, clients] = await Promise.all([api('GET', '/api/halls'), api('GET', '/api/clients')]).catch((e) => { toast(e.message, true); return []; });
  if (!halls) return;
  const edit = !!b.id;
  const hall0 = halls.find((h) => h.id == b.hall_id) || halls[0];
  if (!hall0) return toast(t('Сначала добавьте зал в «Настройках»'), true);
  const evTypes = EVENT_TYPES.includes(b.event_type || 'Свадьба') ? EVENT_TYPES : [b.event_type, ...EVENT_TYPES];
  openModal(`<h2>${edit ? t('Изменить бронь') : t('Новая бронь')}</h2><form id="bf">
    <div class="field"><label>${t('Клиент')}</label><select name="client_id" id="cs">${edit ? '' : `<option value="">${t('+ Новый клиент')}</option>`}${clients.map((c) => `<option value="${c.id}" ${c.id == b.client_id ? 'selected' : ''}>${esc(c.name)} ${esc(c.phone)}</option>`).join('')}</select></div>
    <div class="f2" id="nc"><div class="field"><label>${t('Имя клиента')}</label><input name="cname"></div><div class="field"><label>${t('Телефон')}</label><input name="cphone" type="tel" placeholder="+998 90 000 00 00"></div></div>
    <div class="f3">
      <div class="field"><label>${t('Зал')}</label><select name="hall_id" id="hs">${halls.map((h) => `<option value="${h.id}" ${h.id == hall0.id ? 'selected' : ''}>${esc(h.name)} (${t('до {0}', h.capacity)})</option>`).join('')}</select></div>
      <div class="field"><label>${t('Дата')}</label><input name="date" type="date" required value="${esc(b.date || '')}"></div>
      <div class="field"><label>${t('Время')}</label><select name="slot">${Object.entries(SLOTS).map(([k, l]) => `<option value="${k}" ${(b.slot || 'evening') === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div></div>
    <div class="f3">
      <div class="field"><label>${t('Тип события')}</label><select name="event_type">${evTypes.map((v) => `<option value="${esc(v)}" ${(b.event_type || 'Свадьба') === v ? 'selected' : ''}>${esc(t(v))}</option>`).join('')}</select></div>
      <div class="field"><label>${t('Статус')}</label><select name="status">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${(b.status || 'lead') === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div>
      <div class="field"><label>${t('Гостей')}</label><input name="guests" type="number" min="0" id="g" value="${b.guests ?? ''}" required></div></div>
    <div class="f3">
      <div class="field"><label>${t('Цена за гостя')}</label><input name="price_per_guest" type="number" min="0" id="pg" value="${b.price_per_guest ?? hall0.price_per_guest}"></div>
      <div class="field"><label>${t('Доп. услуги (сум)')}</label><input name="extra" type="number" min="0" id="ex" value="${b.extra || 0}"></div>
      <div class="field"><label>${t('Скидка (сум)')}</label><input name="discount" type="number" min="0" id="di" value="${b.discount || 0}"></div></div>
    <div class="total-box"><span>${t('Итого')}</span><span id="tot">${money(0)}</span></div>
    ${edit ? '' : `<div class="field"><label>${t('Предоплата (сум)')}</label><input name="deposit" type="number" min="0" value="0"></div>`}
    <div class="field"><label>${t('Заметка')}</label><textarea name="note" rows="2">${esc(b.note || '')}</textarea></div>
    <div class="actions"><button type="button" class="btn line" data-a="x">${t('Отмена')}</button><button class="btn">${edit ? t('Сохранить') : t('Создать бронь')}</button></div></form>`, {
    onMount: (m) => {
      const calc = () => { const s = Math.max(0, (+$('#g', m).value || 0) * (+$('#pg', m).value || 0) + (+$('#ex', m).value || 0) - (+$('#di', m).value || 0)); $('#tot', m).textContent = money(s); };
      m.addEventListener('input', calc); calc();
      const syncClient = () => ($('#nc', m).style.display = $('#cs', m).value ? 'none' : '');
      $('#cs', m).onchange = syncClient; syncClient();
      $('#hs', m).onchange = (e) => { const h = halls.find((x) => x.id == e.target.value); if (h) { $('#pg', m).value = h.price_per_guest; calc(); } };
      $('[data-a=x]', m).onclick = () => (edit ? showBooking(b.id) : closeModal());
      $('#bf', m).addEventListener('submit', guard(async (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const payload = { ...fd, client_id: fd.client_id || undefined, client: { name: fd.cname, phone: fd.cphone } };
        const hall = halls.find((h) => h.id == fd.hall_id);
        if (hall && hall.capacity && +fd.guests > hall.capacity && !(await confirmBox(t('Гостей ({0}) больше вместимости зала ({1}). Продолжить?', fd.guests, hall.capacity), t('Продолжить')))) return bookingForm({ ...b, ...fd });
        const saved = edit ? await api('PUT', '/api/bookings/' + b.id, payload) : await api('POST', '/api/bookings', payload);
        toast(edit ? t('Бронь сохранена') : t('Бронь создана')); closeModal(); refresh(); showBooking(saved.id);
      }));
    },
  });
}

/* ---------- clients ---------- */
async function viewClients(v) {
  v.innerHTML = head(t('Клиенты'), `<button class="btn" id="nc">${t('+ Новый клиент')}</button>`) + `<div class="filters"><input class="grow" id="q" placeholder="${t('Поиск: имя или телефон')}"></div><div class="card" id="cl"></div>`;
  const load = guard(async () => {
    const rows = await api('GET', '/api/clients?q=' + encodeURIComponent($('#q').value));
    $('#cl').innerHTML = rows.length ? `<table class="table"><thead><tr><th>${t('Имя')}</th><th>${t('Телефон')}</th><th class="num">${t('Брони')}</th><th class="num hide-m">${t('Сумма')}</th></tr></thead><tbody>${rows.map((c) =>
      `<tr class="click" data-c="${c.id}"><td><b>${esc(c.name)}</b></td><td>${esc(c.phone)}</td><td class="num">${c.bookings_count}</td><td class="num hide-m">${money(c.total_sum)}</td></tr>`).join('')}</tbody></table>` : `<div class="empty">${t('Клиентов нет')}</div>`;
    $('#cl').querySelectorAll('[data-c]').forEach((r) => r.addEventListener('click', () => showClient(+r.dataset.c)));
  });
  let tm; $('#q').oninput = () => { clearTimeout(tm); tm = setTimeout(load, 250); };
  $('#nc').onclick = () => clientForm();
  load();
}
const showClient = guard(async (id) => {
  const c = await api('GET', '/api/clients/' + id);
  openModal(`<div class="row between"><h2 style="margin:0">${esc(c.name)}</h2><button class="btn line sm" data-a="close">✕</button></div>
    <dl class="kv" style="margin-top:12px"><dt>${t('Телефон')}</dt><dd>${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : '—'}</dd><dt>${t('Доп. телефон')}</dt><dd>${esc(c.phone2) || '—'}</dd><dt>${t('Заметка')}</dt><dd>${esc(c.note) || '—'}</dd></dl>
    <h3 style="margin-bottom:6px">${t('История броней')}</h3><div class="list">${c.bookings.map(bookingItem).join('') || `<div class="empty">${t('Броней нет')}</div>`}</div>
    <div class="actions">${isAdmin() ? `<button class="btn danger" data-a="del">${t('Удалить')}</button>` : ''}<button class="btn ghost" data-a="book">${t('+ Бронь')}</button><button class="btn" data-a="edit">${t('Изменить')}</button></div>`, {
    onMount: (m) => {
      bindOpen(m);
      m.addEventListener('click', guard(async (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'close') closeModal();
        if (a === 'edit') clientForm(c);
        if (a === 'book') bookingForm({ client_id: c.id });
        if (a === 'del') { if (await confirmBox(t('Удалить клиента?'))) { await api('DELETE', '/api/clients/' + id); closeModal(); toast(t('Клиент удалён')); refresh(); } else showClient(id); }
      }));
    },
  });
});
function clientForm(c = {}) {
  openModal(`<h2>${c.id ? t('Изменить клиента') : t('Новый клиент')}</h2><form id="cf">
    <div class="field"><label>${t('Имя')}</label><input name="name" required value="${esc(c.name || '')}"></div>
    <div class="f2"><div class="field"><label>${t('Телефон')}</label><input name="phone" type="tel" value="${esc(c.phone || '')}"></div><div class="field"><label>${t('Доп. телефон')}</label><input name="phone2" type="tel" value="${esc(c.phone2 || '')}"></div></div>
    <div class="field"><label>${t('Заметка')}</label><textarea name="note" rows="3">${esc(c.note || '')}</textarea></div>
    <div class="actions"><button type="button" class="btn line" data-a="x">${t('Отмена')}</button><button class="btn">${t('Сохранить')}</button></div></form>`, {
    small: true, onMount: (m) => {
      $('[data-a=x]', m).onclick = closeModal;
      $('#cf', m).addEventListener('submit', guard(async (e) => {
        e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target));
        if (c.id) await api('PUT', '/api/clients/' + c.id, fd); else await api('POST', '/api/clients', fd);
        closeModal(); toast(t('Сохранено')); refresh();
      }));
    },
  });
}

/* ---------- finance ---------- */
async function viewFinance(v) {
  const m = S.finMonth;
  const [f, exp] = await Promise.all([api('GET', '/api/finance?month=' + m), api('GET', '/api/expenses?month=' + m)]);
  v.innerHTML = head(t('Финансы'), `<button class="btn" id="ne">${t('+ Расход')}</button>`) + `
  <div class="cal-head" style="justify-content:flex-start"><div class="row"><button class="btn line sm" id="pm" aria-label="‹">‹</button><h3>${fmtMonth(m)}</h3><button class="btn line sm" id="nm" aria-label="›">›</button></div></div>
  <div class="grid g4">
    ${stat('wallet', t('Поступления'), moneyBig(f.income), '', 'ok')}
    ${stat('money', t('Расходы'), moneyBig(f.expenses))}
    ${stat('trend', t('Прибыль'), moneyBig(f.profit), '', f.profit < 0 ? 'err' : 'ok')}
    ${stat('ring', t('Мероприятий'), f.events, t('на {0}', money(f.events_sum)), 'gold')}
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>${t('Платежи')}</h3>${f.payments.length ? `<table class="table"><tbody>${f.payments.map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${esc(p.client_name)}<div class="sub">${t(METHODS[p.method])}${p.note ? ' · ' + esc(t(p.note)) : ''}</div></td><td class="num ok-t"><b>+${money(p.amount)}</b></td></tr>`).join('')}</tbody></table>` : `<div class="empty">${t('Платежей нет')}</div>`}</div>
    <div class="card"><h3>${t('Расходы')}</h3>${exp.length ? `<table class="table"><tbody>${exp.map((e) => `<tr><td>${fmtDate(e.date)}</td><td>${esc(t(e.category))}<div class="sub">${esc(e.note)}</div></td><td class="num">−${money(e.amount)}</td><td><button class="btn danger sm" data-de="${e.id}">✕</button></td></tr>`).join('')}</tbody></table>` : `<div class="empty">${t('Расходов нет')}</div>`}</div>
  </div>`;
  $('#pm').onclick = () => { S.finMonth = addMonth(m, -1); refresh(); };
  $('#nm').onclick = () => { S.finMonth = addMonth(m, 1); refresh(); };
  v.querySelectorAll('[data-de]').forEach((b) => (b.onclick = guard(async () => { if (await confirmBox(t('Удалить расход?'))) { await api('DELETE', '/api/expenses/' + b.dataset.de); closeModal(); refresh(); } })));
  $('#ne').onclick = () => openModal(`<h2>${t('Новый расход')}</h2><form id="ef">
    <div class="f2"><div class="field"><label>${t('Дата')}</label><input name="date" type="date" required value="${today()}"></div><div class="field"><label>${t('Категория')}</label><select name="category">${EXP_CATS.map((c) => `<option value="${c}">${t(c)}</option>`).join('')}</select></div></div>
    <div class="field"><label>${t('Сумма (сум)')}</label><input name="amount" type="number" min="1" required></div><div class="field"><label>${t('Комментарий')}</label><input name="note"></div>
    <div class="actions"><button type="button" class="btn line" data-a="x">${t('Отмена')}</button><button class="btn">${t('Добавить')}</button></div></form>`, {
    small: true, onMount: (mm) => {
      $('[data-a=x]', mm).onclick = closeModal;
      $('#ef', mm).addEventListener('submit', guard(async (e) => { e.preventDefault(); await api('POST', '/api/expenses', Object.fromEntries(new FormData(e.target))); closeModal(); toast(t('Расход добавлен')); refresh(); }));
    },
  });
}

/* ---------- settings ---------- */
async function viewSettings(v) {
  const meCard = `<a class="card me-card" href="#/profile">${avatar(S.user, S.me.avatar, 'uav lg')}<div style="flex:1;min-width:0"><b>${esc(S.user)}</b><div class="sub">${esc(S.me.position || t(ROLES[S.role] || S.role))} · @${esc(S.me.username || '')}</div></div><span class="btn line sm">${t('Мой профиль')} →</span></a>`;
  if (!isAdmin()) { v.innerHTML = head(t('Настройки')) + meCard; return; }
  const [halls, users] = await Promise.all([api('GET', '/api/halls'), api('GET', '/api/users')]);
  S.halls = halls;
  v.innerHTML = head(t('Настройки')) + meCard + `
  <div class="card" style="margin-top:16px"><h3>${t('Залы')} <button class="btn sm" id="nh">${t('+ Зал')}</button></h3>
    <table class="table"><thead><tr><th>${t('Название')}</th><th class="num">${t('Вместимость')}</th><th class="num">${t('Цена за гостя')}</th><th></th></tr></thead><tbody>${halls.map((h) =>
      `<tr><td><span class="hall-dot" style="background:${esc(h.color)}"></span><b>${esc(h.name)}</b></td><td class="num">${h.capacity}</td><td class="num">${money(h.price_per_guest)}</td><td class="num"><button class="btn ghost sm" data-eh="${h.id}">${t('Изменить')}</button></td></tr>`).join('')}</tbody></table></div>
  <div class="card" style="margin-top:16px"><h3>${t('Сотрудники')} <button class="btn sm" id="nu">${t('+ Сотрудник')}</button></h3>
    <p class="sub" style="margin-top:0">${t('Менеджер видит календарь, брони и клиентов, принимает оплаты. Не видит финансы и настройки, не может ничего удалять.')}</p>
    <table class="table"><thead><tr><th>${t('Имя')}</th><th>${t('Логин')}</th><th>${t('Роль')}</th><th>${t('Последний вход')}</th><th></th></tr></thead><tbody>${users.map((u) =>
      `<tr style="${u.active ? '' : 'opacity:.5'}"><td><div class="row" style="gap:10px;flex-wrap:nowrap">${avatar(u.name || u.username, u.avatar, 'uav')}<div><b>${esc(u.name || u.username)}</b>${u.active ? '' : ` <span class="sub">(${t('отключён')})</span>`}<div class="sub">${esc([u.position, u.phone].filter(Boolean).join(' · '))}</div></div></div></td><td>${esc(u.username)}</td><td>${t(ROLES[u.role] || u.role)}</td><td class="sub">${fmtWhen(u.last_login)}</td><td class="num"><button class="btn ghost sm" data-eu="${u.id}">${t('Изменить')}</button></td></tr>`).join('')}</tbody></table></div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>${t('Данные')}</h3><p class="sub" style="margin-top:0">${t('Резервная копия — файл базы данных. Делайте её регулярно и храните отдельно от компьютера.')}</p>
      <button class="btn ghost" id="bk">${t('Скачать резервную копию')}</button></div></div>`;
  $('#nu').onclick = () => userForm();
  v.querySelectorAll('[data-eu]').forEach((b) => (b.onclick = () => userForm(users.find((u) => u.id == b.dataset.eu))));
  $('#nh').onclick = () => hallForm();
  v.querySelectorAll('[data-eh]').forEach((b) => (b.onclick = () => hallForm(halls.find((h) => h.id == b.dataset.eh))));
  $('#bk').onclick = guard(async () => download(await api('GET', '/api/backup', null, true), `toyxona-backup-${today()}.db`));
}
function hallForm(h = {}) {
  openModal(`<h2>${h.id ? t('Изменить зал') : t('Новый зал')}</h2><form id="hf">
    <div class="field"><label>${t('Название')}</label><input name="name" required value="${esc(h.name || '')}"></div>
    <div class="f3"><div class="field"><label>${t('Вместимость')}</label><input name="capacity" type="number" min="0" value="${h.capacity ?? 300}"></div>
      <div class="field"><label>${t('Цена за гостя')}</label><input name="price_per_guest" type="number" min="0" value="${h.price_per_guest ?? 150000}"></div>
      <div class="field"><label>${t('Цвет')}</label><input name="color" type="color" value="${esc(h.color || '#6d5dfc')}" style="padding:3px;height:40px"></div></div>
    <div class="actions">${h.id ? `<button type="button" class="btn danger" data-a="del" style="margin-right:auto">${t('Удалить')}</button>` : ''}<button type="button" class="btn line" data-a="x">${t('Отмена')}</button><button class="btn">${t('Сохранить')}</button></div></form>`, {
    small: true, onMount: (m) => {
      $('[data-a=x]', m).onclick = closeModal;
      const del = $('[data-a=del]', m);
      if (del) del.onclick = guard(async () => { if (await confirmBox(t('Удалить зал?'))) { await api('DELETE', '/api/halls/' + h.id); closeModal(); refresh(); } else hallForm(h); });
      $('#hf', m).addEventListener('submit', guard(async (e) => {
        e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target));
        if (h.id) await api('PUT', '/api/halls/' + h.id, fd); else await api('POST', '/api/halls', fd);
        closeModal(); toast(t('Зал сохранён')); refresh();
      }));
    },
  });
}

function userForm(u = {}) {
  const self = u.id === S.userId;
  let av = u.avatar || '';
  openModal(`<h2>${u.id ? t('Изменить сотрудника') : t('Новый сотрудник')}</h2><form id="uf">
    <div class="av-row"><span id="avp">${avatar(u.name || u.username || '?', av, 'uav lg')}</span>
      <label class="btn line sm" style="margin:0">${icon('camera')}${t('Загрузить фото')}<input type="file" accept="image/*" id="avf" hidden></label>
      <button type="button" class="btn ghost sm" id="avx" ${av ? '' : 'hidden'}>${t('Убрать')}</button></div>
    <div class="field"><label>${t('Имя')}</label><input name="name" value="${esc(u.name || '')}" placeholder="${t('Например: Dilnoza')}"></div>
    <div class="f2"><div class="field"><label>${t('Должность')}</label><input name="position" value="${esc(u.position || '')}" placeholder="${t('Например: менеджер по продажам')}"></div>
      <div class="field"><label>${t('Телефон')}</label><input name="phone" type="tel" value="${esc(u.phone || '')}" placeholder="+998"></div></div>
    <div class="f2"><div class="field"><label>${t('Логин')}</label><input name="username" value="${esc(u.username || '')}" ${u.id ? 'disabled' : 'required pattern="[a-zA-Z0-9._]{3,30}"'} autocomplete="off"></div>
      <div class="field"><label>${t('Роль')}</label><select name="role" ${self ? 'disabled' : ''}>${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${(u.role || 'manager') === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div></div>
    <div class="field"><label>${u.id ? t('Новый пароль (если нужно сменить)') : t('Пароль (от 6 символов)')}</label><input name="password" type="password" minlength="6" autocomplete="new-password" ${u.id ? '' : 'required'}></div>
    ${u.id && !self ? `<label class="row" style="gap:8px;margin:4px 0 8px"><input type="checkbox" name="active" style="width:auto" ${u.active ? 'checked' : ''}>${t('Доступ разрешён')}</label>` : ''}
    <div class="actions"><button type="button" class="btn line" data-a="x">${t('Отмена')}</button><button class="btn">${t('Сохранить')}</button></div></form>`, {
    small: true, onMount: (m) => {
      $('[data-a=x]', m).onclick = closeModal;
      const showAv = () => { $('#avp', m).innerHTML = avatar($('[name=name]', m).value || u.username || '?', av, 'uav lg'); $('#avx', m).hidden = !av; };
      $('#avf', m).onchange = guard(async (e) => { av = await readAvatar(e.target.files[0]); e.target.value = ''; showAv(); });
      $('#avx', m).onclick = () => { av = ''; showAv(); };
      $('#uf', m).addEventListener('submit', guard(async (e) => {
        e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target)); fd.avatar = av;
        if (u.id) {
          const body = { name: fd.name, phone: fd.phone, position: fd.position, avatar: av };
          if (!self) { body.role = fd.role; body.active = !!fd.active; }
          if (fd.password) body.password = fd.password;
          await api('PUT', '/api/users/' + u.id, body);
        } else await api('POST', '/api/users', fd);
        closeModal(); toast(t('Сохранено'));
        if (self) await loadMe(); else refresh();
      }));
    },
  });
}

/* ---------- profile ---------- */
async function loadMe() {
  const me = await api('GET', '/api/me');
  S.me = me; S.user = me.name || me.username; S.role = me.role; S.userId = me.id;
  renderShell(); router();
}
async function viewProfile(v) {
  const [me, st] = await Promise.all([api('GET', '/api/me'), api('GET', '/api/me/stats')]);
  S.me = me;
  const name = me.name || me.username;
  v.innerHTML = head(t('Мой профиль'), '', { kicker: esc(t(ROLES[me.role] || me.role)) }) + `
  <div class="card prof-hero">
    <div class="prof-av">${avatar(name, me.avatar, 'pav')}
      <label class="pav-btn" title="${t('Сменить фото')}" aria-label="${t('Сменить фото')}">${icon('camera')}<input type="file" accept="image/*" id="avf" hidden></label></div>
    <div class="prof-info">
      <h2>${esc(name)}</h2>
      <div class="sub">@${esc(me.username)}${me.position ? ' · ' + esc(me.position) : ''}</div>
      <div class="prof-tags"><span class="tag gold">${icon('user')}${t(ROLES[me.role] || me.role)}</span>${me.phone ? `<a class="tag" href="tel:${esc(me.phone.replace(/[^+\d]/g, ''))}">${icon('phone')}${esc(me.phone)}</a>` : ''}${me.created_at ? `<span class="tag">${icon('cal')}${t('В системе с {0}', fmtDate(me.created_at.slice(0, 10)))}</span>` : ''}</div>
      <div class="row" style="gap:8px;margin-top:14px">
        <label class="btn sm" style="margin:0">${icon('camera')}${me.avatar ? t('Сменить фото') : t('Загрузить фото')}<input type="file" accept="image/*" id="avf2" hidden></label>
        ${me.avatar ? `<button class="btn ghost sm" id="avdel">${t('Удалить фото')}</button>` : ''}</div>
    </div>
  </div>
  <div class="grid g3" style="margin-top:16px">
    ${stat('list', t('Мои брони за месяц'), st.bookings_month, t('всего: {0}', st.bookings_all), 'gold')}
    ${stat('wallet', t('Принято оплат за месяц'), moneyBig(st.paid_month), t('платежей: {0}', st.payments_month), 'ok')}
    ${stat('clock', t('Последний вход'), `<span style="font-size:20px">${fmtWhen(me.last_login)}</span>`, fmtMonth(st.month))}
  </div>
  <div class="grid g2 eq" style="margin-top:16px">
    <div class="card"><h3>${t('Личные данные')}</h3><form id="pf">
      <div class="field"><label>${t('Имя')}</label><input name="name" value="${esc(me.name || '')}" placeholder="${esc(me.username)}"></div>
      <div class="f2"><div class="field"><label>${t('Телефон')}</label><input name="phone" type="tel" value="${esc(me.phone || '')}" placeholder="+998"></div>
        <div class="field"><label>${t('Должность')}</label><input name="position" value="${esc(me.position || '')}" placeholder="${t('Например: менеджер по продажам')}"></div></div>
      <button class="btn">${t('Сохранить')}</button></form></div>
    <div class="card"><h3>${t('Смена пароля')}</h3><form id="pw"><div class="field"><label>${t('Текущий пароль')}</label><input type="password" name="old" autocomplete="current-password" required></div>
      <div class="field"><label>${t('Новый пароль (от 6 символов)')}</label><input type="password" name="new" autocomplete="new-password" minlength="6" required></div><button class="btn">${t('Сменить пароль')}</button></form></div>
  </div>
  <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn line" id="lo">${icon('out2')}${t('Выйти')}</button></div>`;
  const saveAvatar = guard(async (e) => {
    const a = await readAvatar(e.target.files[0]); e.target.value = '';
    await api('PUT', '/api/me', { avatar: a }); toast(t('Фото обновлено')); loadMe();
  });
  $('#avf').onchange = saveAvatar; $('#avf2').onchange = saveAvatar;
  const del = $('#avdel');
  if (del) del.onclick = guard(async () => { await api('PUT', '/api/me', { avatar: '' }); toast(t('Фото удалено')); loadMe(); });
  $('#pf').addEventListener('submit', guard(async (e) => { e.preventDefault(); await api('PUT', '/api/me', Object.fromEntries(new FormData(e.target))); toast(t('Сохранено')); loadMe(); }));
  $('#pw').addEventListener('submit', guard(async (e) => { e.preventDefault(); await api('POST', '/api/password', Object.fromEntries(new FormData(e.target))); e.target.reset(); toast(t('Пароль изменён')); }));
  $('#lo').onclick = doLogout;
}

/* ---------- boot ---------- */
async function boot() {
  if (!S.token) return renderLogin();
  try { const me = await api('GET', '/api/me'); S.me = me; S.user = me.name || me.username; S.role = me.role; S.userId = me.id; } catch { return renderLogin(); }
  renderShell(); router();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot();
