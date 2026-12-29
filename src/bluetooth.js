'use strict';
// The Windows side of earphones.js: finds paired devices and opens their control channel.
// On other systems it finds nothing.

const none = { find: () => [], open: async () => { throw new Error('Bluetooth control needs Windows'); } };

function windowsRadio() {
  const koffi = require('koffi');
  const bt = koffi.load('bthprops.cpl');
  const ws = koffi.load('ws2_32.dll');
  const FindFirst = bt.func('intptr_t __stdcall BluetoothFindFirstDevice(uint8_t *params, _Inout_ uint8_t *info)');
  const FindNext = bt.func('bool __stdcall BluetoothFindNextDevice(intptr_t find, _Inout_ uint8_t *info)');
  const FindClose = bt.func('bool __stdcall BluetoothFindDeviceClose(intptr_t find)');
  const GetLastError = koffi.load('kernel32.dll').func('uint32_t __stdcall GetLastError()');
  const WSAStartup = ws.func('int __stdcall WSAStartup(uint16_t version, _Out_ uint8_t *data)');
  const WSAGetLastError = ws.func('int __stdcall WSAGetLastError()');
  const socket = ws.func('intptr_t __stdcall socket(int family, int type, int protocol)');
  const connect = ws.func('int __stdcall connect(intptr_t s, uint8_t *addr, int len)');
  const send = ws.func('int __stdcall send(intptr_t s, uint8_t *data, int len, int flags)');
  const recv = ws.func('int __stdcall recv(intptr_t s, _Out_ uint8_t *data, int len, int flags)');
  const ioctlsocket = ws.func('int __stdcall ioctlsocket(intptr_t s, int32_t cmd, _Inout_ uint32_t *arg)');
  const closesocket = ws.func('int __stdcall closesocket(intptr_t s)');
  WSAStartup(0x0202, Buffer.alloc(512));

  // Service aeac4a03-dff5-498f-843a-34487cf133eb, laid out as a Windows GUID.
  const SERVICE = Buffer.from('034aacaef5df8f49843a34487cf133eb', 'hex');
  const addr = Buffer.alloc(30); // SOCKADDR_BTH, packed. Kept here so it outlives the call that runs in the background.
  const FIONBIO = -2147195266; // 0x8004667e

  return {
    find() {
      const params = Buffer.alloc(40); // BLUETOOTH_DEVICE_SEARCH_PARAMS
      params.writeUInt32LE(40, 0);
      for (const at of [4, 8, 16]) params.writeUInt32LE(1, at); // paired, remembered, connected. No radio scan.
      const info = Buffer.alloc(560); // BLUETOOTH_DEVICE_INFO
      info.writeUInt32LE(560, 0);
      const found = [];
      const find = FindFirst(params, info);
      if (!find) {
        const code = GetLastError();
        // 259 is "nothing found". The others mean Bluetooth is missing or off.
        if (code === 1306 || code === 87) throw new Error(`Windows rejected the search (${code})`);
        return found;
      }
      do {
        found.push({
          address: info.readBigUInt64LE(8),
          connected: info.readUInt32LE(20) !== 0,
          name: info.toString('utf16le', 64, 560).split('\0')[0],
        });
      } while (FindNext(find, info));
      FindClose(find);
      return found;
    },

    async open(address) {
      const s = socket(32, 1, 3); // AF_BTH, SOCK_STREAM, BTHPROTO_RFCOMM
      if (Number(s) === -1) throw new Error(`no Bluetooth socket (${WSAGetLastError()})`);
      addr.writeUInt16LE(32, 0);
      addr.writeBigUInt64LE(BigInt(address), 2);
      SERVICE.copy(addr, 10);
      // Connecting can take seconds, so it runs off the main thread.
      const failed = await new Promise((done, fail) => connect.async(s, addr, addr.length, (e, r) => (e ? fail(e) : done(r))));
      if (failed) { closesocket(s); throw new Error('the earphones did not answer. Another app may be using them'); }
      ioctlsocket(s, FIONBIO, [1]);
      const buffer = Buffer.alloc(1024);
      return {
        send(bytes) { if (send(s, bytes, bytes.length, 0) !== bytes.length) throw new Error(`send failed (${WSAGetLastError()})`); },
        receive() { const n = recv(s, buffer, buffer.length, 0); return Buffer.from(buffer.subarray(0, Math.max(0, n))); },
        close() { closesocket(s); },
      };
    },
  };
}

function radio() {
  if (process.platform !== 'win32') return none;
  try { return windowsRadio(); } catch (e) { console.error('Bluetooth is not available:', e.message); return none; }
}

module.exports = { radio };
