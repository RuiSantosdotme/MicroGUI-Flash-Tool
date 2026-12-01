const MB = 1024 * 1024;

function filePair(stem) {
  return { full: stem + '-full-v….bin', app: stem + '-app-v….bin' };
}

const CYD_LAYOUT = [
  { name: 'nvs', offset: 0x9000, size: 0x5000 },
  { name: 'otadata', offset: 0xe000, size: 0x2000 },
  { name: 'app0', offset: 0x10000, size: 0x300000 },
  { name: 'spiffs', offset: 0x310000, size: 0xe0000 },
  { name: 'coredump', offset: 0x3f0000, size: 0x10000 },
];

const FREENOVE_S3_LAYOUT = [
  { name: 'nvs', offset: 0x9000, size: 0x5000 },
  { name: 'otadata', offset: 0xe000, size: 0x2000 },
  { name: 'app0', offset: 0x10000, size: 0x400000 },
  { name: 'app1', offset: 0x410000, size: 0x400000 },
  { name: 'spiffs', offset: 0x810000, size: 0x7d0000 },
  { name: 'coredump', offset: 0xfe0000, size: 0x20000 },
];

const NODE_LAYOUT = [
  { name: 'nvs', offset: 0x9000, size: 0x5000 },
  { name: 'otadata', offset: 0xe000, size: 0x2000 },
  { name: 'app0', offset: 0x10000, size: 0x1e0000 },
  { name: 'app1', offset: 0x1f0000, size: 0x1e0000 },
  { name: 'coredump', offset: 0x3d0000, size: 0x10000 },
];

const CYD28 = {
  kind: 'display',
  product: 'MicroGUI',
  chip: 'ESP32',
  chips: ['ESP32'],
  flash: '4MB',
  flashBytes: 4 * MB,
  appOffset: 0x10000,
  appSize: 0x300000,
  storageOffset: 0x310000,
  layout: CYD_LAYOUT,
  firmware: 'esp32-2432s028r',
  files: filePair('microgui-esp32-cyd'),
  setupAp: 'MicroGUI_AP',
  mdns: 'http://microgui.local/',
  supported: true,
};

export const BOARDS = [
  Object.assign({}, CYD28, {
    id: 'esp32-2432s028r',
    model: 'ESP32-2432S028R',
    title: 'CYD 2.8″',
    variant: 'Classic, one micro-USB or USB-C port',
    specs: ['2.8″ 320×240', 'ILI9341', 'Resistive touch'],
    ports: [{ type: 'micro', at: 0.32 }],
    inch: 2.8,
  }),
  Object.assign({}, CYD28, {
    id: 'esp32-2432s028r-2usb',
    model: 'ESP32-2432S028R',
    title: 'CYD 2.8″ with 2 USB',
    variant: 'micro-USB and USB-C ports',
    specs: ['2.8″ 320×240', 'ST7789', 'Resistive touch'],
    ports: [{ type: 'c', at: 0.54 }, { type: 'micro', at: 0.74 }],
    inch: 2.8,
    note: 'Same firmware as the classic CYD. Its ST7789 panel needs one setting after the first start: '
      + 'in the editor open Settings › Display and set Panel to ST7789. Until then the colors can look wrong.',
    noteLevel: 'warn',
  }),
  {
    id: 'freenove-fnk0104',
    kind: 'display',
    product: 'MicroGUI',
    model: 'Freenove FNK0104',
    title: 'Freenove ESP32-S3 2.8″',
    variant: 'ESP32-S3 with 8 MB PSRAM, one USB-C port',
    specs: ['2.8″ 320×240 IPS', 'Capacitive touch', '8 MB PSRAM'],
    chip: 'ESP32-S3',
    chips: ['ESP32-S3'],
    flash: '16MB',
    flashBytes: 16 * MB,
    appOffset: 0x10000,
    appSize: 0x400000,
    storageOffset: 0x810000,
    layout: FREENOVE_S3_LAYOUT,
    ota: true,
    native: true,
    firmware: 'freenove-fnk0104',
    files: filePair('microgui-esp32s3-freenove'),
    setupAp: 'MicroGUI_S3_AP',
    mdns: 'http://microgui-s3.local/',
    supported: true,
    inch: 2.8,
    note: 'Its own MicroGUI file: microgui-esp32s3-freenove-full-v….bin (the CYD\'s file does not start on it). The board\'s PSRAM gives screens more room: up to 20 screens of 48 widgets. '
      + 'The FNK0104B has the capacitive touch panel; the FNK0104A is the same board without touch.',
  },
  {
    id: 'esp32-node',
    kind: 'node',
    product: 'ESP32 Node',
    model: 'ESP32 board',
    title: 'ESP32 Node',
    variant: 'ESP32, ESP32-S3, ESP32-C3 or ESP32-C6',
    specs: ['ESP32 · S3 · C3 · C6', '4 MB flash', 'Sensor, trigger, outputs'],
    chip: null,
    chips: ['ESP32', 'ESP32-S3', 'ESP32-C3', 'ESP32-C6'],
    flash: '4MB',
    flashBytes: 4 * MB,
    appOffset: 0x10000,
    appSize: 0x1e0000,
    ota: true,
    layout: NODE_LAYOUT,
    firmware: 'esp32-node',
    setupAp: 'ESP32_Node_AP',
    mdns: 'http://esp32-node.local/',
    supported: true,
    note: 'The companion firmware for a separate ESP32 board (a sensor, a trigger and up to four outputs) that reports to your display. '
      + 'Each chip has its own .bin: step 2 detects the chip, and step 3 checks the file is the one for it. Boards need 4 MB of flash.',
  },
];

const NODE_TAGS = { 'ESP32': 'esp32', 'ESP32-S3': 'esp32s3', 'ESP32-C3': 'esp32c3', 'ESP32-C6': 'esp32c6' };

export function fileNames(board, chip) {
  if (board && board.files) return board.files;
  if (board && board.kind === 'node') return filePair('node-' + (NODE_TAGS[chip] || '<chip>'));
  return filePair('microgui-esp32-cyd');
}

export function chipList(board, word) {
  const c = (board && board.chips) || [];
  return c.length < 2 ? c.join('') : c.slice(0, -1).join(', ') + ' ' + (word || 'or') + ' ' + c[c.length - 1];
}

export function boardById(id) {
  for (const b of BOARDS) if (b.id === id && b.supported) return b;
  return null;
}

export const USB_FILTERS = [
  { usbVendorId: 0x1a86 },
  { usbVendorId: 0x10c4 },
  { usbVendorId: 0x0403 },
  { usbVendorId: 0x303a },
];

const USB_CHIPS = {
  '1a86:7523': 'CH340', '1a86:7522': 'CH340K', '1a86:55d4': 'CH9102', '1a86:55d3': 'CH343',
  '10c4:ea60': 'CP210x', '0403:6001': 'FTDI FT232R', '0403:6015': 'FTDI FT231X', '303a:1001': 'ESP32 USB',
};
const USB_VENDORS = { 0x1a86: 'WCH', 0x10c4: 'Silicon Labs', 0x0403: 'FTDI', 0x303a: 'Espressif' };

function hex4(n) { return ('000' + n.toString(16)).slice(-4); }

export function usbName(info) {
  if (!info || info.usbVendorId == null) return 'Serial port';
  const id = hex4(info.usbVendorId) + ':' + hex4(info.usbProductId || 0);
  const name = USB_CHIPS[id] || USB_VENDORS[info.usbVendorId] || 'USB serial';
  return name + ' (' + id.toUpperCase() + ')';
}
