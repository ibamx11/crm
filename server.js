'use strict';
// CRM для свадебных залов (тўйхона).
// Локально: Node.js 22.5+ и встроенный SQLite (data/crm.db), без npm install.
// В интернете (Vercel): задайте DATABASE_URL — данные хранятся в PostgreSQL (Neon).

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const APP_TZ = process.env.APP_TZ || 'Asia/Tashkent';
const PUBLIC_DIR = path.join(__dirname, 'public');
const ON_VERCEL = !!process.env.VERCEL;

// ---------- база: один интерфейс для SQLite и PostgreSQL ----------
// db.all / db.get / db.run принимают SQL с плейсхолдерами «?» и возвращают Promise.
let db;
if (process.env.DATABASE_URL) {
  const { Pool, types } = require('pg');
  types.setTypeParser(20, Number); // bigint (COUNT, BIGINT) → число
  types.setTypeParser(1700, Number); // numeric (SUM) → число
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, ssl: { rejectUnauthorized: true } });
  const pg = (sql) => { let i = 0; return sql.replace(/\?/g, () => '$' + ++i); };
  db = {
    kind: 'pg', lower: 'lower',
    all: async (sql, p = []) => (await pool.query(pg(sql), p)).rows,
    get: async (sql, p = []) => (await pool.query(pg(sql), p)).rows[0],
    run: async (sql, p = []) => { await pool.query(pg(sql), p); },
    // схема создаётся под замком, чтобы параллельные «холодные старты» не мешали друг другу
    init: async (ddl, seed) => {
      const c = await pool.connect();
      try { await c.query('SELECT pg_advisory_lock(7317)'); await c.query(ddl); await c.query(PG_MIGRATE); await seed(); } finally { await c.query('SELECT pg_advisory_unlock(7317)').catch(() => {}); c.release(); }
    },
  };
} else {
  const _emit = process.emitWarning;
  process.emitWarning = (w, ...a) => (String(w).includes('SQLite') ? undefined : _emit.call(process, w, ...a));
  const { DatabaseSync } = require('node:sqlite');
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const s = new DatabaseSync(path.join(DATA_DIR, 'crm.db'));
  s.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  // встроенный lower() в SQLite не знает кириллицу — регистрируем свой
  let lowerFn = 'lower';
  if (typeof s.function === 'function') { s.function('ulower', { deterministic: true }, (v) => (v == null ? null : String(v).toLowerCase())); lowerFn = 'ulower'; }
  db = {
    kind: 'sqlite', raw: s, dataDir: DATA_DIR, lower: lowerFn,
    all: async (sql, p = []) => s.prepare(sql).all(...p),
    get: async (sql, p = []) => s.prepare(sql).get(...p),
    run: async (sql, p = []) => { s.prepare(sql).run(...p); },
    init: async (ddl, seed) => {
      s.exec(ddl);
      // миграции для баз, созданных старыми версиями
      const addColumn = (table, col, def) => {
        if (!s.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) s.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
      };
      addColumn('users', 'role', "TEXT NOT NULL DEFAULT 'admin'");
      addColumn('users', 'name', "TEXT NOT NULL DEFAULT ''");
      addColumn('users', 'active', 'INTEGER NOT NULL DEFAULT 1');
      for (const c of PROFILE_COLS) addColumn('users', c, "TEXT NOT NULL DEFAULT ''");
      addColumn('bookings', 'created_by', 'INTEGER');
      addColumn('payments', 'created_by', 'INTEGER');
      await seed();
    },
  };
}

