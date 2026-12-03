/**
 * Targeted Test — Unified Satellite/Standard Map & Stricter 20s GPS Collector
 * Memverifikasi integrasi PR #3 (Izayunus13) + PR #2 (Final Improvement):
 * - Early stop pada akurasi <= 20 m + cleanup watcher
 * - Pemilihan fix paling akurat dalam jendela timeout + cleanup watcher
 * - Penolakan Android mock location (fake GPS)
 * - Penolakan fix tanpa informasi akurasi valid (0 / null / undefined / NaN)
 * - Pembersihan watcher segera saat AbortSignal aktif (unmount / batal)
 * - Proyeksi Web Mercator LocationRadiusView.project & atribusi tile Standar + Satelit
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { Module, createRequire } = require('node:module');

const projectRequire = createRequire(path.resolve(__dirname, '../package.json'));

function loadTsWithMocks(file, mockModules = {}) {
  const code = fs.readFileSync(file, 'utf8');
  const compiled = ts.transpileModule(code, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
    },
  }).outputText;
  const loaded = new Module(file, module);
  loaded.paths = Module._nodeModulePaths(path.dirname(file));
  loaded.require = (id) => {
    if (Object.prototype.hasOwnProperty.call(mockModules, id)) {
      return mockModules[id];
    }
    if (id.startsWith('@/')) {
      const targetPath = path.resolve(__dirname, '../src', id.slice(2));
      const resolved = fs.existsSync(`${targetPath}.ts`) ? `${targetPath}.ts` : `${targetPath}.tsx`;
      return loadTsWithMocks(resolved, mockModules);
    }
    return projectRequire(id);
  };
  loaded._compile(compiled, file);
  return loaded.exports;
}

const locSvc = loadTsWithMocks(path.join(__dirname, '../src/services/locationService.ts'), {
  'react-native': { Platform: { OS: 'node' } },
  'expo-location': {},
});

const radiusView = loadTsWithMocks(path.join(__dirname, '../src/components/LocationRadiusView.tsx'), {
  react: { useState: () => [0, () => {}] },
  'react-native': { Image: 'Image', StyleSheet: { create: (s) => s }, Text: 'Text', View: 'View' },
});

async function run() {
  console.log('=== TARGETED TEST: SATELLITE/STANDARD MAP & 20s GPS COLLECTOR ===\n');
  const results = [];

  async function check(id, name, fn) {
    try {
      await fn();
      results.push({ id, status: 'PASS' });
      console.log(`[PASS] ${id}: ${name}`);
    } catch (err) {
      results.push({ id, status: 'FAIL', error: err.message });
      console.error(`[FAIL] ${id}: ${name} -> ${err.message}`);
    }
  }

  await check('GPS-01', 'Konstanta batas 20 detik dan target akurasi <= 20 m sesuai spesifikasi', async () => {
    assert.equal(locSvc.MAX_WAIT_MS, 20000);
    assert.equal(locSvc.TARGET_ACCURACY_METERS, 20);
  });

  await check('GPS-02', 'Early stop segera pada akurasi <= 20 m dan memanggil cleanup stop()', async () => {
    let stopped = 0;
    const reading = await locSvc.collectBestFix(
      'expo_location',
      async (onFix) => {
        setTimeout(() => onFix({ latitude: -7.0519, longitude: 110.4381, accuracy: 45, timestamp: Date.now() }), 10);
        setTimeout(() => onFix({ latitude: -7.05191, longitude: 110.43812, accuracy: 14, timestamp: Date.now() }), 25);
        return () => {
          stopped += 1;
        };
      },
      { maxWaitMs: 500, targetAccuracyMeters: 20 }
    );
    assert.equal(reading.accuracyMeters, 14);
    assert.equal(stopped, 1);
  });

  await check('GPS-03', 'Memilih fix paling akurat saat timeout habis jika tidak ada yang <= 20 m + cleanup', async () => {
    let stopped = 0;
    const reading = await locSvc.collectBestFix(
      'web_geolocation',
      async (onFix) => {
        setTimeout(() => onFix({ latitude: -7.051, longitude: 110.438, accuracy: 85, timestamp: Date.now() }), 10);
        setTimeout(() => onFix({ latitude: -7.052, longitude: 110.439, accuracy: 32, timestamp: Date.now() }), 25);
        setTimeout(() => onFix({ latitude: -7.053, longitude: 110.44, accuracy: 60, timestamp: Date.now() }), 40);
        return () => {
          stopped += 1;
        };
      },
      { maxWaitMs: 90, targetAccuracyMeters: 20 }
    );
    assert.equal(reading.accuracyMeters, 32);
    assert.equal(reading.latitude, -7.052);
    assert.equal(stopped, 1);
  });

  await check('GPS-04', 'Menolak Android mock location (fake GPS) segera dengan kode mocked + cleanup', async () => {
    let stopped = 0;
    await assert.rejects(
      () =>
        locSvc.collectBestFix(
          'expo_location',
          async (onFix) => {
            setTimeout(
              () => onFix({ latitude: -7.0519, longitude: 110.4381, accuracy: 5, timestamp: Date.now(), mocked: true }),
              10
            );
            return () => {
              stopped += 1;
            };
          },
          { maxWaitMs: 300 }
        ),
      (err) => err?.code === 'mocked'
    );
    assert.equal(stopped, 1);
  });

  await check('GPS-05', 'Menolak/mengabaikan fix tanpa informasi akurasi valid (null, 0, negatif, NaN)', async () => {
    let stopped = 0;
    await assert.rejects(
      () =>
        locSvc.collectBestFix(
          'web_geolocation',
          async (onFix) => {
            setTimeout(() => onFix({ latitude: -7.0519, longitude: 110.4381, accuracy: 0 }), 5);
            setTimeout(() => onFix({ latitude: -7.0519, longitude: 110.4381, accuracy: null }), 15);
            setTimeout(() => onFix({ latitude: -7.0519, longitude: 110.4381, accuracy: -10 }), 25);
            setTimeout(() => onFix({ latitude: -7.0519, longitude: 110.4381, accuracy: NaN }), 35);
            return () => {
              stopped += 1;
            };
          },
          { maxWaitMs: 80 }
        ),
      (err) => err?.code === 'timeout'
    );
    assert.equal(stopped, 1);
  });

  await check('GPS-06', 'AbortSignal (simulasi pengguna meninggalkan halaman) langsung membersihkan listener', async () => {
    let stopped = 0;
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 20);
    await assert.rejects(
      () =>
        locSvc.collectBestFix(
          'web_geolocation',
          async () => () => {
            stopped += 1;
          },
          { maxWaitMs: 2000, signal: controller.signal }
        ),
      (err) => err?.code === 'aborted'
    );
    assert.equal(stopped, 1);
  });

  await check('MAP-01', 'Proyeksi Web Mercator LocationRadiusView.project (Izayunus13) & layer Standar/Satelit + atribusi lengkap', async () => {
    const p = radiusView.project(0, 0, 1);
    assert.ok(Math.abs(p.x - 256) < 0.01 && Math.abs(p.y - 256) < 0.01);

    const webSrc = fs.readFileSync(path.join(__dirname, '../src/components/InteractiveMap.web.tsx'), 'utf8');
    const nativeSrc = fs.readFileSync(path.join(__dirname, '../src/components/InteractiveMap.native.tsx'), 'utf8');
    for (const [label, src] of [
      ['web', webSrc],
      ['native', nativeSrc],
    ]) {
      assert.ok(src.includes('tile.openstreetmap.org'), `${label} harus memiliki layer OSM Standar`);
      assert.ok(src.includes('World_Imagery/MapServer/tile'), `${label} harus memiliki layer Esri Satelit`);
      assert.ok(src.includes('OpenStreetMap contributors'), `${label} harus menampilkan atribusi OSM`);
      assert.ok(src.includes('Esri, Maxar, Earthstar Geographics'), `${label} harus menampilkan atribusi Esri`);
      assert.ok(src.includes('Peta Standar') && src.includes('Satelit'), `${label} harus menyediakan tombol pilih Standar & Satelit`);
    }
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nRingkasan Targeted GPS & Map Test: ${passed} PASS, ${failed} FAIL (Total ${results.length})`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal test-gps-and-map error:', err);
  process.exit(1);
});
