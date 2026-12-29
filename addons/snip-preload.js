const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('addon', {
  crop: (r) => ipcRenderer.send('addon-crop', r),
  onShot: (fn) => ipcRenderer.on('addon-shot', (_e, url) => fn(url)),
});
