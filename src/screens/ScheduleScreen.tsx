import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AlertBanner, EmptyState, LoadingState, Screen, SessionCard } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { subscribeMyLabMemberships } from '@/services/labService';
import { subscribeSessions } from '@/services/sessionService';
import { ds } from '@/styles/dashboard';
import type { LabMembership, PracticumSession } from '@/types';
import { getSessionStatusLabel } from '@/types';

const filters = ['Semua', 'Belum Dibuka', 'Berlangsung', 'Selesai'] as const;

export default function ScheduleScreen() {
  const { user, isPraktikan } = useAuth();
  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [memberships, setMemberships] = useState<LabMembership[]>([]);
  const [membershipsLoaded, setMembershipsLoaded] = useState(false);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [filter, setFilter] = useState<(typeof filters)[number]>('Semua');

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

  const loading = !sessionsLoaded || (isPraktikan && !membershipsLoaded);

  return (
    <Screen
      title="Jadwal Praktikum"
      subtitle="Hanya menampilkan sesi dari laboratorium yang terdaftar untuk akun Anda secara real-time."
    >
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