// поля профиля сотрудника (добавлены в 1.2)
const PROFILE_COLS = ['avatar', 'phone', 'position', 'created_at', 'last_login'];
const PG_MIGRATE = PROFILE_COLS.map((c) => `ALTER TABLE users ADD COLUMN IF NOT EXISTS ${c} TEXT NOT NULL DEFAULT '';`).join('\n');
const ID = db.kind === 'pg' ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY';
const BIG = db.kind === 'pg' ? 'BIGINT' : 'INTEGER';
const DDL = `
CREATE TABLE IF NOT EXISTS users(
  id ${ID}, username TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin', name TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1,
  avatar TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', position TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '', last_login TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires ${BIG} NOT NULL);
CREATE TABLE IF NOT EXISTS login_attempts(
  ip TEXT PRIMARY KEY, n INTEGER NOT NULL, t ${BIG} NOT NULL);
CREATE TABLE IF NOT EXISTS halls(
  id ${ID}, name TEXT NOT NULL, capacity INTEGER NOT NULL DEFAULT 0,
  price_per_guest ${BIG} NOT NULL DEFAULT 0, color TEXT NOT NULL DEFAULT '#6d5dfc');
CREATE TABLE IF NOT EXISTS clients(
  id ${ID}, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', phone2 TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS bookings(
  id ${ID},
  client_id INTEGER NOT NULL REFERENCES clients(id),
  hall_id INTEGER NOT NULL REFERENCES halls(id),
  date TEXT NOT NULL, slot TEXT NOT NULL DEFAULT 'evening',
  event_type TEXT NOT NULL DEFAULT 'Свадьба', status TEXT NOT NULL DEFAULT 'lead',
  guests INTEGER NOT NULL DEFAULT 0, price_per_guest ${BIG} NOT NULL DEFAULT 0,
  extra ${BIG} NOT NULL DEFAULT 0, discount ${BIG} NOT NULL DEFAULT 0, total ${BIG} NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT '', created_by INTEGER);
CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(date);
CREATE TABLE IF NOT EXISTS payments(
  id ${ID}, booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  amount ${BIG} NOT NULL, method TEXT NOT NULL DEFAULT 'cash', date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_by INTEGER);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);
CREATE TABLE IF NOT EXISTS expenses(
  id ${ID}, date TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Другое',
  amount ${BIG} NOT NULL, note TEXT NOT NULL DEFAULT '');
`;

// ---------- helpers ----------
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (m) => new HttpError(400, m);
const ymdIn = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: APP_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const todayStr = () => ymdIn(new Date());
const nowStr = () => new Date().toLocaleString('sv-SE', { timeZone: APP_TZ });
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
const num = (v, name, { min = 0, max = 1e12 } = {}) => {
  const n = Math.round(Number(v === '' || v == null ? 0 : v));
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`Неверное значение: ${name}`);
  return n;
};
const txt = (v, max = 500) => String(v == null ? '' : v).trim().slice(0, max);
const monthOf = (q) => (/^\d{4}-\d{2}$/.test(q || '') ? q : todayStr().slice(0, 7));
const SLOTS = ['day', 'evening', 'full'];
const STATUSES = ['lead', 'confirmed', 'done', 'cancelled'];
// admin — всё; manager — календарь, брони, клиенты, приём оплат (без удаления, финансов и настроек)
const ROLES = ['admin', 'manager'];

function hashPw(pw, salt) { return crypto.scryptSync(pw, salt, 64).toString('hex'); }
async function setPassword(username, pw, role = 'admin', name = '') {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPw(pw, salt);
  const u = await db.get('SELECT id FROM users WHERE username=?', [username]);
  if (u) await db.run('UPDATE users SET salt=?, hash=? WHERE id=?', [salt, hash, u.id]);
  else await db.run('INSERT INTO users(username,salt,hash,role,name,created_at) VALUES(?,?,?,?,?,?)', [username, salt, hash, role, name, nowStr()]);
}

// первый запуск: админ и примерные залы
async function seed() {
  if (!(await db.get('SELECT COUNT(*) c FROM users')).c) {
    const pw = process.env.ADMIN_PASSWORD || 'admin123';
    await setPassword('admin', pw);
    console.log(`\n  Создан пользователь: admin${process.env.ADMIN_PASSWORD ? '' : ' / ' + pw}  (смените пароль в разделе «Настройки»)\n`);
  }
  if (!(await db.get('SELECT COUNT(*) c FROM halls')).c) {
    await db.run('INSERT INTO halls(name,capacity,price_per_guest,color) VALUES(?,?,?,?)', ['Большой зал', 500, 150000, '#6d5dfc']);
    await db.run('INSERT INTO halls(name,capacity,price_per_guest,color) VALUES(?,?,?,?)', ['Малый зал', 200, 130000, '#e0568a']);
  }
}
let readyPromise;
const ready = () => (readyPromise ||= db.init(DDL, seed).catch((e) => { readyPromise = null; throw e; }));

