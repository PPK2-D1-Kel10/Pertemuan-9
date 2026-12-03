/**
 * Idempotent Migration Script:
 * 1. Migrates all regular P9 laboratories with legacy Jakarta dummy coordinates (-6.2, 106.8)
 *    to Gedung Departemen Informatika, FSM Universitas Diponegoro, Kampus Tembalang, Semarang
 *    (OpenStreetMap way/313703685: -7.048125, 110.440837, default radius 100m), backing up old fields.
 * 2. Preserves all lab IDs, memberships, assignments, bookings, attendance history, bills, and users.
 * 3. Closes legacy Jakarta demo session cleanly and creates a fresh Undip regular session.
 * 4. Creates/upserts dedicated `lab_demo_anywhere` ("Lab Demo — Anywhere") with explicit server-side
 *    `isDemo: true, labType: 'demo'`, separate demo memberships for Asprak & Praktikan demo accounts,
 *    and a non-expired ready-to-open demo session `sess_demo_anywhere_ready`.
 *
 * Usage:
 *   node scripts/migrate-undip-labs-and-demo.cjs --dry-run
 *   node scripts/migrate-undip-labs-and-demo.cjs --apply
 */
'use strict';

const fs = require('node:fs');
const { requireFirebaseAdmin, p9Col, p9Doc, FieldValue } = require('./modules/firebaseAdminBackend.cjs');

const UNDIP_INFORMATIKA = {
  latitude: -7.048125,
  longitude: 110.440837,
  radiusMeters: 100,
  maxAccuracyMeters: 100,
  source: 'OpenStreetMap way/313703685 (Gedung Teknik Informatika, FSM Undip, Tembalang, Semarang)',
  calibrationNote:
    'Titik pusat sementara Gedung Departemen Informatika FSM Undip (OSM way/313703685). Kalibrasi langsung tiap ruangan dapat dilakukan Aslab lewat peta.',
};

function isLegacyJakartaCoord(lat, lon) {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Math.abs(lat - -6.2) < 0.05 &&
    Math.abs(lon - 106.8) < 0.05
  );
}

function getTodayWibDate() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

