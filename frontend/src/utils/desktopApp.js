/*
 * Desktop app (12-12-2026, plant: "desktop application download krne ka option do — link wala or local LAN ke liye bhi").
 * A Windows file "Line Pulse … .cmd": double-clicked once, it puts a "Line Pulse" icon on the desktop that opens the
 * dashboard in its own app window (Microsoft Edge / Chrome app mode: no address bar, no tabs), and opens it. Works on the
 * plain LAN address too (a browser "Install app" needs https). Plain commands only — nothing hidden, nothing installed.
 */
const SAFE_URL = /^https?:\/\/[A-Za-z0-9.\-]+(:\d{1,5})?(\/[A-Za-z0-9._~\/\-]*)?$/;

/** the dashboard address to open (…/frontend/dist/), or null when it is not a plain safe address */
export function appUrl(u) {
  const s = String(u || '').trim().replace(/[?#].*$/, '');
  const base = s.replace(/\/(index\.html)?$/, '/') .replace(/([^/])$/, '$1/');
  return SAFE_URL.test(base) ? base : null;
}

/** is this a plant (LAN) address: 192.168.x / 10.x / 172.16–31.x / localhost */
export function isLan(u) {
  const m = /^https?:\/\/([^/:]+)/.exec(String(u || ''));
  if (!m) return false;
  const h = m[1];
  return /^(192\.168\.|10\.|127\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === 'localhost';
}

/** the .cmd file's text (Windows line ends); name: the desktop icon's name */
export function desktopCmd(url, name) {
  const app = appUrl(url);
  if (!app) throw new Error('Not a dashboard address');
  const nm = String(name || 'Line Pulse').replace(/[^A-Za-z0-9 ()\-]/g, '').slice(0, 40) || 'Line Pulse';
  return [
    '@echo off',
    'rem Dixon Line Pulse - desktop app. Puts a "' + nm + '" icon on the desktop and opens the dashboard in its own window.',
    'setlocal',
    'set "APP=' + app + '"',
    'set "LPNAME=' + nm + '"',
    'set "LPDIR=%LOCALAPPDATA%\\LinePulse"',
    'set "B=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if not exist "%B%" set "B=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if not exist "%B%" set "B=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not exist "%B%" set "B=%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not exist "%B%" goto nobrowser',
    'if not exist "%LPDIR%" mkdir "%LPDIR%"',
    'curl.exe -s -f -o "%LPDIR%\\linepulse.ico" "%APP%pwa/linepulse.ico"',
    'powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath(\'Desktop\')+\'\\\'+$env:LPNAME+\'.lnk\'); $s.TargetPath=$env:B; $s.Arguments=\'--app=\'+$env:APP; if (Test-Path ($env:LPDIR+\'\\linepulse.ico\')) { $s.IconLocation=$env:LPDIR+\'\\linepulse.ico\' }; $s.Description=\'Dixon Line Pulse\'; $s.Save()"',
    'start "" "%B%" --app="%APP%"',
    'echo The "%LPNAME%" icon is on your desktop now.',
    'exit /b 0',
    ':nobrowser',
    'echo Microsoft Edge or Google Chrome is needed for the Line Pulse desktop app.',
    'pause',
    '',
  ].join('\r\n');
}

/** download the .cmd in the browser */
export function downloadDesktopApp(url, name) {
  const text = desktopCmd(url, name);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
  a.download = `${String(name || 'Line Pulse').replace(/[^A-Za-z0-9 ()\-]/g, '')}.cmd`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
