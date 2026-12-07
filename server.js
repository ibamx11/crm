'use strict';
// CRM для свадебных залов (тўйхона). Без внешних зависимостей: Node.js 22+ (встроенный SQLite).
process.env.TZ = process.env.TZ || 'Asia/Tashkent';
const _emit = process.emitWarning;
process.emitWarning = (w, ...a) => (String(w).includes('SQLite') ? undefined : _emit.call(process, w, ...a));

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'crm.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS halls(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, capacity INTEGER NOT NULL DEFAULT 0,
  price_per_guest INTEGER NOT NULL DEFAULT 0, color TEXT NOT NULL DEFAULT '#6d5dfc');
CREATE TABLE IF NOT EXISTS clients(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', phone2 TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS bookings(
  id INTEGER PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  hall_id INTEGER NOT NULL REFERENCES halls(id),
  date TEXT NOT NULL, slot TEXT NOT NULL DEFAULT 'evening',
  event_type TEXT NOT NULL DEFAULT 'Свадьба', status TEXT NOT NULL DEFAULT 'lead',
  guests INTEGER NOT NULL DEFAULT 0, price_per_guest INTEGER NOT NULL DEFAULT 0,
  extra INTEGER NOT NULL DEFAULT 0, discount INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(date);
CREATE TABLE IF NOT EXISTS payments(
  id INTEGER PRIMARY KEY, booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'cash', date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS expenses(
  id INTEGER PRIMARY KEY, date TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Другое',
  amount INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '');
`);

// ---------- helpers ----------
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (m) => new HttpError(400, m);
const pad = (n) => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
const num = (v, name, { min = 0, max = 1e12 } = {}) => {
  const n = Math.round(Number(v === '' || v == null ? 0 : v));
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`Неверное значение: ${name}`);
  return n;
};
const txt = (v, max = 500) => String(v == null ? '' : v).trim().slice(0, max);
const SLOTS = ['day', 'evening', 'full'];
const STATUSES = ['lead', 'confirmed', 'done', 'cancelled'];

// миграции: роли сотрудников и «кто создал» для броней и платежей
function addColumn(table, col, def) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
addColumn('users', 'role', "TEXT NOT NULL DEFAULT 'admin'");
addColumn('users', 'name', "TEXT NOT NULL DEFAULT ''");
addColumn('users', 'active', 'INTEGER NOT NULL DEFAULT 1');
addColumn('bookings', 'created_by', 'INTEGER');
addColumn('payments', 'created_by', 'INTEGER');

// admin — всё; manager — календарь, брони, клиенты, приём оплат (без удаления, финансов и настроек)
const ROLES = ['admin', 'manager'];

function hashPw(pw, salt) { return crypto.scryptSync(pw, salt, 64).toString('hex'); }
function setPassword(username, pw, role = 'admin', name = '') {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPw(pw, salt);
  const u = db.prepare('SELECT id FROM users WHERE username=?').get(username);
  if (u) db.prepare('UPDATE users SET salt=?, hash=? WHERE id=?').run(salt, hash, u.id);
  else db.prepare('INSERT INTO users(username,salt,hash,role,name) VALUES(?,?,?,?,?)').run(username, salt, hash, role, name);
}

// первый запуск: админ и примерные залы
if (!db.prepare('SELECT COUNT(*) c FROM users').get().c) {
  const pw = process.env.ADMIN_PASSWORD || 'admin123';
  setPassword('admin', pw);
  console.log(`\n  Создан пользователь: admin / ${pw}  (смените пароль в разделе «Настройки»)\n`);
}
if (!db.prepare('SELECT COUNT(*) c FROM halls').get().c) {
  const ins = db.prepare('INSERT INTO halls(name,capacity,price_per_guest,color) VALUES(?,?,?,?)');
  ins.run('Большой зал', 500, 150000, '#6d5dfc');
  ins.run('Малый зал', 200, 130000, '#e0568a');
}

// ---------- router ----------
const routes = [];
// auth: false — без входа, true — любой сотрудник, 'admin' — только администратор
function route(method, pattern, handler, auth = true) {
  routes.push({ method, auth, handler, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$') });
}
const idOf = (p) => { const n = Number(p.id); if (!Number.isInteger(n)) throw bad('Неверный id'); return n; };

// ---------- auth ----------
const attempts = new Map();
route('POST', '/api/login', ({ body, ip }) => {
  const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 10 * 60e3) { a.n = 0; a.t = Date.now(); }
  if (a.n >= 10) throw new HttpError(429, 'Слишком много попыток. Подождите 10 минут.');
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(txt(body.username, 50));
  const ok = u && crypto.timingSafeEqual(Buffer.from(hashPw(String(body.password || ''), u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
  if (!ok) { a.n++; attempts.set(ip, a); throw new HttpError(401, 'Неверный логин или пароль'); }
  attempts.delete(ip);
  if (!u.active) throw new HttpError(403, 'Учётная запись отключена');
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(token, u.id, Date.now() + 30 * 864e5);
  return { token, username: u.username };
}, false);
route('POST', '/api/logout', ({ token }) => { db.prepare('DELETE FROM sessions WHERE token=?').run(token); return { ok: true }; });
route('GET', '/api/me', ({ user }) => ({ id: user.id, username: user.username, name: user.name, role: user.role }));

// ---------- staff (только админ) ----------
const USER_COLS = 'id, username, name, role, active';
const activeAdmins = () => db.prepare("SELECT COUNT(*) c FROM users WHERE role='admin' AND active=1").get().c;
route('GET', '/api/users', () => db.prepare(`SELECT ${USER_COLS} FROM users ORDER BY active DESC, role, username`).all(), 'admin');
route('POST', '/api/users', ({ body }) => {
  const username = txt(body.username, 30).toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(username)) throw bad('Логин: 3–30 символов (латиница, цифры, точка, _)');
  if (db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) throw bad('Такой логин уже есть');
  if (String(body.password || '').length < 6) throw bad('Пароль: минимум 6 символов');
  const role = ROLES.includes(body.role) ? body.role : 'manager';
  setPassword(username, String(body.password), role, txt(body.name, 80));
  return db.prepare(`SELECT ${USER_COLS} FROM users WHERE username=?`).get(username);
}, 'admin');
route('PUT', '/api/users/:id', ({ params, body, user }) => {
  const id = idOf(params);
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!u) throw new HttpError(404, 'Пользователь не найден');
  const role = ROLES.includes(body.role) ? body.role : u.role;
  const active = body.active === undefined ? u.active : body.active ? 1 : 0;
  if (id === user.id && (role !== 'admin' || !active)) throw bad('Нельзя отключить или понизить себя');
  if (u.role === 'admin' && u.active && (role !== 'admin' || !active) && activeAdmins() <= 1) throw bad('Должен остаться хотя бы один администратор');
  if (body.password) {
    if (String(body.password).length < 6) throw bad('Пароль: минимум 6 символов');
    setPassword(u.username, String(body.password));
  }
  db.prepare('UPDATE users SET name=?, role=?, active=? WHERE id=?').run(body.name === undefined ? u.name : txt(body.name, 80), role, active, id);
  // отключили или сменили пароль — выкидываем из системы на всех устройствах
  if (!active || (body.password && id !== user.id)) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
  return db.prepare(`SELECT ${USER_COLS} FROM users WHERE id=?`).get(id);
}, 'admin');
route('POST', '/api/password', ({ body, user }) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
  if (hashPw(String(body.old || ''), u.salt) !== u.hash) throw bad('Старый пароль неверен');
  const np = String(body.new || '');
  if (np.length < 6) throw bad('Новый пароль: минимум 6 символов');
  setPassword(u.username, np);
  return { ok: true };
});

// ---------- halls ----------
function hallBody(b) {
  const name = txt(b.name, 80);
  if (!name) throw bad('Укажите название зала');
  const color = /^#[0-9a-fA-F]{6}$/.test(b.color || '') ? b.color : '#6d5dfc';
  return [name, num(b.capacity, 'вместимость', { max: 100000 }), num(b.price_per_guest, 'цена за гостя'), color];
}
route('GET', '/api/halls', () => db.prepare('SELECT * FROM halls ORDER BY id').all());
route('POST', '/api/halls', ({ body }) => {
  const r = db.prepare('INSERT INTO halls(name,capacity,price_per_guest,color) VALUES(?,?,?,?)').run(...hallBody(body));
  return db.prepare('SELECT * FROM halls WHERE id=?').get(r.lastInsertRowid);
}, 'admin');
route('PUT', '/api/halls/:id', ({ params, body }) => {
  const id = idOf(params);
  db.prepare('UPDATE halls SET name=?,capacity=?,price_per_guest=?,color=? WHERE id=?').run(...hallBody(body), id);
  return db.prepare('SELECT * FROM halls WHERE id=?').get(id);
}, 'admin');
route('DELETE', '/api/halls/:id', ({ params }) => {
  const id = idOf(params);
  if (db.prepare('SELECT COUNT(*) c FROM bookings WHERE hall_id=?').get(id).c) throw bad('У этого зала есть брони — удалить нельзя');
  db.prepare('DELETE FROM halls WHERE id=?').run(id);
  return { ok: true };
}, 'admin');

// ---------- clients ----------
function clientBody(b) {
  const name = txt(b.name, 100);
  if (!name) throw bad('Укажите имя клиента');
  return [name, txt(b.phone, 30), txt(b.phone2, 30), txt(b.note, 1000)];
}
route('GET', '/api/clients', ({ query }) => {
  const q = `%${txt(query.q, 50).toLowerCase()}%`;
  return db.prepare(`
    SELECT c.*, COUNT(CASE WHEN b.status!='cancelled' THEN 1 END) bookings_count,
      COALESCE(SUM(CASE WHEN b.status!='cancelled' THEN b.total END),0) total_sum
    FROM clients c LEFT JOIN bookings b ON b.client_id=c.id
    WHERE lower(c.name) LIKE ? OR c.phone LIKE ? OR c.phone2 LIKE ?
    GROUP BY c.id ORDER BY c.name COLLATE NOCASE`).all(q, q, q);
});
route('GET', '/api/clients/:id', ({ params }) => {
  const id = idOf(params);
  const c = db.prepare('SELECT * FROM clients WHERE id=?').get(id);
  if (!c) throw new HttpError(404, 'Клиент не найден');
  return { ...c, bookings: listBookings('b.client_id=?', [id]) };
});
route('POST', '/api/clients', ({ body }) => {
  const r = db.prepare('INSERT INTO clients(name,phone,phone2,note) VALUES(?,?,?,?)').run(...clientBody(body));
  return db.prepare('SELECT * FROM clients WHERE id=?').get(r.lastInsertRowid);
});
route('PUT', '/api/clients/:id', ({ params, body }) => {
  const id = idOf(params);
  db.prepare('UPDATE clients SET name=?,phone=?,phone2=?,note=? WHERE id=?').run(...clientBody(body), id);
  return db.prepare('SELECT * FROM clients WHERE id=?').get(id);
});
route('DELETE', '/api/clients/:id', ({ params }) => {
  const id = idOf(params);
  if (db.prepare('SELECT COUNT(*) c FROM bookings WHERE client_id=?').get(id).c) throw bad('У клиента есть брони — удалить нельзя');
  db.prepare('DELETE FROM clients WHERE id=?').run(id);
  return { ok: true };
}, 'admin');

// ---------- bookings ----------
const BOOKING_SELECT = `
  SELECT b.*, c.name client_name, c.phone client_phone, h.name hall_name, h.color hall_color,
    COALESCE((SELECT SUM(amount) FROM payments p WHERE p.booking_id=b.id),0) paid,
    COALESCE(NULLIF(cu.name,''), cu.username) created_by_name
  FROM bookings b JOIN clients c ON c.id=b.client_id JOIN halls h ON h.id=b.hall_id LEFT JOIN users cu ON cu.id=b.created_by`;
function listBookings(where = '1=1', params = [], order = 'b.date, b.slot') {
  return db.prepare(`${BOOKING_SELECT} WHERE ${where} ORDER BY ${order}`).all(...params);
}
function getBooking(id) {
  const b = listBookings('b.id=?', [id])[0];
  if (!b) throw new HttpError(404, 'Бронь не найдена');
  b.payments = db.prepare(`SELECT p.*, COALESCE(NULLIF(u.name,''), u.username) created_by_name FROM payments p
    LEFT JOIN users u ON u.id=p.created_by WHERE p.booking_id=? ORDER BY p.date, p.id`).all(id);
  return b;
}
function checkConflict(hall_id, date, slot, excludeId) {
  const rows = db.prepare(`SELECT b.id, b.slot, c.name FROM bookings b JOIN clients c ON c.id=b.client_id
    WHERE b.hall_id=? AND b.date=? AND b.status!='cancelled' AND b.id!=?`).all(hall_id, date, excludeId || 0);
  const hit = rows.find((r) => r.slot === 'full' || slot === 'full' || r.slot === slot);
  if (hit) throw new HttpError(409, `Зал на эту дату и время уже занят (клиент: ${hit.name})`);
}
function resolveClient(b) {
  if (b.client_id) {
    if (!db.prepare('SELECT 1 FROM clients WHERE id=?').get(Number(b.client_id))) throw bad('Клиент не найден');
    return Number(b.client_id);
  }
  const c = b.client || {};
  const [name, phone, phone2, note] = clientBody(c);
  const r = db.prepare('INSERT INTO clients(name,phone,phone2,note) VALUES(?,?,?,?)').run(name, phone, phone2, note);
  return Number(r.lastInsertRowid);
}
function bookingFields(b) {
  if (!isDate(b.date)) throw bad('Укажите дату');
  if (!SLOTS.includes(b.slot)) throw bad('Неверное время');
  const status = STATUSES.includes(b.status) ? b.status : 'lead';
  const hall = db.prepare('SELECT * FROM halls WHERE id=?').get(Number(b.hall_id));
  if (!hall) throw bad('Выберите зал');
  const guests = num(b.guests, 'гости', { max: 100000 });
  const ppg = num(b.price_per_guest, 'цена за гостя');
  const extra = num(b.extra, 'доп. услуги');
  const discount = num(b.discount, 'скидка');
  const total = Math.max(0, guests * ppg + extra - discount);
  return { date: b.date, slot: b.slot, status, hall_id: hall.id, guests, ppg, extra, discount, total,
    event_type: txt(b.event_type, 50) || 'Свадьба', note: txt(b.note, 2000) };
}
route('GET', '/api/bookings', ({ query }) => {
  const w = ['1=1'], p = [];
  if (STATUSES.includes(query.status)) { w.push('b.status=?'); p.push(query.status); }
  if (query.hall_id) { w.push('b.hall_id=?'); p.push(Number(query.hall_id)); }
  if (isDate(query.from)) { w.push('b.date>=?'); p.push(query.from); }
  if (isDate(query.to)) { w.push('b.date<=?'); p.push(query.to); }
  if (query.q) { w.push('(lower(c.name) LIKE ? OR c.phone LIKE ?)'); const q = `%${txt(query.q, 50).toLowerCase()}%`; p.push(q, q); }
  const desc = query.order === 'desc';
  return listBookings(w.join(' AND '), p, desc ? 'b.date DESC, b.slot' : 'b.date, b.slot');
});
route('GET', '/api/bookings/:id', ({ params }) => getBooking(idOf(params)));
route('POST', '/api/bookings', ({ body, user }) => {
  const f = bookingFields(body);
  if (f.status !== 'cancelled') checkConflict(f.hall_id, f.date, f.slot);
  const client_id = resolveClient(body);
  const r = db.prepare(`INSERT INTO bookings(client_id,hall_id,date,slot,event_type,status,guests,price_per_guest,extra,discount,total,note,created_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(client_id, f.hall_id, f.date, f.slot, f.event_type, f.status, f.guests, f.ppg, f.extra, f.discount, f.total, f.note, user.id);
  const id = Number(r.lastInsertRowid);
  const dep = num(body.deposit, 'предоплата');
  if (dep > 0) db.prepare('INSERT INTO payments(booking_id,amount,method,date,note,created_by) VALUES(?,?,?,?,?,?)').run(id, dep, 'cash', todayStr(), 'Предоплата', user.id);
  return getBooking(id);
});
route('PUT', '/api/bookings/:id', ({ params, body }) => {
  const id = idOf(params);
  const cur = db.prepare('SELECT * FROM bookings WHERE id=?').get(id);
  if (!cur) throw new HttpError(404, 'Бронь не найдена');
  const f = bookingFields(body);
  const client_id = body.client_id ? resolveClient(body) : cur.client_id;
  if (f.status !== 'cancelled') checkConflict(f.hall_id, f.date, f.slot, id);
  db.prepare(`UPDATE bookings SET client_id=?,hall_id=?,date=?,slot=?,event_type=?,status=?,guests=?,price_per_guest=?,extra=?,discount=?,total=?,note=? WHERE id=?`)
    .run(client_id, f.hall_id, f.date, f.slot, f.event_type, f.status, f.guests, f.ppg, f.extra, f.discount, f.total, f.note, id);
  return getBooking(id);
});
route('PUT', '/api/bookings/:id/status', ({ params, body }) => {
  const id = idOf(params);
  const cur = db.prepare('SELECT * FROM bookings WHERE id=?').get(id);
  if (!cur) throw new HttpError(404, 'Бронь не найдена');
  if (!STATUSES.includes(body.status)) throw bad('Неверный статус');
  if (body.status !== 'cancelled') checkConflict(cur.hall_id, cur.date, cur.slot, id);
  db.prepare('UPDATE bookings SET status=? WHERE id=?').run(body.status, id);
  return getBooking(id);
});
route('DELETE', '/api/bookings/:id', ({ params }) => {
  db.prepare('DELETE FROM bookings WHERE id=?').run(idOf(params));
  return { ok: true };
}, 'admin');

// ---------- payments ----------
route('POST', '/api/bookings/:id/payments', ({ params, body, user }) => {
  const id = idOf(params);
  if (!db.prepare('SELECT 1 FROM bookings WHERE id=?').get(id)) throw new HttpError(404, 'Бронь не найдена');
  const amount = num(body.amount, 'сумма', { min: 1 });
  const method = ['cash', 'card', 'transfer'].includes(body.method) ? body.method : 'cash';
  const date = isDate(body.date) ? body.date : todayStr();
  db.prepare('INSERT INTO payments(booking_id,amount,method,date,note,created_by) VALUES(?,?,?,?,?,?)').run(id, amount, method, date, txt(body.note, 200), user.id);
  return getBooking(id);
});
route('DELETE', '/api/payments/:id', ({ params }) => {
  const id = idOf(params);
  const p = db.prepare('SELECT booking_id FROM payments WHERE id=?').get(id);
  if (!p) throw new HttpError(404, 'Платёж не найден');
  db.prepare('DELETE FROM payments WHERE id=?').run(id);
  return getBooking(p.booking_id);
}, 'admin');

// ---------- expenses ----------
function expenseBody(b) {
  if (!isDate(b.date)) throw bad('Укажите дату');
  return [b.date, txt(b.category, 50) || 'Другое', num(b.amount, 'сумма', { min: 1 }), txt(b.note, 300)];
}
route('GET', '/api/expenses', ({ query }) => {
  const m = /^\d{4}-\d{2}$/.test(query.month || '') ? query.month : todayStr().slice(0, 7);
  return db.prepare('SELECT * FROM expenses WHERE substr(date,1,7)=? ORDER BY date DESC, id DESC').all(m);
}, 'admin');
route('POST', '/api/expenses', ({ body }) => {
  const r = db.prepare('INSERT INTO expenses(date,category,amount,note) VALUES(?,?,?,?)').run(...expenseBody(body));
  return db.prepare('SELECT * FROM expenses WHERE id=?').get(r.lastInsertRowid);
}, 'admin');
route('DELETE', '/api/expenses/:id', ({ params }) => { db.prepare('DELETE FROM expenses WHERE id=?').run(idOf(params)); return { ok: true }; }, 'admin');

// ---------- finance / calendar / dashboard ----------
function monthFinance(m) {
  const income = db.prepare("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE substr(date,1,7)=?").get(m).s;
  const exp = db.prepare("SELECT COALESCE(SUM(amount),0) s FROM expenses WHERE substr(date,1,7)=?").get(m).s;
  const ev = db.prepare("SELECT COUNT(*) c, COALESCE(SUM(total),0) s FROM bookings WHERE substr(date,1,7)=? AND status IN ('confirmed','done')").get(m);
  return { month: m, income, expenses: exp, profit: income - exp, events: ev.c, events_sum: ev.s };
}
route('GET', '/api/finance', ({ query }) => {
  const m = /^\d{4}-\d{2}$/.test(query.month || '') ? query.month : todayStr().slice(0, 7);
  const payments = db.prepare(`SELECT p.*, c.name client_name, b.date event_date FROM payments p
    JOIN bookings b ON b.id=p.booking_id JOIN clients c ON c.id=b.client_id
    WHERE substr(p.date,1,7)=? ORDER BY p.date DESC, p.id DESC`).all(m);
  return { ...monthFinance(m), payments };
}, 'admin');
route('GET', '/api/calendar', ({ query }) => {
  const m = /^\d{4}-\d{2}$/.test(query.month || '') ? query.month : todayStr().slice(0, 7);
  return listBookings("substr(b.date,1,7)=? AND b.status!='cancelled'", [m]);
});
route('GET', '/api/dashboard', ({ user }) => {
  const today = todayStr();
  const d = new Date(); d.setDate(d.getDate() + 30);
  const in30 = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const upcoming = listBookings("b.date>=? AND b.date<=? AND b.status IN ('lead','confirmed')", [today, in30]);
  const debts = listBookings("b.status IN ('confirmed','done')").filter((b) => b.total - b.paid > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    today,
    today_events: listBookings("b.date=? AND b.status!='cancelled'", [today]),
    upcoming: upcoming.slice(0, 10),
    upcoming_count: upcoming.length,
    leads: db.prepare("SELECT COUNT(*) c FROM bookings WHERE status='lead' AND date>=?").get(today).c,
    debts: debts.slice(0, 8),
    debt_total: debts.reduce((s, b) => s + (b.total - b.paid), 0),
    month: user.role === 'admin' ? monthFinance(today.slice(0, 7)) : null, // доходы видит только админ
  };
});

// ---------- export / backup ----------
const CSV_TEXT = {
  ru: {
    head: ['Дата', 'Время', 'Зал', 'Клиент', 'Телефон', 'Тип', 'Статус', 'Гостей', 'Цена за гостя', 'Доп.', 'Скидка', 'Итого', 'Оплачено', 'Остаток', 'Заметка'],
    SL: { day: 'День', evening: 'Вечер', full: 'Весь день' },
    ST: { lead: 'Заявка', confirmed: 'Подтверждено', done: 'Проведено', cancelled: 'Отменено' },
    EV: {},
  },
  uz: {
    head: ['Sana', 'Vaqt', 'Zal', 'Mijoz', 'Telefon', 'Turi', 'Holat', 'Mehmonlar', 'Bir mehmon narxi', 'Qoʻshimcha', 'Chegirma', 'Jami', 'Toʻlangan', 'Qoldiq', 'Izoh'],
    SL: { day: 'Kunduzi', evening: 'Kechqurun', full: 'Kun boʻyi' },
    ST: { lead: 'Ariza', confirmed: 'Tasdiqlangan', done: 'Oʻtkazildi', cancelled: 'Bekor qilingan' },
    EV: { 'Свадьба': 'Toʻy', 'Никох': 'Nikoh', 'Помолвка (фотиха)': 'Fotiha', 'Юбилей': 'Yubiley', 'Корпоратив': 'Korporativ', 'Другое': 'Boshqa' },
  },
};
route('GET', '/api/export/bookings.csv', ({ query }) => {
  const rows = listBookings('1=1', [], 'b.date DESC');
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const { head, SL, ST, EV } = CSV_TEXT[query.lang] || CSV_TEXT.ru;
  const lines = rows.map((b) => [b.date, SL[b.slot], b.hall_name, b.client_name, b.client_phone, EV[b.event_type] || b.event_type, ST[b.status], b.guests,
    b.price_per_guest, b.extra, b.discount, b.total, b.paid, b.total - b.paid, b.note].map(q).join(','));
  return { raw: '﻿' + [head.map(q).join(','), ...lines].join('\r\n'), type: 'text/csv; charset=utf-8', filename: 'bookings.csv' };
}, 'admin');
route('GET', '/api/backup', () => {
  const tmp = path.join(DATA_DIR, `backup-${Date.now()}.db`);
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  const buf = fs.readFileSync(tmp); fs.unlinkSync(tmp);
  return { raw: buf, type: 'application/octet-stream', filename: `toyxona-backup-${todayStr()}.db` };
}, 'admin');

// ---------- server ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}
function serveStatic(req, res, pathname) {
  let file = path.normalize(path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC_DIR, 'index.html');
  const ext = path.extname(file);
  send(res, 200, fs.readFileSync(file), { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, decodeURIComponent(url.pathname));
  try {
    const r = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
    if (!r) throw new HttpError(404, 'Не найдено');
    const ctx = { req, params: r.re.exec(url.pathname).groups || {}, query: Object.fromEntries(url.searchParams),
      ip: req.socket.remoteAddress, body: {}, token: (req.headers.authorization || '').replace(/^Bearer /, '') };
    if (r.auth) {
      const s = ctx.token && db.prepare('SELECT u.id, u.username, u.name, u.role, s.expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND u.active=1').get(ctx.token);
      if (!s || s.expires < Date.now()) throw new HttpError(401, 'Требуется вход');
      if (r.auth === 'admin' && s.role !== 'admin') throw new HttpError(403, 'Недостаточно прав');
      ctx.user = s;
    }
    if (req.method === 'POST' || req.method === 'PUT') {
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 1e6) throw bad('Слишком большой запрос'); chunks.push(c); }
      try { ctx.body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; } catch { throw bad('Некорректный JSON'); }
    }
    const out = await r.handler(ctx);
    if (out && out.raw !== undefined)
      return send(res, 200, out.raw, { 'Content-Type': out.type, 'Content-Disposition': `attachment; filename="${out.filename}"` });
    send(res, 200, JSON.stringify(out), { 'Content-Type': 'application/json; charset=utf-8' });
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    send(res, status, JSON.stringify({ error: status === 500 ? 'Ошибка сервера' : e.message }), { 'Content-Type': 'application/json; charset=utf-8' });
  }
});
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now()), 3600e3).unref();
server.listen(PORT, () => console.log(`Toyxona CRM запущена: http://localhost:${PORT}`));
