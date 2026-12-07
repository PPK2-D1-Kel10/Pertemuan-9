/**
 * Idempotent Demo Readiness Script (Safe — NEVER deletes existing attendance/bills/history):
 * Ensures the 3 Cloud demo accounts have active, properly isolated memberships on:
 *   - lab_demo_anywhere (Asprak + Praktikan active)
 *   - lab_ppk_cloud_a   (Asprak + Praktikan active)
 *   - lab_ppk_cloud_b   (Asprak active)
 * Usage:
 *   node scripts/prepare-demo-besok.cjs
 */
'use strict';

const { requireFirebaseAdmin, p9Col, p9Doc } = require('./modules/firebaseAdminBackend.cjs');

async function main() {
  const { db } = requireFirebaseAdmin();
  const nowIso = new Date().toISOString();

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

  const targetMemberships = [
    {
      labId: 'lab_demo_anywhere',
      labName: 'Lab Demo — Anywhere',
      courseId: 'course_ppk_s4_cloud',
      courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)',
      user: asprak,
      role: 'asprak',
      isDemo: true,
    },
    {
      labId: 'lab_demo_anywhere',
      labName: 'Lab Demo — Anywhere',
      courseId: 'course_ppk_s4_cloud',
      courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)',
      user: praktikan,
      role: 'praktikan',
      isDemo: true,
    },
    {
      labId: 'lab_ppk_cloud_a',
      labName: 'Lab Komputer A FSM',
      courseId: 'course_ppk_s4_cloud',
      courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)',
      user: asprak,
      role: 'asprak',
      isDemo: false,
    },
    {
      labId: 'lab_ppk_cloud_a',
      labName: 'Lab Komputer A FSM',
      courseId: 'course_ppk_s4_cloud',
      courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)',
      user: praktikan,
      role: 'praktikan',
      isDemo: false,
    },
    {
      labId: 'lab_ppk_cloud_b',
      labName: 'Lab Komputer B FSM',
      courseId: 'course_ppk_s4_cloud',
      courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)',
      user: asprak,
      role: 'asprak',
      isDemo: false,
    },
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
    console.log(`[ACTIVE] ${id} (${item.role}, demo=${item.isDemo})`);
  }

  console.log('DEMO_MEMBERSHIPS_RESTORED_OK');
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