async function resolveDemoUsers(db) {
  const usersSnap = await p9Col(db, 'users').get();
  const byEmail = new Map();
  for (const doc of usersSnap.docs) {
    const d = doc.data() || {};
    const email = String(d.email || '').trim().toLowerCase();
    if (email) byEmail.set(email, { uid: doc.id, ...d });
  }
  return {
    aslab: byEmail.get('aslab.demo@praktiku.undip.ac.id'),
    asprak: byEmail.get('asisten.demo@praktiku.undip.ac.id'),
    praktikan: byEmail.get('praktikan.demo@praktiku.undip.ac.id'),
  };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const mode = apply ? 'APPLY' : 'DRY-RUN';
  console.log(`=== MIGRASI LAB FSM UNDIP & LAB DEMO ANYWHERE (${mode}) ===`);

  const { db } = requireFirebaseAdmin();
  const nowIso = new Date().toISOString();
  const todayWib = getTodayWibDate();

  const demoUsers = await resolveDemoUsers(db);
  if (!demoUsers.aslab || !demoUsers.asprak || !demoUsers.praktikan) {
    throw new Error('Akun demo Cloud (aslab/asprak/praktikan) tidak lengkap di /pertemuan9Data/app/users.');
  }

  // 1. Migrate regular laboratories still using legacy Jakarta dummy coordinates
  const labsSnap = await p9Col(db, 'laboratories').get();
  const migratedLabs = [];
  for (const doc of labsSnap.docs) {
    const d = doc.data() || {};
    if (d.isDemo === true || d.labType === 'demo') continue;
    if (!isLegacyJakartaCoord(d.latitude, d.longitude)) {
      console.log(`[SKIP] ${doc.id} (${d.name}) sudah memiliki koordinat sah: ${d.latitude}, ${d.longitude}`);
      continue;
    }

    const locationLabel =
      doc.id === 'lab_ppk_cloud_a'
        ? 'Lab Komputer A — Gedung Departemen Informatika FSM Undip, Tembalang, Semarang'
        : doc.id === 'lab_ppk_cloud_b'
          ? 'Lab Komputer B — Gedung Departemen Informatika FSM Undip, Tembalang, Semarang'
          : `${d.name || doc.id} — Gedung Departemen Informatika FSM Undip, Tembalang, Semarang`;

    const patch = {
      latitude: UNDIP_INFORMATIKA.latitude,
      longitude: UNDIP_INFORMATIKA.longitude,
      radiusMeters: typeof d.radiusMeters === 'number' && d.radiusMeters >= 10 && d.radiusMeters <= 500 ? d.radiusMeters : UNDIP_INFORMATIKA.radiusMeters,
      locationName: locationLabel,
      labType: 'regular',
      isDemo: false,
      coordinateSource: UNDIP_INFORMATIKA.source,
      calibrationNote: UNDIP_INFORMATIKA.calibrationNote,
      previousLocationBackup: d.previousLocationBackup || {
        latitude: d.latitude,
        longitude: d.longitude,
        radiusMeters: d.radiusMeters ?? null,
        locationName: d.locationName ?? null,
        backedUpAt: nowIso,
      },
      updatedAt: nowIso,
    };

    migratedLabs.push({
      id: doc.id,
      name: d.name,
      oldCoords: [d.latitude, d.longitude],
      newCoords: [patch.latitude, patch.longitude],
      radiusMeters: patch.radiusMeters,
    });

    if (apply) {
      await doc.ref.set(patch, { merge: true });
    }
  }
  console.log('MIGRATED_REGULAR_LABS:', JSON.stringify(migratedLabs, null, 2));

  // 2. Close legacy Jakarta open session cleanly (without altering attendance history or policySnapshot)
  const oldSessRef = p9Doc(db, 'sessions', 'sess_cloud_demo_fine_01');
  const oldSessSnap = await oldSessRef.get();
  if (oldSessSnap.exists) {
    const sd = oldSessSnap.data() || {};
    if (sd.status === 'open' || sd.status === 'Berlangsung') {
      console.log(`[CLOSE LEGACY SESSION] sess_cloud_demo_fine_01 (date=${sd.date}, status=${sd.status})`);
      if (apply) {
        await oldSessRef.set(
          {
            status: 'closed',
            closedReason: 'Sesi demo lama (koordinat Jakarta) ditutup saat migrasi ke FSM Undip.',
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
    }
  }

  // Also ensure scheduled session `0ysq4JqVsybjMmt6j5Mv` (not yet opened, no policySnapshot) reflects Undip coords
  const schedSnap = await p9Col(db, 'sessions').where('status', '==', 'scheduled').get();
  for (const doc of schedSnap.docs) {
    const sd = doc.data() || {};
    if (isLegacyJakartaCoord(sd.labLatitude, sd.labLongitude)) {
      console.log(`[UPDATE SCHEDULED SESSION COORDS] ${doc.id} -> Undip FSM`);
      if (apply) {
        await doc.ref.set(
          {
            labLatitude: UNDIP_INFORMATIKA.latitude,
            labLongitude: UNDIP_INFORMATIKA.longitude,
            locationName: 'Lab Komputer A — Gedung Departemen Informatika FSM Undip, Tembalang, Semarang',
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
    }
  }

  // 3. Upsert dedicated Lab Demo — Anywhere
  const demoLabId = 'lab_demo_anywhere';
  const courseId = 'course_ppk_s4_cloud';
  const demoLabDoc = {
    labCode: 'LAB-DEMO',
    courseId,
    courseName: 'Praktikum Pengembangan Perangkat Lunak (DEMO Cloud)',
    name: 'Lab Demo — Anywhere',
    locationName: 'Mode Simulasi Bebas Lokasi (Pusat Referensi: Departemen Informatika FSM Undip)',
    latitude: UNDIP_INFORMATIKA.latitude,
    longitude: UNDIP_INFORMATIKA.longitude,
    radiusMeters: 100,
    maxAccuracyMeters: 100,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    isActive: true,
    labType: 'demo',
    isDemo: true,
    coordinateSource: UNDIP_INFORMATIKA.source,
    aslabUid: demoUsers.aslab.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  console.log(`[UPSERT DEMO LAB] ${demoLabId} (isDemo=true, labType=demo, aslabUid=${demoUsers.aslab.uid})`);
  if (apply) {
    await p9Doc(db, 'laboratories', demoLabId).set(demoLabDoc, { merge: true });
  }

  // 4. Separate Demo Memberships (Asprak + Praktikan demo accounts)
  const demoMemberships = [
    {
      id: `${demoLabId}_${demoUsers.asprak.uid}`,
      data: {
        labId: demoLabId,
        labName: demoLabDoc.name,
        courseId,
        courseName: demoLabDoc.courseName,
        userUid: demoUsers.asprak.uid,
        userName: demoUsers.asprak.name || 'Asprak Demo',
        userEmail: demoUsers.asprak.email,
        nim: demoUsers.asprak.nim || '24060121130001',
        role: 'asprak',
        status: 'active',
        isDemo: true,
        labType: 'demo',
        assignedBy: demoUsers.aslab.uid,
        assignedAt: nowIso,
        updatedAt: nowIso,
      },
    },
    {
      id: `${demoLabId}_${demoUsers.praktikan.uid}`,
      data: {
        labId: demoLabId,
        labName: demoLabDoc.name,
        courseId,
        courseName: demoLabDoc.courseName,
        userUid: demoUsers.praktikan.uid,
        userName: demoUsers.praktikan.name || 'Praktikan Demo',
        userEmail: demoUsers.praktikan.email,
        nim: demoUsers.praktikan.nim || '24060122140001',
        role: 'praktikan',
        status: 'active',
        isDemo: true,
        labType: 'demo',
        assignedBy: demoUsers.aslab.uid,
        assignedAt: nowIso,
        updatedAt: nowIso,
      },
    },
  ];
  for (const m of demoMemberships) {
    console.log(`[UPSERT DEMO MEMBERSHIP] ${m.id} (${m.data.role})`);
    if (apply) {
      await p9Doc(db, 'labMemberships', m.id).set(m.data, { merge: true });
    }
  }

  // 5. Ready-to-open non-expired Demo Session for Asprak (today WIB, 08:00-22:00)
  const demoSessId = 'sess_demo_anywhere_ready';
  const demoSessDoc = {
    classId: demoLabId,
    className: demoLabDoc.name,
    practicumName: 'Simulasi Presensi Terintegrasi — Mode Demo Anywhere',
    courseId,
    labId: demoLabId,
    assistantUid: demoUsers.asprak.uid,
    assistantName: demoUsers.asprak.name || 'Asprak Demo',
    date: todayWib,
    startTime: '08:00',
    endTime: '22:00',
    scheduledStartAt: `${todayWib}T08:00:00+07:00`,
    status: 'scheduled',
    labName: demoLabDoc.name,
    locationName: demoLabDoc.locationName,
    labLatitude: UNDIP_INFORMATIKA.latitude,
    labLongitude: UNDIP_INFORMATIKA.longitude,
    radiusMeters: 100,
    maxAccuracyMeters: 100,
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
    isDemo: true,
    labType: 'demo',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  console.log(`[UPSERT DEMO SESSION] ${demoSessId} (date=${todayWib}, status=scheduled, isDemo=true)`);
  if (apply) {
    await p9Doc(db, 'sessions', demoSessId).set(demoSessDoc, { merge: true });
  }

  console.log(`=== MIGRASI SELESAI (${mode}) ===`);
}

main().catch((err) => {
  console.error('MIGRATION_ERROR:', err.message);
  process.exit(1);
});
