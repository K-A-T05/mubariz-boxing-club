// MUBARIZ BOXING CLUB — LIVE server v4.6
// Every phone with this server URL in the app sees the same live data:
// student registers on his phone -> coach approves on his phone ->
// student logs in; coach posts -> students like/comment/save.
// Storage: Postgres if DATABASE_URL is set (recommended, permanent),
// else SQLite file (node:sqlite) or JSON file in DATA_DIR.
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');

// ---------- store ----------
let store;
async function initStore() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false }
    });
    await pool.query('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
    store = {
      kind: 'postgres',
      async read() { const r = await pool.query("SELECT v FROM kv WHERE k='db'"); return r.rows[0] ? JSON.parse(r.rows[0].v) : null; },
      async write(doc) { await pool.query("INSERT INTO kv(k,v) VALUES('db',$1) ON CONFLICT(k) DO UPDATE SET v=excluded.v", [JSON.stringify(doc)]); }
    };
    return;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(DATA_DIR, 'mubariz.db'));
    db.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
    const get = db.prepare('SELECT v FROM kv WHERE k=?');
    const set = db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v');
    store = { kind: 'sqlite',
      async read() { const r = get.get('db'); return r ? JSON.parse(r.v) : null; },
      async write(doc) { set.run('db', JSON.stringify(doc)); } };
  } catch (e) {
    const file = path.join(DATA_DIR, 'db.json');
    store = { kind: 'json-file',
      async read() { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } },
      async write(doc) { fs.writeFileSync(file + '.tmp', JSON.stringify(doc)); fs.renameSync(file + '.tmp', file); } };
  }
}

// same hash as the app so codes match on every phone
function hash(s) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16);
}

const DAYS = 'Sat, Sun, Mon, Wed, Thu — Tue & Fri OFF';
const SESSIONS0 = [
  { id: 'morning', en: 'Morning', ps: 'سهار', da: 'صبح', days: DAYS, hours: 'Closed for winter', capacity: 40, trainer: '' },
  { id: 'afternoon', en: 'Afternoon', ps: 'ماسپښين', da: 'بعد از ظهر', days: DAYS, hours: '1:00 PM', capacity: 40, trainer: '' },
  { id: 'evening', en: 'Evening', ps: 'ماښام', da: 'شام', days: DAYS, hours: '5:45 PM', capacity: 40, trainer: '' }
];
const PLANS0 = ['Monthly', 'Quarterly', 'Semi-Annual', 'Annual', 'Personal Training', 'Competition', 'Youth', 'Professional', 'Trial']
  .map((n, i) => ({ id: 'plan' + i, name: n, price: i === 0 ? 500 : 0, months: [1, 3, 6, 12, 1, 1, 1, 1, 0][i], active: true }));
const GALLERY0 = [['Competition', 'Competition day'], ['Coaches', 'Ustad Mubariz — heavy bag'], ['Athletes', 'Mubariz Boxing Club athletes'],
  ['Competitions', 'Hand raised in the ring'], ['Competitions', 'Victory in the ring'], ['Training Sessions', 'Club training session'],
  ['Competitions', 'Competition victory'], ['Athletes', 'Coach with athlete']]
  .map((c, i) => ({ id: 'club' + (i + 1), img: 'photo:club' + (i + 1), category: c[0], caption: c[1], published: true, featured: i === 2, at: '' }));

function seed() {
  return {
    v: 3,
    users: [{ id: 'u-owner', username: 'owner', codeHash: hash(process.env.OWNER_CODE || 'owner123'), role: 'owner', name: 'Ustad Mubariz', studentId: null }],
    students: [], registrations: [], payments: [], attendance: [], expenses: [], trainers: [],
    plans: JSON.parse(JSON.stringify(PLANS0)), inventory: [], progress: [], notifications: [], audit: [],
    gallery: JSON.parse(JSON.stringify(GALLERY0)), programs: [], events: [], announcements: [],
    feed: [], credentialRequests: [],
    counters: { student: 0, payment: 0, receipt: 0 },
    settings: {
      logo: 'photo:logo', banner: 'photo:hero', lang: 'en', clubName: 'MUBARIZ BOXING CLUB',
      headName: 'Ustad Mubariz', phone: '0773830967', whatsapp: '0773830967',
      facebook: 'https://www.facebook.com/share/1AY1vDspYY/', instagram: '', youtube: '', tiktok: '',
      address: 'Arzan Qimat, Salim Karwan, Zone 12, Kabul, Afghanistan', hours: '5:30 AM – 8:30 PM',
      monthlyFee: 500, admissionFee: 0, websiteUrl: '',
      locationUrl: 'https://maps.app.goo.gl/6Y8KGGAuxguJtu2UA',
      v4: true, v44: true, v45: true,
      sessions: JSON.parse(JSON.stringify(SESSIONS0))
    }
  };
}

