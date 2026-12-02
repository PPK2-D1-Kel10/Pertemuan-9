import { DateField, ChoiceField } from '@/components/BookingFields';
import { LAB_ROOMS } from '@/utils/booking';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { AlertBanner, Button, Card, EmptyState, Input, Screen, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { ds } from '@/styles/dashboard';
import { addLabMembers, moveLabMember, saveLaboratories, recordFinePayment, subscribeLabData } from '@/services/laboratoryService';
import { downloadTemplate, pickCsv } from '@/services/csvFileService';
import { labColumns, laboratoryFromRow, memberColumns, parseCsv, periodBounds, type ImportRow } from '@/utils/labImport';
import type { FineRecord, Laboratory, LabMember } from '@/types/laboratory';
import { getSessionStatusLabel, type PracticumSession } from '@/types';

const blank = { name: '', location: '', latitude: '', longitude: '', radiusMeters: '100', graceMinutes: '10', fineAmount: '0' };
const labels: Record<string, string> = { name: 'Nama lab', location: 'Lokasi', latitude: 'Latitude', longitude: 'Longitude', radiusMeters: 'Radius (meter)', graceMinutes: 'Grace period (menit)', fineAmount: 'Denda terlambat (Rp)', uid: 'UID akun', classId: 'ID kelas asal' };
const rupiah = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

export default function AslabScreen() {
  const { isAslab } = useAuth();
  const [labs, setLabs] = useState<Laboratory[]>([]);
  const [members, setMembers] = useState<LabMember[]>([]);
  const [sessions, setSessions] = useState<PracticumSession[]>([]);
  const [payments, setPayments] = useState<{ id: string; amount: number; paidAt: { toDate: () => Date } }[]>([]);
  const [fines, setFines] = useState<FineRecord[]>([]);
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'dashboard' | 'labs' | 'members' | 'bulk'>('dashboard');
  const [period, setPeriod] = useState<'hari' | 'minggu' | 'bulan'>('hari');
  const [date, setDate] = useState(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
  const [course, setCourse] = useState(''); const [editing, setEditing] = useState<string>();
  const [form, setForm] = useState<Record<string, string>>(blank);
  const [labId, setLabId] = useState(''); const [role, setRole] = useState<'praktikan' | 'asisten'>('praktikan');
  const [uid, setUid] = useState(''); const [classId, setClassId] = useState('');
  const [moving, setMoving] = useState<LabMember | null>(null);
  const [kind, setKind] = useState<'laboratorium' | 'praktikan' | 'asprak'>('laboratorium');
  const [rows, setRows] = useState<ImportRow[]>([]);
  useEffect(() => {
    if (!isAslab) return;
    const fail = (e: Error) => setError(e.message);
    const unsub = [subscribeLabData<Laboratory>('laboratories', setLabs, fail), subscribeLabData<LabMember>('labMembers', setMembers, fail), subscribeLabData<PracticumSession>('sessions', setSessions, fail), subscribeLabData<FineRecord>('fines', setFines, fail), subscribeLabData<{ id: string; amount: number; paidAt: { toDate: () => Date } }>('finePayments', setPayments, fail)];
    return () => unsub.forEach(fn => fn());
  }, [isAslab]);
  async function act(fn: () => Promise<void>, success = '') {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); setNotice(success); } catch (e) { setError(e instanceof Error ? e.message : 'Operasi gagal.'); } finally { setBusy(false); }
  }
  let bounds: { start: number; end: number } | null = null;
  try { if (/^\d{4}-\d{2}-\d{2}$/.test(date)) bounds = periodBounds(date, period); } catch { /* Show validation below. */ }
  const inPeriod = (value: string) => { const time = Date.parse(value); return !!bounds && time >= bounds.start && time < bounds.end; };
  const filtered = sessions.filter(s => inPeriod(`${s.date}T${s.startTime}:00+07:00`)).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  const filteredFines = fines.filter(f => inPeriod(f.createdAt));
  const columns = kind === 'laboratorium' ? labColumns : memberColumns;
  const selectLab = <View style={ds.column}><Text style={ds.cardTitle}>{moving ? 'Pilih laboratorium tujuan' : 'Laboratorium tujuan'}</Text><View style={ds.wrap}>{labs.map(l => <Button key={l.id} label={`${l.id === labId ? '✓ ' : ''}${l.name} • ${l.course}`} variant={l.id === labId ? 'primary' : 'secondary'} disabled={busy} onPress={() => setLabId(l.id)} />)}</View>{!labs.length && <Text>Tambahkan laboratorium terlebih dahulu.</Text>}</View>;
  if (!isAslab) return <Screen title="Aslab"><EmptyState message="Halaman ini khusus role Aslab." /></Screen>;
  return <Screen title="Ruang Aslab • Sprint 4" subtitle="Kelola laboratorium, distribusi anggota, kebijakan presensi, kegiatan, dan denda.">
    <View style={ds.wrap}>{(['dashboard', 'labs', 'members', 'bulk'] as const).map(t => <Button key={t} label={{ dashboard: 'Dashboard', labs: 'Laboratorium', members: 'Distribusi anggota', bulk: 'Bulk insert' }[t]} variant={tab === t ? 'primary' : 'secondary'} onPress={() => setTab(t)} />)}</View>
    <AlertBanner type="error" message={error} /><AlertBanner type="success" message={notice} />
    {tab === 'dashboard' && <>
      <Card><Text style={ds.cardTitle}>{labs.length} Laboratorium • {new Set(members.filter(m => m.role === 'praktikan').map(m => m.uid)).size} Praktikan</Text><DateField label="Tanggal acuan (WIB)" value={date} onChange={setDate} allowPast /><View style={ds.wrap}>{(['hari', 'minggu', 'bulan'] as const).map(p => <Button key={p} label={p} variant={period === p ? 'primary' : 'secondary'} onPress={() => setPeriod(p)} />)}</View>{!bounds && <AlertBanner type="error" message="Masukkan tanggal yang valid." />}</Card>
      {labs.map(l => { const classIds = new Set(members.filter(m => m.labId === l.id).map(m => m.classId)); const activities = filtered.filter(s => classIds.has(s.classId)); return <Card key={l.id}><Text style={ds.cardTitle}>{l.name} • {l.course}</Text><Text>{l.location} ({l.latitude}, {l.longitude}) • Radius {l.radiusMeters} m</Text><StatusBadge status={activities.some(s => getSessionStatusLabel(s.status) === 'Berlangsung') ? 'Berlangsung' : activities.length ? 'Terjadwal / Riwayat' : 'Tidak ada kegiatan'} />{activities.map(s => <View key={s.id}><Text style={ds.small}>{s.className} • {s.date} {s.startTime}–{s.endTime} WIB</Text><StatusBadge status={getSessionStatusLabel(s.status)} /></View>)}</Card>; })}
      <Card><Text style={ds.cardTitle}>Pemasukan diterima: {rupiah(payments.filter(p => p.paidAt && inPeriod(p.paidAt.toDate().toISOString())).reduce((n, p) => n + p.amount, 0))}</Text>{payments.filter(p => p.paidAt && inPeriod(p.paidAt.toDate().toISOString())).map(p => <Text key={p.id}>{p.paidAt.toDate().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB ? {fines.find(f => f.id === p.id)?.studentName || p.id} ? {rupiah(p.amount)}</Text>)}</Card>
      {!labs.length && <EmptyState message="Belum ada laboratorium." />}
      <Card><Text style={ds.cardTitle}>Riwayat denda • {rupiah(filteredFines.reduce((n, f) => n + f.amount, 0))}</Text><Text style={ds.small}>Total tagihan pada periode kegiatan.</Text>{filteredFines.map(f => <View key={f.id}><Text>{f.createdAt} • {f.studentName} • {labs.find(l => l.id === f.labId)?.name || f.labId} • {f.lateMinutes} menit • {rupiah(f.amount)}</Text>{payments.some(p => p.id === f.id) ? <StatusBadge status="Lunas" /> : <Button label="Catat pembayaran diterima" disabled={busy} onPress={() => void act(() => recordFinePayment(f.id), 'Pembayaran dicatat.')} />}</View>)}{!filteredFines.length && <Text>Belum ada denda pada periode ini.</Text>}</Card>
    </>}
    {tab === 'labs' && <>
      <Card><Text style={ds.cardTitle}>{editing ? 'Ubah laboratorium' : 'Tambah laboratorium'}</Text><Input label="Mata kuliah (sama dengan nama praktikum pada kelas)" value={course} editable={!editing} onChangeText={setCourse} />{labColumns.map(k => k === 'name' ? <ChoiceField key={k} label="Nama lab" value={form.name} options={LAB_ROOMS.map(value => ({ value }))} onChange={name => setForm({ ...form, name })} /> : <Input key={k} label={labels[k]} value={form[k]} onChangeText={v => setForm({ ...form, [k]: v })} />)}<Text style={ds.small}>Denda tetap dikenakan satu kali jika lewat grace period. Nilai 0 menonaktifkan denda.</Text><Button label="Simpan laboratorium" loading={busy} onPress={() => void act(async () => { await saveLaboratories([laboratoryFromRow(form, course)], editing); setEditing(undefined); setForm(blank); }, 'Laboratorium tersimpan.')} />{editing && <Button label="Batal ubah" variant="secondary" onPress={() => { setEditing(undefined); setForm(blank); }} />}</Card>
      {labs.map(l => <Card key={l.id}><Text style={ds.cardTitle}>{l.name} • {l.course}</Text><Text>{l.location} • {l.radiusMeters} m • Toleransi {l.graceMinutes} menit</Text><Button label="Ubah" variant="secondary" onPress={() => { setEditing(l.id); setCourse(l.course); setForm(Object.fromEntries(labColumns.map(k => [k, String(l[k as keyof Laboratory])]))); }} /></Card>)}
    </>}
    {tab === 'members' && <>
      <Card>{selectLab}{moving ? <><Text>Pindahkan {moving.name}. Kelas dan jadwal asal tetap.</Text><Button label="Simpan perpindahan" loading={busy} disabled={!labId || moving.labId === labId} onPress={() => void act(async () => { await moveLabMember(moving, labId); setMoving(null); }, 'Anggota dipindahkan tanpa mengubah jadwal.')} /><Button label="Batal" variant="secondary" onPress={() => setMoving(null)} /></> : <><View style={ds.wrap}>{(['praktikan', 'asisten'] as const).map(r => <Button key={r} label={r === 'asisten' ? 'Asprak' : 'Praktikan'} variant={role === r ? 'primary' : 'secondary'} onPress={() => setRole(r)} />)}</View><Input label="UID akun yang sudah terdaftar" value={uid} onChangeText={setUid} /><Input label="ID kelas asal" value={classId} onChangeText={setClassId} /><Button label="Tambahkan anggota" loading={busy} disabled={!labId} onPress={() => void act(async () => { await addLabMembers(labId, role, [{ uid: uid.trim(), classId: classId.trim() }]); setUid(''); }, 'Anggota ditambahkan.')} /></>}</Card>
      {members.map(m => <Card key={m.id}><Text style={ds.cardTitle}>{m.name} • {m.role === 'asisten' ? 'Asprak' : 'Praktikan'}</Text><Text>{labs.find(l => l.id === m.labId)?.name} • Kelas: {m.classId}</Text><Button label="Pindahkan" variant="secondary" onPress={() => { setMoving(m); setLabId(''); }} /></Card>)}
    </>}
    {tab === 'bulk' && <>
      <Card><View style={ds.wrap}>{(['laboratorium', 'praktikan', 'asprak'] as const).map(k => <Button key={k} label={k} disabled={busy || rows.length > 0} variant={kind === k ? 'primary' : 'secondary'} onPress={() => setKind(k)} />)}</View>{kind === 'laboratorium' ? <Input label="Satu mata kuliah untuk semua baris" value={course} onChangeText={setCourse} /> : selectLab}<Text style={ds.small}>Unduh template, isi CSV, lalu unggah. UID harus milik akun dengan role yang sesuai. Maksimum 100 lab atau 8 anggota per penyimpanan.</Text><Button label="Unduh template CSV" disabled={busy} onPress={() => void act(() => downloadTemplate(kind, columns))} /><Button label="Unggah CSV" disabled={busy || rows.length > 0} onPress={() => void act(async () => { const text = await pickCsv(); if (text !== null) setRows(parseCsv(text, columns)); })} /></Card>
      {!!rows.length && <Card><Text style={ds.cardTitle}>Tinjau {rows.length} baris • {rows.filter(r => r.decision === 'accept').length} diterima</Text><ScrollView style={{ maxHeight: 480 }} nestedScrollEnabled>{rows.map((row, i) => <Card key={i}><Text>Baris {i + 1} • {row.decision}</Text>{columns.map(k => k === 'name' ? <ChoiceField key={k} label="Nama lab" value={row.values.name} disabled={busy} options={LAB_ROOMS.map(value => ({ value }))} onChange={name => setRows(rs => rs.map((r, j) => i === j ? { values: { ...r.values, name }, decision: 'pending' } : r))} /> : <Input key={k} label={labels[k]} value={row.values[k]} editable={!busy} onChangeText={v => setRows(rs => rs.map((r, j) => i === j ? { values: { ...r.values, [k]: v }, decision: 'pending' } : r))} />)}<View style={ds.wrap}><Button label="Accept" disabled={busy} onPress={() => setRows(rs => rs.map((r, j) => i === j ? { ...r, decision: 'accept' } : r))} /><Button label="Deny" disabled={busy} variant="danger" onPress={() => setRows(rs => rs.map((r, j) => i === j ? { ...r, decision: 'deny' } : r))} /></View></Card>)}</ScrollView><Button label="Simpan baris diterima" loading={busy} disabled={rows.some(r => r.decision === 'pending') || !rows.some(r => r.decision === 'accept')} onPress={() => void act(async () => { const accepted = rows.filter(r => r.decision === 'accept'); if (kind === 'laboratorium') await saveLaboratories(accepted.map(r => laboratoryFromRow(r.values, course))); else { if (!labId) throw new Error('Pilih laboratorium.'); await addLabMembers(labId, kind === 'asprak' ? 'asisten' : 'praktikan', accepted.map(r => ({ uid: r.values.uid.trim(), classId: r.values.classId.trim() }))); } setRows([]); }, 'Semua baris diterima berhasil disimpan.')} /><Button label="Batalkan impor" disabled={busy} variant="secondary" onPress={() => setRows([])} /></Card>}
    </>}
  </Screen>;
}
