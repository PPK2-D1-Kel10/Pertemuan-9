const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const { computeLateFine } = require('./modules/labPolicy.cjs');
const compiled = ts.transpileModule(fs.readFileSync('src/utils/labImport.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const scope = { exports: {} }; vm.runInNewContext(compiled, scope);
const { parseCsv, laboratoryFromRow, periodBounds, labColumns } = scope.exports;
assert.throws(() => periodBounds('2026-02-31', 'hari'));
const csv = '\uFEFF' + labColumns.join(',') + '\r\n"Lab, A","Gedung ""Utama""",-6,107,100,10,5000\r\n';
const rows = parseCsv(csv, labColumns);
assert.equal(rows[0].values.name, 'Lab, A');
assert.equal(rows[0].values.location, 'Gedung "Utama"');
assert.equal(rows[0].decision, 'pending');
assert.equal(laboratoryFromRow(rows[0].values, 'PPK').fineAmount, 5000);
assert.throws(() => laboratoryFromRow({ ...rows[0].values, latitude: '' }, 'PPK'));
assert.throws(() => laboratoryFromRow({ ...rows[0].values, radiusMeters: '-1' }, 'PPK'));
assert.throws(() => parseCsv('uid,classId\n"unfinished', ['uid', 'classId']));
assert.throws(() => parseCsv('wrong\na', ['uid', 'classId']));
assert.equal(parseCsv('uid,classId\nuser,', ['uid', 'classId'])[0].values.classId, '');
for (const [date, period, start, end] of [
  ['2026-12-01', 'hari', '2026-12-01', '2026-12-02'],
  ['2026-12-01', 'minggu', '2026-11-30', '2026-12-07'],
  ['2026-12-31', 'bulan', '2026-12-01', '2027-01-01'],
  ['2024-02-29', 'bulan', '2024-02-01', '2024-03-01'],
]) {
  const b = periodBounds(date, period);
  assert.equal(b.start, Date.parse(start + 'T00:00:00+07:00'));
  assert.equal(b.end, Date.parse(end + 'T00:00:00+07:00'));
}
const session = { date: '2026-12-01', startTime: '08:00' };
const lab = { graceMinutes: 10, fineAmount: 5000 };
assert.equal(computeLateFine(session, lab, Date.parse('2026-12-01T08:10:00+07:00')).amount, 0);
assert.equal(computeLateFine(session, lab, Date.parse('2026-12-01T08:10:01+07:00')).amount, 5000);
assert.equal(computeLateFine(session, lab, Date.parse('2026-12-01T07:59:00+07:00')).amount, 0);
assert.equal(computeLateFine(session, { ...lab, fineAmount: 0 }, Date.parse('2026-12-01T09:00:00+07:00')).amount, 0);
console.log('PASS: CSV review, configuration validation, WIB day/week/month boundaries, grace period and fine calculation.');
