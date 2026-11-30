/**
 * Menjalankan demo laptop Pertemuan-9 / Sprint 4 tanpa bentrok dengan Pertemuan-7 & Pertemuan-8:
 * 1. Backend Pertemuan-9 (http://127.0.0.1:3003)
 * 2. Expo Web Metro Bundler (http://localhost:8083)
 */

const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const children = [];

function isPortOpen(host, port) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      resolve(false);
    });
    socket.connect(port, host);
  });
}

function shutdown() {
  for (const child of children) {
    if (!child.killed) {
      child.kill();
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

(async () => {
  const backendBusy = await isPortOpen('127.0.0.1', 3003);
  if (backendBusy) {
    console.log('[demo:laptop] Backend Pertemuan-9 sudah aktif di http://127.0.0.1:3003');
  } else {
    const backendProc = spawn(process.execPath, [path.join(__dirname, 'p9-backend-server.cjs')], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
    });
    children.push(backendProc);
  }

  const webBusy = await isPortOpen('127.0.0.1', 8083);
  if (webBusy) {
    console.log('[demo:laptop] Expo Web Pertemuan-9 sudah aktif di http://localhost:8083');
  } else {
    const isWin = process.platform === 'win32';
    const webProc = spawn(
      isWin ? 'npx.cmd' : 'npx',
      ['expo', 'start', '--web', '--port', '8083'],
      {
        cwd: ROOT_DIR,
        stdio: 'inherit',
        shell: isWin,
        env: { ...process.env, EXPO_NO_TELEMETRY: '1' },
      }
    );
    children.push(webProc);
  }

  console.log('\n==============================================================');
  console.log(' Demo Laptop PraktiKu Pertemuan-9 (Sprint 4) Siap:');
  console.log(' - Aplikasi Web : http://localhost:8083');
  console.log(' - Backend P9   : http://127.0.0.1:3003/health');
  console.log(' - Tekan Ctrl+C untuk menghentikan proses yang dijalankan.');
  console.log('==============================================================\n');
})();
