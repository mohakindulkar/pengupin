'use strict';
// Reads which window is in front, on Windows. Titles stay in memory only.
// ponytail: Windows only; on other systems it returns null and only idle time triggers a drift.
const path = require('path');

let read = () => null;
let list = () => [];
let back = () => {};

// Windows' own shell windows are never what someone works in.
const SHELL = new Set(['textinputhost.exe', 'shellexperiencehost.exe', 'searchhost.exe', 'startmenuexperiencehost.exe', 'lockapp.exe']);

if (process.platform === 'win32') {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const kernel32 = koffi.load('kernel32.dll');
  const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()');
  const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(intptr_t hWnd, _Out_ uint8_t *text, int max)');
  const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hWnd, _Out_ uint32_t *pid)');
  const OpenProcess = kernel32.func('intptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)');
  const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32_t flags, _Out_ uint8_t *name, _Inout_ uint32_t *size)');
  const CloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr_t h)');
  const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

  const GetTopWindow = user32.func('intptr_t __stdcall GetTopWindow(intptr_t hWnd)');
  const GetWindow = user32.func('intptr_t __stdcall GetWindow(intptr_t hWnd, uint32_t cmd)');
  const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hWnd)');
  const IsIconic = user32.func('bool __stdcall IsIconic(intptr_t hWnd)');
  const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(intptr_t hWnd)');
  let last = 0; // the window they were in before one of ours
  const GW_HWNDNEXT = 2;
  const GW_OWNER = 4;

  const describe = (hwnd) => {
    const pid = [0];
    GetWindowThreadProcessId(hwnd, pid);
    if (!pid[0]) return null;
    if (pid[0] === process.pid) return { exe: '', title: '', own: true };
    const h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid[0]);
    if (!h) return null;
    let exe = '';
    try {
      const name = Buffer.alloc(2048);
      const size = [1024];
      if (QueryFullProcessImageNameW(h, 0, name, size)) {
        exe = path.win32.basename(name.toString('utf16le', 0, size[0] * 2));
      }
    } finally {
      CloseHandle(h);
    }
    if (!exe) return null;
    const text = Buffer.alloc(1024);
    const n = GetWindowTextW(hwnd, text, 512);
    return { exe, title: text.toString('utf16le', 0, n * 2), own: false };
  };

  read = () => {
    const hwnd = GetForegroundWindow();
    const w = hwnd ? describe(hwnd) : null;
    if (w && !w.own && !SHELL.has(w.exe.toLowerCase())) last = hwnd;
    return w;
  };

  // Windows only allows this while one of our windows is in front, so call it before hiding ours.
  back = () => { if (last && IsWindowVisible(last) && !IsIconic(last)) SetForegroundWindow(last); };

  list = () => {
    const found = [];
    let hwnd = GetTopWindow(0);
    for (let i = 0; hwnd && i < 2000; i++, hwnd = GetWindow(hwnd, GW_HWNDNEXT)) {
      if (!IsWindowVisible(hwnd) || GetWindow(hwnd, GW_OWNER)) continue;
      const w = describe(hwnd);
      if (w && !w.own && w.title && !SHELL.has(w.exe.toLowerCase())) found.push(w);
    }
    return found;
  };
}

module.exports = {
  foreground() {
    try { return read(); } catch { return null; }
  },
  /** Puts the window they were working in back in front. */
  goBack() {
    try { back(); } catch (e) { console.error('Could not go back:', e.message); }
  },
  /** Open windows, front to back. */
  openWindows() {
    try { return list(); } catch { return []; }
  },
};
