// Now Playing for Windows: a window around the web app that can hear the PC's own sound.
// The page lives on Vercel, so every update to index.html reaches the app without reinstalling.
const { app, BrowserWindow, session, desktopCapturer, shell, Menu, ipcMain, screen, Tray, nativeImage } = require('electron');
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

/* ---------- the two windows: the full player and the corner widget ---------- */
const WSIZES = { small: [380, 124], medium: [460, 150], large: [580, 188] };
const widgetFile = () => path.join(app.getPath('userData'), 'widget.json');
function loadWidget() { try { return JSON.parse(fs.readFileSync(widgetFile(), 'utf8')); } catch { return { size: 'medium', onTop: false }; } }
function saveWidget(o) { try { fs.writeFileSync(widgetFile(), JSON.stringify(o)); } catch {} }
let kind = 'main';

/* ---------- desktop record: only the spinning vinyl + ring, transparent, clicks go through ---------- */
const VSIZES = { small: 260, medium: 380, large: 520, huge: 720 };
const ANCHORS = [['top-left', 'Top left'], ['top-center', 'Top centre'], ['top-right', 'Top right'], ['middle-left', 'Middle left'], ['center', 'Centre'],
  ['middle-right', 'Middle right'], ['bottom-left', 'Bottom left'], ['bottom-center', 'Bottom centre'], ['bottom-right', 'Bottom right']];
const prefsFile = () => path.join(app.getPath('userData'), 'prefs.json');
function loadPrefs() { try { return Object.assign({ kind: 'main', vinyl: { anchor: 'bottom-right', size: 'medium', onTop: false, display: null }, hintShown: false }, JSON.parse(fs.readFileSync(prefsFile(), 'utf8'))); } catch { return { kind: 'main', vinyl: { anchor: 'bottom-right', size: 'medium', onTop: false, display: null }, hintShown: false }; } }
function savePrefs(o) { try { fs.writeFileSync(prefsFile(), JSON.stringify(o)); } catch {} }
function vinylBounds(v) {
  const disp = screen.getAllDisplays().find(d => d.id === v.display) || screen.getPrimaryDisplay(), a = disp.workArea;
  const sz = Math.min(VSIZES[v.size] || VSIZES.medium, a.width - 32, a.height - 32), m = 24;
  const [vy, hx] = v.anchor === 'center' ? ['middle', 'center'] : v.anchor.split('-');
  const x = hx === 'left' ? a.x + m : hx === 'right' ? a.x + a.width - sz - m : a.x + (a.width - sz) / 2;
  const y = vy === 'top' ? a.y + m : vy === 'bottom' ? a.y + a.height - sz - m : a.y + (a.height - sz) / 2;
  return { x: Math.round(x), y: Math.round(y), width: sz, height: sz };
}
function createVinyl() {
  const v = loadPrefs().vinyl;
  const w = new BrowserWindow({
    ...vinylBounds(v), frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false, focusable: false,
    skipTaskbar: true, hasShadow: false, roundedCorners: false, backgroundColor: '#00000000', alwaysOnTop: !!v.onTop, title: 'Now Playing', show: false,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') }
  });
  w.setIgnoreMouseEvents(true); // nothing on it can be clicked: it's decoration, controlled from the tray icon
  wire(w);
  w.once('ready-to-show', () => w.showInactive());
  w.loadURL(APP_URL + '#vinyl');
  return w;
}
function placeVinyl() { if (kind === 'vinyl' && win && !win.isDestroyed()) { const v = loadPrefs().vinyl; win.setBounds(vinylBounds(v)); win.setAlwaysOnTop(!!v.onTop); } }

/* ---------- tray icon: always there, the only way to control the desktop record ---------- */
let tray = null;
function setVinyl(change) { const p = loadPrefs(); Object.assign(p.vinyl, change); savePrefs(p); placeVinyl(); buildTray(); }
function buildTray() {
  if (!tray) return;
  const p = loadPrefs(), v = p.vinyl, displays = screen.getAllDisplays();
  const menu = Menu.buildFromTemplate([
    { label: 'Now Playing', enabled: false },
    { type: 'separator' },
    { label: 'Full player', type: 'radio', checked: kind === 'main', click: () => switchTo('main') },
    { label: 'Corner widget', type: 'radio', checked: kind === 'widget', click: () => switchTo('widget') },
    { label: 'Desktop record', type: 'radio', checked: kind === 'vinyl', click: () => switchTo('vinyl') },
    { type: 'separator' },
    { label: 'Desktop record position', submenu: ANCHORS.map(([id, l]) => ({ label: l, type: 'radio', checked: v.anchor === id, click: () => setVinyl({ anchor: id }) })) },
    { label: 'Desktop record size', submenu: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['huge', 'Huge']].map(([id, l]) => ({ label: l, type: 'radio', checked: v.size === id, click: () => setVinyl({ size: id }) })) },
    ...(displays.length > 1 ? [{ label: 'Desktop record screen', submenu: displays.map((d, i) => ({ label: `Screen ${i + 1} (${d.size.width}×${d.size.height})`, type: 'radio', checked: (v.display || screen.getPrimaryDisplay().id) === d.id, click: () => setVinyl({ display: d.id }) })) }] : []),
    { label: 'Keep the record above other windows', type: 'checkbox', checked: !!v.onTop, click: () => setVinyl({ onTop: !v.onTop }) },
    { type: 'separator' },
    { label: 'Quit Now Playing', click: () => { app.isQuitting = true; app.quit(); } }
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(kind === 'vinyl' ? 'Now Playing – desktop record (right-click for options)' : 'Now Playing');
}
function showVinylHint() {
  const p = loadPrefs(); if (p.hintShown || !tray) return;
  p.hintShown = true; savePrefs(p);
  tray.displayBalloon({ iconType: 'info', title: 'Now Playing is on your desktop',
    content: 'Clicks go straight through the record. Right-click the Now Playing icon here in the tray to move it, resize it or bring back the full player.' });
}

function wire(w) {
  // Start live audio by itself once the player is loaded (a trusted call counts as the user's click)
  w.webContents.on('did-finish-load', () => {
    if (!w.webContents.getURL().startsWith(ORIGIN)) return;
    setTimeout(() => { if (!w.isDestroyed()) w.webContents.executeJavaScript('window.npAutoLive && window.npAutoLive()', true).catch(() => {}); }, 800);
  });
  w.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => {
    // the page asks for a login → do it in the normal browser instead of this window
    if (url.startsWith(ORIGIN + '/app-login') || url.startsWith('https://accounts.spotify.com/authorize')) { e.preventDefault(); systemLogin(); return; }
    if (!INSIDE.some(o => url.startsWith(o))) { e.preventDefault(); shell.openExternal(url); }
  });
}

