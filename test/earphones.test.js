'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Earphones, frame, split, modeIn, crc16, looksRight, MODES } = require('../src/earphones');

// Pretends to be a pair of earphones.
function fake({ name = 'CMF Buds 2 Plus', connected = true, deaf = false } = {}) {
  const log = [];
  let mode = MODES.off;
  let open = 0;
  return {
    log,
    get mode() { return mode; },
    get open() { return open; },
    find: () => [{ name: 'JBL Speaker', address: 1n, connected: true }, { name, address: 2n, connected }],
    radio() {
      let out = Buffer.alloc(0);
      return {
        find: this.find,
        open: async (address) => {
          assert.equal(address, 2n, 'never talks to other devices');
          open++;
          return {
            send(b) {
              assert.equal(crc16(b.subarray(0, -2)), b.readUInt16LE(b.length - 2));
              if (deaf) return;
              const command = b[3] | (b[4] << 8);
              if (command === 0xf00f) { mode = b[9]; log.push(mode); }
              if (command === 0xc01e) out = Buffer.concat([out, frame(0x401e, [1, 1, 0, 0, mode, 0])]);
            },
            receive() { const b = out.subarray(0, 5); out = out.subarray(5); return Buffer.from(b); }, // in dribs and drabs
            close() { open--; },
          };
        },
      };
    },
  };
}

test('messages match the known format', () => {
  assert.equal(crc16(Buffer.from('123456789')), 0x4b37, 'the standard check value');
  const f = frame(0xf00f, [0x01, MODES.transparent, 0x00]);
  assert.deepEqual([...f.subarray(0, 7)], [0x55, 0x60, 0x01, 0x0f, 0xf0, 0x03, 0x00]);
  assert.deepEqual([...f.subarray(8, 11)], [1, 7, 0]);
});

test('replies are found among noise and half messages', () => {
  const reply = frame(0x401e, [1, 1, 0, 0, MODES.cancel, 0]);
  const { frames, rest } = split(Buffer.concat([Buffer.from([9, 9]), reply, reply.subarray(0, 6)]));
  assert.equal(frames.length, 1);
  assert.equal(modeIn(frames[0]), MODES.cancel);
  assert.equal(rest.length, 6);
  assert.equal(modeIn(frame(0x4007, [1, 1, 0, 0, 1, 0])), null, 'a battery message is not a mode');
});

test('it switches and confirms, then lets go of the connection', async () => {
  const buds = fake();
  const seen = [];
  const e = new Earphones(buds.radio(), (s) => seen.push(s));
  await e.set('cancel');
  assert.equal(buds.mode, MODES.cancel);
  assert.deepEqual(seen, [{ name: 'CMF Buds 2 Plus', mode: 'cancel', ok: true }]);
  assert.equal(buds.open, 0);
});

test('quick changes end on the last one', async () => {
  const buds = fake();
  const e = new Earphones(buds.radio());
  e.set('cancel'); e.set('transparent'); e.set('cancel');
  await e.set('transparent');
  assert.equal(buds.mode, MODES.transparent);
  assert.ok(buds.log.length <= 2);
});

test('missing or silent earphones never break a session', async () => {
  const seen = [];
  await new Earphones(fake({ connected: false }).radio(), (s) => seen.push(s)).set('cancel');
  await new Earphones(fake({ deaf: true }).radio(), (s) => seen.push(s)).set('cancel');
  assert.equal(seen[0], null);
  assert.equal(seen[1].ok, false);
});

test('only Nothing and CMF names are used', () => {
  for (const n of ['CMF Buds 2 Plus', 'Nothing Ear (2)', 'Ear (a)', 'Headphone (1)']) assert.ok(looksRight(n), n);
  for (const n of ['Galaxy Buds2', 'WH-1000XM5', 'Bear Speaker', 'EarFun Air']) assert.ok(!looksRight(n), n);
});

test('asking Windows for devices works, with or without Bluetooth', () => {
  const found = require('../src/bluetooth').radio().find();
  assert.ok(Array.isArray(found)); // throws if Windows does not accept the search
});
