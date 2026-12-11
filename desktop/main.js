// Now Playing for Windows: a window around the web app that can hear the PC's own sound.
// The page lives on Vercel, so every update to index.html reaches the app without reinstalling.
const { app, BrowserWindow, session, desktopCapturer, shell, Menu, ipcMain } = require('electron');
const http = require('http');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const APP_URL = 'https://nowplaying-ashy.vercel.app/';
const ORIGIN = new URL(APP_URL).origin;
// the window only shows the app itself; Spotify's login runs in the normal browser
// (Google and Apple refuse to log in inside embedded app windows)
const INSIDE = [ORIGIN];
const CLIENT_ID = 'dc34f54937a94078968b1c6020770b67';
const SCOPES = 'user-read-playback-state user-read-currently-playing user-modify-playback-state playlist-read-private playlist-read-collaborative user-library-read';
const LOOPBACK_PORT = 43821;
const LOOPBACK = `http://127.0.0.1:${LOOPBACK_PORT}/callback`; // must be added as a Redirect URI in the Spotify dashboard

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

/* ---------- Spotify login in the system browser (PKCE + loopback redirect) ---------- */
let loginServer = null;
const b64url = buf => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const donePage = (ok, msg) => `<!DOCTYPE html><meta charset="utf-8"><title>Now Playing</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#120a1c;color:#fff;font:16px system-ui,sans-serif;text-align:center">
<div><h1 style="font-size:28px;margin:0 0 8px">${ok ? 'Connected to Spotify' : 'Login didn\'t work'}</h1>
<p style="opacity:.65;margin:0">${ok ? 'You can close this tab and go back to Now Playing.' : String(msg || '').replace(/[<>&]/g, '')}</p></div></body>`;

function systemLogin() {
  if (loginServer) { try { loginServer.close(); } catch {} loginServer = null; }
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, LOOPBACK);
    if (u.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
    const finish = (ok, msg) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(donePage(ok, msg));
      server.close(); if (loginServer === server) loginServer = null;
      if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); }
    };
    if (u.searchParams.get('state') !== state || !u.searchParams.get('code')) return finish(false, u.searchParams.get('error') || 'The login was cancelled.');
    try {
      const r = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: CLIENT_ID, grant_type: 'authorization_code', code: u.searchParams.get('code'), redirect_uri: LOOPBACK, code_verifier: verifier })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error_description || j.error || 'Token request failed');
      const tok = { access: j.access_token, refresh: j.refresh_token, scope: j.scope || '', exp: Date.now() + (j.expires_in - 60) * 1000 };
      if (!win.webContents.getURL().startsWith(ORIGIN)) await win.loadURL(APP_URL);
      // hand the tokens to the page, exactly where its own login would have stored them
      await win.webContents.executeJavaScript(`localStorage.setItem('np_tok', ${JSON.stringify(JSON.stringify(tok))});
        localStorage.setItem('np_cid', ${JSON.stringify(JSON.stringify(CLIENT_ID))}); location.replace(${JSON.stringify(APP_URL)});`);
      finish(true);
    } catch (e) { finish(false, e.message); }
  });
  server.on('error', () => { if (loginServer === server) loginServer = null; });
  server.listen(LOOPBACK_PORT, '127.0.0.1', () => {
    loginServer = server;
    shell.openExternal('https://accounts.spotify.com/authorize?' + new URLSearchParams({
      response_type: 'code', client_id: CLIENT_ID, scope: SCOPES, redirect_uri: LOOPBACK,
      code_challenge_method: 'S256', code_challenge: challenge, state
    }));
  });
  setTimeout(() => { if (loginServer === server) { server.close(); loginServer = null; } }, 10 * 60 * 1000);
}

function create() {
  const st = loadState();
  win = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1280, height: st.height || 760,
    minWidth: 380, minHeight: 560,
    backgroundColor: '#000000',
    title: 'Now Playing',
    icon: path.join(__dirname, 'icon.png'),
    // no title bar and no window buttons: just the player, with Windows 11's rounded corners
    frame: false,
    roundedCorners: true,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') }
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
    // the page asks for a login → do it in the normal browser instead of this window
    if (url.startsWith(ORIGIN + '/app-login') || url.startsWith('https://accounts.spotify.com/authorize')) { e.preventDefault(); systemLogin(); return; }
    if (!INSIDE.some(o => url.startsWith(o))) { e.preventDefault(); shell.openExternal(url); }
  });

  win.on('close', saveState);
  win.loadURL(APP_URL);
}

// window buttons live in the player's ••• menu now
ipcMain.on('win', (_e, what) => {
  if (!win || win.isDestroyed()) return;
  if (what === 'min') win.minimize();
  else if (what === 'max') win.isMaximized() ? win.unmaximize() : win.maximize();
  else if (what === 'close') win.close();
});

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
