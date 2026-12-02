import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button } from '@/components/UI';
import { ds } from '@/styles/dashboard';
import { bookingTime, TIME_OPTIONS, todayWib } from '@/utils/booking';

export function useBookingClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(timer); }, []);
  return now;
}
export function ChoiceField({ label, value, options, onChange, disabled = false, onBlocked }: {
  label: string; value: string; options: { value: string; unavailable?: boolean; reason?: string }[];
  onChange: (value: string) => void; disabled?: boolean; onBlocked?: (reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return <View style={ds.column}>
    <Text style={ds.loginLabel}>{label}</Text>
    <Button label={`${value || 'Pilih'} ▾`} variant="secondary" disabled={disabled} onPress={() => setOpen(!open)} />
    {open && !disabled && <ScrollView nestedScrollEnabled style={{ maxHeight: 240 }}>
      {options.map(option => <Pressable key={option.value} accessibilityRole="button" accessibilityLabel={`${option.value}${option.unavailable ? `, ${option.reason || 'tidak tersedia'}` : ''}`} accessibilityState={{ disabled: !!option.unavailable, selected: value === option.value }} onPress={() => {
        if (option.unavailable) { onBlocked?.(option.reason || 'Pilihan tidak tersedia.'); return; }
        onChange(option.value); setOpen(false);
      }} style={[ds.filter, { marginBottom: 6 }, value === option.value && ds.filterActive, option.unavailable && { opacity: 0.45 }]}>
        <Text style={ds.small}>{option.value}{option.unavailable ? ` — ${option.reason || 'tidak tersedia'}` : ''}</Text>
      </Pressable>)}
    </ScrollView>}
  </View>;
}
export function DateField({ label, value, onChange, disabled = false, allowPast = false }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; allowPast?: boolean }) {
  const now = useBookingClock(); const today = todayWib(now);
  const [open, setOpen] = useState(false); const [month, setMonth] = useState(today.slice(0, 7));
  const first = new Date(`${month}-01T00:00:00Z`);
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  const changeMonth = (delta: number) => { const d = new Date(first); d.setUTCMonth(d.getUTCMonth() + delta); setMonth(d.toISOString().slice(0, 7)); };
  return <View style={ds.column}><Text style={ds.loginLabel}>{label}</Text><Button label={`${value || 'Pilih tanggal'} ▾`} disabled={disabled} variant="secondary" onPress={() => { setMonth(value && (allowPast || value >= today) ? value.slice(0, 7) : today.slice(0, 7)); setOpen(!open); }} />
    {open && !disabled && <View style={ds.column}>
      <View style={ds.wrap}><Button label="‹" variant="secondary" disabled={!allowPast && month <= today.slice(0, 7)} onPress={() => changeMonth(-1)} /><Text>{first.toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</Text><Button label="›" variant="secondary" onPress={() => changeMonth(1)} /></View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map(d => <Text key={d} style={{ width: '14.28%', textAlign: 'center' }}>{d}</Text>)}
        {Array.from({ length: offset + count }, (_, i) => { const day = i - offset + 1; const date = `${month}-${String(day).padStart(2, '0')}`; return day < 1 ? <View key={i} style={{ width: '14.28%' }} /> : <Pressable key={i} disabled={!allowPast && date < today} accessibilityRole="button" accessibilityLabel={date} accessibilityState={{ disabled: !allowPast && date < today, selected: value === date }} onPress={() => { onChange(date); setOpen(false); }} style={{ width: '14.28%', paddingVertical: 12, opacity: !allowPast && date < today ? 0.25 : 1, backgroundColor: value === date ? '#dbeafe' : 'transparent', borderRadius: 8 }}><Text style={{ textAlign: 'center' }}>{day}</Text></Pressable>; })}
      </View>
    </View>}
  </View>;
}
export function TimeField({ label, value, date, after, onChange, disabled }: { label: string; value: string; date: string; after?: string; onChange: (v: string) => void; disabled?: boolean }) {
  const now = useBookingClock();
  return <ChoiceField label={label} value={value} onChange={onChange} disabled={disabled} options={TIME_OPTIONS.map(time => ({ value: time, unavailable: !date || bookingTime(date, time) <= now || (!!after && time <= after), reason: after && time <= after ? 'harus setelah jam mulai' : 'sudah lewat' }))} />;
}
