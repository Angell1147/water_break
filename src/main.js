const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const STICKERS_DIR = path.join(ROOT, 'assets', 'stickers');
const STATE_FILE = () => path.join(app.getPath('userData'), 'state.json');

const DEFAULTS = {
  intervalMin: 45,
  drinkMl: 250,
  goalMl: 2000,
  snoozeMin: 5,
  soundEnabled: true,
  launchAtLogin: true,
  paused: false,
  todayDate: '',
  todayMl: 0,
  snoozeUntil: 0
};

let state = { ...DEFAULTS };
let tray = null;
let overlayWindow = null;
let settingsWindow = null;
let timer = null;
let autoHideTimer = null;
// true while the screen is locked or the Mac is asleep; reminders are held until the user is back
let away = false;

// if the user hasn't touched the mouse/keyboard for this long, hold the reminder until they return
const IDLE_THRESHOLD_SEC = 5 * 60;
const IDLE_RECHECK_MS = 60 * 1000;

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function loadState() {
  try {
    const raw = fs.readFileSync(STATE_FILE(), 'utf8');
    const data = JSON.parse(raw);
    // migrate: the goal used to be stored as glasses (goal = glasses × drink size)
    if (data.goalMl === undefined && Number(data.goalGlasses) > 0) {
      data.goalMl = Math.round(Number(data.goalGlasses) * (Number(data.drinkMl) || DEFAULTS.drinkMl));
    }
    delete data.goalGlasses;
    state = { ...DEFAULTS, ...data };
  } catch {
    state = { ...DEFAULTS };
  }
  ensureToday();
  // don't persist an in-flight snooze across restarts in a confusing way
  if (state.snoozeUntil && state.snoozeUntil < Date.now()) state.snoozeUntil = 0;
}

function ensureToday() {
  const t = todayStr();
  if (state.todayDate !== t) {
    state.todayDate = t;
    state.todayMl = 0;
  }
}

function saveState() {
  try {
    fs.mkdirSync(path.dirname(STATE_FILE()), { recursive: true });
    fs.writeFileSync(STATE_FILE(), JSON.stringify(state, null, 2));
  } catch (err) {
    console.error('Failed to save state', err);
  }
}

function getStickers() {
  try {
    return fs.readdirSync(STICKERS_DIR)
      .filter(f => /\.(png|jpg|jpeg|gif|webp)$/i.test(f))
      .map(f => path.join(STICKERS_DIR, f));
  } catch {
    return [];
  }
}

function pickSticker() {
  const stickers = getStickers();
  if (stickers.length === 0) return null;
  return stickers[Math.floor(Math.random() * stickers.length)];
}

function goalPercent() {
  if (!state.goalMl || state.goalMl <= 0) return 0;
  return Math.round((state.todayMl / state.goalMl) * 100);
}

function formatMl(ml) {
  return ml >= 1000 ? `${+(ml / 1000).toFixed(2)} L` : `${ml} ml`;
}

function getPublicState() {
  ensureToday();
  return {
    intervalMin: state.intervalMin,
    drinkMl: state.drinkMl,
    goalMl: state.goalMl,
    snoozeMin: state.snoozeMin,
    soundEnabled: state.soundEnabled,
    launchAtLogin: state.launchAtLogin,
    paused: state.paused,
    todayDate: state.todayDate,
    todayMl: state.todayMl,
    goalPercent: goalPercent()
  };
}

function applyLaunchAtLogin() {
  // in dev (`npm start`) this would register the bare Electron binary as a login item
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({ openAtLogin: !!state.launchAtLogin });
  } catch (err) {
    console.error('launchAtLogin error', err);
  }
}

function clearTimers() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

function scheduleNext(msFromNow) {
  clearTimers();
  if (state.paused || away) {
    updateTray();
    return;
  }
  const delay = typeof msFromNow === 'number' ? msFromNow : state.intervalMin * 60 * 1000;
  const safeDelay = Math.max(5000, delay);
  state.nextFireAt = Date.now() + safeDelay;
  timer = setTimeout(onTimerFire, safeDelay);
  saveState();
  updateTray();
}

