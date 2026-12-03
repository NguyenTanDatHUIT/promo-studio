import { existsSync } from 'node:fs';
import path from 'node:path';
import { BrowserWindow, nativeTheme, systemPreferences } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc-contract';

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

function resolvePreloadPath(): string {
  const cjsPath = path.join(__dirname, 'index.cjs');
  if (existsSync(cjsPath)) return cjsPath;
  const jsPath = path.join(__dirname, 'index.js');
  if (existsSync(jsPath)) return jsPath;
  return path.join(__dirname, 'preload.js');
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    // Ẩn cho đến khi trang đầu tiên được vẽ → không còn nháy màn hình trắng lúc khởi động.
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#111216' : '#F5F6F8',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: resolvePreloadPath(),
    },
  });

  if (typeof MAIN_WINDOW_VITE_DEV_SERVER_URL !== 'undefined' && MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    void win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    void win.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  let shown = false;
  const showOnce = () => {
    if (shown || win.isDestroyed()) return;
    shown = true;
    win.show();
  };
  win.once('ready-to-show', showOnce);
  // Phòng khi ready-to-show không bắn (tải lỗi): vẫn hiện cửa sổ sau 4 giây.
  setTimeout(showOnce, 4000);

  const notifySystemTheme = () => {
    if (!win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.THEME_SYSTEM_CHANGED, {
        isDark: nativeTheme.shouldUseDarkColors,
        reducedMotion: systemPreferences.getAnimationSettings().prefersReducedMotion,
      });
    }
  };

  nativeTheme.on('updated', notifySystemTheme);
  win.on('closed', () => {
    nativeTheme.removeListener('updated', notifySystemTheme);
  });

  return win;
}
