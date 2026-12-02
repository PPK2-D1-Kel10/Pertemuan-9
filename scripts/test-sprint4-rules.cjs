// Run against an isolated Firestore emulator only; never accesses cloud Firebase.
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:8184/v1/projects/demo-sprint4/databases/(default)/documents';
const root = 'pertemuan8Data/app/';
const value = v => typeof v === 'number' ? { doubleValue: v } : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
const fields = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, value(v)]));
function token(uid) {
  const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'none', typ: 'JWT' })}.${enc({ sub: uid, user_id: uid, aud: 'demo-sprint4', iss: 'https://securetoken.google.com/demo-sprint4', iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+3600, firebase: { sign_in_provider: 'password' } })}.`;
}
async function request(path, data, uid = 'owner', method = 'PATCH') {
  const response = await fetch(`${base}/${root}${path}`, { method, headers: { Authorization: `Bearer ${uid === 'owner' ? uid : token(uid)}`, 'Content-Type': 'application/json' }, ...(data ? { body: JSON.stringify({ fields: fields(data) }) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function main() {
  const reset = await fetch('http://127.0.0.1:8184/emulator/v1/projects/demo-sprint4/databases/(default)/documents', { method: 'DELETE' });
  assert.equal(reset.status, 200);
  for (const [uid, role] of [['lab-admin', 'aslab'], ['assistant', 'asisten'], ['student', 'praktikan']]) assert.equal((await request(`users/${uid}`, { uid, role, name: uid, email: `${uid}@example.test` })).status, 200);
  const lab = { name: 'Lab A', course: 'PPK', location: 'Gedung A', latitude: -6, longitude: 107, radiusMeters: 100, graceMinutes: 10, fineAmount: 5000 };
  assert.equal((await request('laboratories/lab-a', lab, 'student')).status, 403);
  assert.equal((await request('laboratories/lab-a', lab, 'assistant')).status, 403);
  assert.equal((await request('laboratories/lab-a', lab, 'lab-admin')).status, 200);
  assert.equal((await request('laboratories/lab-b', { ...lab, name: 'Lab B' }, 'lab-admin')).status, 200);
  assert.equal((await request('laboratories/bad', { ...lab, radiusMeters: -1 }, 'lab-admin')).status, 403);
  assert.equal((await request('users/assistant', { role: 'aslab' }, 'assistant')).status, 403);
  await request('classes/class-a', { practicumName: 'PPK', assistantUid: 'assistant' });
  await request('sessions/session-a', { classId: 'class-a', date: '2026-12-01', startTime: '08:00', endTime: '10:00', status: 'open', assistantUid: 'assistant' });
  const member = { uid: 'student', classId: 'class-a', labId: 'lab-a', role: 'praktikan', name: 'Student', email: 'student@example.test' };
  assert.equal((await request('labMembers/class-a_student', member, 'lab-admin')).status, 200);
  const before = await request('sessions/session-a', null, 'owner', 'GET');
  assert.equal((await request('labMembers/class-a_student', { ...member, labId: 'lab-b' }, 'lab-admin')).status, 200);
  assert.deepEqual((await request('sessions/session-a', null, 'owner', 'GET')).data.fields, before.data.fields);
  assert.equal((await request('labMembers/class-a_student', { ...member, classId: 'changed' }, 'lab-admin')).status, 403);
  assert.equal((await request('labMembers/class-a_student', null, 'student', 'GET')).status, 200);
  assert.equal((await request('finePayments/missing', { amount: 5000, receivedBy: 'lab-admin' }, 'lab-admin')).status, 403);
  // Atomic attendance + fine write, matching the trusted backend transaction.
  const docName = suffix => `projects/demo-sprint4/databases/(default)/documents/${root}${suffix}`;
  const commit = await fetch(`${base}:commit`, { method: 'POST', headers: { Authorization: `Bearer ${token('assistant')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [
    { update: { name: docName('attendance/session-a_student'), fields: fields({ sessionId: 'session-a', studentUid: 'student', locationValidated: true, fineAmount: 5000 }) } },
    { update: { name: docName('fines/session-a_student'), fields: fields({ sessionId: 'session-a', studentUid: 'student', amount: 5000 }) } },
  ] }) });
  assert.equal(commit.status, 200, JSON.stringify(await commit.json()));
  const payment = await fetch(`${base}:commit`, { method: 'POST', headers: { Authorization: `Bearer ${token('lab-admin')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [{ update: { name: docName('finePayments/session-a_student'), fields: fields({ amount: 5000, receivedBy: 'lab-admin' }) }, updateTransforms: [{ fieldPath: 'paidAt', setToServerValue: 'REQUEST_TIME' }] }] }) });
  assert.equal(payment.status, 200, JSON.stringify(await payment.json()));
  assert.equal((await request('finePayments/session-a_student', { amount: 1, receivedBy: 'lab-admin' }, 'lab-admin')).status, 403);
  // Exercise the actual TypeScript service against the emulator with an Aslab identity.
  const { initializeApp, deleteApp } = require('firebase/app');
  const sdk = require('firebase/firestore');
  const app = initializeApp({ projectId: 'demo-sprint4', apiKey: 'emulator-only' }, 'sprint4-test');
  const db = sdk.getFirestore(app);
  sdk.connectFirestoreEmulator(db, '127.0.0.1', 8184, { mockUserToken: { sub: 'lab-admin' } });
  const fs = require('node:fs'); const ts = require('typescript'); const { Module } = require('node:module');
  function load(file) {
    const m = new Module(file, module); m.paths = module.paths;
    m.require = id => id === '@/config/firebase' ? { db, auth: { currentUser: { uid: 'lab-admin' } } } : id === '@/utils/labImport' ? load('src/utils/labImport.ts') : require(id);
    m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
    return m.exports;
  }
  try {
    const service = load('src/services/laboratoryService.ts');
    for (let i = 0; i < 8; i++) {
      await request(`users/bulk-${i}`, { uid: `bulk-${i}`, role: 'praktikan', name: `Bulk ${i}`, email: `bulk-${i}@example.test` });
    }
    await assert.rejects(service.addLabMembers('lab-a', 'praktikan', [{ uid: 'bulk-0', classId: 'class-a' }, { uid: 'missing-user', classId: 'class-a' }]));
    assert.equal((await request('labMembers/class-a_bulk-0', null, 'owner', 'GET')).status, 404);
    await service.addLabMembers('lab-a', 'praktikan', Array.from({ length: 8 }, (_, i) => ({ uid: `bulk-${i}`, classId: 'class-a' })));
    assert.equal((await request('enrollments/class-a_bulk-7', null, 'owner', 'GET')).status, 200);
    await assert.rejects(service.addLabMembers('lab-a', 'praktikan', [{ uid: 'bulk-0', classId: 'class-a' }]));
    await service.moveLabMember({ id: 'class-a_bulk-0', labId: 'lab-a' }, 'lab-b');
    assert.equal((await request('labMembers/class-a_bulk-0', null, 'owner', 'GET')).data.fields.labId.stringValue, 'lab-b');
  } finally { await sdk.terminate(db); await deleteApp(app); }
  console.log('PASS: Aslab authorization, role escalation denial, lab validation, member move preserving schedules, atomic fine and immutable payment.');
  console.log('PASS: actual service bulk transaction for 8 members, rollback on invalid row, duplicate rejection and member move.');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
