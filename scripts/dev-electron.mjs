import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const devUrl = 'http://127.0.0.1:5173/';
let vite;
let electron;
let shuttingDown = false;

function buildMain() {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', 'build-electron.mjs')], {
    cwd: root, stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error('Electron 主进程构建失败');
}

function startVite() {
  vite = spawn(process.execPath, [
    path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'),
    '--host', '127.0.0.1', '--port', '5173', '--strictPort',
  ], {
    cwd: root, stdio: 'inherit',
    env: { ...process.env, DISABLE_HMR: 'false' },
  });
  vite.once('exit', code => {
    if (!shuttingDown && code) {
      console.error(`[dev] Vite 已退出（${code}）。请确认 5173 端口未被占用。`);
      void shutdown(code);
    }
  });
}

async function waitForVite() {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const response = await fetch(devUrl);
      if (response.ok) return;
    } catch { /* Keep waiting for the dev server. */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error('等待 Vite 开发服务器超时');
}

function startElectron() {
  const child = spawn(process.execPath, [path.join(root, 'scripts', 'start-electron.mjs')], {
    cwd: root, stdio: 'inherit',
    env: { ...process.env, LOGINOTE_DEV_SERVER_URL: devUrl },
  });
  electron = child;
  child.once('exit', code => {
    if (electron !== child) return;
    electron = null;
    if (!shuttingDown) {
      console.log('[dev] Electron 已退出。界面热更结束。');
      void shutdown(code || 0);
    }
  });
}

async function stopElectron() {
  const child = electron;
  electron = null;
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
  await Promise.race([
    new Promise(resolve => child.once('exit', resolve)),
    new Promise(resolve => setTimeout(resolve, 3000)),
  ]);
}

async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  await stopElectron();
  if (vite?.exitCode === null) vite.kill();
  process.exit(code);
}

process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));
process.on('uncaughtException', error => {
  console.error('[dev] 未处理异常：', error);
  void shutdown(1);
});

try {
  console.log('[dev] 正在构建 Electron 主进程（仅启动时一次）…');
  buildMain();
  console.log('[dev] 正在启动 Vite…');
  startVite();
  await waitForVite();
  console.log('[dev] Vite 已就绪，正在启动 Electron…');
  startElectron();
  console.log('[dev] 界面热更已开启。src/electron 修改不会自动重建；需要时请重启 npm run dev。');
} catch (error) {
  console.error('[dev] 启动失败：', error instanceof Error ? error.message : error);
  await shutdown(1);
}
