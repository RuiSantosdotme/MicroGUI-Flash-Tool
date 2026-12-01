export const CHIP_IDS = {
  0: 'ESP32', 2: 'ESP32-S2', 5: 'ESP32-C3', 9: 'ESP32-S3', 12: 'ESP32-C2',
  13: 'ESP32-C6', 16: 'ESP32-H2', 18: 'ESP32-P4', 20: 'ESP32-C61', 23: 'ESP32-C5',
};
const FLASH_SIZES = ['1MB', '2MB', '4MB', '8MB', '16MB', '32MB', '64MB', '128MB'];
const FLASH_MODES = ['QIO', 'QOUT', 'DIO', 'DOUT'];
const FLASH_FREQS = { 0: '40 MHz', 1: '26 MHz', 2: '20 MHz', 15: '80 MHz' };
const APP_DESC_MAGIC = 0xabcd5432;
const PT_OFFSET = 0x8000;

const PRODUCTS = [
  { product: 'MicroGUI', marks: ['MicroGUI %s ready', 'MicroGUI_AP', 'microGUI %s ready', 'microGUI_AP', 'microGUI-%02X%02X', 'CYD Studio %s ready', 'CYD-Studio-%02X%02X'] },
  { product: 'ESP32 Node', marks: ['ESP32 Node %s ready', 'ESP32_Node_AP'] },
];
const CYD_DESC = 'CYDFW1;';
const DESC_NAMES = { 'microgui': 'MicroGUI', 'cyd-studio': 'MicroGUI', 'esp32-node': 'ESP32 Node' };

const LEVELS = { ok: 0, info: 1, warn: 2, bad: 3 };

export function hex(n) { return '0x' + (n >>> 0).toString(16); }

export function fmtSize(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}

export function sizeBytes(s) {
  const m = /^(\d+)(KB|MB)$/i.exec(s || '');
  if (!m) return 0;
  return parseInt(m[1], 10) * (m[2].toUpperCase() === 'MB' ? 1048576 : 1024);
}

function u16(b, o) { return b[o] | (b[o + 1] << 8); }
function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

function cstr(b, o, n) {
  let s = '';
  for (let i = 0; i < n && o + i < b.length; i++) {
    const c = b[o + i];
    if (!c) break;
    s += c >= 32 && c < 127 ? String.fromCharCode(c) : '?';
  }
  return s;
}

function ascii(s) {
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}

export function indexOfBytes(hay, needle, from, to) {
  const end = Math.min(to == null ? hay.length : to, hay.length) - needle.length;
  let i = hay.indexOf(needle[0], from || 0);
  while (i !== -1 && i <= end) {
    let j = 1;
    while (j < needle.length && hay[i + j] === needle[j]) j++;
    if (j === needle.length) return i;
    i = hay.indexOf(needle[0], i + 1);
  }
  return -1;
}

export function isErased(b) {
  for (let i = 0; i < b.length; i++) if (b[i] !== 0xff) return false;
  return true;
}

export function parseImageHeader(b, o) {
  if (b.length < o + 24 || b[o] !== 0xe9) return null;
  const segments = b[o + 1];
  if (segments < 1 || segments > 16) return null;
  const chipId = u16(b, o + 12);
  return {
    segments,
    flashMode: FLASH_MODES[b[o + 2]] || 'mode ' + b[o + 2],
    flashSize: FLASH_SIZES[b[o + 3] >> 4] || '',
    flashFreq: FLASH_FREQS[b[o + 3] & 15] || '',
    entry: u32(b, o + 4),
    chipId,
    chip: CHIP_IDS[chipId] || null,
  };
}

export function parsePartitionTable(b, o) {
  const parts = [];
  for (let e = o; e + 32 <= b.length && parts.length < 95; e += 32) {
    if (b[e] !== 0xaa || b[e + 1] !== 0x50) break;
    parts.push({ type: b[e + 2], subtype: b[e + 3], offset: u32(b, e + 4), size: u32(b, e + 8), name: cstr(b, e + 12, 16) });
  }
  if (!parts.length) return null;
  for (const p of parts) if (p.offset % 0x1000 || !p.size || p.offset + p.size > 0x10000000) return null;
  return parts;
}

