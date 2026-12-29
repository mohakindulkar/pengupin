'use strict';
// Decides when someone has drifted and when they are back. Pure logic: no Electron, no clock.
// Nothing that goes in here (app names, window titles) is ever written to disk.

const BROWSERS = new Set([
  'chrome.exe', 'msedge.exe', 'firefox.exe', 'brave.exe', 'opera.exe', 'arc.exe', 'vivaldi.exe', 'zen.exe',
]);

// Only checked inside browsers, so a file called "reddit poster.psd" in Photoshop stays work.
const SITES = [
  { key: 'instagram', test: /\binstagram\b/i },
  { key: 'youtube', test: /\byoutube\b/i },
  { key: 'reddit', test: /\breddit\b|\br\/\w+/i },
  { key: 'x', test: /\/ X\b|\btwitter\b/i },
  { key: 'facebook', test: /\bfacebook\b/i },
  { key: 'tiktok', test: /\btiktok\b/i },
  { key: 'netflix', test: /\bnetflix\b/i },
  { key: 'whatsapp', test: /\bwhatsapp\b/i },
];

const SPEEDS = {
  normal: { away: 60, idle: 240 },
  demo: { away: 6, idle: 20 },
};

// Parts of Windows and background tools. Nobody works in these, and opening the Start menu is not drifting.
const SYSTEM = new Set([
  'textinputhost.exe', 'shellexperiencehost.exe', 'searchhost.exe', 'searchapp.exe', 'startmenuexperiencehost.exe', 'lockapp.exe',
  'msedgewebview2.exe', 'widgets.exe', 'widgetboard.exe', 'cloudflare warp.exe', 'nvidia overlay.exe', 'nvidia share.exe',
]);

/** What the foreground window counts as: { key, label }. */
function identify(win) {
  if (!win || !win.exe) return null;
  const exe = win.exe.toLowerCase();
  if (SYSTEM.has(exe)) return null;
  if (BROWSERS.has(exe)) {
    const site = SITES.find((s) => s.test.test(win.title || ''));
    if (site) return { key: `site:${site.key}`, label: site.key };
  }
  return { key: exe, label: exe.replace(/\.exe$/, '') };
}

class DriftDetector {
  constructor({ work = [], speed = 'normal' } = {}) {
    this.work = new Set(work.map((w) => w.toLowerCase()));
    this.limits = SPEEDS[speed];
    this.state = 'working';
    this.awaySince = null;
    this.driftedAt = null;
    this.last = null;
  }

  setSpeed(speed) { this.limits = SPEEDS[speed]; }

  allow(key) { this.work.add(key.toLowerCase()); }

  // With no work apps picked, only stepping away from the computer counts as drifting.
  isWork(id) { return this.work.size === 0 || this.work.has(id.key); }

  /** The app in front, when it is not work. */
  awayFrom() { return this.last && !this.isWork(this.last) ? this.last : null; }

  /** Forget time away, for example after a pause. */
  reset() { this.awaySince = null; this.driftedAt = null; this.state = 'working'; }

  /**
   * @param now   seconds
   * @param win   foreground window { exe, title, own } or null when unknown
   * @param idle  seconds since the last key press or mouse move
   * @returns null, { type: 'drift', reason } or { type: 'return', awayFor }
   */
  tick(now, win, idle) {
    // Our own panel, and moments when Windows reports no window, are neither work nor drift.
    const id = win && !win.own ? identify(win) : null;
    if (id) this.last = id;
    const off = id ? !this.isWork(id) : this.awaySince !== null;
    const away = idle >= this.limits.idle;

    if (off && this.awaySince === null) this.awaySince = now;
    if (!off) this.awaySince = null;

    if (this.state === 'working') {
      const offLong = off && now - this.awaySince >= this.limits.away;
      if (!offLong && !away) return null;
      this.state = 'drifted';
      // Count from when attention left, not from when we noticed.
      this.driftedAt = offLong ? this.awaySince : now - idle;
      return { type: 'drift', reason: offLong ? 'other-app' : 'idle' };
    }
    // Opening our own panel is not getting back to work. An unknown window gets the benefit of the doubt.
    if (off || away || (win && win.own)) return null;
    const awayFor = now - this.driftedAt;
    this.reset();
    return { type: 'return', awayFor };
  }
}

module.exports = { SYSTEM, DriftDetector, identify, BROWSERS, SPEEDS };
