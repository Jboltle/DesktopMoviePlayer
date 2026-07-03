'use strict';

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { scanFolder } = require('./libraryScanner');

const DEFAULT_SETTINGS = {
  lastFolder: null,
  autoplay: true,
  skipWatched: true,
  shuffle: false,
  volume: 1,
  playbackRate: 1,
};

let mainWindow = null;

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function watchedPath() {
  return path.join(app.getPath('userData'), 'watched.json');
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  try {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function createWindow() {
  const iconPath = path.join(__dirname, 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0B0C0F',
    title: 'MovieWatch',
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile('index.html');

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('select-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose your movie & TV folder',
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('scan-library', async (_event, folderPath) => {
  if (!folderPath || typeof folderPath !== 'string') {
    return { shows: [], movies: [], unsorted: [] };
  }
  try {
    return scanFolder(folderPath);
  } catch (err) {
    return { shows: [], movies: [], unsorted: [], error: String(err) };
  }
});

ipcMain.handle('get-settings', async () => {
  const stored = readJson(settingsPath(), {});
  return { ...DEFAULT_SETTINGS, ...stored };
});

ipcMain.handle('set-settings', async (_event, settings) => {
  const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  writeJson(settingsPath(), merged);
  return merged;
});

ipcMain.handle('get-watched', async () => readJson(watchedPath(), {}));

ipcMain.handle('set-watched', async (_event, map) => {
  writeJson(watchedPath(), map || {});
  return true;
});
