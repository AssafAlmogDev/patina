// Desktop window around the local studio server.
const { app, BrowserWindow, session, shell, dialog } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
let win, base;
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(async () => {
  try {
    const { startServer } = await import(pathToFileURL(path.join(__dirname, '../server/index.mjs')).href);
    // A fixed port keeps saved preferences between runs; fall back to any free one.
    const { port } = await startServer({ port: 47821 }).catch(() => startServer({ port: 0 }));
    base = `http://127.0.0.1:${port}`;
    const ours = (u) => { try { return new URL(u).origin === base; } catch { return false; } }, allow = ['media', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'];
    session.defaultSession.setPermissionRequestHandler((wc, p, cb) => cb(ours(wc.getURL()) && allow.includes(p)));
    session.defaultSession.setPermissionCheckHandler((_wc, p, origin) => ours(origin) && allow.includes(p));
    win = new BrowserWindow({ width: 1440, height: 900, minWidth: 980, minHeight: 640, show: false, backgroundColor: '#131517', autoHideMenuBar: true, title: 'Patina', webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!ours(url)) e.preventDefault(); });
    // The page cancels unload while edits are still being written; give it a moment, then close.
    let closing = false; win.webContents.on('will-prevent-unload', (e) => { if (closing) e.preventDefault(); else { closing = true; setTimeout(() => win?.close(), 900); } });
    win.once('ready-to-show', () => { win.maximize(); win.show(); }); win.on('closed', () => { win = null; });
    if (process.env.PATINA_SMOKE) win.webContents.once('did-finish-load', () => setTimeout(async () => { console.log('SMOKE', await win.webContents.executeJavaScript('document.body.innerText.slice(0,200)')); app.exit(0); }, 2500));
    await win.loadURL(base);
  } catch (e) { dialog.showErrorBox('Patina could not start', e.message); app.quit(); }
});
app.on('window-all-closed', () => app.quit());
