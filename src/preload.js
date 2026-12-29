'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const SEND = ['start', 'stop', 'pause', 'set', 'panel', 'hide-panel', 'allow', 'note', 'park', 'unpark', 'update', 'size', 'hover', 'bubble-size', 'drag-start', 'drag-move', 'drag-end'];
const ON = ['note-open', 'note-away', 'state', 'ended'];

contextBridge.exposeInMainWorld('sam', {
  send: (channel, data) => { if (SEND.includes(channel)) ipcRenderer.send(channel, data); },
  on: (channel, fn) => { if (ON.includes(channel)) ipcRenderer.on(channel, (_, data) => fn(data)); },
  snapshot: () => ipcRenderer.invoke('snapshot'),
  music: () => ipcRenderer.invoke('music'),
});