function createMain() {
  const st = loadState();
  const w = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1280, height: st.height || 760,
    minWidth: 380, minHeight: 560,
    backgroundColor: '#000000',
    title: 'Now Playing',
    icon: path.join(__dirname, 'icon.png'),
    // no title bar and no window buttons: just the player, with Windows 11's rounded corners
    frame: false,
    roundedCorners: true,
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') }
  });
  if (st.maximized) w.maximize();
  wire(w);
  w.on('close', () => { if (w === win) saveState(); });
  w.once('ready-to-show', () => w.show());
  w.loadURL(APP_URL);
  return w;
}

function createWidget() {
  const ws = loadWidget(), [ww, wh] = WSIZES[ws.size] || WSIZES.medium;
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  // bottom-right corner unless the widget was moved before (and that spot is still on a screen)
  let x = area.x + area.width - ww - 16, y = area.y + area.height - wh - 16;
  if (ws.x != null && screen.getAllDisplays().some(d => { const a = d.workArea; return ws.x >= a.x && ws.y >= a.y && ws.x + ww <= a.x + a.width && ws.y + wh <= a.y + a.height; })) { x = ws.x; y = ws.y; }
  const w = new BrowserWindow({
    x, y, width: ww, height: wh,
    frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false,
    hasShadow: false, roundedCorners: false, backgroundColor: '#00000000',
    alwaysOnTop: !!ws.onTop, title: 'Now Playing', icon: path.join(__dirname, 'icon.png'), show: false,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') }
  });
  wire(w);
  w.on('moved', () => { const b = w.getBounds(); saveWidget({ ...loadWidget(), x: b.x, y: b.y }); });
  w.once('ready-to-show', () => w.show());
  w.loadURL(APP_URL + '#widget');
  return w;
}

function switchTo(next) {
  if (next === kind && win && !win.isDestroyed()) { if (next !== 'vinyl') { win.show(); win.focus(); } return; }
  const old = win;
  if (old && !old.isDestroyed() && kind === 'main') saveState();
  kind = next;
  const p = loadPrefs(); p.kind = next; savePrefs(p); // open the same way next time
  win = next === 'widget' ? createWidget() : next === 'vinyl' ? createVinyl() : createMain();
  win.once('ready-to-show', () => { if (old && !old.isDestroyed()) old.destroy(); if (next === 'vinyl') showVinylHint(); });
  buildTray();
}

function create() {
  Menu.setApplicationMenu(null);
  // Live audio without the share picker: hand the page the screen plus Windows' loopback sound.
  // The video track is stopped by the page right away; only the sound is analysed.
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, callback) => {
    try {
      const [scr] = await desktopCapturer.getSources({ types: ['screen'] });
      callback({ video: scr, audio: 'loopback' });
    } catch {
      callback({});
    }
  }, { useSystemPicker: false });
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.on('click', () => tray.popUpContextMenu());
  screen.on('display-metrics-changed', placeVinyl); screen.on('display-removed', placeVinyl);
  kind = loadPrefs().kind || 'main';
  win = kind === 'widget' ? createWidget() : kind === 'vinyl' ? createVinyl() : createMain();
  buildTray();
}

// window buttons live in the player's ••• menu now
ipcMain.on('win', (_e, what, arg) => {
  if (!win || win.isDestroyed()) return;
  if (what === 'min') win.minimize();
  else if (what === 'max') win.isMaximized() ? win.unmaximize() : win.maximize();
  else if (what === 'close') win.close();
  else if (what === 'widget') switchTo(arg ? 'widget' : 'main');
  else if (what === 'vinyl') switchTo('vinyl');
  else if (what === 'ontop' && kind === 'widget') { const o = loadWidget(); o.onTop = !o.onTop; saveWidget(o); win.setAlwaysOnTop(o.onTop); }
  else if (what === 'wsize' && kind === 'widget' && WSIZES[arg]) {
    const o = loadWidget(), [ow, oh] = WSIZES[o.size] || WSIZES.medium, [nw, nh] = WSIZES[arg], b = win.getBounds();
    o.size = arg; saveWidget(o);
    // grow and shrink from the bottom-right corner so it stays docked
    win.setBounds({ x: b.x + ow - nw, y: b.y + oh - nh, width: nw, height: nh });
  }
});
ipcMain.handle('widget-state', () => loadWidget());

app.on('second-instance', () => {
  if (kind === 'vinyl') { switchTo('main'); return; }
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