function userIsAway() {
  const idle = powerMonitor.getSystemIdleState(IDLE_THRESHOLD_SEC);
  return idle === 'idle' || idle === 'locked';
}

function onTimerFire() {
  timer = null;
  state.snoozeUntil = 0;
  if (userIsAway()) {
    // nobody at the keyboard: check again shortly and remind once they're back
    scheduleNext(IDLE_RECHECK_MS);
    return;
  }
  showReminder();
  scheduleNext();
}

function goAway() {
  if (away) return;
  away = true;
  clearTimers();
  hideOverlay();
  updateTray();
}

function comeBack() {
  if (!away) return;
  // `resume` can fire while the lock screen is still up; wait for `unlock-screen` in that case
  if (powerMonitor.getSystemIdleState(1) === 'locked') return;
  away = false;
  // start a fresh interval rather than firing immediately on return
  scheduleNext();
}

function registerPowerEvents() {
  powerMonitor.on('lock-screen', goAway);
  powerMonitor.on('suspend', goAway);
  powerMonitor.on('unlock-screen', comeBack);
  powerMonitor.on('resume', comeBack);
}

function msUntilNext() {
  if (state.paused || away || !state.nextFireAt) return null;
  return Math.max(0, state.nextFireAt - Date.now());
}

function formatMinutes(ms) {
  const total = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h <= 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function createOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow;
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const winWidth = 220;
  const winHeight = 250;
  overlayWindow = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: width - winWidth - 20,
    y: height - winHeight - 10,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    // the overlay is shown without focus, so let the first click hit the buttons directly
    acceptFirstMouse: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  overlayWindow.loadFile(path.join(__dirname, 'overlay.html'));
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.webContents.on('did-fail-load', (_e, code, desc) => console.error('overlay failed load', code, desc));
  overlayWindow.webContents.on('console-message', (_e, level, message) => console.log('overlay:', message));

  overlayWindow.on('closed', () => {
    overlayWindow = null;
    if (autoHideTimer) { clearTimeout(autoHideTimer); autoHideTimer = null; }
  });

  overlayWindow.once('ready-to-show', () => {
    // window is ready; actual showing is controlled by showReminder()
    console.log('overlay ready-to-show');
  });

  overlayWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('overlay render gone', details);
  });

  return overlayWindow;
}

function positionOverlay() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) || screen.getPrimaryDisplay();
  const { x, y, width, height } = display.workArea;
  const [winWidth, winHeight] = overlayWindow.getSize();
  overlayWindow.setPosition(Math.round(x + width - winWidth - 20), Math.round(y + height - winHeight - 8), false);
}

function showReminder() {
  ensureToday();
  const win = createOverlayWindow();
  positionOverlay();
  const payload = {
    ...getPublicState(),
    stickerPath: pickSticker(),
    show: true
  };
  const send = () => {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('reminder:show', payload);
    // show on top (reminder should be visible)
    win.setAlwaysOnTop(true, 'floating', 1);
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    // showInactive: don't steal keyboard focus from whatever the user is typing in
    win.showInactive();
    win.moveTop();
  };
  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', send);
  } else {
    // ensure window is ready-painted before showing
    setTimeout(send, 150);
  }

  if (autoHideTimer) clearTimeout(autoHideTimer);
  autoHideTimer = setTimeout(() => {
    hideOverlay();
  }, 20000);
}

function hideOverlay() {
  if (autoHideTimer) { clearTimeout(autoHideTimer); autoHideTimer = null; }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('reminder:hide');
    // hide after animation
    setTimeout(() => {
      if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.hide();
    }, 250);
  }
}

function bringAppForward() {
  // with the Dock icon hidden, new windows otherwise tend to open behind the active app
  if (process.platform === 'darwin') app.focus({ steal: true });
}

function createSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    bringAppForward();
    settingsWindow.show();
    settingsWindow.focus();
    return settingsWindow;
  }
  settingsWindow = new BrowserWindow({
    width: 420,
    height: 620,
    // size the page area, not the outer frame, so the title bar doesn't eat into the content
    useContentSize: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    title: 'Water Break Settings',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  settingsWindow.loadFile(path.join(__dirname, 'settings.html'));
  settingsWindow.on('closed', () => { settingsWindow = null; });
  bringAppForward();
  return settingsWindow;
}

function updateTray() {
  if (!tray) return;
  ensureToday();
  const s = getPublicState();
  const nextMs = msUntilNext();
  const nextLabel = state.paused ? 'Paused' : (nextMs == null ? '—' : `Next in ${formatMinutes(nextMs)}`);
  const totalLine = `Today: ${s.todayMl} / ${s.goalMl} ml (${s.goalPercent}%)`;

  const menu = Menu.buildFromTemplate([
    { label: 'Water Break', enabled: false },
    { label: totalLine, enabled: false },
    { label: nextLabel, enabled: false },
    { type: 'separator' },
    { label: 'Remind now', click: () => { showReminder(); scheduleNext(); } },
    { label: state.paused ? 'Resume reminders' : 'Pause reminders', click: () => {
      state.paused = !state.paused;
      if (state.paused) { clearTimers(); state.snoozeUntil = 0; }
      else { scheduleNext(); }
      saveState();
      updateTray();
      broadcastState();
    }},
    { type: 'separator' },
    {
      label: 'Interval',
      submenu: [15, 30, 45, 60, 90].map(min => ({
        label: `${min} minutes`,
        type: 'radio',
        checked: Number(state.intervalMin) === min,
        click: () => { state.intervalMin = min; saveState(); scheduleNext(); broadcastState(); }
      })).concat([
        { type: 'separator' },
        { label: 'Custom…', click: () => createSettingsWindow() }
      ])
    },
    {
      label: 'Drink amount',
      submenu: [150, 200, 250, 300, 350, 500].map(ml => ({
        label: `${ml} ml`,
        type: 'radio',
        checked: Number(state.drinkMl) === ml,
        click: () => { state.drinkMl = ml; saveState(); updateTray(); broadcastState(); }
      })).concat([
        { type: 'separator' },
        { label: 'Custom…', click: () => createSettingsWindow() }
      ])
    },
    {
      label: 'Daily goal',
      submenu: [1500, 2000, 2500, 3000].map(ml => ({
        label: formatMl(ml),
        type: 'radio',
        checked: Number(state.goalMl) === ml,
        click: () => { state.goalMl = ml; saveState(); updateTray(); broadcastState(); }
      })).concat([
        { type: 'separator' },
        { label: 'Custom…', click: () => createSettingsWindow() }
      ])
    },
    {
      label: 'Snooze duration',
      submenu: [5, 10, 15, 30].map(m => ({
        label: `${m} minutes`,
        type: 'radio',
        checked: Number(state.snoozeMin) === m,
        click: () => { state.snoozeMin = m; saveState(); updateTray(); broadcastState(); }
      })).concat([
        { type: 'separator' },
        { label: 'Custom…', click: () => createSettingsWindow() }
      ])
    },
    { type: 'separator' },
    {
      label: 'Sound',
      type: 'checkbox',
      checked: !!state.soundEnabled,
      click: (item) => { state.soundEnabled = !!item.checked; saveState(); broadcastState(); }
    },
    {
      label: 'Launch at login',
      type: 'checkbox',
      checked: !!state.launchAtLogin,
      click: (item) => { state.launchAtLogin = !!item.checked; applyLaunchAtLogin(); saveState(); broadcastState(); }
    },
    { type: 'separator' },
    { label: 'Settings…', click: () => createSettingsWindow() },
    { label: 'Reset today', click: () => { ensureToday(); state.todayMl = 0; saveState(); updateTray(); broadcastState(); } },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() }
  ]);

  tray.setToolTip(`Water Break — ${totalLine}`);
  tray.setContextMenu(menu);
}

function broadcastState() {
  const s = getPublicState();
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('state:updated', s);
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('state:updated', s);
  }
}

