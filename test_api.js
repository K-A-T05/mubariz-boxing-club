// API test: register -> coach approval -> student login -> feed -> fees
const assert = require('assert');
const BASE = process.env.BASE || 'http://127.0.0.1:3456';
async function req(method, path, body, token) {
  const r = await fetch(BASE + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: r.status, j: await r.json().catch(() => ({})) };
}
function hash(s){let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return(h2>>>0).toString(16)+(h1>>>0).toString(16)}
(async () => {
  let r = await req('GET', '/api/health');
  assert(r.j.ok && r.j.app === 'mubariz-boxing-club', 'health');
  console.log('health', r.j);

  // student phone registers
  r = await req('POST', '/api/register', { name: 'Test Student', father: 'F', phone: '0700000000', username: 'student1', code: '1234', session: 'evening' });
  assert(r.status === 200, 'register ' + JSON.stringify(r));
  // cannot log in before approval
  r = await req('POST', '/api/login', { username: 'student1', code: '1234' });
  assert(r.status === 401 && /approval/.test(r.j.error), 'pre-approval blocked');

  // coach logs in, sees registration, approves (same doc change the app makes)
  r = await req('POST', '/api/login', { username: 'owner', code: 'owner123' });
  assert(r.status === 200, 'owner login');
  const ownerToken = r.j.token; let db = r.j.db, ver = r.j.version;
  assert(db.registrations.length === 1 && db.registrations[0].username === 'student1', 'coach sees registration');
  assert(db.settings.locationUrl === 'https://maps.app.goo.gl/6Y8KGGAuxguJtu2UA', 'location');
  assert(db.settings.sessions[1].hours === '1:00 PM' && /Tue & Fri OFF/.test(db.settings.sessions[1].days), 'schedule');
  const reg = db.registrations[0];
  const sid = 'MBC-0001';
  db.students.push({ id: sid, name: reg.name, father: reg.father, phone: reg.phone, session: reg.session, plan: 'Monthly', monthlyFee: 500, discount: 0, start: '2026-12-30', expiry: '2027-01-29', trainer: '', status: 'Active', notes: '', photo: '', regDate: '2026-12-30', createdBy: 'owner' });
  db.users.push({ id: 'u-student1', username: reg.username, codeHash: reg.codeHash, role: 'student', name: reg.name, studentId: sid });
  db.registrations = [];
  // second unpaid student for fee dashboard
  db.students.push({ id: 'MBC-0002', name: 'Unpaid One', father: '', phone: '', session: 'evening', plan: 'Monthly', monthlyFee: 500, status: 'Active', start: '2026-12-01', expiry: '2099-01-31', photo: '' });
  // coach feed post + fee payment (partial 300 of 500)
  const today = new Date().toISOString().slice(0, 10);
  db.feed.unshift({ id: 'post1', author: 'owner', authorName: 'Ustad Mubariz', caption: 'Training today!', media: '', type: 'text', likes: [], comments: [], savedBy: [], at: new Date().toISOString() });
  db.payments.push({ id: 'pay1', studentId: sid, amount: 300, date: today, status: 'CONFIRMED', method: 'Cash', receivedBy: 'owner' });
  // assistant with attendance only
  db.users.push({ id: 'u-asst', username: 'assistant1', codeHash: hash('asst123'), role: 'rep', name: 'Assistant One', studentId: null, perms: { attendance: true } });
  r = await req('PUT', '/api/db', { baseVersion: ver, db }, ownerToken);
  assert(r.status === 200, 'owner save ' + JSON.stringify(r.j)); ver = r.j.version;

  // student logs in on his phone, sees post + own fee only
  r = await req('POST', '/api/login', { username: 'student1', code: '1234' });
  assert(r.status === 200, 'student login after approval');
  const stuToken = r.j.token; let sdb = r.j.db;
  assert(sdb.students.length === 1 && sdb.students[0].id === sid, 'student sees only self');
  assert(sdb.feed.length === 1 && sdb.feed[0].caption === 'Training today!', 'student sees coach post');
  assert(sdb.payments.length === 1 && sdb.payments[0].amount === 300, 'student sees own payment');
  assert(!sdb.users.some(u => u.username === 'owner' && u.codeHash), 'owner hash not leaked');

  // student like/comment/save + profile photo + credential request
  sdb.feed[0].likes.push('student1');
  sdb.feed[0].savedBy.push('student1');
  sdb.feed[0].comments.push({ id: 'c1', by: 'student1', name: 'Test Student', text: 'Great coach!', at: new Date().toISOString() });
  sdb.students[0].photo = 'data:image/jpeg;base64,AAAA';
  sdb.credentialRequests = [{ id: 'cred1', userId: 'u-student1', name: 'Test Student', role: 'student', newUsername: 'student_one', newCodeHash: hash('9999'), status: 'pending', at: new Date().toISOString() }];
  r = await req('PUT', '/api/db', { baseVersion: r.j.version, db: sdb }, stuToken);
  assert(r.status === 200, 'student save');

  // coach sees like/comment/save, photo, credential request; fee dashboard numbers
  r = await req('GET', '/api/db?since=0', null, ownerToken);
  db = r.j.db; ver = r.j.version;
  const post = db.feed[0];
  assert(post.likes.includes('student1') && post.savedBy.includes('student1'), 'coach sees like+save');
  assert(post.comments.some(c => c.text === 'Great coach!'), 'coach sees comment');
  assert(db.students.find(s => s.id === sid).photo.startsWith('data:image'), 'profile photo synced');
  assert(db.credentialRequests.some(x => x.id === 'cred1' && x.status === 'pending'), 'credential request to coach');
  const mk = today.slice(0, 7);
  const expected = db.students.filter(s => s.status === 'Active').reduce((a, s) => a + s.monthlyFee, 0);
  const collected = db.payments.filter(p => p.status === 'CONFIRMED' && p.date.slice(0, 7) === mk).reduce((a, p) => a + p.amount, 0);
  assert(expected === 1000 && collected === 300 && expected - collected === 700, 'fee dashboard 1000/300/700');
  console.log('fee dashboard expected/collected/remaining:', expected, collected, expected - collected);

  // assistant without payments permission cannot change payments
  r = await req('POST', '/api/login', { username: 'assistant1', code: 'asst123' });
  assert(r.status === 200, 'assistant login');
  const asstToken = r.j.token; let adb = r.j.db;
  assert(adb.payments.length === 0, 'assistant cannot see payments');
  adb.payments.push({ id: 'payX', studentId: sid, amount: 9999, date: today, status: 'CONFIRMED' });
  r = await req('PUT', '/api/db', { baseVersion: ver, db: adb }, asstToken);
  assert(r.status === 403, 'assistant payment change blocked, got ' + r.status);

  // version conflict protection
  r = await req('PUT', '/api/db', { baseVersion: 1, db }, ownerToken);
  assert(r.status === 409, 'stale version conflict');

  console.log('ALL API TESTS PASS');
})().catch(e => { console.error(e); process.exit(1); });
