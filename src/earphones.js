'use strict';
// Switches Nothing and CMF earphones between noise cancelling and transparency over Bluetooth.
//
// The message format and mode numbers come from CMF Tray (MIT, https://github.com/abhineet00/cmf-tray),
// which builds on the ear-web project. Unofficial, and not affiliated with Nothing.
//
// It connects only for the second it takes to switch, so other apps can still use the control channel.

const MODES = { cancel: 0x01, transparent: 0x07, off: 0x05 };
const SET_MODE = 0xf00f;
const READ_MODE = 0xc01e;
const MODE_REPLIES = [0x401e, 0xe003];

function crc16(bytes) {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
  }
  return crc;
}

let seq = 0;
function frame(command, payload = []) {
  seq = (seq % 249) + 1;
  const body = [0x55, 0x60, 0x01, command & 0xff, command >> 8, payload.length, 0, seq, ...payload];
  const crc = crc16(body);
  return Buffer.from([...body, crc & 0xff, crc >> 8]);
}

/** Splits received bytes into whole messages. Returns { frames, rest }. */
function split(buffer) {
  const frames = [];
  let at = 0;
  while (true) {
    const start = buffer.indexOf(Buffer.from([0x55, 0x60]), at);
    if (start < 0) return { frames, rest: buffer.subarray(Math.max(at, buffer.length - 1)) };
    const total = start + 8 <= buffer.length ? 8 + buffer[start + 5] + 2 : Infinity;
    if (start + total > buffer.length) return { frames, rest: buffer.subarray(start) };
    frames.push(buffer.subarray(start, start + total));
    at = start + total;
  }
}

/** The mode a message reports, or null if it is about something else. */
function modeIn(f) {
  return MODE_REPLIES.includes(f[3] | (f[4] << 8)) && f.length >= 14 ? f[12] : null;
}

const looksRight = (name) => /\b(cmf|nothing)\b/i.test(name) || /^(ear|headphone) \(/i.test(name);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Keeps the earphones in the mode last asked for.
 * @param radio { find(): [{ name, address, connected }], open(address): Promise<{ send, receive, close }> }
 * @param onStatus called with { name, mode, ok }
 */
class Earphones {
  constructor(radio, onStatus = () => {}) {
    this.radio = radio;
    this.onStatus = onStatus;
    this.wanted = null;
    this.busy = null;
  }

  /** Safe to call often: quick changes collapse into the last one. */
  set(mode) {
    this.wanted = mode;
    this.busy = this.busy || this.run().finally(() => { this.busy = null; });
    return this.busy;
  }

  async run() {
    while (this.wanted) {
      const mode = this.wanted;
      let device = null;
      try { device = this.radio.find().find((d) => d.connected && looksRight(d.name)); } catch (e) { console.error('Earphones:', e.message); }
      if (!device) { this.wanted = null; this.onStatus(null); return; }
      let ok = false;
      try { ok = await this.switchTo(device, mode); } catch (e) { console.error('Earphones:', e.message); }
      this.onStatus({ name: device.name, mode, ok });
      if (this.wanted === mode) this.wanted = null;
    }
  }

  async switchTo(device, mode) {
    const link = await this.radio.open(device.address);
    try {
      link.send(frame(SET_MODE, [0x01, MODES[mode], 0x00]));
      await wait(150);
      link.send(frame(READ_MODE));
      let bytes = Buffer.alloc(0);
      for (let i = 0; i < 20; i++) {
        await wait(75);
        const { frames, rest } = split(Buffer.concat([bytes, link.receive()]));
        bytes = rest;
        // The earphones may first report the mode they are leaving, so keep listening for the new one.
        if (frames.some((f) => modeIn(f) === MODES[mode])) return true;
      }
      return false;
    } finally {
      link.close();
    }
  }
}

module.exports = { Earphones, frame, split, modeIn, crc16, looksRight, MODES };
