'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Convert an absolute filesystem path into a properly encoded file:// URL.
// Handles Windows drive letters (C:\a b\x.mp4 -> file:///C:/a%20b/x.mp4) and
// POSIX paths (/media/x.mp4 -> file:///media/x.mp4).
function toFileUrl(filePath) {
  let normalized = String(filePath).replace(/\\/g, '/');
  const encoded = normalized
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  let out = encoded.replace(/^([A-Za-z])%3[Aa]/, '$1:'); // restore drive-letter colon
  if (/^[A-Za-z]:/.test(out)) out = `/${out}`;
  return `file://${out}`;
}

contextBridge.exposeInMainWorld('movieWatch', {
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  scanLibrary: (folderPath) => ipcRenderer.invoke('scan-library', folderPath),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (settings) => ipcRenderer.invoke('set-settings', settings),
  getWatched: () => ipcRenderer.invoke('get-watched'),
  setWatched: (map) => ipcRenderer.invoke('set-watched', map),
  toFileUrl,
});
