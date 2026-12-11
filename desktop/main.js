// Now Playing for Windows: a window around the web app that can hear the PC's own sound.
// The page lives on Vercel, so every update to index.html reaches the app without reinstalling.
const { app, BrowserWindow, session, desktopCapturer, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_URL = 'https://nowplaying-ashy.vercel.app/';
const ORIGIN = new URL(APP_URL).origin;
// pages the window may show itself: the app and Spotify's login; everything else opens in the browser
const INSIDE = [ORIGIN, 'https://accounts.spotify.com', 'https://challenge.spotify.com', 'https://www.spotify.com'];

if (!app.requestSingleInstanceLock()) app.quit();

let win;
const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return { width: 1280, height: 760 }; }
}
function saveState() {
  if (!win || win.isDestroyed()) return;
  try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch {}
}

function create() {
  const st = loadState();
  win = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1280, height: st.height || 760,
    minWidth: 380, minHeight: 560,
    backgroundColor: '#000000',
    title: 'Now Playing',
    icon: path.join(__dirname, 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 36 },
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false }
  });
  if (st.maximized) win.maximize();
  Menu.setApplicationMenu(null);

  // Live audio without the share picker: hand the page the screen plus Windows' loopback sound.
  // The video track is stopped by the page right away; only the sound is analysed.
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, callback) => {
    try {
      const [screen] = await desktopCapturer.getSources({ types: ['screen'] });
      callback({ video: screen, audio: 'loopback' });
    } catch {
      callback({});
    }
  }, { useSystemPicker: false });

  // Start live audio by itself once the player is loaded (a trusted call counts as the user's click)
  win.webContents.on('did-finish-load', () => {
    if (!win.webContents.getURL().startsWith(ORIGIN)) return;
    setTimeout(() => {
      win.webContents.executeJavaScript('window.npAutoLive && window.npAutoLive()', true).catch(() => {});
    }, 800);
  });

  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!INSIDE.some(o => url.startsWith(o))) { e.preventDefault(); shell.openExternal(url); }
  });

  win.on('close', saveState);
  win.loadURL(APP_URL);
}

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
