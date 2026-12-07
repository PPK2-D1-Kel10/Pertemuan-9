/**
 * Idempotent Demo Readiness Script (Safe — NEVER deletes existing attendance/bills/history):
 * 1. Ensures active memberships for Aslab, Asprak, Praktikan on Lab Demo & Regular FSM Undip labs.
 * 2. Seeds 3 clean Demo Anywhere sessions for today (WIB):
 *    - On-time attendance session (open, future WIB start -> guaranteed on_time)
 *    - Late attendance simulation session (open, started 30 min ago -> guaranteed late + Rp5.000 fine)
 *    - Separate leave & Gemini AI session (scheduled, no prior leave conflict)
 * 3. Verifies existing verified 'paid' payment history & ensures 1 clean 'unpaid' Sandbox fine bill.
 *
 * Usage:
 *   node scripts/prepare-demo-besok.cjs
 */
'use strict';

const { requireFirebaseAdmin, p9Col, p9Doc, FieldValue } = require('./modules/firebaseAdminBackend.cjs');

function getTodayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

function getWibHhMm(dateObj) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dateObj);
  return `${parts.find((p) => p.type === 'hour').value}:${parts.find((p) => p.type === 'minute').value}`;
}

async function main() {
  const { db } = requireFirebaseAdmin();
  const now = new Date();
  const nowIso = now.toISOString();
  const todayWib = getTodayWib();
  const dateCompact = todayWib.replace(/-/g, '');

  const usersSnap = await p9Col(db, 'users').get();
  const byEmail = new Map();
  for (const d of usersSnap.docs) {
    const u = d.data() || {};
    if (u.email) byEmail.set(String(u.email).toLowerCase(), { uid: d.id, ...u });
  }
  const aslab = byEmail.get('aslab.demo@praktiku.undip.ac.id');
  const asprak = byEmail.get('asisten.demo@praktiku.undip.ac.id');
  const praktikan = byEmail.get('praktikan.demo@praktiku.undip.ac.id');
  if (!aslab || !asprak || !praktikan) {
    throw new Error('Akun demo Cloud tidak lengkap di /pertemuan9Data/app/users.');
  }

  // 1. Restore active memberships for all 3 roles
  const targetMemberships = [
    { labId: 'lab_demo_anywhere', labName: 'Lab Demo — Anywhere', courseId: 'course_ppk_s4_cloud', courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)', user: asprak, role: 'asprak', isDemo: true },
    { labId: 'lab_demo_anywhere', labName: 'Lab Demo — Anywhere', courseId: 'course_ppk_s4_cloud', courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)', user: praktikan, role: 'praktikan', isDemo: true },
    { labId: 'lab_ppk_cloud_a', labName: 'Lab Komputer A FSM', courseId: 'course_ppk_s4_cloud', courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)', user: asprak, role: 'asprak', isDemo: false },
    { labId: 'lab_ppk_cloud_a', labName: 'Lab Komputer A FSM', courseId: 'course_ppk_s4_cloud', courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)', user: praktikan, role: 'praktikan', isDemo: false },
    { labId: 'lab_ppk_cloud_b', labName: 'Lab Komputer B FSM', courseId: 'course_ppk_s4_cloud', courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)', user: asprak, role: 'asprak', isDemo: false },
  ];

  for (const item of targetMemberships) {
    const id = `${item.labId}_${item.user.uid}`;
    await p9Doc(db, 'labMemberships', id).set(
      {
        labId: item.labId,
        labName: item.labName,
        courseId: item.courseId,
        courseName: item.courseName,
        userUid: item.user.uid,
        userName: item.user.name || item.role,
        userEmail: item.user.email,
        nim: item.user.nim || '',
        role: item.role,
        status: 'active',
        isDemo: item.isDemo,
        labType: item.isDemo ? 'demo' : 'regular',
        assignedBy: aslab.uid,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    console.log(`[MEMBERSHIP ACTIVE] ${id}`);
  }

  // 2. Seed 3 clean Demo Anywhere sessions for today (WIB)
  const lateStart = new Date(now.getTime() - 30 * 60 * 1000);
  const lateEnd = new Date(now.getTime() + 90 * 60 * 1000);
  const baseDemoPolicy = {
    labId: 'lab_demo_anywhere',
    labName: 'Lab Demo — Anywhere',
    labLatitude: -7.048125,
    labLongitude: 110.440837,
    radiusMeters: 100,
    maxAccuracyMeters: 100,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    isDemo: true,
    labType: 'demo',
    capturedAt: nowIso,
  };

  const demoSessions = [
    {
      id: `demo_ontime_${dateCompact}`,
      practicumName: 'Demo Final — Presensi Tepat Waktu (Anywhere)',
      date: todayWib,
      startTime: '18:00',
      endTime: '20:00',
      scheduledStartAt: `${todayWib}T18:00:00+07:00`,
      status: 'open',
    },
    {
      id: `demo_late_${dateCompact}`,
      practicumName: 'Demo Final — Simulasi Keterlambatan & Denda',
      date: todayWib,
      startTime: getWibHhMm(lateStart),
      endTime: getWibHhMm(lateEnd),
      scheduledStartAt: lateStart.toISOString(),
      status: 'open',
    },
    {
      id: `demo_leave_${dateCompact}`,
      practicumName: 'Demo Final — Pengajuan Izin & Gemini AI',
      date: todayWib,
      startTime: '20:30',
      endTime: '22:00',
      scheduledStartAt: `${todayWib}T20:30:00+07:00`,
      status: 'scheduled',
    },
  ];

  for (const s of demoSessions) {
    await p9Doc(db, 'sessions', s.id).set(
      {
        classId: 'lab_demo_anywhere',
        className: 'Lab Demo — Anywhere',
        practicumName: s.practicumName,
        courseId: 'course_ppk_s4_cloud',
        labId: 'lab_demo_anywhere',
        assistantUid: asprak.uid,
        assistantName: asprak.name || 'Asprak Demo PPK',
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        scheduledStartAt: s.scheduledStartAt,
        status: s.status,
        isDemo: true,
        labType: 'demo',
        labName: 'Lab Demo — Anywhere',
        labLatitude: -7.048125,
        labLongitude: 110.440837,
        radiusMeters: 100,
        maxAccuracyMeters: 100,
        gracePeriodMinutes: 10,
        lateFineAmount: 5000,
        policySnapshot: baseDemoPolicy,
        updatedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    console.log(`[SESSION READY] ${s.id} (${s.status}) -> ${s.practicumName} [${s.date} ${s.startTime}-${s.endTime} WIB]`);
  }

  // 3. Check existing fineBills for praktikan.demo (NEVER overwrite verified paid bills!)
  const billsSnap = await p9Col(db, 'fineBills').where('studentUid', '==', praktikan.uid).get();
  const paidBills = billsSnap.docs.filter((d) => d.data().status === 'paid');
  const unpaidBills = billsSnap.docs.filter((d) => d.data().status === 'unpaid');
  console.log(`[BILLS CHECK] paid=${paidBills.length} unpaid=${unpaidBills.length}`);

  if (unpaidBills.length === 0) {
    const billId = `bill_demo_sandbox_${dateCompact}`;
    await p9Doc(db, 'fineBills', billId).set(
      {
        billId,
        sessionId: `demo_late_${dateCompact}`,
        attendanceId: `demo_late_${dateCompact}_${praktikan.uid}_seed`,
        courseId: 'course_ppk_s4_cloud',
        labId: 'lab_demo_anywhere',
        labName: 'Lab Demo — Anywhere',
        practicumName: 'Demo Final — Tagihan Denda Midtrans Sandbox',
        studentUid: praktikan.uid,
        studentName: praktikan.name || 'Praktikan Demo PPK',
        studentEmail: praktikan.email,
        studentId: praktikan.nim || '24060124130121',
        amount: 5000,
        lateDurationSeconds: 1200,
        gracePeriodMinutes: 10,
        status: 'unpaid',
        isDemo: true,
        labType: 'demo',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    console.log(`[BILL READY] Created clean unpaid Sandbox bill: ${billId} (Rp5.000)`);
  }

  console.log('DEMO_DATA_TODAY_WIB_READY_OK');
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