export function parseAppDesc(b, appOff) {
  const o = appOff + 0x20;
  if (b.length < o + 256 || u32(b, o) !== APP_DESC_MAGIC) return null;
  return { version: cstr(b, o + 16, 32), project: cstr(b, o + 48, 32), time: cstr(b, o + 80, 16), date: cstr(b, o + 96, 16), idf: cstr(b, o + 112, 32) };
}

export function findFirmware(b, from, to) {
  const d = indexOfBytes(b, ascii(CYD_DESC), from, to);
  if (d >= 0) {
    const kv = {};
    cstr(b, d, 200).split(';').slice(1).forEach((p) => {
      const i = p.indexOf('=');
      if (i > 0) kv[p.slice(0, i)] = p.slice(i + 1);
    });
    return { product: DESC_NAMES[kv.name] || 'MicroGUI', by: 'descriptor', version: kv.ver || '', board: kv.board || '' };
  }
  for (const p of PRODUCTS) {
    for (const s of p.marks) if (indexOfBytes(b, ascii(s), from, to) >= 0) return { product: p.product, by: 'strings', version: '', board: '' };
  }
  return null;
}

export function nameHints(name) {
  const base = String(name || '').toLowerCase().replace(/\.bin$/, '');
  const word = (re) => new RegExp('(^|[-_. ])(' + re + ')([-_. ]|$)').test(base);
  let kind = '';
  if (word('full|merged|factory|combined')) kind = 'full';
  else if (word('app|update|ota|firmware')) kind = 'app';
  else if (/bootloader/.test(base)) kind = 'bootloader';
  else if (/partition/.test(base)) kind = 'partitions';
  const version = nameVersion(base);
  const node = /^node[-_ .]|esp32[-_ .]?node/.test(base);
  return { cyd: /microgui|cyd[-_ .]?studio/.test(base), node, kind, version };
}

const NAME_VERSION = /(?:^|[^0-9.])v?(\d+\.\d+\.\d+(?:[-.]?(?:alpha|beta|rc|dev|pre)(?:[-.]?\d+)?)?)(?![0-9])/;
const NAME_VERSION2 = /(?:^|[^0-9a-z.])v(\d+\.\d+)(?![0-9.])/;
export function nameVersion(name) {
  const base = String(name || '').toLowerCase().replace(/\.bin$/, '');
  const m = NAME_VERSION.exec(base) || NAME_VERSION2.exec(base);
  return m ? m[1] : '';
}

