// Gives the page three window actions (the window has no title bar buttons)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('npWin', {
  minimize: () => ipcRenderer.send('win', 'min'),
  toggleMaximize: () => ipcRenderer.send('win', 'max'),
  close: () => ipcRenderer.send('win', 'close')
});