// ---------- router ----------
const routes = [];
// auth: false — без входа, true — любой сотрудник, 'admin' — только администратор
function route(method, pattern, handler, auth = true) {
  routes.push({ method, auth, handler, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$') });
}
const idOf = (p) => { const n = Number(p.id); if (!Number.isInteger(n)) throw bad('Неверный id'); return n; };
const one = async (sql, p, msg) => { const r = await db.get(sql, p); if (!r) throw new HttpError(404, msg); return r; };

// ---------- auth ----------
const LOCK_MS = 10 * 60e3;
route('POST', '/api/login', async ({ body, ip }) => {
  const now = Date.now();
  const a = await db.get('SELECT n, t FROM login_attempts WHERE ip=?', [ip]);
  if (a && now - a.t < LOCK_MS && a.n >= 10) throw new HttpError(429, 'Слишком много попыток. Подождите 10 минут.');
  const u = await db.get('SELECT * FROM users WHERE username=?', [txt(body.username, 50).toLowerCase()]);
  const ok = u && crypto.timingSafeEqual(Buffer.from(hashPw(String(body.password || ''), u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
  if (!ok) {
    await db.run(`INSERT INTO login_attempts(ip,n,t) VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET
      n = CASE WHEN ? - login_attempts.t > ? THEN 1 ELSE login_attempts.n + 1 END,
      t = CASE WHEN ? - login_attempts.t > ? THEN ? ELSE login_attempts.t END`, [ip, now, now, LOCK_MS, now, LOCK_MS, now]);
    throw new HttpError(401, 'Неверный логин или пароль');
  }
  await db.run('DELETE FROM login_attempts WHERE ip=? OR t<?', [ip, now - LOCK_MS]);
  if (!u.active) throw new HttpError(403, 'Учётная запись отключена');
  const token = crypto.randomBytes(32).toString('hex');
  await db.run('DELETE FROM sessions WHERE expires<?', [now]);
  await db.run('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)', [token, u.id, now + 30 * 864e5]);
  await db.run('UPDATE users SET last_login=? WHERE id=?', [nowStr(), u.id]);
  return { token, username: u.username };
}, false);
route('POST', '/api/logout', async ({ token }) => { await db.run('DELETE FROM sessions WHERE token=?', [token]); return { ok: true }; });
const ME_COLS = 'id, username, name, role, avatar, phone, position, created_at, last_login';
// фото: только картинка в data-URL (браузер сам уменьшает её до 256×256)
const AVATAR_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const avatarOf = (v) => {
  const a = String(v || '');
  if (a && (a.length > 400000 || !AVATAR_RE.test(a))) throw bad('Неподходящее изображение');
  return a;
};
route('GET', '/api/me', ({ user }) => db.get(`SELECT ${ME_COLS} FROM users WHERE id=?`, [user.id]));
route('PUT', '/api/me', async ({ body, user }) => {
  const u = await db.get('SELECT * FROM users WHERE id=?', [user.id]);
  const pick = (k, max) => (body[k] === undefined ? u[k] : txt(body[k], max));
  const avatar = body.avatar === undefined ? u.avatar : avatarOf(body.avatar);
  await db.run('UPDATE users SET name=?, phone=?, position=?, avatar=? WHERE id=?', [pick('name', 80), pick('phone', 40), pick('position', 80), avatar, user.id]);
  return db.get(`SELECT ${ME_COLS} FROM users WHERE id=?`, [user.id]);
});
// моя работа: брони, которые я создал, и оплаты, которые я принял
route('GET', '/api/me/stats', async ({ user }) => {
  const m = todayStr().slice(0, 7);
  const [bm, ba, pm] = await Promise.all([
    db.get('SELECT COUNT(*) c FROM bookings WHERE created_by=? AND created_at LIKE ?', [user.id, m + '%']),
    db.get('SELECT COUNT(*) c FROM bookings WHERE created_by=?', [user.id]),
    db.get('SELECT COUNT(*) c, COALESCE(SUM(amount),0) s FROM payments WHERE created_by=? AND date LIKE ?', [user.id, m + '%']),
  ]);
  return { month: m, bookings_month: bm.c, bookings_all: ba.c, payments_month: pm.c, paid_month: pm.s };
});
route('POST', '/api/password', async ({ body, user }) => {
  const u = await db.get('SELECT * FROM users WHERE id=?', [user.id]);
  if (hashPw(String(body.old || ''), u.salt) !== u.hash) throw bad('Старый пароль неверен');
  const np = String(body.new || '');
  if (np.length < 6) throw bad('Новый пароль: минимум 6 символов');
  await setPassword(u.username, np);
  return { ok: true };
});

// ---------- staff (только админ) ----------
const USER_COLS = 'id, username, name, role, active, avatar, phone, position, created_at, last_login';
route('GET', '/api/users', () => db.all(`SELECT ${USER_COLS} FROM users ORDER BY active DESC, role, username`), 'admin');
route('POST', '/api/users', async ({ body }) => {
  const username = txt(body.username, 30).toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(username)) throw bad('Логин: 3–30 символов (латиница, цифры, точка, _)');
  if (await db.get('SELECT 1 x FROM users WHERE username=?', [username])) throw bad('Такой логин уже есть');
  if (String(body.password || '').length < 6) throw bad('Пароль: минимум 6 символов');
  const role = ROLES.includes(body.role) ? body.role : 'manager';
  const avatar = avatarOf(body.avatar);
  await setPassword(username, String(body.password), role, txt(body.name, 80));
  await db.run('UPDATE users SET phone=?, position=?, avatar=? WHERE username=?', [txt(body.phone, 40), txt(body.position, 80), avatar, username]);
  return db.get(`SELECT ${USER_COLS} FROM users WHERE username=?`, [username]);
}, 'admin');
route('PUT', '/api/users/:id', async ({ params, body, user }) => {
  const id = idOf(params);
  const u = await one('SELECT * FROM users WHERE id=?', [id], 'Пользователь не найден');
  const role = ROLES.includes(body.role) ? body.role : u.role;
  const active = body.active === undefined ? u.active : body.active ? 1 : 0;
  if (id === user.id && (role !== 'admin' || !active)) throw bad('Нельзя отключить или понизить себя');
  if (u.role === 'admin' && u.active && (role !== 'admin' || !active)
    && (await db.get("SELECT COUNT(*) c FROM users WHERE role='admin' AND active=1")).c <= 1) throw bad('Должен остаться хотя бы один администратор');
  if (body.password) {
    if (String(body.password).length < 6) throw bad('Пароль: минимум 6 символов');
    await setPassword(u.username, String(body.password));
  }
  const pick = (k, max) => (body[k] === undefined ? u[k] : txt(body[k], max));
  await db.run('UPDATE users SET name=?, role=?, active=?, phone=?, position=?, avatar=? WHERE id=?',
    [pick('name', 80), role, active, pick('phone', 40), pick('position', 80), body.avatar === undefined ? u.avatar : avatarOf(body.avatar), id]);
  // отключили или сменили пароль — выкидываем из системы на всех устройствах
  if (!active || (body.password && id !== user.id)) await db.run('DELETE FROM sessions WHERE user_id=?', [id]);
  return db.get(`SELECT ${USER_COLS} FROM users WHERE id=?`, [id]);
}, 'admin');

// ---------- halls ----------
function hallBody(b) {
  const name = txt(b.name, 80);
  if (!name) throw bad('Укажите название зала');
  const color = /^#[0-9a-fA-F]{6}$/.test(b.color || '') ? b.color : '#6d5dfc';
  return [name, num(b.capacity, 'вместимость', { max: 100000 }), num(b.price_per_guest, 'цена за гостя'), color];
}
route('GET', '/api/halls', () => db.all('SELECT * FROM halls ORDER BY id'));
route('POST', '/api/halls', ({ body }) => db.get('INSERT INTO halls(name,capacity,price_per_guest,color) VALUES(?,?,?,?) RETURNING *', hallBody(body)), 'admin');
route('PUT', '/api/halls/:id', async ({ params, body }) => {
  const id = idOf(params);
  await db.run('UPDATE halls SET name=?,capacity=?,price_per_guest=?,color=? WHERE id=?', [...hallBody(body), id]);
  return db.get('SELECT * FROM halls WHERE id=?', [id]);
}, 'admin');
route('DELETE', '/api/halls/:id', async ({ params }) => {
  const id = idOf(params);
  if ((await db.get('SELECT COUNT(*) c FROM bookings WHERE hall_id=?', [id])).c) throw bad('У этого зала есть брони — удалить нельзя');
  await db.run('DELETE FROM halls WHERE id=?', [id]);
  return { ok: true };
}, 'admin');

// ---------- clients ----------
function clientBody(b) {
  const name = txt(b.name, 100);
  if (!name) throw bad('Укажите имя клиента');
  return [name, txt(b.phone, 30), txt(b.phone2, 30), txt(b.note, 1000)];
}
const insertClient = (b) => db.get('INSERT INTO clients(name,phone,phone2,note,created_at) VALUES(?,?,?,?,?) RETURNING *', [...clientBody(b), nowStr()]);
route('GET', '/api/clients', ({ query }) => {
  const q = `%${txt(query.q, 50).toLowerCase()}%`;
  return db.all(`
    SELECT c.*, COUNT(CASE WHEN b.status!='cancelled' THEN 1 END) bookings_count,
      COALESCE(SUM(CASE WHEN b.status!='cancelled' THEN b.total END),0) total_sum
    FROM clients c LEFT JOIN bookings b ON b.client_id=c.id
    WHERE ${db.lower}(c.name) LIKE ? OR c.phone LIKE ? OR c.phone2 LIKE ?
    GROUP BY c.id ORDER BY ${db.lower}(c.name)`, [q, q, q]);
});
route('GET', '/api/clients/:id', async ({ params }) => {
  const id = idOf(params);
  const c = await one('SELECT * FROM clients WHERE id=?', [id], 'Клиент не найден');
  return { ...c, bookings: await listBookings('b.client_id=?', [id]) };
});
route('POST', '/api/clients', ({ body }) => insertClient(body));
route('PUT', '/api/clients/:id', async ({ params, body }) => {
  const id = idOf(params);
  await db.run('UPDATE clients SET name=?,phone=?,phone2=?,note=? WHERE id=?', [...clientBody(body), id]);
  return db.get('SELECT * FROM clients WHERE id=?', [id]);
});
route('DELETE', '/api/clients/:id', async ({ params }) => {
  const id = idOf(params);
  if ((await db.get('SELECT COUNT(*) c FROM bookings WHERE client_id=?', [id])).c) throw bad('У клиента есть брони — удалить нельзя');
  await db.run('DELETE FROM clients WHERE id=?', [id]);
  return { ok: true };
}, 'admin');

// ---------- bookings ----------
const BOOKING_SELECT = `
  SELECT b.*, c.name client_name, c.phone client_phone, h.name hall_name, h.color hall_color,
    COALESCE((SELECT SUM(amount) FROM payments p WHERE p.booking_id=b.id),0) paid,
    COALESCE(NULLIF(cu.name,''), cu.username) created_by_name
  FROM bookings b JOIN clients c ON c.id=b.client_id JOIN halls h ON h.id=b.hall_id LEFT JOIN users cu ON cu.id=b.created_by`;
function listBookings(where = '1=1', params = [], order = 'b.date, b.slot') {
  return db.all(`${BOOKING_SELECT} WHERE ${where} ORDER BY ${order}`, params);
}
async function getBooking(id) {
  const b = (await listBookings('b.id=?', [id]))[0];
  if (!b) throw new HttpError(404, 'Бронь не найдена');
  b.payments = await db.all(`SELECT p.*, COALESCE(NULLIF(u.name,''), u.username) created_by_name FROM payments p
    LEFT JOIN users u ON u.id=p.created_by WHERE p.booking_id=? ORDER BY p.date, p.id`, [id]);
  return b;
}
async function checkConflict(hall_id, date, slot, excludeId) {
  const rows = await db.all(`SELECT b.id, b.slot, c.name FROM bookings b JOIN clients c ON c.id=b.client_id
    WHERE b.hall_id=? AND b.date=? AND b.status!='cancelled' AND b.id!=?`, [hall_id, date, excludeId || 0]);
  const hit = rows.find((r) => r.slot === 'full' || slot === 'full' || r.slot === slot);
  if (hit) throw new HttpError(409, `Зал на эту дату и время уже занят (клиент: ${hit.name})`);
}
async function resolveClient(b) {
  if (b.client_id) {
    if (!(await db.get('SELECT 1 x FROM clients WHERE id=?', [Number(b.client_id)]))) throw bad('Клиент не найден');
    return Number(b.client_id);
  }
  return (await insertClient(b.client || {})).id;
}
async function bookingFields(b) {
  if (!isDate(b.date)) throw bad('Укажите дату');
  if (!SLOTS.includes(b.slot)) throw bad('Неверное время');
  const status = STATUSES.includes(b.status) ? b.status : 'lead';
  const hall = Number.isInteger(Number(b.hall_id)) && (await db.get('SELECT * FROM halls WHERE id=?', [Number(b.hall_id)]));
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
  if (query.hall_id && Number.isInteger(Number(query.hall_id))) { w.push('b.hall_id=?'); p.push(Number(query.hall_id)); }
  if (isDate(query.from)) { w.push('b.date>=?'); p.push(query.from); }
  if (isDate(query.to)) { w.push('b.date<=?'); p.push(query.to); }
  if (query.q) { w.push(`(${db.lower}(c.name) LIKE ? OR c.phone LIKE ?)`); const q = `%${txt(query.q, 50).toLowerCase()}%`; p.push(q, q); }
  return listBookings(w.join(' AND '), p, query.order === 'desc' ? 'b.date DESC, b.slot' : 'b.date, b.slot');
});
route('GET', '/api/bookings/:id', ({ params }) => getBooking(idOf(params)));
route('POST', '/api/bookings', async ({ body, user }) => {
  const f = await bookingFields(body);
  if (f.status !== 'cancelled') await checkConflict(f.hall_id, f.date, f.slot);
  const client_id = await resolveClient(body);
  const dep = num(body.deposit, 'предоплата');
  const { id } = await db.get(`INSERT INTO bookings(client_id,hall_id,date,slot,event_type,status,guests,price_per_guest,extra,discount,total,note,created_at,created_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
  [client_id, f.hall_id, f.date, f.slot, f.event_type, f.status, f.guests, f.ppg, f.extra, f.discount, f.total, f.note, nowStr(), user.id]);
  if (dep > 0) await db.run('INSERT INTO payments(booking_id,amount,method,date,note,created_by) VALUES(?,?,?,?,?,?)', [id, dep, 'cash', todayStr(), 'Предоплата', user.id]);
  return getBooking(id);
});
route('PUT', '/api/bookings/:id', async ({ params, body }) => {
  const id = idOf(params);
  const cur = await one('SELECT * FROM bookings WHERE id=?', [id], 'Бронь не найдена');
  const f = await bookingFields(body);
  if (f.status !== 'cancelled') await checkConflict(f.hall_id, f.date, f.slot, id);
  const client_id = body.client_id ? await resolveClient(body) : cur.client_id;
  await db.run(`UPDATE bookings SET client_id=?,hall_id=?,date=?,slot=?,event_type=?,status=?,guests=?,price_per_guest=?,extra=?,discount=?,total=?,note=? WHERE id=?`,
    [client_id, f.hall_id, f.date, f.slot, f.event_type, f.status, f.guests, f.ppg, f.extra, f.discount, f.total, f.note, id]);
  return getBooking(id);
});
route('PUT', '/api/bookings/:id/status', async ({ params, body }) => {
  const id = idOf(params);
  const cur = await one('SELECT * FROM bookings WHERE id=?', [id], 'Бронь не найдена');
  if (!STATUSES.includes(body.status)) throw bad('Неверный статус');
  if (body.status !== 'cancelled') await checkConflict(cur.hall_id, cur.date, cur.slot, id);
  await db.run('UPDATE bookings SET status=? WHERE id=?', [body.status, id]);
  return getBooking(id);
});
route('DELETE', '/api/bookings/:id', async ({ params }) => {
  const id = idOf(params);
  await db.run('DELETE FROM payments WHERE booking_id=?', [id]);
  await db.run('DELETE FROM bookings WHERE id=?', [id]);
  return { ok: true };
}, 'admin');

// ---------- payments ----------
route('POST', '/api/bookings/:id/payments', async ({ params, body, user }) => {
  const id = idOf(params);
  await one('SELECT 1 x FROM bookings WHERE id=?', [id], 'Бронь не найдена');
  const amount = num(body.amount, 'сумма', { min: 1 });
  const method = ['cash', 'card', 'transfer'].includes(body.method) ? body.method : 'cash';
  const date = isDate(body.date) ? body.date : todayStr();
  await db.run('INSERT INTO payments(booking_id,amount,method,date,note,created_by) VALUES(?,?,?,?,?,?)', [id, amount, method, date, txt(body.note, 200), user.id]);
  return getBooking(id);
});
route('DELETE', '/api/payments/:id', async ({ params }) => {
  const id = idOf(params);
  const p = await one('SELECT booking_id FROM payments WHERE id=?', [id], 'Платёж не найден');
  await db.run('DELETE FROM payments WHERE id=?', [id]);
  return getBooking(p.booking_id);
}, 'admin');

// ---------- expenses ----------
function expenseBody(b) {
  if (!isDate(b.date)) throw bad('Укажите дату');
  return [b.date, txt(b.category, 50) || 'Другое', num(b.amount, 'сумма', { min: 1 }), txt(b.note, 300)];
}
route('GET', '/api/expenses', ({ query }) => db.all('SELECT * FROM expenses WHERE substr(date,1,7)=? ORDER BY date DESC, id DESC', [monthOf(query.month)]), 'admin');
route('POST', '/api/expenses', ({ body }) => db.get('INSERT INTO expenses(date,category,amount,note) VALUES(?,?,?,?) RETURNING *', expenseBody(body)), 'admin');
route('DELETE', '/api/expenses/:id', async ({ params }) => { await db.run('DELETE FROM expenses WHERE id=?', [idOf(params)]); return { ok: true }; }, 'admin');

// ---------- finance / calendar / dashboard ----------
async function monthFinance(m) {
  const income = (await db.get('SELECT COALESCE(SUM(amount),0) s FROM payments WHERE substr(date,1,7)=?', [m])).s;
  const exp = (await db.get('SELECT COALESCE(SUM(amount),0) s FROM expenses WHERE substr(date,1,7)=?', [m])).s;
  const ev = await db.get("SELECT COUNT(*) c, COALESCE(SUM(total),0) s FROM bookings WHERE substr(date,1,7)=? AND status IN ('confirmed','done')", [m]);
  return { month: m, income, expenses: exp, profit: income - exp, events: ev.c, events_sum: ev.s };
}
route('GET', '/api/finance', async ({ query }) => {
  const m = monthOf(query.month);
  const payments = await db.all(`SELECT p.*, c.name client_name, b.date event_date FROM payments p
    JOIN bookings b ON b.id=p.booking_id JOIN clients c ON c.id=b.client_id
    WHERE substr(p.date,1,7)=? ORDER BY p.date DESC, p.id DESC`, [m]);
  return { ...(await monthFinance(m)), payments };
}, 'admin');
route('GET', '/api/calendar', ({ query }) => listBookings("substr(b.date,1,7)=? AND b.status!='cancelled'", [monthOf(query.month)]));
route('GET', '/api/dashboard', async ({ user }) => {
  const today = todayStr();
  const in30 = ymdIn(new Date(Date.now() + 30 * 864e5));
  const upcoming = await listBookings("b.date>=? AND b.date<=? AND b.status IN ('lead','confirmed')", [today, in30]);
  const debts = (await listBookings("b.status IN ('confirmed','done')")).filter((b) => b.total - b.paid > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    today,
    today_events: await listBookings("b.date=? AND b.status!='cancelled'", [today]),
    upcoming: upcoming.slice(0, 10),
    upcoming_count: upcoming.length,
    leads: (await db.get("SELECT COUNT(*) c FROM bookings WHERE status='lead' AND date>=?", [today])).c,
    debts: debts.slice(0, 8),
    debt_total: debts.reduce((s, b) => s + (b.total - b.paid), 0),
    month: user.role === 'admin' ? await monthFinance(today.slice(0, 7)) : null, // доходы видит только админ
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
route('GET', '/api/export/bookings.csv', async ({ query }) => {
  const rows = await listBookings('1=1', [], 'b.date DESC');
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const { head, SL, ST, EV } = CSV_TEXT[query.lang] || CSV_TEXT.ru;
  const lines = rows.map((b) => [b.date, SL[b.slot], b.hall_name, b.client_name, b.client_phone, EV[b.event_type] || b.event_type, ST[b.status], b.guests,
    b.price_per_guest, b.extra, b.discount, b.total, b.paid, b.total - b.paid, b.note].map(q).join(','));
  return { raw: '﻿' + [head.map(q).join(','), ...lines].join('\r\n'), type: 'text/csv; charset=utf-8', filename: 'bookings.csv' };
}, 'admin');
route('GET', '/api/backup', async () => {
  if (db.kind === 'sqlite') {
    const tmp = path.join(db.dataDir, `backup-${Date.now()}.db`);
    db.raw.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const buf = fs.readFileSync(tmp); fs.unlinkSync(tmp);
    return { raw: buf, type: 'application/octet-stream', filename: `toyxona-backup-${todayStr()}.db` };
  }
  // PostgreSQL: все данные одним JSON-файлом (без паролей и сессий)
  const dump = { created: nowStr(), version: 1 };
  dump.users = await db.all('SELECT id, username, name, role, active, phone, position, created_at, last_login FROM users ORDER BY id');
  for (const t of ['halls', 'clients', 'bookings', 'payments', 'expenses']) dump[t] = await db.all(`SELECT * FROM ${t} ORDER BY id`);
  return { raw: JSON.stringify(dump, null, 1), type: 'application/json; charset=utf-8', filename: `toyxona-backup-${todayStr()}.json` };
}, 'admin');

// ---------- HTTP ----------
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

async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  // на Vercel /api/* переписывается в /api/index?__path=*
  let pathname = url.pathname;
  if (url.searchParams.has('__path')) { pathname = '/api/' + url.searchParams.get('__path'); url.searchParams.delete('__path'); }
  if (!pathname.startsWith('/api/')) return serveStatic(req, res, decodeURIComponent(pathname));
  try {
    await ready();
    const r = routes.find((r) => r.method === req.method && r.re.test(pathname));
    if (!r) throw new HttpError(404, 'Не найдено');
    const ip = ON_VERCEL ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown' : req.socket.remoteAddress || 'local';
    const ctx = { req, params: r.re.exec(pathname).groups || {}, query: Object.fromEntries(url.searchParams),
      ip, body: {}, token: String(req.headers.authorization || '').replace(/^Bearer /, '') };
    if (r.auth) {
      const s = ctx.token && await db.get('SELECT u.id, u.username, u.name, u.role, s.expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND u.active=1', [ctx.token]);
      if (!s || s.expires < Date.now()) throw new HttpError(401, 'Требуется вход');
      if (r.auth === 'admin' && s.role !== 'admin') throw new HttpError(403, 'Недостаточно прав');
      ctx.user = s;
    }
    if (req.method === 'POST' || req.method === 'PUT') {
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 1e6) throw bad('Слишком большой запрос'); chunks.push(c); }
      try { ctx.body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; } catch { throw bad('Некорректный JSON'); }
      if (!ctx.body || typeof ctx.body !== 'object') ctx.body = {};
    }
    const out = await r.handler(ctx);
    if (out && out.raw !== undefined)
      return send(res, 200, out.raw, { 'Content-Type': out.type, 'Content-Disposition': `attachment; filename="${out.filename}"`, 'Cache-Control': 'no-store' });
    send(res, 200, JSON.stringify(out), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    send(res, status, JSON.stringify({ error: status === 500 ? 'Ошибка сервера' : e.message }), { 'Content-Type': 'application/json; charset=utf-8' });
  }
}

module.exports = { handler };

if (require.main === module) {
  ready().then(() => {
    http.createServer(handler).listen(PORT, () => console.log(`Toyxona CRM запущена: http://localhost:${PORT}  (база: ${db.kind === 'pg' ? 'PostgreSQL' : 'SQLite'})`));
  }).catch((e) => { console.error('Не удалось открыть базу:', e.message); process.exit(1); });
}