let doc = null;
const clone = o => JSON.parse(JSON.stringify(o));
async function persist() { await store.write(doc); }

const sessions = new Map(); // token -> {userId, at}
function newToken(userId) {
  const t = crypto.randomBytes(32).toString('hex');
  sessions.set(t, { userId, at: Date.now() });
  return t;
}
function auth(req, res, next) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const s = sessions.get(t);
  if (!s) return res.status(401).json({ error: 'Please log in again.' });
  const user = doc.db.users.find(u => u.id === s.userId);
  if (!user) return res.status(401).json({ error: 'Account no longer exists.' });
  req.user = user; req.token = t; next();
}

const PERM_COLLECTIONS = {
  students: ['students', 'registrations'],
  attendance: ['attendance'],
  payments: ['payments'],
  gallery: ['gallery', 'feed'],
  announce: ['announcements'],
  programs: ['programs'],
  events: ['events'],
  reports: ['expenses', 'inventory', 'progress']
};
function can(user, p) {
  if (user.role === 'owner') return true;
  if (user.role !== 'rep') return false;
  return !!(user.perms && user.perms[p] === true);
}

// What each role may receive. Secrets (other people's code hashes) are stripped.
function viewFor(user) {
  const d = clone(doc.db);
  if (user.role === 'owner') return d;
  d.users.forEach(u => { if (u.id !== user.id) delete u.codeHash; });
  d.registrations.forEach(r => delete r.codeHash);
  d.credentialRequests = (d.credentialRequests || []).filter(r => r.userId === user.id);
  d.credentialRequests.forEach(r => delete r.newCodeHash);
  if (user.role === 'rep') {
    for (const [perm, cols] of Object.entries(PERM_COLLECTIONS)) {
      if (!can(user, perm)) cols.forEach(c => { if (c !== 'feed') d[c] = []; });
    }
    if (!can(user, 'reports')) d.audit = [];
    return d;
  }
  // student: own record only + public club content + feed
  const sid = user.studentId;
  d.students = d.students.filter(s => s.id === sid);
  d.payments = d.payments.filter(p => p.studentId === sid);
  d.attendance = d.attendance.filter(a => a.studentId === sid);
  d.progress = d.progress.filter(p => p.studentId === sid);
  d.users = d.users.filter(u => u.id === user.id);
  d.registrations = []; d.expenses = []; d.inventory = []; d.audit = [];
  d.gallery = (d.gallery || []).filter(g => g.published);
  d.programs = (d.programs || []).filter(x => x.published);
  d.events = (d.events || []).filter(x => x.published);
  d.notifications = d.notifications.filter(n => n.to === 'all' || n.to === sid || n.to === user.username || n.to === user.role);
  return d;
}

// Restore secrets that were stripped from the client's view before saving.
function restoreSecrets(incoming) {
  const byId = (arr, id) => (arr || []).find(x => x.id === id);
  (incoming.users || []).forEach(u => {
    const cur = byId(doc.db.users, u.id);
    if (cur && !u.codeHash) u.codeHash = cur.codeHash;
  });
  (incoming.registrations || []).forEach(r => {
    const cur = byId(doc.db.registrations, r.id);
    if (cur && !r.codeHash) r.codeHash = cur.codeHash;
  });
  (incoming.credentialRequests || []).forEach(r => {
    const cur = byId(doc.db.credentialRequests, r.id);
    if (cur && !r.newCodeHash) r.newCodeHash = cur.newCodeHash;
  });
}

