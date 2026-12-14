const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('waterBreak', {
  getState: () => ipcRenderer.invoke('state:get'),
  listStickers: () => ipcRenderer.invoke('stickers:list'),
  onShow: (cb) => ipcRenderer.on('reminder:show', (_e, data) => cb(data)),
  onHide: (cb) => ipcRenderer.on('reminder:hide', () => cb()),
  onState: (cb) => ipcRenderer.on('state:updated', (_e, data) => cb(data)),
  drink: (amount) => ipcRenderer.send('reminder:drink', amount),
  snooze: (minutes) => ipcRenderer.send('reminder:snooze', minutes),
  close: () => ipcRenderer.send('reminder:close'),
  updateSettings: (patch) => ipcRenderer.send('settings:update', patch),
  remindNow: () => ipcRenderer.send('settings:remind-now'),
  togglePause: () => ipcRenderer.send('settings:pause-toggle'),
  resetToday: () => ipcRenderer.send('settings:reset-today')
});
