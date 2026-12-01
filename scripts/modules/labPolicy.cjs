function computeLateFine(session, lab, nowMs) {
  const start = Date.parse(`${session.date}T${session.startTime}:00+07:00`);
  if (!Number.isFinite(start)) throw new Error('Jadwal sesi tidak valid untuk perhitungan denda.');
  const grace = Number(lab.graceMinutes);
  const rate = Number(lab.fineAmount);
  if (!Number.isFinite(grace) || grace < 0 || !Number.isFinite(rate) || rate < 0) throw new Error('Kebijakan denda laboratorium tidak valid.');
  const lateMs = Math.max(0, nowMs - start - grace * 60000);
  return { lateMinutes: Math.ceil(lateMs / 60000), amount: lateMs > 0 ? rate : 0 };
}
module.exports = { computeLateFine };
