import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AlertBanner, Button, Card, EmptyState, LoadingState, Screen, SessionCard } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { subscribeMyLabMemberships } from '@/services/labService';
import { createSession, openSession, subscribeSessions } from '@/services/sessionService';
import { ds } from '@/styles/dashboard';
import type { LabMembership, PracticumSession } from '@/types';
import { getSessionStatusLabel } from '@/types';

const filters = ['Semua', 'Belum Dibuka', 'Berlangsung', 'Selesai'] as const;

export default function ScheduleScreen() {
  const { user, profile, isPraktikan, isAsprak } = useAuth();
  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [memberships, setMemberships] = useState<LabMembership[]>([]);
  const [membershipsLoaded, setMembershipsLoaded] = useState(false);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [filter, setFilter] = useState<(typeof filters)[number]>('Semua');
  const [creatingDemo, setCreatingDemo] = useState(false);
  const [demoFeedback, setDemoFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    const unsubMem = subscribeMyLabMemberships(
      user.uid,
      (list) => {
        setMemberships(list);
        setMembershipsLoaded(true);
      },
      () => setMembershipsLoaded(true)
    );
    const unsubSess = subscribeSessions(
      (liveList) => {
        setSessions(liveList);
        setSessionsLoaded(true);
      },
      undefined,
      () => setSessionsLoaded(true)
    );
    return () => {
      unsubMem();
      unsubSess();
    };
  }, [user]);

  const activePraktikanLabIds = useMemo(
    () =>
      new Set(
        memberships
          .filter((m) => m.status === 'active' && m.role === 'praktikan')
          .map((m) => m.labId)
      ),
    [memberships]
  );

  const scopedSessions = useMemo(() => {
    if (!isPraktikan) return sessions;
    if (activePraktikanLabIds.size === 0) return [];
    return sessions.filter((s) => (s.labId ? activePraktikanLabIds.has(s.labId) : false));
  }, [isPraktikan, sessions, activePraktikanLabIds]);

  const filteredSessions = scopedSessions.filter((session) => {
    if (filter === 'Semua') return true;
    const label = getSessionStatusLabel(session.status);
    return label === filter;
  });

  const activeDemoAsprakMembership = useMemo(
    () =>
      memberships.find(
        (m) => m.status === 'active' && m.role === 'asprak' && m.labId === 'lab_demo_anywhere'
      ) || null,
    [memberships]
  );

  const handleQuickStartDemoSession = async () => {
    if (!user || !activeDemoAsprakMembership || creatingDemo) return;
    setCreatingDemo(true);
    setDemoFeedback(null);
    try {
      const now = new Date();
      const todayWib = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
      const wibParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(now);
      const h = Number(wibParts.find((p) => p.type === 'hour')?.value || '8');
      const m = Number(wibParts.find((p) => p.type === 'minute')?.value || '0');
      const startTotal = Math.min(23 * 60 + 40, h * 60 + m + 1);
      const endTotal = Math.min(23 * 60 + 55, startTotal + 60);
      const fmt = (mins: number) =>
        `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

      const newSessionId = await createSession({
        classId: activeDemoAsprakMembership.labId,
        className: activeDemoAsprakMembership.labName || 'Lab Demo — Anywhere',
        practicumName: `Sesi Demo Anywhere (${todayWib} ${fmt(startTotal)} WIB)`,
        courseId: activeDemoAsprakMembership.courseId,
        labId: activeDemoAsprakMembership.labId,
        assistantUid: user.uid,
        assistantName: profile?.name || 'Asprak Demo',
        date: todayWib,
        startTime: fmt(startTotal),
        endTime: fmt(endTotal),
      });
      await openSession(newSessionId);
      setDemoFeedback({
        type: 'success',
        message: `Sesi Demo Anywhere (${todayWib} ${fmt(startTotal)}-${fmt(endTotal)} WIB) berhasil dibuat dan langsung dibuka!`,
      });
    } catch (err: any) {
      setDemoFeedback({
        type: 'error',
        message: err?.message || 'Gagal membuat sesi demo cepat. Coba lagi atau pilih jam lain.',
      });
    } finally {
      setCreatingDemo(false);
    }
  };

  const loading = !sessionsLoaded || (isPraktikan && !membershipsLoaded);

  return (
    <Screen
      title="Jadwal Praktikum"
      subtitle="Hanya menampilkan sesi dari laboratorium yang terdaftar untuk akun Anda secara real-time."
    >
      {isAsprak && activeDemoAsprakMembership ? (
        <Card>
          <Text style={ds.cardTitle}>MODE DEMO — Lab Demo Anywhere</Text>
          <Text style={ds.small}>
            Buat dan buka sesi simulasi bebas lokasi dengan jadwal aktual WIB saat ini (tidak bergantung tanggal tetap yang kedaluwarsa).
          </Text>
          {demoFeedback ? <AlertBanner type={demoFeedback.type} message={demoFeedback.message} /> : null}
          <Button
            label="Buat & Buka Sesi Demo Sekarang (WIB)"
            onPress={handleQuickStartDemoSession}
            loading={creatingDemo}
            disabled={creatingDemo}
          />
        </Card>
      ) : null}
      <View style={ds.filters}>
        {filters.map((item) => (
          <Pressable
            key={item}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === item }}
            onPress={() => setFilter(item)}
            style={[ds.filter, filter === item && ds.filterActive]}
          >
            <Text style={[ds.filterText, filter === item && ds.filterActiveText]}>{item}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? <LoadingState message="Memuat jadwal praktikum..." /> : null}

      {!loading && isPraktikan && activePraktikanLabIds.size === 0 ? (
        <AlertBanner
          type="warning"
          message="Akun Anda belum ditempatkan pada laboratorium aktif mana pun. Hubungi Aslab untuk penempatan laboratorium."
        />
      ) : null}

      {!loading && filteredSessions.length ? (
        filteredSessions.map((session) => (
          <SessionCard
            key={session.id}
            session={{
              id: session.id,
              practicalName: session.practicumName,
              className: session.className,
              date: session.date,
              startTime: session.startTime,
              endTime: session.endTime,
              status: getSessionStatusLabel(session.status),
              labName: session.labName,
              radiusMeters: session.radiusMeters,
            }}
            onPress={() =>
              router.push({
                pathname: '/detail',
                params: { id: session.id },
              })
            }
          />
        ))
      ) : !loading ? (
        <EmptyState message="Tidak ada sesi praktikum pada laboratorium Anda untuk filter ini." />
      ) : null}
    </Screen>
  );
}
