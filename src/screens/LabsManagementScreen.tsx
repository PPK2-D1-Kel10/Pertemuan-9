import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BulkCsvImportPanel } from '@/components/BulkCsvImportPanel';
import { InteractiveMap } from '@/components/InteractiveMap';
import {
  AlertBanner,
  AppModal,
  Button,
  Card,
  EmptyState,
  Input,
  Screen,
  StatusBadge,
} from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import {
  bulkImportLaboratories,
  createCourse,
  createLaboratory,
  deleteLaboratory,
  subscribeCourses,
  subscribeLaboratories,
  updateLaboratory,
} from '@/services/labService';
import { requestAndGetCurrentLocation } from '@/services/locationService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { Course, Laboratory } from '@/types';
import {
  DEMO_DEFAULT_GRACE_PERIOD_MINUTES,
  DEMO_DEFAULT_LATE_FINE_AMOUNT,
  formatRupiah,
} from '@/utils/latenessAndFine';
import {
  DEFAULT_MAX_ACCURACY_METERS,
  DEFAULT_RADIUS_METERS,
  isLikelySwappedCoordinate,
  isLikelyUncalibratedDemoCoord,
  isValidCoordinate,
} from '@/utils/locationValidation';

export default function LabsManagementScreen() {
  const { user, profile, isAslab } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  const [labs, setLabs] = useState<Laboratory[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [detailLab, setDetailLab] = useState<Laboratory | null>(null);

  // Course modal
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [courseCode, setCourseCode] = useState('');
  const [courseName, setCourseName] = useState('');
  const [courseSemester, setCourseSemester] = useState('Ganjil 2026/2027');

  // Lab Add/Edit modal
  const [labModalOpen, setLabModalOpen] = useState(false);
  const [editingLab, setEditingLab] = useState<Laboratory | null>(null);
  const [labCode, setLabCode] = useState('');
  const [labName, setLabName] = useState('');
  const [locationName, setLocationName] = useState('');
  const [latText, setLatText] = useState('');
  const [lonText, setLonText] = useState('');
  const [radiusText, setRadiusText] = useState(String(DEFAULT_RADIUS_METERS));
  const [accText, setAccText] = useState(String(DEFAULT_MAX_ACCURACY_METERS));
  const [graceText, setGraceText] = useState(String(DEMO_DEFAULT_GRACE_PERIOD_MINUTES));
  const [fineText, setFineText] = useState(String(DEMO_DEFAULT_LATE_FINE_AMOUNT));
  const [isActive, setIsActive] = useState(true);

  const [locating, setLocating] = useState(false);
  const [pendingCoords, setPendingCoords] = useState<{ lat: number; lon: number; acc: number } | null>(null);
  const locationAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      locationAbortRef.current?.abort();
      locationAbortRef.current = null;
    };
  }, []);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    if (!user || !isAslab) return;
    const u1 = subscribeCourses((list) => {
      setCourses(list);
      if (list.length) {
        setSelectedCourseId((prev) => prev || list[0].id);
      }
    }, user.uid);
    const u2 = subscribeLaboratories(setLabs, user.uid);
    return () => {
      u1();
      u2();
    };
  }, [user, isAslab]);

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || null;
  const filteredLabs = useMemo(
    () => labs.filter((l) => !selectedCourseId || l.courseId === selectedCourseId),
    [labs, selectedCourseId]
  );

  const existingLabCodes = useMemo(
    () => new Set(filteredLabs.map((l) => l.labCode.trim().toUpperCase())),
    [filteredLabs]
  );

  if (!isAslab) {
    return (
      <Screen title="Manajemen Laboratorium" subtitle="Pengelolaan laboratorium oleh Aslab.">
        <EmptyState message="Halaman manajemen mata kuliah dan laboratorium hanya dapat diakses oleh Aslab." />
      </Screen>
    );
  }

  const openAddLab = () => {
    setEditingLab(null);
    setModalError('');
    setPendingCoords(null);
    setLabCode('');
    setLabName('');
    setLocationName('');
    setLatText('');
    setLonText('');
    setRadiusText(String(DEFAULT_RADIUS_METERS));
    setAccText(String(DEFAULT_MAX_ACCURACY_METERS));
    setGraceText(String(DEMO_DEFAULT_GRACE_PERIOD_MINUTES));
    setFineText(String(DEMO_DEFAULT_LATE_FINE_AMOUNT));
    setIsActive(true);
    setLabModalOpen(true);
  };

  const openEditLab = (lab: Laboratory) => {
    setEditingLab(lab);
    setModalError('');
    setPendingCoords(null);
    setLabCode(lab.labCode);
    setLabName(lab.name);
    setLocationName(lab.locationName);
    setLatText(String(lab.latitude));
    setLonText(String(lab.longitude));
    setRadiusText(String(lab.radiusMeters));
    setAccText(String(lab.maxAccuracyMeters));
    setGraceText(String(lab.gracePeriodMinutes));
    setFineText(String(lab.lateFineAmount));
    setIsActive(lab.isActive);
    setLabModalOpen(true);
  };

  const handleFetchMyLocation = async () => {
    locationAbortRef.current?.abort();
    const controller = new AbortController();
    locationAbortRef.current = controller;

    setLocating(true);
    setModalError('');
    setPendingCoords(null);
    try {
      const pos = await requestAndGetCurrentLocation({ signal: controller.signal });
      if (controller.signal.aborted) return;
      setPendingCoords({
        lat: Number(pos.latitude.toFixed(6)),
        lon: Number(pos.longitude.toFixed(6)),
        acc: Math.round(pos.accuracyMeters),
      });
    } catch (err: any) {
      if (err?.code === 'aborted') return;
      setModalError(err?.message || 'Gagal mengambil lokasi perangkat Anda.');
    } finally {
      if (locationAbortRef.current === controller) {
        locationAbortRef.current = null;
        setLocating(false);
      }
    }
  };

  const handleSaveCourse = async () => {
    setModalError('');
    setSaving(true);
    try {
      const newId = await createCourse({
        code: courseCode,
        name: courseName,
        semester: courseSemester,
        aslabUid: user?.uid || '',
        aslabName: profile?.name || 'Aslab',
      });
      setSelectedCourseId(newId);
      setCourseCode('');
      setCourseName('');
      setCourseModalOpen(false);
      setFeedback({ type: 'success', message: 'Mata kuliah berhasil ditambahkan.' });
    } catch (err: any) {
      setModalError(err?.message || 'Gagal menambah mata kuliah.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLab = async () => {
    setModalError('');
    if (!selectedCourseId && !editingLab) {
      setModalError('Pilih atau buat mata kuliah terlebih dahulu.');
      return;
    }
    const lat = Number(latText.trim());
    const lon = Number(lonText.trim());
    const radius = Number(radiusText.trim());
    const maxAcc = Number(accText.trim());
    const grace = Number(graceText.trim());
    const fine = Number(fineText.trim());

    if (isLikelySwappedCoordinate(lat, lon)) {
      setModalError(
        'Koordinat tampak tertukar antara Latitude dan Longitude (untuk Indonesia: Latitude sekitar -11..+6, Longitude sekitar 95..141). Periksa kembali sebelum menyimpan.'
      );
      return;
    }

    setSaving(true);
    try {
      if (editingLab) {
        await updateLaboratory(editingLab.id, {
          labCode,
          name: labName,
          locationName,
          latitude: lat,
          longitude: lon,
          radiusMeters: radius,
          maxAccuracyMeters: maxAcc,
          gracePeriodMinutes: grace,
          lateFineAmount: fine,
          isActive,
          aslabUid: user?.uid || editingLab.aslabUid,
        });
        setFeedback({ type: 'success', message: `Laboratorium ${labName} berhasil diperbarui.` });
      } else {
        await createLaboratory({
          labCode,
          courseId: selectedCourseId,
          courseName: activeCourse?.name || '',
          name: labName,
          locationName,
          latitude: lat,
          longitude: lon,
          radiusMeters: radius,
          maxAccuracyMeters: maxAcc,
          gracePeriodMinutes: grace,
          lateFineAmount: fine,
          aslabUid: user?.uid || '',
        });
        setFeedback({ type: 'success', message: `Laboratorium ${labName} berhasil dibuat.` });
      }
      setLabModalOpen(false);
    } catch (err: any) {
      setModalError(err?.message || 'Gagal menyimpan laboratorium.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLab = async (lab: Laboratory) => {
    try {
      await deleteLaboratory(lab.id);
      if (detailLab?.id === lab.id) setDetailLab(null);
      setFeedback({ type: 'success', message: `Laboratorium ${lab.name} telah dihapus.` });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Gagal menghapus laboratorium.' });
    }
  };

  return (
    <Screen
      title="Manajemen Laboratorium (Aslab)"
      subtitle="Kelola mata kuliah, konfigurasi titik lab, toleransi keterlambatan, nominal denda, serta Bulk Insert 1 — Laboratorium."
    >
      {feedback ? <AlertBanner type={feedback.type} message={feedback.message} /> : null}

      {/* Daftar Mata Kuliah */}
      <Card>
        <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Text style={ds.cardTitle}>Daftar Mata Kuliah ({courses.length})</Text>
          <Button
            label="+ Tambah Mata Kuliah"
            variant="secondary"
            onPress={() => {
              setModalError('');
              setCourseModalOpen(true);
            }}
          />
        </View>
        {courses.length ? (
          <View style={ds.filters}>
            {courses.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setSelectedCourseId(c.id)}
                style={[ds.filter, selectedCourseId === c.id && ds.filterActive]}
              >
                <Text style={[ds.filterText, selectedCourseId === c.id && ds.filterActiveText]}>
                  {c.code} — {c.name}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <EmptyState message="Belum ada mata kuliah. Tambahkan mata kuliah terlebih dahulu sebelum membuat laboratorium." />
        )}
      </Card>

      {/* Daftar Laboratorium + Single Insert */}
      <Card>
        <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <View style={ds.grow}>
            <Text style={ds.cardTitle}>
              Daftar Laboratorium {activeCourse ? `(${activeCourse.code})` : ''}
            </Text>
            <Text style={ds.small}>
              Nilai default demo (10 menit & Rp5.000) hanyalah contoh dan dapat dikonfigurasi per lab — bukan kebijakan resmi kampus.
            </Text>
          </View>
          <Button label="+ Tambah Lab (Single)" onPress={openAddLab} disabled={!selectedCourseId} />
        </View>

        {filteredLabs.length ? (
          filteredLabs.map((lab) => (
            <View
              key={lab.id}
              style={{
                paddingVertical: 12,
                borderBottomWidth: 1,
                borderBottomColor: academicTheme.border,
                gap: 6,
              }}
            >
              <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                <Text style={{ fontWeight: '700', color: academicTheme.text }}>
                  {lab.labCode} — {lab.name}
                </Text>
                <StatusBadge status={lab.isActive ? 'Hadir' : 'Ditolak'} />
              </View>
              <Text style={ds.small}>
                Lokasi: {lab.locationName} • Koordinat: {lab.latitude}, {lab.longitude}
              </Text>
              {isLikelyUncalibratedDemoCoord(lab.latitude, lab.longitude) ? (
                <AlertBanner
                  type="warning"
                  message="Koordinat lab ini masih memakai contoh demo Jakarta (-6.2, 106.8). Klik Edit & Kebijakan lalu pilih titik lokasi sebenarnya pada peta."
                />
              ) : null}
              <Text style={ds.small}>
                Radius: {lab.radiusMeters} m (Akurasi ≤ {lab.maxAccuracyMeters} m) • Grace: {lab.gracePeriodMinutes} mnt • Denda: {formatRupiah(lab.lateFineAmount)}
              </Text>
              <View style={ds.wrap}>
                <Button label="Detail" variant="secondary" onPress={() => setDetailLab(lab)} />
                <Button label="Edit & Kebijakan" variant="secondary" onPress={() => openEditLab(lab)} />
                <Button label="Hapus" variant="danger" onPress={() => handleDeleteLab(lab)} />
              </View>
            </View>
          ))
        ) : (
          <EmptyState message="Belum ada laboratorium pada mata kuliah ini. Gunakan Single Insert atau Bulk Insert CSV di bawah." />
        )}
      </Card>

      {/* BULK INSERT 1 — LABORATORIUM (TERPISAH) */}
      <BulkCsvImportPanel
        kind="laboratories"
        title="Bulk Insert 1 — Import CSV Laboratorium"
        subtitle={`Tambahkan banyak laboratorium sekaligus ke mata kuliah ${activeCourse ? `${activeCourse.code} (${activeCourse.name})` : '(pilih mata kuliah di atas)'}.`}
        existingKeys={existingLabCodes}
        disabled={!selectedCourseId}
        disabledReason="Pilih atau buat mata kuliah terlebih dahulu sebelum melakukan Bulk Insert Laboratorium."
        onConfirmImport={async (acceptedRows) => {
          const res = await bulkImportLaboratories(selectedCourseId, acceptedRows);
          return `Bulk Insert Laboratorium selesai: ${res.importedCount} disimpan, ${res.skippedCount} dilewati.`;
        }}
      />

      {/* Detail Modal */}
      <AppModal visible={!!detailLab} title={detailLab?.name || 'Detail Laboratorium'} onClose={() => setDetailLab(null)}>
        {detailLab ? (
          <View style={{ gap: 8 }}>
            <Text style={ds.small}>Kode Lab: {detailLab.labCode}</Text>
            <Text style={ds.small}>Lokasi / Ruangan: {detailLab.locationName}</Text>
            <Text style={ds.small}>Koordinat Titik Lab: {detailLab.latitude}, {detailLab.longitude}</Text>
            <Text style={ds.small}>Radius Presensi: {detailLab.radiusMeters} meter</Text>
            <Text style={ds.small}>Batas Akurasi GPS: {detailLab.maxAccuracyMeters} meter</Text>
            <Text style={ds.small}>Grace Period Keterlambatan: {detailLab.gracePeriodMinutes} menit</Text>
            <Text style={ds.small}>Nominal Denda (Integer IDR): {formatRupiah(detailLab.lateFineAmount)}</Text>
            <Text style={ds.small}>Status: {detailLab.isActive ? 'Aktif' : 'Nonaktif'}</Text>
            <InteractiveMap
              labLatitude={detailLab.latitude}
              labLongitude={detailLab.longitude}
              labName={detailLab.name}
              radiusMeters={detailLab.radiusMeters}
              height={240}
            />
            <AlertBanner
              type="info"
              message="Perubahan kebijakan lab hanya berlaku untuk sesi baru atau sesi yang belum dibuka. Sesi aktif menggunakan policySnapshot yang dibekukan saat Buka Sesi."
            />
          </View>
        ) : null}
      </AppModal>

      {/* Tambah Mata Kuliah Modal */}
      <AppModal visible={courseModalOpen} title="Tambah Mata Kuliah" onClose={() => setCourseModalOpen(false)}>
        {modalError ? <AlertBanner type="error" message={modalError} /> : null}
        <Input label="Kode Mata Kuliah" placeholder="Contoh: PPK-2026" value={courseCode} onChangeText={setCourseCode} />
        <Input label="Nama Mata Kuliah" placeholder="Contoh: Pemrograman Perangkat Khusus" value={courseName} onChangeText={setCourseName} />
        <Input label="Semester" value={courseSemester} onChangeText={setCourseSemester} />
        <Button label="Simpan Mata Kuliah" onPress={handleSaveCourse} loading={saving} disabled={saving} />
      </AppModal>

      {/* Tambah / Edit Lab Modal */}
      <AppModal
        visible={labModalOpen}
        title={editingLab ? 'Edit Laboratorium & Kebijakan Denda' : 'Tambah Laboratorium Baru'}
        onClose={() => {
          locationAbortRef.current?.abort();
          setLabModalOpen(false);
        }}
      >
        {modalError ? <AlertBanner type="error" message={modalError} /> : null}
        <Input label="Kode Laboratorium" placeholder="Contoh: LAB-RPL" value={labCode} onChangeText={setLabCode} editable={!editingLab} />
        <Input label="Nama Laboratorium" placeholder="Contoh: Lab Rekayasa Perangkat Lunak" value={labName} onChangeText={setLabName} />
        <Input label="Nama Lokasi / Ruangan" placeholder="Contoh: Gedung E Lt. 2 Ruang 201" value={locationName} onChangeText={setLocationName} />

        <Button
          label="Gunakan Lokasi Saya sebagai Titik Laboratorium"
          variant="secondary"
          onPress={handleFetchMyLocation}
          loading={locating}
          disabled={locating}
        />

        {pendingCoords ? (
          <View style={ds.infoBox}>
            <Text style={ds.infoText}>
              Koordinat terdeteksi: {pendingCoords.lat}, {pendingCoords.lon} (akurasi ±{pendingCoords.acc} m). Terapkan sebagai titik lab?
            </Text>
            <View style={[ds.wrap, { marginTop: 8 }]}>
              <Button
                label="Terapkan Koordinat Ini"
                onPress={() => {
                  setLatText(String(pendingCoords.lat));
                  setLonText(String(pendingCoords.lon));
                  setPendingCoords(null);
                }}
              />
              <Button label="Batal" variant="secondary" onPress={() => setPendingCoords(null)} />
            </View>
          </View>
        ) : null}

        <InteractiveMap
          labLatitude={isValidCoordinate(Number(latText.trim()), Number(lonText.trim())) ? Number(latText.trim()) : null}
          labLongitude={isValidCoordinate(Number(latText.trim()), Number(lonText.trim())) ? Number(lonText.trim()) : null}
          labName={labName || 'Titik Laboratorium'}
          radiusMeters={Number(radiusText.trim()) > 0 ? Number(radiusText.trim()) : DEFAULT_RADIUS_METERS}
          selectable
          onSelectLocation={({ latitude, longitude }) => {
            setLatText(String(latitude));
            setLonText(String(longitude));
          }}
          height={240}
        />

        {isLikelySwappedCoordinate(Number(latText.trim()), Number(lonText.trim())) ? (
          <AlertBanner
            type="error"
            message="Peringatan: Nilai Latitude dan Longitude kemungkinan tertukar."
          />
        ) : null}

        <Input label="Latitude (-90..90)" placeholder="-7.051900" value={latText} onChangeText={setLatText} keyboardType="numbers-and-punctuation" />
        <Input label="Longitude (-180..180)" placeholder="110.438100" value={lonText} onChangeText={setLonText} keyboardType="numbers-and-punctuation" />
        <Input label="Radius Presensi (meter, 10–5000)" value={radiusText} onChangeText={setRadiusText} keyboardType="numeric" />
        <Input label="Batas Akurasi Maksimal (meter, 5–500)" value={accText} onChangeText={setAccText} keyboardType="numeric" />
        <Input label="Grace Period Keterlambatan (menit, contoh demo: 10)" value={graceText} onChangeText={setGraceText} keyboardType="numeric" />
        <Input label="Nominal Denda Rupiah Integer (contoh demo: 5000 — bukan kebijakan resmi)" value={fineText} onChangeText={setFineText} keyboardType="numeric" />

        <Button label={editingLab ? 'Simpan Perubahan Lab' : 'Buat Laboratorium'} onPress={handleSaveLab} loading={saving} disabled={saving} />
      </AppModal>
    </Screen>
  );
}
