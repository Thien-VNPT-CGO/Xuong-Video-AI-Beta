const {
  app,
  BrowserWindow,
  Menu,
  clipboard,
  dialog,
  shell
} = require('electron');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const isPackaged = app.isPackaged;
const appRoot = app.getAppPath(); // dev: repo root · packaged: resources/app
const resourcesRoot = isPackaged ? process.resourcesPath : appRoot;
const userDataRoot = app.getPath('userData');
const dataRoot = path.join(userDataRoot, 'runtime');
const logDir = path.join(userDataRoot, 'logs');

let mainWindow = null;
let serverReady = false;
let clientLicenseMode = false;

/** Địa chỉ máy chủ bản quyền trung tâm được đóng gói kèm bản cài (do người bán cấu hình). */
function resolveLicenseServer() {
  const fromEnv = (process.env.LICENSE_SERVER_URL || '').trim();
  if (fromEnv) return fromEnv;
  const candidates = [
    path.join(resourcesRoot, 'license-server.txt'),
    path.join(appRoot, 'vendor', 'license-server.txt')
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    const value = fs.readFileSync(candidate, 'utf8').trim();
    if (/^https?:\/\//i.test(value)) return value;
  }
  return '';
}

/** Cấu hình Muse/Copilot đóng gói kèm bản cài (do người bán điền trước khi build). */
function loadBundledConfig() {
  const candidates = [
    path.join(resourcesRoot, 'app-config.json'),
    path.join(appRoot, 'desktop', 'app-config.json')
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      let applied = 0;
      for (const [key, value] of Object.entries(data)) {
        if (!/^[A-Z0-9_]+$/.test(key)) continue;
        if (typeof value !== 'string' || !value) continue;
        if (process.env[key]) continue;
        process.env[key] = value;
        applied += 1;
      }
      console.log(`[desktop] Đã nạp ${applied} cấu hình từ ${path.basename(candidate)}`);
      return;
    } catch (error) {
      console.warn(`[desktop] Không đọc được ${candidate}: ${error.message}`);
    }
  }
}

/** Chỉ dùng khi chạy thử (npm run desktop:dev): nạp server/.env để test Muse thật. */
function loadDevEnv() {
  if (isPackaged) return;
  const envPath = path.join(appRoot, 'server', '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key]) continue;
    const value = rawValue.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1').trim();
    if (value) process.env[key] = value;
  }
  console.log('[desktop] Đã nạp server/.env cho chế độ chạy thử.');
}

