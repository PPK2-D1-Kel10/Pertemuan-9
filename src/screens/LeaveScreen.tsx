import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertBanner, AppModal, Button, Card, EmptyState, Icon, Input, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import {
  reviewLeaveRequest,
  submitLeaveRequest,
  subscribeAssistantLeaveRequests,
  subscribeStudentLeaveRequests,
} from '@/services/leaveService';
import { checkGeminiBackendHealth, type GeminiBackendHealth } from '@/services/aiService';
import { subscribeSessions } from '@/services/sessionService';
import { ds } from '@/styles/dashboard';
import { academicTheme } from '@/styles/theme';
import type { LeaveRequest, PracticumSession } from '@/types';

export default function LeaveScreen() {
  const { user, profile, isAssistant } = useAuth();

  // Student states
  const [studentTab, setStudentTab] = useState<'form' | 'history'>('history');
  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [studentLeaveList, setStudentLeaveList] = useState<LeaveRequest[]>([]);

  // Assistant states
  const [assistantLeaveList, setAssistantLeaveList] = useState<LeaveRequest[]>([]);
  const [filter, setFilter] = useState<'Semua' | 'pending' | 'approved' | 'rejected'>('Semua');
  const [reviewingItem, setReviewingItem] = useState<{ request: LeaveRequest; decision: 'approved' | 'rejected' } | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const [feedbackMessage, setFeedbackMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [geminiHealth, setGeminiHealth] = useState<GeminiBackendHealth>({ connected: false, model: null });

  // Verify live Gemini proxy health on laptop web (never claims connected unless verified)
  useEffect(() => {
    let active = true;
    if (!user) return;
    void checkGeminiBackendHealth().then((health) => {
      if (active) setGeminiHealth(health);
    });
    return () => {
      active = false;
    };
  }, [user]);

  // Subscribe to sessions for student dropdown
  useEffect(() => {
    if (!user) return;
    const unsub = subscribeSessions((list) => {
      setSessions(list);
      if (list.length) {
        setSelectedSessionId((prev) => prev || list[0].id);
      }
    });
    return () => unsub();
  }, [user]);

  // Subscribe to student's leave requests
  useEffect(() => {
    if (!user || isAssistant) return;
    const unsub = subscribeStudentLeaveRequests(user.uid, (list) => {
      setStudentLeaveList(list);
    });
    return () => unsub();
  }, [user, isAssistant]);

  // Subscribe to all leave requests for assistant
  useEffect(() => {
    if (!user || !isAssistant) return;
    const unsub = subscribeAssistantLeaveRequests((list) => {
      setAssistantLeaveList(list);
    });
    return () => unsub();
  }, [user, isAssistant]);

  // Submit leave request (Praktikan)
  const handleSubmit = async () => {
    setFeedbackMessage(null);
    if (!selectedSessionId) {
      setFeedbackMessage({ text: 'Pilih sesi praktikum terlebih dahulu.', type: 'error' });
      return;
    }
    if (!reason.trim()) {
      setFeedbackMessage({ text: 'Alasan izin wajib diisi.', type: 'error' });
      return;
    }

    const sessionObj = sessions.find((s) => s.id === selectedSessionId);
    if (!sessionObj) {
      setFeedbackMessage({ text: 'Sesi praktikum tidak ditemukan.', type: 'error' });
      return;
    }

    setSubmitting(true);
    try {
      await submitLeaveRequest({
        sessionId: sessionObj.id,
        classId: sessionObj.classId,
        courseId: sessionObj.courseId,
        labId: sessionObj.labId,
        practicumName: sessionObj.practicumName,
        className: sessionObj.className,
        sessionDate: sessionObj.date,
        studentUid: user?.uid || 'praktikan_uid',
        studentName: profile?.name || user?.displayName || 'Praktikan',
        studentEmail: user?.email || 'praktikan@praktiku.ac.id',
        reason: reason.trim(),
      });

      setReason('');
      setFeedbackMessage({
        text: 'Pengajuan izin berhasil dikirim ke Asprak. Izin yang disetujui tercatat sebagai excused_absence tanpa denda keterlambatan; AI hanya membantu klasifikasi.',
        type: 'success',
      });
      setStudentTab('history');
    } catch (err: any) {
      setFeedbackMessage({ text: err.message || 'Gagal mengajukan izin.', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  // Process assistant review decision via trusted backend (/api/leaves/review)
  const handleReviewDecision = async () => {
    if (!reviewingItem || !user) return;
    setActionLoading(true);
    try {
      await reviewLeaveRequest(
        reviewingItem.request.id,
        reviewingItem.decision,
        user.uid,
        reviewNotes.trim()
      );
      setFeedbackMessage({
        text:
          reviewingItem.decision === 'approved'
            ? 'Izin disetujui. Praktikan dicatat sebagai excused_absence tanpa denda keterlambatan.'
            : 'Pengajuan izin ditolak.',
        type: 'success',
      });
      setReviewingItem(null);
      setReviewNotes('');
    } catch (err: any) {
      setFeedbackMessage({ text: `Gagal memproses keputusan: ${err.message}`, type: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  // Helper for status badge
  const renderStatus = (status: string) => {
    if (status === 'approved') return <StatusBadge status="Diterima" />;
    if (status === 'rejected') return <StatusBadge status="Ditolak" />;
    return <StatusBadge status="Menunggu" />;
  };

  // Helper for honest Gemini status banner
  const renderGeminiStatusBanner = () => (
    <View style={[ds.badge, geminiHealth.connected ? ds.liveBadge : ds.pendingBadge]}>
      <Text style={[ds.badgeText, geminiHealth.connected && ds.liveText]}>
        {geminiHealth.connected && geminiHealth.model
          ? `✨ Gemini AI Terhubung (${geminiHealth.model}) — API Alternatif`
          : '✨ Gemini AI (Alternatif): Belum Terhubung'}
      </Text>
    </View>
  );

  // Helper for AI status badge
  const renderAIInfo = (req: LeaveRequest) => {
    if (req.aiStatus === 'pending') {
      return (
        <View style={[ds.badge, ds.pendingBadge]}>
          <Text style={ds.badgeText}>🤖 AI: Menunggu Analisis...</Text>
        </View>
      );
    }
    if (req.aiStatus === 'unavailable' || req.aiStatus === 'not_available') {
      return (
        <View style={{ gap: 4, marginTop: 4 }}>
          <View style={[ds.badge, ds.pendingBadge]}>
            <Text style={ds.badgeText}>🤖 AI: Simulasi Lokal / Belum Terhubung</Text>
          </View>
          {req.aiCategory ? (
            <Text style={ds.small}>Estimasi Pendukung: {req.aiCategory}</Text>
          ) : null}
          {req.aiExplanation ? <Text style={ds.small}>{req.aiExplanation}</Text> : null}
        </View>
      );
    }
    if (req.aiCategory) {
      const confPercent = req.aiConfidence ? `${Math.round(req.aiConfidence * 100)}%` : '';
      const isSimulated = req.aiCategory.includes('[SIMULASI LOKAL]');
      return (
        <View style={{ gap: 4, marginTop: 4 }}>
          <View style={[ds.badge, isSimulated ? ds.pendingBadge : ds.liveBadge]}>
            <Text style={[ds.badgeText, !isSimulated && ds.liveText]}>
              {isSimulated ? `🤖 ${req.aiCategory}` : `🤖 Gemini AI (Alternatif): ${req.aiCategory}`} {confPercent ? `(${confPercent})` : ''}
            </Text>
          </View>
          {req.aiExplanation ? <Text style={ds.small}>Penjelasan: {req.aiExplanation}</Text> : null}
        </View>
      );
    }
    return null;
  };

  // ================= ASSISTANT VIEW =================
  if (isAssistant) {
    const filteredAssistantList = assistantLeaveList.filter((item) => {
      if (filter === 'Semua') return true;
      return item.status === filter;
    });

    return (
      <Screen title="Pemeriksaan Izin" subtitle="Tinjau dan putuskan pengajuan izin praktikan secara real-time.">
        {renderGeminiStatusBanner()}
        <View style={ds.stats}>
          <View style={ds.stat}>
            <Text style={ds.statNumber}>{assistantLeaveList.length}</Text>
            <Text style={ds.statLabel}>Total Pengajuan</Text>
          </View>
          <View style={ds.stat}>
            <Text style={ds.statNumber}>{assistantLeaveList.filter((i) => i.status === 'pending').length}</Text>
            <Text style={ds.statLabel}>Menunggu Persetujuan</Text>
          </View>
          <View style={ds.stat}>
            <Text style={ds.statNumber}>{assistantLeaveList.filter((i) => i.status === 'approved').length}</Text>
            <Text style={ds.statLabel}>Disetujui</Text>
          </View>
        </View>

        {/* Filter chips */}
        <View style={ds.filters}>
          {(['Semua', 'pending', 'approved', 'rejected'] as const).map((chip) => {
            const label = chip === 'pending' ? 'Menunggu' : chip === 'approved' ? 'Diterima' : chip === 'rejected' ? 'Ditolak' : 'Semua';
            return (
              <Pressable
                key={chip}
                accessibilityRole="button"
                onPress={() => setFilter(chip)}
                style={[ds.filter, filter === chip && ds.filterActive]}
              >
                <Text style={[ds.filterText, filter === chip && ds.filterActiveText]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        {feedbackMessage ? (
          <AlertBanner
            type={feedbackMessage.type === 'success' ? 'success' : 'error'}
            message={feedbackMessage.text}
          />
        ) : null}

        {filteredAssistantList.length ? (
          filteredAssistantList.map((req) => (
            <Card key={req.id}>
              <View style={ds.sessionHeader}>
                <View style={ds.iconButton}>
                  <Icon name="person-outline" />
                </View>
                <View style={ds.grow}>
                  <Text style={ds.cardTitle}>{req.studentName}</Text>
                  <Text style={ds.small}>{req.studentEmail}</Text>
                </View>
                {renderStatus(req.status)}
              </View>

              <Text style={ds.small}>
                Sesi: {req.practicumName} - {req.className} ({req.sessionDate})
              </Text>

              <View style={ds.notice}>
                <Text style={[ds.noticeText, { fontWeight: '700' }]}>Alasan Izin:</Text>
                <Text style={ds.noticeText}>&quot;{req.reason}&quot;</Text>
              </View>

              {renderAIInfo(req)}

              {req.reviewNotes ? (
                <Text style={ds.small}>Catatan Asisten: {req.reviewNotes}</Text>
              ) : null}

              {req.status === 'pending' ? (
                <View style={ds.wrap}>
                  <Button
                    label="Terima Izin"
                    onPress={() => setReviewingItem({ request: req, decision: 'approved' })}
                  />
                  <Button
                    label="Tolak Izin"
                    variant="danger"
                    onPress={() => setReviewingItem({ request: req, decision: 'rejected' })}
                  />
                </View>
              ) : (
                <Text style={ds.small}>Keputusan telah tersimpan di Cloud Firestore.</Text>
              )}
            </Card>
          ))
        ) : (
          <EmptyState message="Tidak ada pengajuan izin dalam kategori ini." />
        )}

        {/* Confirmation & Review Notes Dialog Modal */}
        <AppModal
          visible={!!reviewingItem}
          title={reviewingItem?.decision === 'approved' ? 'Setujui Pengajuan Izin?' : 'Tolak Pengajuan Izin?'}
          onClose={() => setReviewingItem(null)}
        >
          <Text style={ds.subtitle}>
            Praktikan: {reviewingItem?.request.studentName} ({reviewingItem?.request.studentEmail})
          </Text>
          <Text style={ds.small}>Sesi: {reviewingItem?.request.practicumName}</Text>

          <Input
            label="Catatan Pemeriksaan (Opsional)"
            placeholder="Masukkan catatan untuk praktikan..."
            value={reviewNotes}
            onChangeText={setReviewNotes}
            multiline
          />

          <Button
            label={reviewingItem?.decision === 'approved' ? 'Konfirmasi Terima Izin' : 'Konfirmasi Tolak Izin'}
            variant={reviewingItem?.decision === 'approved' ? 'primary' : 'danger'}
            onPress={handleReviewDecision}
            loading={actionLoading}
            disabled={actionLoading}
          />
          <Button label="Batal" variant="secondary" onPress={() => setReviewingItem(null)} />
        </AppModal>
      </Screen>
    );
  }

  // ================= PRAKTIKAN VIEW =================
  return (
    <Screen title="Izin Praktikum" subtitle="Ajukan permohonan izin praktikum dan pantau status keputusan asisten.">
      {renderGeminiStatusBanner()}
      {/* Tab Switcher */}
      <View style={ds.filters}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setStudentTab('history')}
          style={[ds.filter, studentTab === 'history' && ds.filterActive]}
        >
          <Text style={[ds.filterText, studentTab === 'history' && ds.filterActiveText]}>
            Riwayat Izin ({studentLeaveList.length})
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setStudentTab('form')}
          style={[ds.filter, studentTab === 'form' && ds.filterActive]}
        >
          <Text style={[ds.filterText, studentTab === 'form' && ds.filterActiveText]}>+ Ajukan Izin Baru</Text>
        </Pressable>
      </View>

      {feedbackMessage ? (
        <AlertBanner
          type={feedbackMessage.type === 'success' ? 'success' : 'error'}
          message={feedbackMessage.text}
        />
      ) : null}

      {studentTab === 'form' ? (
        <Card>
          <Text style={ds.cardTitle}>Formulir Pengajuan Izin</Text>
          <Text style={ds.small}>
            Pilih sesi praktikum yang berhalangan hadir dan berikan alasan yang jelas. Sistem AI akan menganalisis alasan untuk membantu verifikasi asisten.
          </Text>

          {/* Session Selector */}
          <View style={ds.loginField}>
            <Text style={ds.loginLabel}>Pilih Sesi Praktikum:</Text>
            <View style={{ gap: 8, marginTop: 4 }}>
              {sessions.map((s) => {
                const selected = selectedSessionId === s.id;
                return (
                  <Pressable
                    key={s.id}
                    accessibilityRole="button"
                    onPress={() => setSelectedSessionId(s.id)}
                    style={[styles.sessionSelectCard, selected && styles.sessionSelected]}
                  >
                    <Text style={[styles.sessionSelectTitle, selected && { color: '#FFFFFF' }]}>
                      {s.practicumName} - {s.className}
                    </Text>
                    <Text style={[ds.small, selected && { color: academicTheme.primarySoft }]}>
                      Tanggal: {s.date} ({s.startTime} - {s.endTime} WIB) • Status: {s.status}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Input
            label="Alasan Tidak Hadir"
            placeholder="Jelaskan alasan izin Anda (misal: sakit demam rawat jalan, ada lomba mewakili kampus, dsb.)"
            value={reason}
            onChangeText={setReason}
            multiline
          />

          <Button
            label="Kirim Pengajuan Izin"
            onPress={handleSubmit}
            loading={submitting}
            disabled={submitting}
          />
        </Card>
      ) : (
        /* History list */
        studentLeaveList.length ? (
          studentLeaveList.map((req) => (
            <Card key={req.id}>
              <View style={ds.sessionHeader}>
                <View style={ds.iconButton}>
                  <Icon name="document-text-outline" />
                </View>
                <View style={ds.grow}>
                  <Text style={ds.cardTitle}>{req.practicumName}</Text>
                  <Text style={ds.small}>{req.className} / {req.sessionDate}</Text>
                </View>
                {renderStatus(req.status)}
              </View>

              <Text style={ds.subtitle}>Alasan: &quot;{req.reason}&quot;</Text>

              {renderAIInfo(req)}

              {req.reviewNotes ? (
                <Text style={ds.small}>Catatan Asisten: {req.reviewNotes}</Text>
              ) : null}

              <Text style={ds.small}>Diajukan pada: {req.submittedAt ? new Date(req.submittedAt).toLocaleString('id-ID') : '-'}</Text>
            </Card>
          ))
        ) : (
          <EmptyState message="Anda belum pernah mengajukan izin praktikum. Tekan '+ Ajukan Izin Baru' jika berhalangan hadir." />
        )
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sessionSelectCard: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: academicTheme.surfaceMuted,
    borderWidth: 1,
    borderColor: academicTheme.border,
  },
  sessionSelected: {
    backgroundColor: academicTheme.primary,
    borderColor: academicTheme.primaryHover,
  },
  sessionSelectTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: academicTheme.text,
    marginBottom: 4,
  },
});