// Merge a student's allowed changes into the real document.
function mergeStudent(user, incoming) {
  const db = doc.db, sid = user.studentId;
  // feed: own like/save membership + own new comments
  (incoming.feed || []).forEach(ip => {
    const p = (db.feed || []).find(x => x.id === ip.id);
    if (!p) return;
    p.likes = p.likes || []; p.savedBy = p.savedBy || []; p.comments = p.comments || [];
    const setMember = (arr, on) => {
      const i = arr.indexOf(user.username);
      if (on && i < 0) arr.push(user.username);
      if (!on && i >= 0) arr.splice(i, 1);
    };
    setMember(p.likes, (ip.likes || []).includes(user.username));
    setMember(p.savedBy, (ip.savedBy || []).includes(user.username));
    (ip.comments || []).forEach(c => {
      if (c.by === user.username && !p.comments.some(x => x.id === c.id)) p.comments.push(c);
    });
  });
  // own profile photo
  const inStudent = (incoming.students || []).find(s => s.id === sid);
  const myStudent = db.students.find(s => s.id === sid);
  if (inStudent && myStudent && typeof inStudent.photo === 'string') myStudent.photo = inStudent.photo;
  // credential requests: add own new, cancel own pending
  db.credentialRequests = db.credentialRequests || [];
  (incoming.credentialRequests || []).forEach(r => {
    if (r.userId !== user.id) return;
    const cur = db.credentialRequests.find(x => x.id === r.id);
    if (!cur) db.credentialRequests.unshift(r);
    else if (cur.status === 'pending' && r.status === 'cancelled') cur.status = 'cancelled';
  });
  // notification read flags
  (incoming.notifications || []).forEach(n => {
    const cur = db.notifications.find(x => x.id === n.id);
    if (cur && n.read) cur.read = true;
  });
  // audit: append own new entries
  (incoming.audit || []).forEach(a => {
    if (a.by === user.username && !db.audit.some(x => x.id === a.id)) db.audit.unshift(a);
  });
  db.audit = db.audit.slice(0, 500);
}

const app = express();
app.use(express.json({ limit: '30mb' })); // feed/gallery photos & short videos
app.use((req, res, next) => { // app (file://) calls the server cross-origin
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'mubariz-boxing-club', version: doc.version, storage: store.kind }));
app.get('/api/public', (req, res) => res.json({ settings: doc.db.settings, version: doc.version }));

app.post('/api/login', (req, res) => {
  const u = String(req.body.username || '').trim().toLowerCase();
  const c = String(req.body.code || '');
  const user = doc.db.users.find(x => x.username.toLowerCase() === u);
  if (!user) {
    const reg = doc.db.registrations.find(r => r.username.toLowerCase() === u);
    return res.status(401).json({ error: reg ? 'Your registration is waiting for admin approval.' : 'Wrong username or code.' });
  }
  if (user.codeHash !== hash(c)) return res.status(401).json({ error: 'Wrong username or code.' });
  const token = newToken(user.id);
  res.json({ token, user: clone(user), version: doc.version, db: viewFor(user) });
});

app.post('/api/logout', auth, (req, res) => { sessions.delete(req.token); res.json({ ok: true }); });

// Self-registration from any phone; coach approves in the app.
app.post('/api/register', async (req, res) => {
  const { name, father, phone, username, code, codeHash, session } = req.body || {};
  const user = String(username || '').trim().toLowerCase();
  const ch = codeHash ? String(codeHash) : (String(code || '').length >= 4 ? hash(String(code)) : '');
  if (!name || !user || !ch)
    return res.status(400).json({ error: 'Fill name, username and a code of 4+ characters' });
  if (doc.db.users.some(u => u.username.toLowerCase() === user) ||
      doc.db.registrations.some(r => r.username.toLowerCase() === user))
    return res.status(409).json({ error: 'That username is already taken' });
  doc.db.registrations.push({
    id: 'reg' + Date.now().toString(36) + Math.floor(Math.random() * 1e4),
    name: String(name), father: String(father || ''), phone: String(phone || ''),
    username: user, codeHash: ch, session: String(session || 'evening'), at: new Date().toISOString()
  });
  doc.db.notifications.unshift({ id: 'n' + Date.now().toString(36), at: new Date().toISOString(), to: 'owner', title: 'New registration', body: name + ' (' + user + ') is waiting for approval', read: false });
  doc.db.audit.unshift({ id: 'a' + Date.now().toString(36), at: new Date().toISOString(), by: user, action: 'REGISTER', detail: user });
  doc.version++; await persist();
  res.json({ ok: true, version: doc.version });
});

