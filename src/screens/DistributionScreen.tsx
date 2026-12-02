import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BulkCsvImportPanel } from '@/components/BulkCsvImportPanel';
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
  bulkImportAsprak,
  bulkImportPraktikan,
  subscribeInvitationsByLabs,
  subscribeLaboratories,
  subscribeMembershipsByLabs,
  transferLabMembership,
} from '@/services/labService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { LabMembership, Laboratory, UserInvitation } from '@/types';

export default function DistributionScreen() {
  const { user, isAslab } = useAuth();
  const [labs, setLabs] = useState<Laboratory[]>([]);
  const [selectedLabId, setSelectedLabId] = useState('');
  const [memberships, setMemberships] = useState<LabMembership[]>([]);
  const [invitations, setInvitations] = useState<UserInvitation[]>([]);
  const [activeTab, setActiveTab] = useState<'praktikan' | 'asprak'>('praktikan');

  // Single insert form
  const [singleNim, setSingleNim] = useState('');
  const [singleName, setSingleName] = useState('');
  const [singleEmail, setSingleEmail] = useState('');
  const [singleSaving, setSingleSaving] = useState(false);

  // Transfer modal
  const [transferTarget, setTransferTarget] = useState<LabMembership | null>(null);
  const [destinationLabId, setDestinationLabId] = useState('');
  const [transferring, setTransferring] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!user || !isAslab) return;
    const unsub = subscribeLaboratories((list) => {
      setLabs(list);
      if (list.length) {
        setSelectedLabId((prev) => prev || list[0].id);
      }
    }, user.uid);
    return () => unsub();
  }, [user, isAslab]);

  const labIds = useMemo(() => labs.map((l) => l.id), [labs]);
  const labIdsKey = labIds.join(',');

  useEffect(() => {
    if (!user || !isAslab || !labIds.length) return;
    const u1 = subscribeMembershipsByLabs(labIds, setMemberships);
    const u2 = subscribeInvitationsByLabs(labIds, setInvitations);
    return () => {
      u1();
      u2();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isAslab, labIdsKey]);

  const currentLab = labs.find((l) => l.id === selectedLabId) || null;
  const activeMembersInLab = useMemo(
    () => memberships.filter((m) => m.labId === selectedLabId && m.status === 'active'),
    [memberships, selectedLabId]
  );

  const praktikanList = activeMembersInLab.filter((m) => m.role === 'praktikan');
  const asprakList = activeMembersInLab.filter((m) => m.role === 'asprak');

  const existingPraktikanEmails = useMemo(
    () => new Set(praktikanList.map((m) => m.userEmail.trim().toLowerCase())),
    [praktikanList]
  );
  const existingAsprakEmails = useMemo(
    () => new Set(asprakList.map((m) => m.userEmail.trim().toLowerCase())),
    [asprakList]
  );

  const pendingInvites = invitations.filter(
    (inv) => inv.labId === selectedLabId && inv.status === 'pending' && inv.role === activeTab
  );

  if (!isAslab) {
    return (
      <Screen title="Distribusi Pengguna" subtitle="Pengelolaan Praktikan dan Asprak.">
        <EmptyState message="Halaman distribusi dan perpindahan pengguna hanya dapat diakses oleh Aslab." />
      </Screen>
    );
  }

  const handleSingleInsert = async () => {
    if (!selectedLabId) {
      setFeedback({ type: 'error', message: 'Pilih laboratorium tujuan terlebih dahulu.' });
      return;
    }
    const cleanNim = singleNim.trim();
    const cleanName = singleName.trim();
    const cleanEmail = singleEmail.trim().toLowerCase();

    if (!cleanName || cleanName.length < 2) {
      setFeedback({ type: 'error', message: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(cleanEmail)) {
      setFeedback({ type: 'error', message: 'Format email tidak valid.' });
      return;
    }
    if (activeTab === 'praktikan' && cleanNim.length < 4) {
      setFeedback({ type: 'error', message: 'NIM Praktikan wajib diisi (minimal 4 karakter).' });
      return;
    }
    if (activeTab === 'asprak' && cleanNim && cleanNim.length < 4) {
      setFeedback({ type: 'error', message: 'Jika diisi, NIM Asprak minimal 4 karakter.' });
      return;
    }

    setFeedback(null);
    setSingleSaving(true);
    try {
      const row = { nim: cleanNim, nama: cleanName, email: cleanEmail };
      const res =
        activeTab === 'praktikan'
          ? await bulkImportPraktikan(selectedLabId, [row])
          : await bulkImportAsprak(selectedLabId, [row]);

      if (res.importedCount === 0 && res.skippedCount > 0) {
        const firstReason = res.skipped?.[0]?.reason || 'Data ditolak atau sudah terdaftar pada laboratorium ini.';
        setFeedback({
          type: 'error',
          message: `Gagal menambahkan ${activeTab === 'praktikan' ? 'Praktikan' : 'Asprak'}: ${firstReason}`,
        });
        return;
      }

      setSingleNim('');
      setSingleName('');
      setSingleEmail('');
      setFeedback({
        type: 'success',
        message: `${activeTab === 'praktikan' ? 'Praktikan' : 'Asprak'} berhasil diproses: ${res.linkedExistingCount} dikaitkan langsung, ${res.invitedCount} undangan pending${res.skippedCount > 0 ? `, ${res.skippedCount} dilewati` : ''}.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Gagal menambahkan anggota laboratorium.' });
    } finally {
      setSingleSaving(false);
    }
  };

  const handleConfirmTransfer = async () => {
    if (!transferTarget || !destinationLabId) return;
    setTransferring(true);
    setFeedback(null);
    try {
      await transferLabMembership({
        action: 'transfer',
        userUid: transferTarget.userUid,
        fromLabId: transferTarget.labId,
        toLabId: destinationLabId,
        role: transferTarget.role,
      });
      setFeedback({
        type: 'success',
        message: `${transferTarget.userName} berhasil dipindahkan secara transaksional. Riwayat presensi dan tagihan sebelumnya tetap utuh.`,
      });
      setTransferTarget(null);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Gagal memindahkan anggota.' });
    } finally {
      setTransferring(false);
    }
  };

  const handleRemoveAssignment = async (member: LabMembership) => {
    setFeedback(null);
    try {
      await transferLabMembership({
        action: 'remove',
        userUid: member.userUid,
        fromLabId: member.labId,
        role: member.role,
      });
      setFeedback({
        type: 'success',
        message: `Penugasan ${member.userName} pada ${member.labName || member.labId} telah dinonaktifkan dengan aman.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Gagal menghapus penugasan.' });
    }
  };

  const sameCourseTargetLabs = labs.filter(
    (l) => l.id !== transferTarget?.labId && (!transferTarget?.courseId || l.courseId === transferTarget.courseId)
  );

  return (
    <Screen
      title="Distribusi & Perpindahan Pengguna"
      subtitle="Kelola Praktikan (Bulk Insert 2) dan Asprak (Bulk Insert 3) secara terpisah, serta perpindahan transaksional antar laboratorium."
    >
      {feedback ? <AlertBanner type={feedback.type} message={feedback.message} /> : null}

      {/* Pilih Laboratorium */}
      <Card>
        <Text style={ds.cardTitle}>Pilih Laboratorium Tujuan</Text>
        {labs.length ? (
          <View style={ds.filters}>
            {labs.map((lab) => (
              <Pressable
                key={lab.id}
                onPress={() => setSelectedLabId(lab.id)}
                style={[ds.filter, selectedLabId === lab.id && ds.filterActive]}
              >
                <Text style={[ds.filterText, selectedLabId === lab.id && ds.filterActiveText]}>
                  {lab.labCode} — {lab.name}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <EmptyState message="Buat laboratorium terlebih dahulu di menu Laboratorium." />
        )}
      </Card>

      {/* Switcher Terpisah: Modul Praktikan vs Modul Asprak */}
      <View style={ds.filters}>
        <Pressable
          onPress={() => setActiveTab('praktikan')}
          style={[ds.filter, activeTab === 'praktikan' && ds.filterActive]}
        >
          <Text style={[ds.filterText, activeTab === 'praktikan' && ds.filterActiveText]}>
            Kelola Praktikan ({praktikanList.length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setActiveTab('asprak')}
          style={[ds.filter, activeTab === 'asprak' && ds.filterActive]}
        >
          <Text style={[ds.filterText, activeTab === 'asprak' && ds.filterActiveText]}>
            Kelola Asprak ({asprakList.length})
          </Text>
        </Pressable>
      </View>

      {/* Single Insert */}
      <Card>
        <Text style={ds.cardTitle}>
          {activeTab === 'praktikan' ? 'Tambah Praktikan (Single Insert)' : 'Tambah Asprak (Single Insert)'}
        </Text>
        <Text style={ds.small}>
          Email yang sudah terdaftar di Firebase langsung dikaitkan. Email baru masuk daftar undangan terverifikasi (tanpa membuat password bersama).
        </Text>
        <Input
          label={activeTab === 'praktikan' ? 'NIM (Wajib)' : 'NIM (Opsional untuk Asprak)'}
          placeholder="24060122140001"
          value={singleNim}
          onChangeText={setSingleNim}
        />
        <Input label="Nama Lengkap" placeholder="Nama mahasiswa / asisten" value={singleName} onChangeText={setSingleName} />
        <Input label="Email" placeholder="email@students.undip.ac.id" value={singleEmail} onChangeText={setSingleEmail} keyboardType="email-address" />
        <Button
          label={activeTab === 'praktikan' ? 'Tambahkan Praktikan ke Lab' : 'Tambahkan Asprak ke Lab'}
          onPress={handleSingleInsert}
          loading={singleSaving}
          disabled={!selectedLabId || singleSaving}
        />
      </Card>

      {/* BULK INSERT 2 (PRAKTIKAN) ATAU BULK INSERT 3 (ASPRAK) — TERPISAH */}
      {activeTab === 'praktikan' ? (
        <BulkCsvImportPanel
          key="bulk-praktikan"
          kind="praktikan"
          title="Bulk Insert 2 — Import CSV Praktikan"
          subtitle={`Import daftar Praktikan ke laboratorium ${currentLab?.name || '(pilih lab)'}.`}
          existingKeys={existingPraktikanEmails}
          disabled={!selectedLabId}
          disabledReason="Pilih laboratorium terlebih dahulu."
          onConfirmImport={async (acceptedRows) => {
            const res = await bulkImportPraktikan(selectedLabId, acceptedRows);
            if (res.importedCount === 0 && res.skippedCount > 0) {
              throw new Error(res.skipped?.[0]?.reason || 'Seluruh baris Praktikan dilewati oleh server.');
            }
            return `Bulk Insert Praktikan selesai: ${res.linkedExistingCount} dikaitkan langsung, ${res.invitedCount} undangan pending, ${res.skippedCount} dilewati.`;
          }}
        />
      ) : (
        <BulkCsvImportPanel
          key="bulk-asprak"
          kind="asprak"
          title="Bulk Insert 3 — Import CSV Asprak"
          subtitle={`Import & tugaskan daftar Asprak ke laboratorium ${currentLab?.name || '(pilih lab)'}.`}
          existingKeys={existingAsprakEmails}
          disabled={!selectedLabId}
          disabledReason="Pilih laboratorium terlebih dahulu."
          onConfirmImport={async (acceptedRows) => {
            const res = await bulkImportAsprak(selectedLabId, acceptedRows);
            if (res.importedCount === 0 && res.skippedCount > 0) {
              throw new Error(res.skipped?.[0]?.reason || 'Seluruh baris Asprak dilewati oleh server.');
            }
            return `Bulk Insert Asprak selesai: ${res.linkedExistingCount} ditugaskan langsung, ${res.invitedCount} undangan pending, ${res.skippedCount} dilewati.`;
          }}
        />
      )}

      {/* Daftar Anggota Aktif & Perpindahan */}
      <Card>
        <Text style={ds.cardTitle}>
          {activeTab === 'praktikan'
            ? `Daftar Praktikan Aktif (${praktikanList.length})`
            : `Daftar Asprak Bertugas (${asprakList.length})`}
        </Text>
        {(activeTab === 'praktikan' ? praktikanList : asprakList).length ? (
          (activeTab === 'praktikan' ? praktikanList : asprakList).map((m) => (
            <View
              key={m.id}
              style={{
                paddingVertical: 10,
                borderBottomWidth: 1,
                borderBottomColor: academicTheme.border,
                gap: 6,
              }}
            >
              <View style={[ds.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                <View style={ds.grow}>
                  <Text style={{ fontWeight: '700', color: academicTheme.text }}>
                    {m.userName} {m.nim ? `(${m.nim})` : ''}
                  </Text>
                  <Text style={ds.small}>{m.userEmail}</Text>
                </View>
                <StatusBadge status={m.role === 'asprak' ? 'Asprak' : 'Praktikan'} />
              </View>
              <View style={ds.wrap}>
                <Button
                  label="Pindahkan ke Lab Lain"
                  variant="secondary"
                  onPress={() => {
                    setTransferTarget(m);
                    const firstOther = labs.find(
                      (l) => l.id !== m.labId && (!m.courseId || l.courseId === m.courseId)
                    );
                    setDestinationLabId(firstOther?.id || '');
                  }}
                />
                <Button label="Hapus Penugasan" variant="danger" onPress={() => handleRemoveAssignment(m)} />
              </View>
            </View>
          ))
        ) : (
          <Text style={ds.small}>Belum ada anggota aktif pada laboratorium ini.</Text>
        )}
      </Card>

      {/* Undangan Pending */}
      {pendingInvites.length > 0 ? (
        <Card>
          <Text style={ds.cardTitle}>Undangan Pending ({pendingInvites.length})</Text>
          <Text style={ds.small}>
            Otomatis dikaitkan secara aman saat pemilik email menyelesaikan registrasi Firebase Auth.
          </Text>
          {pendingInvites.map((inv) => (
            <View
              key={inv.id}
              style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: academicTheme.border }}
            >
              <Text style={{ fontWeight: '700', color: academicTheme.text }}>
                {inv.name} ({inv.nim})
              </Text>
              <Text style={ds.small}>
                {inv.email} • Menunggu registrasi sebagai {inv.role}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      {/* Modal Perpindahan Transaksional */}
      <AppModal
        visible={!!transferTarget}
        title={`Pindahkan ${transferTarget?.role === 'asprak' ? 'Asprak' : 'Praktikan'}`}
        onClose={() => setTransferTarget(null)}
      >
        <Text style={ds.subtitle}>
          Pindahkan {transferTarget?.userName} dari {transferTarget?.labName || transferTarget?.labId} ke laboratorium lain dalam mata kuliah yang sama.
        </Text>
        <AlertBanner
          type="info"
          message="Perpindahan menggunakan transaksi Firestore atomik. Riwayat presensi, denda, dan jadwal sesi sebelumnya tidak akan diubah atau dihapus."
        />
        {sameCourseTargetLabs.length ? (
          <View style={{ gap: 8 }}>
            {sameCourseTargetLabs.map((l) => (
              <Pressable
                key={l.id}
                onPress={() => setDestinationLabId(l.id)}
                style={[ds.filter, destinationLabId === l.id && ds.filterActive]}
              >
                <Text style={[ds.filterText, destinationLabId === l.id && ds.filterActiveText]}>
                  {l.labCode} — {l.name}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <AlertBanner
            type="warning"
            message="Belum ada laboratorium tujuan lain dalam mata kuliah yang sama."
          />
        )}
        <Button
          label="Konfirmasi Perpindahan"
          onPress={handleConfirmTransfer}
          loading={transferring}
          disabled={!destinationLabId || transferring}
        />
      </AppModal>
    </Screen>
  );
}
