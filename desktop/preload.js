// Window actions for the page (the windows have no title bar buttons)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('npWin', {
  minimize: () => ipcRenderer.send('win', 'min'),
  toggleMaximize: () => ipcRenderer.send('win', 'max'),
  close: () => ipcRenderer.send('win', 'close'),
  widget: on => ipcRenderer.send('win', 'widget', !!on),
  toggleOnTop: () => ipcRenderer.send('win', 'ontop'),
  widgetSize: size => ipcRenderer.send('win', 'wsize', size),
  widgetState: () => ipcRenderer.invoke('widget-state'),
  vinyl: () => ipcRenderer.send('win', 'vinyl')
});