app.get('/api/db', auth, (req, res) => {
  const since = parseInt(req.query.since || '0', 10);
  if (since === doc.version) return res.json({ unchanged: true, version: doc.version });
  res.json({ version: doc.version, user: clone(req.user), db: viewFor(req.user) });
});

app.put('/api/db', auth, async (req, res) => {
  const { baseVersion, db } = req.body || {};
  if (!db || !db.settings || !Array.isArray(db.users)) return res.status(400).json({ error: 'Bad data' });
  restoreSecrets(db);

  if (req.user.role === 'student') {
    mergeStudent(req.user, db);
    doc.version++; await persist();
    return res.json({ ok: true, version: doc.version });
  }

  if (baseVersion !== doc.version)
    return res.status(409).json({ error: 'Data changed on another phone. Refreshed — please redo the last action.', version: doc.version, db: viewFor(req.user) });

  if (!db.users.some(u => u.role === 'owner'))
    return res.status(400).json({ error: 'Owner account cannot be removed.' });

  if (req.user.role === 'rep') {
    // Assistants: only sections the coach allowed may change.
    for (const [perm, cols] of Object.entries(PERM_COLLECTIONS)) {
      if (can(req.user, perm)) continue;
      for (const c of cols) {
        if (JSON.stringify(db[c] || []) !== JSON.stringify(doc.db[c] || []))
          return res.status(403).json({ error: 'No permission for ' + perm + '.', version: doc.version, db: viewFor(req.user) });
      }
    }
    // users/permissions/settings/credential approvals: coach only.
    // Assistant may only change own code and send own credential request.
    const ownIn = db.users.find(u => u.id === req.user.id);
    db.users = clone(doc.db.users);
    if (ownIn && ownIn.codeHash) db.users.find(u => u.id === req.user.id).codeHash = ownIn.codeHash;
    const lang = db.settings.lang;
    db.settings = clone(doc.db.settings);
    if (lang) db.settings.lang = lang;
    const serverReqs = clone(doc.db.credentialRequests || []);
    (db.credentialRequests || []).forEach(r => {
      if (r.userId === req.user.id && !serverReqs.some(x => x.id === r.id)) serverReqs.unshift(r);
      const cur = serverReqs.find(x => x.id === r.id);
      if (cur && cur.userId === req.user.id && cur.status === 'pending' && r.status === 'cancelled') cur.status = 'cancelled';
    });
    db.credentialRequests = serverReqs;
    // collections the assistant cannot see must not be wiped by their filtered view
    for (const [perm, cols] of Object.entries(PERM_COLLECTIONS)) {
      if (!can(req.user, perm)) cols.forEach(c => { if (c !== 'feed') db[c] = clone(doc.db[c] || []); });
    }
    if (!can(req.user, 'reports')) db.audit = clone(doc.db.audit || []);
  }

  // language is per-phone in the app; never let one phone flip everyone's
  db.settings.lang = doc.db.settings.lang || 'en';
  doc.db = db;
  doc.version++;
  await persist();
  res.json({ ok: true, version: doc.version });
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

(async () => {
  await initStore();
  doc = await store.read();
  if (!doc || !doc.db || !doc.db.settings) { doc = { version: 1, db: seed() }; await persist(); }
  // upgrade older server data in place
  const d = doc.db;
  if (!Array.isArray(d.feed)) d.feed = [];
  if (!Array.isArray(d.credentialRequests)) d.credentialRequests = [];
  if (!d.settings.locationUrl) d.settings.locationUrl = 'https://maps.app.goo.gl/6Y8KGGAuxguJtu2UA';
  console.log('Storage:', store.kind, '| data version:', doc.version);
  app.listen(PORT, () => console.log('MUBARIZ BOXING CLUB live server on port', PORT));
})().catch(e => { console.error(e); process.exit(1); });
