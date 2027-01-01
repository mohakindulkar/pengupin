'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const SEND = ['start', 'stop', 'pause', 'set', 'panel', 'hide-panel', 'panel-ready', 'allow', 'note', 'park', 'unpark', 'update', 'size', 'hover', 'bubble-size', 'drag-start', 'drag-move', 'drag-end', 'beat', 'more', 'break'];
const ON = ['panel-prepare', 'panel-open', 'panel-close', 'note-open', 'note-away', 'state', 'ended', 'beat', 'gulp'];

contextBridge.exposeInMainWorld('sam', {
  send: (channel, data) => { if (SEND.includes(channel)) ipcRenderer.send(channel, data); },
  on: (channel, fn) => { if (ON.includes(channel)) ipcRenderer.on(channel, (_, data) => fn(data)); },
  snapshot: () => ipcRenderer.invoke('snapshot'),
  /** The music by name, each a function that reads it. */
  music: async () => Object.fromEntries((await ipcRenderer.invoke('music')).map((n) => [n, () => ipcRenderer.invoke('sound', n)])),
});
