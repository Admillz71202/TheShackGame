const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

const SAVE_DIR = path.join(app.getPath('userData'), 'saves');
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');

function ensureDirs() {
  if (!fs.existsSync(SAVE_DIR)) fs.mkdirSync(SAVE_DIR, { recursive: true });
}

function createWindow() {
  ensureDirs();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 1280,
    minHeight: 720,
    resizable: true,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0d0d1a',
    icon: path.join(__dirname, '../assets/icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  const isDev = process.env.NODE_ENV === 'development';
  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

// --- IPC Handlers ---

ipcMain.handle('save-game', async (event, slot, data) => {
  try {
    const file = path.join(SAVE_DIR, `save_${slot}.json`);
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('load-game', async (event, slot) => {
  try {
    const file = path.join(SAVE_DIR, `save_${slot}.json`);
    if (!fs.existsSync(file)) return { success: false, error: 'No save found' };
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { success: true, data };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('list-saves', async () => {
  try {
    const saves = [];
    for (let i = 1; i <= 3; i++) {
      const file = path.join(SAVE_DIR, `save_${i}.json`);
      if (fs.existsSync(file)) {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        saves.push({ slot: i, ...data.meta });
      } else {
        saves.push({ slot: i, empty: true });
      }
    }
    return { success: true, saves };
  } catch (e) {
    return { success: false, saves: [] };
  }
});

ipcMain.handle('delete-save', async (event, slot) => {
  try {
    const file = path.join(SAVE_DIR, `save_${slot}.json`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('save-settings', async (event, settings) => {
  try {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('load-settings', async () => {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) return { success: true, settings: null };
    return { success: true, settings: JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) };
  } catch (e) {
    return { success: false, settings: null };
  }
});

ipcMain.handle('window-minimize', () => mainWindow?.minimize());
ipcMain.handle('window-maximize', () => {
  if (mainWindow?.isMaximized()) mainWindow.unmaximize();
  else mainWindow?.maximize();
});
ipcMain.handle('window-close', () => mainWindow?.close());
ipcMain.handle('get-app-version', () => app.getVersion());

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (mainWindow === null) createWindow(); });