function ensureDirs() {
  for (const dir of [dataRoot, path.join(dataRoot, 'uploads'), path.join(dataRoot, 'media'), logDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function openLog() {
  const logFile = path.join(logDir, `app-${new Date().toISOString().slice(0, 10)}.log`);
  const stream = fs.createWriteStream(logFile, { flags: 'a' });
  const write = (level, args) => {
    const line = `[${new Date().toISOString()}] [${level}] ${args
      .map((item) => (item instanceof Error ? item.stack || item.message : typeof item === 'string' ? item : JSON.stringify(item)))
      .join(' ')}\n`;
    try {
      stream.write(line);
    } catch {
      /* ignore */
    }
  };
  const originalLog = console.log.bind(console);
  const originalWarn = console.warn.bind(console);
  const originalError = console.error.bind(console);
  console.log = (...args) => {
    originalLog(...args);
    write('info', args);
  };
  console.warn = (...args) => {
    originalWarn(...args);
    write('warn', args);
  };
  console.error = (...args) => {
    originalError(...args);
    write('error', args);
  };
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

function resolveFfmpegBinaries() {
  const dirs = [path.join(resourcesRoot, 'ffmpeg'), path.join(appRoot, 'vendor', 'ffmpeg')];
  for (const dir of dirs) {
    const ffmpeg = path.join(dir, 'ffmpeg.exe');
    const ffprobe = path.join(dir, 'ffprobe.exe');
    if (fs.existsSync(ffmpeg) && fs.existsSync(ffprobe)) return { ffmpeg, ffprobe, dir };
  }
  return null;
}

function prepareDatabase() {
  const dbPath = path.join(dataRoot, 'app.db');
  if (!fs.existsSync(dbPath)) {
    const template = [
      path.join(resourcesRoot, 'template', 'app.db'),
      path.join(appRoot, 'server', 'prisma', 'template.db')
    ].find((candidate) => fs.existsSync(candidate));
    if (!template) {
      throw new Error('Thiếu file database mẫu (template/app.db). Bản cài bị lỗi, hãy cài lại.');
    }
    fs.copyFileSync(template, dbPath);
    console.log(`[desktop] Đã tạo database mới: ${dbPath}`);
  }
  return dbPath;
}

async function startServer() {
  const port = await findFreePort();
  loadBundledConfig();
  const dbPath = prepareDatabase();
  const clientDist = path.join(appRoot, 'client', 'dist');
  const serverEntry = path.join(appRoot, 'server', 'dist', 'index.js');

  if (!fs.existsSync(serverEntry)) {
    throw new Error('Thiếu server/dist. Chạy "npm run build" trước khi đóng gói.');
  }
  if (!fs.existsSync(path.join(clientDist, 'index.html'))) {
    throw new Error('Thiếu client/dist. Chạy "npm run build" trước khi đóng gói.');
  }

  const ffmpeg = resolveFfmpegBinaries();
  if (ffmpeg) {
    process.env.FFMPEG_PATH = ffmpeg.ffmpeg;
    process.env.FFPROBE_PATH = ffmpeg.ffprobe;
    process.env.PATH = `${ffmpeg.dir}${path.delimiter}${process.env.PATH ?? ''}`;
  }

  const licenseServer = resolveLicenseServer();
  clientLicenseMode = Boolean(licenseServer);
  if (licenseServer) {
    process.env.LICENSE_SERVER_URL = licenseServer;
    console.log(`[desktop] Bản quyền xác thực tại: ${licenseServer}`);
  } else {
    console.warn('[desktop] Chưa cấu hình LICENSE_SERVER_URL — app chạy ở chế độ nội bộ (có Admin Panel).');
  }

  process.env.NODE_ENV = 'production';
  process.env.DESKTOP_MODE = '1';
  process.env.HOST = '127.0.0.1';
  process.env.PORT = String(port);
  process.env.APP_DATA_ROOT = dataRoot;
  process.env.CLIENT_DIST_DIR = clientDist;
  process.env.DATABASE_URL = `file:${dbPath.replace(/\\/g, '/')}`;
  process.env.PUBLIC_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.COPILOT_DOWNLOAD_DIR = process.env.COPILOT_DOWNLOAD_DIR || '';

  process.chdir(appRoot);

  console.log(`[desktop] Khởi động server tại 127.0.0.1:${port} · dữ liệu: ${dataRoot}`);
  await import(pathToFileURL(serverEntry).href);
  await waitForHealth(port);
  serverReady = true;
  return port;
}

async function waitForHealth(port, timeoutMs = 45_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) return true;
    } catch {
      /* chưa lên */
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error('Server nội bộ không phản hồi sau 45 giây.');
}

function readAdminCode() {
  try {
    const raw = fs.readFileSync(path.join(dataRoot, '.secrets.json'), 'utf8');
    return JSON.parse(raw).adminSecret || '';
  } catch {
    return '';
  }
}

function buildMenu() {
  const adminItem = {
    label: 'Sao chép mã quản trị Admin',
    click: () => {
      const code = readAdminCode();
      if (!code) {
        dialog.showMessageBox({ type: 'warning', message: 'Chưa có mã Admin. Khởi động lại ứng dụng rồi thử lại.' });
        return;
      }
      clipboard.writeText(code);
      dialog.showMessageBox({
        type: 'info',
        message: 'Đã sao chép mã quản trị Admin',
        detail: 'Dán vào ô “Mã quản trị Admin” ở trang đăng nhập khi cần vào Admin Panel.'
      });
    }
  };

  const template = [
    {
      label: 'Ứng dụng',
      submenu: [
        { role: 'reload', label: 'Tải lại' },
        { role: 'forceReload', label: 'Tải lại toàn bộ' },
        { type: 'separator' },
        ...(clientLicenseMode ? [] : [adminItem, { type: 'separator' }]),
        { role: 'quit', label: 'Thoát' }
      ]
    },
    {
      label: 'Chỉnh sửa',
      submenu: [
        { role: 'undo', label: 'Hoàn tác' },
        { role: 'redo', label: 'Làm lại' },
        { type: 'separator' },
        { role: 'cut', label: 'Cắt' },
        { role: 'copy', label: 'Sao chép' },
        { role: 'paste', label: 'Dán' },
        { role: 'selectAll', label: 'Chọn tất cả' }
      ]
    },
    {
      label: 'Xem',
      submenu: [
        { role: 'resetZoom', label: 'Cỡ mặc định' },
        { role: 'zoomIn', label: 'Phóng to' },
        { role: 'zoomOut', label: 'Thu nhỏ' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Toàn màn hình' },
        ...(isPackaged ? [] : [{ role: 'toggleDevTools', label: 'Công cụ nhà phát triển' }])
      ]
    },
    {
      label: 'Trợ giúp',
      submenu: [
        {
          label: 'Mở thư mục dữ liệu',
          click: () => shell.openPath(dataRoot)
        },
        {
          label: `Phiên bản ${app.getVersion()}`,
          enabled: false
        }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    backgroundColor: '#FFF5EB',
    title: 'Mr. Thiên - Xưởng Video AI',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(`http://127.0.0.1:${port}`)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`http://127.0.0.1:${port}`)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}/`);
}

async function boot() {
  ensureDirs();
  openLog();
  loadDevEnv();
  try {
    const port = await startServer();
    buildMenu();
    createWindow(port);
  } catch (error) {
    console.error('[desktop] Không khởi động được:', error);
    dialog.showErrorBox(
      'Không khởi động được ứng dụng',
      `${error instanceof Error ? error.message : String(error)}\n\nXem log tại: ${logDir}`
    );
    app.quit();
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(boot);

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    serverReady = false;
  });
}