function createTray() {
  const iconPath = path.join(ROOT, 'assets', 'trayIconTemplate.png');
  let icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) {
    // fallback empty icon
    icon = nativeImage.createEmpty();
  }
  icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('Water Break');
  tray.on('click', () => {
    // quick toggle: show reminder / hide
    if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
      hideOverlay();
    } else {
      showReminder();
      // don't reset schedule on manual click
    }
  });
  updateTray();
  // refresh "next in" label every minute
  setInterval(() => { updateTray(); }, 60000);
}

function registerIpc() {
  ipcMain.handle('state:get', () => getPublicState());
  ipcMain.handle('stickers:list', () => getStickers());
  ipcMain.on('reminder:drink', (_e, amount) => {
    ensureToday();
    const ml = Number(amount);
    const add = Number.isFinite(ml) && ml > 0 ? ml : state.drinkMl;
    state.todayMl = Math.max(0, state.todayMl + add);
    saveState();
    updateTray();
    broadcastState();
    hideOverlay();
    scheduleNext(); // reset interval after drinking
  });
  ipcMain.on('reminder:snooze', (_e, minutes) => {
    const mins = Number(minutes);
    const m = Number.isFinite(mins) && mins > 0 ? mins : (Number(state.snoozeMin) || 5);
    state.snoozeUntil = Date.now() + m * 60 * 1000;
    saveState();
    hideOverlay();
    scheduleNext(m * 60 * 1000);
  });
  ipcMain.on('reminder:close', () => {
    hideOverlay();
  });
  ipcMain.on('settings:update', (_e, patch) => {
    if (!patch || typeof patch !== 'object') return;
    if (patch.intervalMin !== undefined) {
      const v = Number(patch.intervalMin);
      if (Number.isFinite(v) && v >= 1 && v <= 600) state.intervalMin = Math.round(v);
    }
    if (patch.drinkMl !== undefined) {
      const v = Number(patch.drinkMl);
      if (Number.isFinite(v) && v >= 50 && v <= 2000) state.drinkMl = Math.round(v);
    }
    if (patch.goalMl !== undefined) {
      const v = Number(patch.goalMl);
      if (Number.isFinite(v) && v >= 250 && v <= 10000) state.goalMl = Math.round(v);
    }
    if (patch.snoozeMin !== undefined) {
      const v = Number(patch.snoozeMin);
      if (Number.isFinite(v) && v >= 1 && v <= 120) state.snoozeMin = Math.round(v);
    }
    if (patch.soundEnabled !== undefined) state.soundEnabled = !!patch.soundEnabled;
    if (patch.launchAtLogin !== undefined) {
      state.launchAtLogin = !!patch.launchAtLogin;
      applyLaunchAtLogin();
    }
    saveState();
    updateTray();
    broadcastState();
    // reschedule with new interval (keeps simple)
    if (patch.intervalMin !== undefined && !state.paused) scheduleNext();
  });
  ipcMain.on('settings:remind-now', () => { showReminder(); scheduleNext(); });
  ipcMain.on('settings:pause-toggle', () => {
    state.paused = !state.paused;
    if (state.paused) { clearTimers(); state.snoozeUntil = 0; }
    else { scheduleNext(); }
    saveState(); updateTray(); broadcastState();
  });
  ipcMain.on('settings:reset-today', () => { ensureToday(); state.todayMl = 0; saveState(); updateTray(); broadcastState(); });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // if user launches again, show a reminder
    showReminder();
  });

  app.whenReady().then(() => {
    // hide dock icon - menu bar app
    if (process.platform === 'darwin' && app.dock) app.dock.hide();
    loadState();
    applyLaunchAtLogin();
    registerIpc();
    registerPowerEvents();
    createTray();
    console.log('Water Break running. Next reminder in', state.intervalMin, 'min.');
    // show once on launch so the user sees it immediately, then schedule next
    setTimeout(() => {
      showReminder();
      scheduleNext();
    }, 1200);
  });
}

app.on('window-all-closed', (e) => {
  // keep running in tray
  e.preventDefault();
});

app.on('before-quit', () => {
  saveState();
});
