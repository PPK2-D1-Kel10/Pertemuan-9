const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { Module, createRequire } = require('node:module');

const projectRequire = createRequire(path.resolve(__dirname, '../package.json'));

function loadTypeScript(file) {
  const code = fs.readFileSync(file, 'utf8');
  const compiled = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(file, module);
  loaded.paths = Module._nodeModulePaths(path.dirname(file));
  loaded.require = (id) => {
    if (id.startsWith('@/')) {
      const targetPath = path.resolve(__dirname, '../src', id.slice(2));
      const resolved = fs.existsSync(`${targetPath}.ts`) ? `${targetPath}.ts` : `${targetPath}.tsx`;
      return loadTypeScript(resolved);
    }
    if (id.startsWith('.')) {
      const resolvedPath = path.resolve(path.dirname(file), id);
      const withExt = fs.existsSync(`${resolvedPath}.ts`)
        ? `${resolvedPath}.ts`
        : fs.existsSync(`${resolvedPath}.tsx`)
          ? `${resolvedPath}.tsx`
          : resolvedPath;
      return loadTypeScript(withExt);
    }
    return projectRequire(id);
  };
  loaded._compile(compiled, file);
  return loaded.exports;
}

const lateness = loadTypeScript(path.join(__dirname, '../src/utils/latenessAndFine.ts'));
const csvUtil = loadTypeScript(path.join(__dirname, '../src/utils/csvBulkImport.ts'));
const midtransMapper = loadTypeScript(path.join(__dirname, '../src/utils/midtransMapper.ts'));
const midtransSvc = require('./modules/midtransPaymentService.cjs');

const results = [];
function runCase(id, name, fn) {
  try {
    fn();
    results.push({ id, status: 'PASS' });
    console.log(`[PASS] ${id}: ${name}`);
  } catch (err) {
    results.push({ id, status: 'FAIL', error: err.message });
    console.error(`[FAIL] ${id}: ${name} -> ${err.message}`);
  }
}

console.log('=== UNIT TEST PERTEMUAN 9 / SPRINT 4 (GRACE PERIOD, DENDA, 3 BULK CSV, MIDTRANS) ===\n');

const sessionStartMs = lateness.parseJakartaDateTimeToMs('2026-12-01', '08:00:00');

runCase('P9-U01', '07:59:59 WIB = tepat waktu (on_time), tanpa denda', () => {
  const res = lateness.evaluatePunctuality({
    scheduledStartAtMs: sessionStartMs,
    checkedInAtMs: lateness.parseJakartaDateTimeToMs('2026-12-01', '07:59:59'),
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
  });
  assert.equal(res.punctualityStatus, 'on_time');
  assert.equal(res.lateDurationSeconds, 0);
  assert.equal(res.shouldCreateBill, false);
});

runCase('P9-U02', '08:00:00 WIB = tepat waktu (on_time), tanpa denda', () => {
  const res = lateness.evaluatePunctuality({
    scheduledStartAtMs: sessionStartMs,
    checkedInAtMs: lateness.parseJakartaDateTimeToMs('2026-12-01', '08:00:00'),
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
  });
  assert.equal(res.punctualityStatus, 'on_time');
  assert.equal(res.shouldCreateBill, false);
});

runCase('P9-U03', '08:10:00 WIB (tepat pada batas grace period 10 menit) = tepat waktu, tanpa denda', () => {
  const res = lateness.evaluatePunctuality({
    scheduledStartAtMs: sessionStartMs,
    checkedInAtMs: lateness.parseJakartaDateTimeToMs('2026-12-01', '08:10:00'),
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
  });
  assert.equal(res.punctualityStatus, 'on_time');
  assert.equal(res.lateDurationSeconds, 0);
  assert.equal(res.shouldCreateBill, false);
});

runCase('P9-U04', '08:10:01 WIB (terlambat 1 detik) = late + tagihan Rp5.000', () => {
  const res = lateness.evaluatePunctuality({
    scheduledStartAtMs: sessionStartMs,
    checkedInAtMs: lateness.parseJakartaDateTimeToMs('2026-12-01', '08:10:01'),
    gracePeriodMinutes: 10,
    lateFineAmount: 5000,
  });
  assert.equal(res.punctualityStatus, 'late');
  assert.equal(res.lateDurationSeconds, 1);
  assert.equal(res.shouldCreateBill, true);
  assert.equal(res.fineAmountSnapshot, 5000);
});

runCase('P9-U05', 'Validasi nominal Rupiah integer (menolak desimal & negatif) dan formatRupiah', () => {
  assert.equal(lateness.isValidRupiahInteger(5000), true);
  assert.equal(lateness.isValidRupiahInteger(0), true);
  assert.equal(lateness.isValidRupiahInteger(5000.5), false);
  assert.equal(lateness.isValidRupiahInteger(-1000), false);
  assert.equal(lateness.formatRupiah(5000), 'Rp5.000');
  assert.equal(lateness.formatRupiah(150000), 'Rp150.000');
});

runCase('P9-U06', 'Periode Asia/Jakarta (day/week/month) menghasilkan batas konsisten', () => {
  const refMs = Date.parse('2026-12-02T10:00:00+07:00'); // Rabu, 2 Des 2026
  const day = lateness.getJakartaPeriodBounds('day', refMs);
  const week = lateness.getJakartaPeriodBounds('week', refMs);
  const month = lateness.getJakartaPeriodBounds('month', refMs);
  assert.equal(day.startDate, '2026-12-02');
  assert.equal(day.endDate, '2026-12-02');
  assert.equal(week.startDate, '2026-11-30'); // Senin
  assert.equal(week.endDate, '2026-12-06'); // Minggu
  assert.equal(month.startDate, '2026-12-01');
  assert.equal(month.endDate, '2026-12-31');
});

