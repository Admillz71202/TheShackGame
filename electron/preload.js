const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  saveGame: (slot, data) => ipcRenderer.invoke('save-game', slot, data),
  loadGame: (slot) => ipcRenderer.invoke('load-game', slot),
  listSaves: () => ipcRenderer.invoke('list-saves'),
  deleteSave: (slot) => ipcRenderer.invoke('delete-save', slot),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  loadSettings: () => ipcRenderer.invoke('load-settings'),
  windowMinimize: () => ipcRenderer.invoke('window-minimize'),
  windowMaximize: () => ipcRenderer.invoke('window-maximize'),
  windowClose: () => ipcRenderer.invoke('window-close'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
});