export function compareVersions(a, b) {
  const split = (v) => {
    const m = /^(\d+(?:\.\d+)*)(?:[-.]?([a-z]+)(?:[-.]?(\d+))?)?/.exec(String(v || '').toLowerCase().replace(/^v/, ''));
    return m ? { nums: m[1].split('.').map((n) => parseInt(n, 10)), pre: m[2] || '', preN: parseInt(m[3] || '0', 10) } : null;
  };
  const pa = split(a), pb = split(b);
  if (!pa || !pb) return pa ? 1 : pb ? -1 : 0;
  for (let i = 0; i < Math.max(pa.nums.length, pb.nums.length); i++) {
    const x = pa.nums[i] || 0, y = pb.nums[i] || 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  if (pa.pre !== pb.pre) {
    if (!pa.pre || !pb.pre) return pa.pre ? -1 : 1;
    return pa.pre < pb.pre ? -1 : 1;
  }
  return pa.preN === pb.preN ? 0 : pa.preN < pb.preN ? -1 : 1;
}

export function layoutMatches(parts, layout) {
  if (!parts || !layout) return false;
  return layout.every((want) => parts.some((p) => p.offset === want.offset && p.size === want.size));
}

export const KIND_LABEL = { full: 'Full image', app: 'App update', partitions: 'Partition table', bootloader: 'Bootloader', unknown: 'Unknown file' };

function worst(issues) {
  let lv = 'ok';
  for (const i of issues) if (LEVELS[i.level] > LEVELS[lv]) lv = i.level;
  return lv;
}

export function inspectImage(bytes, name, board, chip) {
  const r = {
    name, size: bytes.length, kind: 'unknown', address: null, chip: null, header: null, bootloader: null,
    partitions: null, appOffset: null, desc: null, fw: null, version: '', hints: nameHints(name), issues: [], level: 'ok',
  };
  const pt = bytes.length >= PT_OFFSET + 32 ? parsePartitionTable(bytes, PT_OFFSET) : null;
  const h0 = parseImageHeader(bytes, 0);
  if (pt) {
    r.kind = 'full';
    r.address = 0;
    r.partitions = pt;
    for (const off of [0x0, 0x1000, 0x2000]) {
      const h = parseImageHeader(bytes, off);
      if (h) { r.bootloader = Object.assign({ offset: off }, h); break; }
    }
    const app = pt.filter((p) => p.type === 0)[0];
    if (app && bytes.length > app.offset + 24) {
      r.appOffset = app.offset;
      r.header = parseImageHeader(bytes, app.offset);
    }
  } else if (bytes.length >= 32 && bytes[0] === 0xaa && bytes[1] === 0x50 && parsePartitionTable(bytes, 0)) {
    r.kind = 'partitions';
    r.partitions = parsePartitionTable(bytes, 0);
    r.address = PT_OFFSET;
  } else if (h0) {
    if (!parseAppDesc(bytes, 0) && bytes.length < 0x10000) {
      r.kind = 'bootloader';
      r.bootloader = Object.assign({ offset: 0 }, h0);
      r.address = h0.chip === 'ESP32' || h0.chip === 'ESP32-S2' ? 0x1000 : 0;
    } else {
      r.kind = 'app';
      r.appOffset = 0;
      r.header = h0;
      r.address = board && board.appOffset != null ? board.appOffset : 0x10000;
    }
  }
  r.chip = (r.bootloader && r.bootloader.chip) || (r.header && r.header.chip) || null;
  if (r.appOffset != null) {
    r.desc = parseAppDesc(bytes, r.appOffset);
    r.fw = findFirmware(bytes, r.appOffset, bytes.length);
  }
  r.version = (r.fw && r.fw.version) || r.hints.version || '';

  const add = (level, text) => r.issues.push({ level, text });
  if (r.kind === 'unknown') {
    add('bad', 'Not an ESP32 firmware image: it has no image header and no partition table. The board will most likely not start.');
  } else if (r.kind === 'partitions' || r.kind === 'bootloader') {
    add('bad', 'Only the ' + (r.kind === 'partitions' ? 'partition table' : 'bootloader')
      + ', not a whole firmware. Choose the …-full-v….bin file.');
  }
  if (r.kind === 'full' && r.bootloader && /^Q/.test(r.bootloader.flashMode)) {
    add('bad', 'Its bootloader is set to ' + r.bootloader.flashMode + ' flash mode: the chip reads it before quad mode is on, '
      + 'so the board will most likely restart over and over without starting. Download the file again.');
  }
  if (board) {
    const chips = board.chips || (board.chip ? [board.chip] : []);
    const prod = board.product || 'MicroGUI';
    if (r.chip && chips.length && chips.indexOf(r.chip) < 0) {
      add('bad', chips.length > 1
        ? 'Built for the ' + r.chip + '. The ' + board.title + ' firmware runs on the ' + chips.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.'
        : 'Built for the ' + r.chip + ', but the ' + board.title + ' has an ' + chips[0] + '. It will not start.');
    } else if (r.chip && chip && r.chip !== chip) {
      add('bad', 'Built for the ' + r.chip + ', but the board you connected has an ' + chip + '. It will not start'
        + (board.kind === 'node' ? ': choose the file for the ' + chip + '.' : '.'));
    } else if (r.chip && !chip && chips.length > 1) {
      add('info', 'Built for the ' + r.chip + '. Connect the board in step 2 to check that it has one.');
    }
    if (r.kind === 'full' && board.flashBytes && r.size > board.flashBytes) {
      add('bad', fmtSize(r.size) + ' is more than the board\'s ' + board.flash + ' flash.');
    }
    if (r.kind === 'app' && board.appSize && r.size > board.appSize) {
      add('bad', fmtSize(r.size) + ' does not fit the ' + fmtSize(board.appSize) + ' app partition.');
    }
    if (r.kind === 'full' || r.kind === 'app') {
      if (!r.fw) {
        add('warn', 'This does not look like ' + prod + ': none of its marks are in the file. Flash it only if you know what it is.');
      } else if (r.fw.product !== prod) {
        add('bad', r.fw.product === 'ESP32 Node'
          ? 'This is the ESP32 Node firmware, for a separate ESP32 board, not MicroGUI for the display. Choose ESP32 Node in step 1 to flash it.'
          : 'This is MicroGUI, the display firmware, not the ESP32 Node. Choose your display in step 1 to flash it.');
      } else if (r.fw.board && board.firmware && r.fw.board !== board.firmware) {
        add('bad', 'This ' + prod + ' build is for the ' + r.fw.board + ', not the ' + board.model + '.');
      }
      if (r.kind === 'full' && r.fw && r.fw.product === prod && board.layout && !layoutMatches(r.partitions, board.layout)) {
        add('warn', 'Its partition layout is not the one ' + prod + ' uses on this board'
          + (board.kind === 'node' ? '. Erase the flash with it.' : ': your saved screens would not be found. Erase the flash with it.'));
      }
      const hs = r.header && sizeBytes(r.header.flashSize);
      if (hs && board.flashBytes && hs > board.flashBytes) {
        add('warn', 'The image is set up for ' + r.header.flashSize + ' of flash; the board has ' + board.flash + '.');
      }
    }
  }
  if ((r.kind === 'full' || r.kind === 'app') && r.hints.kind && (r.hints.kind === 'full' || r.hints.kind === 'app') && r.hints.kind !== r.kind) {
    add('warn', 'The name says "' + r.hints.kind + '", but this is ' + (r.kind === 'full' ? 'a full image' : 'an app image')
      + '. It will be written as one, at ' + hex(r.address) + '.');
  }
  r.level = worst(r.issues);
  return r;
}

export function inspectFlash(boot, pt, app, board) {
  const s = {
    blank: isErased(boot) && isErased(pt) && isErased(app.subarray(0, Math.min(app.length, 4096))),
    bootloader: !!parseImageHeader(boot, 0),
    partitions: parsePartitionTable(pt, 0),
    app: !!parseImageHeader(app, 0),
    desc: null,
    fw: null,
    ours: false,
    layoutOk: false,
  };
  if (s.app) {
    s.desc = parseAppDesc(app, 0);
    s.fw = findFirmware(app, 0, app.length);
  }
  s.ours = !!(s.fw && board && s.fw.product === (board.product || 'MicroGUI'));
  s.layoutOk = !!(board && layoutMatches(s.partitions, board.layout));
  return s;
}

export function describeFlash(s) {
  if (!s) return '';
  if (s.blank) return 'Nothing: the flash is erased';
  if (s.fw) return s.fw.product + (s.fw.version ? ' ' + s.fw.version : '') + (s.ours && !s.layoutOk ? ' (other partition layout)' : '');
  if (s.app) {
    const d = s.desc;
    const what = d && d.project && d.project !== 'arduino-lib-builder' ? '"' + d.project + '"' : 'Other firmware';
    return what + (d && d.idf ? ' (ESP-IDF ' + d.idf.replace(/-.*/, '') + ')' : '');
  }
  return s.bootloader ? 'A bootloader without a valid app' : 'No firmware found';
}

export function checkAgainstBoard(info, state, board) {
  const out = [];
  if (!info || !state || info.kind !== 'app') return out;
  if (state.blank || !state.bootloader) {
    out.push({ level: 'bad', text: 'The board has no bootloader' + (state.blank ? ' (its flash is erased)' : '')
      + ': an app image alone will not start. Choose the …-full-v….bin file.' });
  } else if (board && board.layout && !state.layoutOk) {
    out.push({ level: 'warn', text: 'The board\'s partition table is not ' + (board.product || 'MicroGUI') + '\'s (it ran other firmware). Choose the …-full-v….bin file so the bootloader and partitions match.' });
  }
  return out;
}

export function levelOf(issues) { return worst(issues); }

export function pickBest(files) {
  let best = -1, bestKey = null;
  files.forEach((f, i) => {
    if (!f.info) return;
    const key = [LEVELS[f.info.level] >= LEVELS.warn ? LEVELS[f.info.level] : 0, f.info.kind === 'full' ? 0 : 1];
    const better = !bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && (key[1] < bestKey[1]
      || (key[1] === bestKey[1] && (compareVersions(f.info.version, files[best].info.version) > 0
      || (compareVersions(f.info.version, files[best].info.version) === 0 && (f.modified || 0) > (files[best].modified || 0))))));
    if (better) { best = i; bestKey = key; }
  });
  return best;
}
