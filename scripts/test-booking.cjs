const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { Module } = require('node:module');

function load(file, overrides = {}) {
  const m = new Module(file, module);
  m.paths = module.paths;
  m.require = (id) =>
    overrides[id] ||
    (id.startsWith('@/') ? load(`src/${id.slice(2)}.ts`, overrides) : require(id));
  m._compile(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    file
  );
  return m.exports;
}

const util = load('src/utils/booking.ts');
const sample = { date: '2030-01-01', startTime: '08:00', endTime: '10:00', labName: util.LAB_ROOMS[0] };
assert.equal(util.todayWib(Date.parse('2026-12-01T18:00:00Z')), '2026-12-02');
assert.throws(() => util.validateBooking(sample, Date.parse('2030-01-01T08:00:00+07:00')));
assert.throws(() => util.validateBooking({ ...sample, date: '2030-02-30' }, 0));
assert.throws(() => util.validateBooking({ ...sample, endTime: '07:00' }, 0));
assert.throws(() => util.validateBooking({ ...sample, labName: 'Other Lab' }, 0));
// Dynamic P9 laboratory name accepted when explicitly passed via allowedRooms
assert.doesNotThrow(() =>
  util.validateBooking({ ...sample, labName: 'Lab PPK A (DEMO)' }, 0, ['Lab PPK A (DEMO)'])
);
assert.equal(util.overlaps(sample, { startTime: '10:00', endTime: '11:00' }), false);
assert.equal(util.overlaps(sample, { startTime: '09:00', endTime: '11:00' }), true);
assert.equal(util.roomUnavailable([{ ...sample, id: 'a' }], sample.date, '09:00', '11:00', sample.labName), true);
assert.equal(util.roomUnavailable([{ ...sample, id: 'a' }], sample.date, '09:00', '11:00', sample.labName, 'a'), false);
console.log('PASS: WIB dates, past/invalid times, room list, dynamic P9 rooms, overlap and adjacent intervals.');

async function integration() {
  const { initializeApp, deleteApp } = require('firebase/app');
  const sdk = require('firebase/firestore');
  const emuHost = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [host, portStr] = emuHost.split(':');
  const port = Number(portStr || 8080);
  const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'zerovaapp';
  const base = `http://${emuHost}/v1/projects/${projectId}/databases/(default)/documents`;
  const field = (value) =>
    typeof value === 'number'
      ? { doubleValue: value }
      : typeof value === 'boolean'
        ? { booleanValue: value }
        : { stringValue: String(value) };
  const seed = async (docPath, data) => {
    const r = await fetch(`${base}/pertemuan9Data/app/${docPath}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, field(v)])),
      }),
    });
    assert.equal(r.status, 200, `Seed failed for ${docPath}: ${r.status}`);
  };

  const prefix = `booking-${Date.now()}`;
  const labId = `${prefix}-lab`;
  await seed(`laboratories/${labId}`, {
    id: labId,
    labCode: 'LAB-BK',
    name: util.LAB_ROOMS[0],
    locationName: 'Ruang Test',
    aslabUid: `${prefix}-aslab`,
  });

  const clients = [];
  for (let i = 0; i < 2; i++) {
    const uid = `${prefix}-${i}`;
    await seed(`users/${uid}`, { uid, role: 'asprak', email: `${uid}@test.local`, name: `Asprak ${i}` });
    await seed(`labMemberships/${labId}_${uid}`, {
      id: `${labId}_${uid}`,
      labId,
      userUid: uid,
      role: 'asprak',
      status: 'active',
    });
    const app = initializeApp({ projectId, apiKey: 'emulator-only' }, uid);
    const db = sdk.getFirestore(app);
    sdk.connectFirestoreEmulator(db, host, port, { mockUserToken: { sub: uid } });
    const overrides = {
      '@/config/firebase': { db },
      '@/services/firestorePaths': {
        getP9Collection: (name) => sdk.collection(db, 'pertemuan9Data', 'app', name),
        getP9Doc: (name, id) => sdk.doc(db, 'pertemuan9Data', 'app', name, id),
      },
    };
    clients.push({ app, db, uid, service: load('src/services/bookingService.ts', overrides) });
  }

  const date = util.todayWib(Date.now() + 86400000 * 10);
  const data = {
    ...sample,
    date,
    labId,
    labLatitude: -6,
    labLongitude: 107,
    radiusMeters: 100,
    maxAccuracyMeters: 50,
    status: 'scheduled',
  };
  const ref = (client, name) => sdk.doc(client.db, 'pertemuan9Data/app/sessions', `${prefix}-${name}`);

  try {
    const outcomes = await Promise.allSettled(
      clients.map((c, i) =>
        c.service.saveBookedSession(ref(c, i), { ...data, assistantUid: c.uid }, false)
      )
    );
    assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(outcomes.find((r) => r.status === 'rejected').reason.message, util.ROOM_UNAVAILABLE);

    const winner = outcomes.findIndex((r) => r.status === 'fulfilled');
    const c = clients[winner];
    // Adjacent booking and a different room can coexist.
    await c.service.saveBookedSession(
      ref(c, 'adjacent'),
      { ...data, startTime: '10:00', endTime: '11:00', assistantUid: c.uid },
      false
    );
    await c.service.saveBookedSession(
      ref(c, 'other'),
      { ...data, labName: util.LAB_ROOMS[1], assistantUid: c.uid },
      false
    );
    await assert.rejects(
      c.service.saveBookedSession(ref(c, winner), { ...data, startTime: '09:00', endTime: '10:30' }, true),
      { message: util.ROOM_UNAVAILABLE }
    );
    await c.service.saveBookedSession(ref(c, winner), { ...data, startTime: '08:15', endTime: '09:45' }, true);
    await c.service.deleteBookedSession(ref(c, winner));

    const other = clients[1 - winner];
    await other.service.saveBookedSession(
      ref(other, 'released'),
      { ...data, assistantUid: other.uid },
      false
    );
    await seed(`sessions/${prefix}-legacy`, {
      ...data,
      startTime: '12:00',
      endTime: '14:00',
      assistantUid: c.uid,
    });
    await assert.rejects(
      c.service.saveBookedSession(
        ref(c, 'legacy-conflict'),
        { ...data, startTime: '13:00', endTime: '15:00', assistantUid: c.uid },
        false
      ),
      { message: util.ROOM_UNAVAILABLE }
    );
    console.log(
      'PASS: Pertemuan-9 simultaneous cross-user booking, adjacent/different rooms, edit conflicts, release on deletion and legacy conflict.'
    );
  } finally {
    for (const c of clients) {
      await sdk.terminate(c.db);
      await deleteApp(c.app);
    }
  }
}

if (process.argv.includes('--emulator')) {
  integration().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