runCase('P9-U07', 'Tiga template CSV terpisah (laboratories, praktikan, asprak) valid dan bisa diunduh', () => {
  for (const kind of ['laboratories', 'praktikan', 'asprak']) {
    const content = csvUtil.generateCsvTemplateContent(kind);
    assert.ok(content.startsWith('\uFEFF'), `Template ${kind} harus ber-UTF-8 BOM`);
    const parsed = csvUtil.parseBulkCsvText(kind, content);
    assert.equal(parsed.parseError, null);
    assert.ok(parsed.rows.length >= 2);
    assert.ok(parsed.rows.every((r) => r.isValid));
  }
});

runCase('P9-U08', 'CSV parser menangani quoted CSV (koma dalam kutip), baris kosong, invalid, edit perbaikan, dan duplikat', () => {
  const csvWithQuotesAndErrors = [
    '\uFEFFlab_code,lab_name,location_name,latitude,longitude,radius_meters,grace_period_minutes,late_fine_amount',
    'LAB-1,"Lab RPL, Basis Data","Gedung E, Lt. 2",-6.2,106.8,100,10,5000',
    '',
    'LAB-2,"Lab Kosong Coord","",invalid_lat,106.8,100,10,5000.5',
    'LAB-1,"Lab Duplikat","Gedung E",-6.2,106.8,100,10,5000',
  ].join('\r\n');

  const parsed = csvUtil.parseBulkCsvText('laboratories', csvWithQuotesAndErrors, new Set(['LAB-EXISTING']));
  assert.equal(parsed.parseError, null);
  assert.equal(parsed.rows.length, 3);
  assert.equal(parsed.rows[0].isValid, true);
  assert.equal(parsed.rows[0].data.lab_name, 'Lab RPL, Basis Data'); // koma dalam kutip terjaga!
  assert.equal(parsed.rows[1].isValid, false); // invalid location, lat, decimal fine
  assert.equal(parsed.rows[2].isDuplicateInFile, true);
  assert.equal(parsed.rows[2].isValid, false);

  // Perbaiki baris #2 yang invalid lalu revalidasi
  const fixedRows = parsed.rows.map((r, i) =>
    i === 1
      ? {
          ...r,
          data: {
            ...r.data,
            location_name: 'Gedung E Lt. 3',
            latitude: '-6.201',
            late_fine_amount: '5000',
          },
        }
      : r
  );
  const revalidated = csvUtil.revalidateBulkRows('laboratories', fixedRows, new Set(['LAB-EXISTING']));
  assert.equal(revalidated[1].isValid, true);

  // Accept semua valid, deny baris pertama, cek summary
  let selected = csvUtil.acceptAllValidRows(revalidated);
  selected = selected.map((r, i) => (i === 0 ? { ...r, decision: 'rejected' } : r));
  const summary = csvUtil.computeBulkSummary(selected);
  assert.equal(summary.valid, 2);
  assert.equal(summary.invalid, 1);
  assert.equal(summary.duplicate, 1);
  assert.equal(summary.accepted, 1);
  assert.equal(summary.rejected, 1);
});

runCase('P9-U09', 'Midtrans status mapper, SHA-512 signature, dan monotonic non-downgrade', () => {
  const sig = midtransSvc.computeMidtransSignature({
    orderId: 'PK9-TEST-01',
    statusCode: '200',
    grossAmount: '5000.00',
    serverKey: 'SB-Mid-server-TESTKEY',
  });
  assert.equal(
    midtransSvc.verifyMidtransSignature({
      orderId: 'PK9-TEST-01',
      statusCode: '200',
      grossAmount: '5000.00',
      signatureKey: sig,
      serverKey: 'SB-Mid-server-TESTKEY',
    }),
    true
  );
  assert.equal(
    midtransSvc.verifyMidtransSignature({
      orderId: 'PK9-TEST-01',
      statusCode: '200',
      grossAmount: '100.00',
      signatureKey: sig,
      serverKey: 'SB-Mid-server-TESTKEY',
    }),
    false
  );

  const settled = midtransMapper.mapMidtransStatus({ transactionStatus: 'settlement' });
  assert.equal(settled.uiStatus, 'success');
  assert.equal(settled.billStatus, 'paid');

  const pendingOld = midtransMapper.mapMidtransStatus({ transactionStatus: 'pending' });
  const guard = midtransMapper.resolveMonotonicPaymentTransition('success', pendingOld);
  assert.equal(guard.shouldApply, false);
  assert.equal(guard.nextStatus, 'success');

  const refund = midtransMapper.mapMidtransStatus({ transactionStatus: 'refund' });
  const refundGuard = midtransMapper.resolveMonotonicPaymentTransition('success', refund);
  assert.equal(refundGuard.shouldApply, true);
  assert.equal(refundGuard.nextStatus, 'failed');
  assert.equal(refundGuard.nextBillStatus, 'unpaid');

  assert.equal(midtransMapper.isMidtransGrossAmountMatching('5000.00', 5000), true);
  assert.equal(midtransMapper.isMidtransGrossAmountMatching('4999.00', 5000), false);
});

const passed = results.filter((r) => r.status === 'PASS').length;
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`\nRingkasan Unit Test P9: ${passed} PASS, ${failed} FAIL (Total ${results.length})`);
if (failed > 0) process.exit(1);
