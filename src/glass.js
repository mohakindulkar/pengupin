'use strict';
// What is behind the panel, for its frosted glass. Windows only; elsewhere the panel uses a plain colour.
// It asks Windows for a picture of only DOTS, each the average of a patch of screen, so no word or face is ever in it.
const DOTS = { width: 24, height: 45 };

let look = () => null;
if (process.platform === 'win32') {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const gdi32 = koffi.load('gdi32.dll');
  const GetDC = user32.func('intptr_t __stdcall GetDC(intptr_t hWnd)');
  const ReleaseDC = user32.func('int __stdcall ReleaseDC(intptr_t hWnd, intptr_t dc)');
  const CreateCompatibleDC = gdi32.func('intptr_t __stdcall CreateCompatibleDC(intptr_t dc)');
  const CreateCompatibleBitmap = gdi32.func('intptr_t __stdcall CreateCompatibleBitmap(intptr_t dc, int w, int h)');
  const SelectObject = gdi32.func('intptr_t __stdcall SelectObject(intptr_t dc, intptr_t object)');
  const SetStretchBltMode = gdi32.func('int __stdcall SetStretchBltMode(intptr_t dc, int mode)');
  const StretchBlt = gdi32.func('bool __stdcall StretchBlt(intptr_t to, int x, int y, int w, int h, intptr_t from, int fx, int fy, int fw, int fh, uint32_t how)');
  const GetDIBits = gdi32.func('int __stdcall GetDIBits(intptr_t dc, intptr_t bitmap, uint32_t start, uint32_t lines, _Out_ uint8_t *bits, _Inout_ uint8_t *info, uint32_t usage)');
  const DeleteObject = gdi32.func('bool __stdcall DeleteObject(intptr_t object)');
  const DeleteDC = gdi32.func('bool __stdcall DeleteDC(intptr_t dc)');
  const HALFTONE = 4; // averages the dots it leaves out
  const SRCCOPY = 0x00cc0020; // leaves out see-through windows, so the glass never sees the panel or the ball
  const CAPTUREBLT = 0x40000000; // takes them in

  look = ({ x, y, width, height }, { width: w, height: h }, all) => {
    const screen = GetDC(0);
    const dc = CreateCompatibleDC(screen);
    const bitmap = CreateCompatibleBitmap(screen, w, h);
    const before = SelectObject(dc, bitmap);
    try {
      SetStretchBltMode(dc, HALFTONE);
      if (!StretchBlt(dc, 0, 0, w, h, screen, x, y, width, height, all ? SRCCOPY | CAPTUREBLT : SRCCOPY)) return null;
      SelectObject(dc, before); // a bitmap in use cannot be read
      const info = Buffer.alloc(40);
      info.writeUInt32LE(40, 0);
      info.writeInt32LE(w, 4);
      info.writeInt32LE(-h, 8); // from the top down
      info.writeUInt16LE(1, 12);
      info.writeUInt16LE(32, 14);
      const data = Buffer.alloc(w * h * 4);
      return GetDIBits(dc, bitmap, 0, h, data, info, 0) === h ? { width: w, height: h, data } : null;
    } finally {
      SelectObject(dc, before);
      DeleteObject(bitmap);
      DeleteDC(dc);
      ReleaseDC(0, screen);
    }
  };
}

/** @param rect in real screen pixels  @param all with our own windows, for the test  @returns {{ width, height, data }|null} blue, green, red and nothing for every dot */
module.exports = {
  behind(rect, dots = DOTS, all = false) {
    try { return look(rect, dots, all); } catch (e) { console.error('No glass:', e.message); return null; }
  },
};
