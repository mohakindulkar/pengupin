'use strict';
// Keeps the app up to date from this repository's GitHub releases.
// It downloads quietly and installs only when asked, or the next time the app is closed.

const EVERY = 6 * 60 * 60 * 1000;

function reason(e) {
  if (/net::ERR_/.test(e.message)) return 'offline';
  // The library uses more than one code for this, but always this text.
  return /^No published versions/.test(e.message) ? 'none' : 'failed';
}

class Updates {
  /**
   * @param updater electron-updater's autoUpdater, or null where updating is not possible (running from source)
   * @param onChange called when `state` changes: { status, version }
   *   status: off, idle, checking, latest, downloading, ready, none (nothing published yet), offline or failed
   */
  constructor(updater, onChange = () => {}) {
    this.updater = updater;
    this.onChange = onChange;
    this.asked = false;
    this.state = { status: updater ? 'idle' : 'off', version: null };
    if (!updater) return;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.logger = null;
    updater.requestHeaders = { 'x-user-staging-id': '' }; // the library would send an ID for this computer
    updater.on('update-available', (i) => this.to('downloading', i.version));
    updater.on('update-not-available', () => this.to(this.asked ? 'latest' : 'idle'));
    updater.on('update-downloaded', (i) => this.to('ready', i.version));
    updater.on('error', (e) => {
      console.error('Update:', String(e.message).split('\n')[0]);
      // Being offline is normal. Only say so to someone who asked.
      this.to(this.asked ? reason(e) : 'idle');
    });
  }

  to(status, version = null) {
    this.state = { status, version };
    this.onChange(this.state);
  }

  begin() {
    if (!this.updater) return;
    this.check();
    setInterval(() => this.check(), EVERY).unref();
  }

  /** @param asked true when a person pressed the button and is waiting for an answer */
  async check(asked = false) {
    if (!this.updater) return;
    this.asked = this.asked || asked;
    if (['checking', 'downloading', 'ready'].includes(this.state.status)) return;
    this.to('checking');
    try {
      const result = await this.updater.checkForUpdates();
      if (result && result.downloadPromise) await result.downloadPromise;
    } catch { /* the error event has already dealt with it */ }
    this.asked = false;
  }

  install() {
    if (this.state.status === 'ready') this.updater.quitAndInstall(true, true); // no wizard, then open again
  }
}

module.exports = { Updates };
