import { ESPLoader, Transport } from '../vendor/esptool-js/esptool.bundle.js';
import { BOARDS, boardById, USB_FILTERS, usbName, fileNames, chipList } from './boards.js';
import { inspectImage, inspectFlash, describeFlash, checkAgainstBoard, levelOf, pickBest, parsePartitionTable, hex, fmtSize, KIND_LABEL, compareVersions } from './image.js';
import { md5 } from './md5.js';
import { boardArt } from './art.js';
import { LineSplitter, BoardWatcher, cleanLine, lineClass } from './monitor.js';

const HAS_SERIAL = 'serial' in navigator && window.isSecureContext;
const FLASH_BAUDS = [921600, 460800, 230400, 115200];
const MON_BAUDS = [9600, 57600, 115200, 230400, 460800, 921600];
const MAX_FILE = 16 * 1024 * 1024;
const SETUP_URL = 'http://192.168.4.1/';

const prefs = {
  get(k, d) { try { const v = localStorage.getItem('cyd.flasher.' + k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('cyd.flasher.' + k, String(v)); } catch (e) { } },
};

const S = {
  board: boardById(prefs.get('board', '')),
  port: null, portName: '',
  transport: null, loader: null,
  chip: null,
  flashState: null,
  connecting: false, slow: false, connErr: null, gone: null,
  baud: parseInt(prefs.get('baud', '921600'), 10) || 921600,
  files: [], fileIdx: -1, userPicked: false, filesLoading: false, fileMsg: '',
  addr: '',
  erase: false, eraseTouched: false, ack: false,
  flashing: false, progressShown: false, result: null,
  mon: { open: false, reader: null, loop: null, err: '', baud: parseInt(prefs.get('monBaud', '115200'), 10) || 115200 },
  autoscroll: prefs.get('autoscroll', '1') === '1',
  timestamps: prefs.get('timestamps', '0') === '1',
};
const watcher = new BoardWatcher();

const $ = (id) => document.getElementById(id);

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const c of kids) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : String(c));
  }
}
function fill(el, ...kids) { el.replaceChildren(); append(el, kids); }

const ICONS = {
  check: '<path d="M20 6L9 17l-5-5"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  plug: '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  bolt: '<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>',
  refresh: '<path d="M21 2v6h-6M3 22v-6h6"/><path d="M20.5 15a9 9 0 0 1-15.9 3.4L3 16M3.5 9A9 9 0 0 1 19.4 5.6L21 8"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  terminal: '<path d="M4 17l6-6-6-6M12 19h8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>',
  warning: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  okc: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>',
  bad: '<circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  cable: '<path d="M7 3v4M11 3v4M5 7h8v4a4 4 0 0 1-8 0zM9 15v2a4 4 0 0 0 4 4h2a4 4 0 0 0 4-4V5"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
};
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + (ICONS[name] || '') + '</svg>';
  return t.content.firstChild;
}
const ISSUE_ICON = { ok: 'okc', info: 'info', warn: 'warning', bad: 'bad' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const openState = {};
function details(summary, key, ...kids) {
  const d = h('details', { class: 'more' }, h('summary', null, summary), h('div', { class: 'inner' }, kids));
  d.open = !!openState[key];
  d.addEventListener('toggle', () => { openState[key] = d.open; });
  return d;
}

const els = {
  connLog: h('pre', { class: 'log' }),
  flashLog: h('pre', { class: 'log' }),
  term: h('div', { class: 'term' + (S.timestamps ? '' : ' no-ts'), role: 'log', tabindex: '0', 'aria-label': 'Serial output' }),
  next: h('div', { class: 'next', 'aria-live': 'polite' }),
  monBar: h('div', { class: 'mon-bar' }),
  monErr: h('div', { hidden: true }),
  progLabel: h('span'),
  progPct: h('span', { class: 'pct' }),
  progBar: h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('span')),
};
els.prog = h('div', { class: 'progress-wrap' }, h('div', { class: 'progress-top' }, els.progLabel, els.progPct), els.progBar);
els.mon = h('div', { class: 'mon' }, h('div', { class: 'mon-main' }, els.monBar, els.term, els.monErr), els.next);
els.connHelp = details('No port in the list, or Connect fails?', 'help', h('ul', { class: 'tips' },
  h('li', null, h('b', null, 'Use a data cable.'), ' Many USB cables only charge. Try another cable and another USB port (not a hub).'),
  h('li', null, h('b', null, 'Install the CH340 driver'), ' if no port appears (a CYD): ',
    h('a', { href: 'https://www.wch-ic.com/downloads/CH341SER_EXE.html', target: '_blank', rel: 'noopener' }, 'Windows'), ', ',
    h('a', { href: 'https://www.wch-ic.com/downloads/CH34XSER_MAC_ZIP.html', target: '_blank', rel: 'noopener' }, 'macOS'),
    ' (Linux and ChromeOS have it). A board on the ESP32-S3\'s own USB (the Freenove display) needs no driver.'),
  h('li', null, h('b', null, 'Close other serial programs:'), ' the Arduino IDE Serial Monitor, a PlatformIO monitor or another tab with this page keep the port busy.'),
  h('li', null, h('b', null, 'Hold the BOOT button'), ' while you click Connect, and let go when the log shows "Chip is ESP32". On the Freenove ESP32-S3 display: hold BOOT, press and release RESET, let go of BOOT, then click Connect.'),
  h('li', null, h('b', null, 'Lower the speed'), ' under Advanced if flashing stops halfway.')));
els.connLogBox = details('Connection log', 'connLog', els.connLog);
els.flashLogBox = details('Flashing log', 'flashLog', els.flashLog);
els.connAdv = details('Advanced', 'connAdv', h('label', { class: 'row small' }, 'Flashing speed',
  h('select', { class: 'small', onchange: (e) => { S.baud = parseInt(e.target.value, 10); prefs.set('baud', S.baud); } },
    FLASH_BAUDS.map((b) => h('option', { value: String(b), selected: b === S.baud },
      b.toLocaleString('en-US') + ' baud' + (b === 921600 ? ' (fast)' : b === 115200 ? ' (slow, most reliable)' : '')))),
  h('span', { class: 'muted' }, 'Used from the next Connect or Flash.')));

let logTo = els.connLog;
function writeLog(text) {
  logTo.append(text);
  if (logTo.textContent.length > 80000) logTo.textContent = logTo.textContent.slice(-50000);
  logTo.scrollTop = logTo.scrollHeight;
}
const espTerminal = {
  clean() { logTo.textContent = ''; },
  writeLine(d) { writeLog(d + '\n'); },
  write(d) { writeLog(d); },
};

function current() {
  if (!S.board) return 1;
  if (!(S.chip && S.port)) return HAS_SERIAL ? 2 : 3;
  if (!sel()) return 3;
  if (!(S.result && S.result.ok)) return 4;
  return 5;
}
function setStep(n, state) {
  const el = $('step' + n);
  el.className = 'step' + (state ? ' ' + state : '');
  el.querySelector('.step-body').inert = state.indexOf('locked') >= 0;
  const num = el.querySelector('.step-num');
  if (state.indexOf('done') >= 0) fill(num, icon('check'));
  else if (state.indexOf('failed') >= 0) fill(num, icon('x'));
  else num.textContent = String(n);
  navState(n, state);
}
const sel = () => S.files[S.fileIdx] || null;

const NAV = [
  { n: 1, label: 'Choose board' },
  { n: 2, label: 'Connect' },
  { n: 3, label: 'Firmware file' },
  { n: 4, label: 'Flash' },
  { n: 5, label: 'Serial monitor' },
];
const nav = { items: {}, inView: 1, collapsed: prefs.get('nav', 'open') === 'collapsed' };

function buildNav() {
  const el = $('nav');
  el.append(h('div', { class: 'nav-title' }, 'Steps'));
  for (const s of NAV) {
    const num = h('span', { class: 'nav-num' }, String(s.n));
    const sub = h('small');
    const a = h('a', { class: 'nav-item', href: '#step' + s.n, title: s.label, onclick: (e) => { e.preventDefault(); jumpTo(s.n); } },
      num, h('span', { class: 'lbl' }, h('b', null, s.label), sub));
    nav.items[s.n] = { a, num, sub, state: '' };
    el.append(a);
  }
  const ext = { target: '_blank', rel: 'noopener' };
  const link = (cls, href, title, ...kids) => h('a', Object.assign({ class: cls, href, title: title + ' (opens in a new tab)', onclick: () => setDrawer(false) }, ext), ...kids);
  const label = (ic, text) => [h('span', { class: 'nav-ico' }, icon(ic)), h('span', { class: 'lbl' }, h('b', null, text))];
  el.append(h('span', { class: 'spacer' }), link('nav-item nav-link', 'https://microgui.com/download', 'Get updated', ...label('download', 'Get updated')),
    h('div', { class: 'nav-item nav-site' }, link('nav-main', 'https://microgui.com', 'MicroGUI', ...label('external', 'MicroGUI')),
      link('nav-by lbl', 'https://randomnerdtutorials.com', 'RandomNerdTutorials.com', 'by RandomNerdTutorials')));
  fill($('menu-btn'), icon('menu'));
  $('menu-btn').addEventListener('click', () => {
    if (isPhone()) setDrawer(!$('app').classList.contains('nav-open'));
    else setCollapsed(!nav.collapsed);
  });
  $('app').classList.toggle('nav-collapsed', nav.collapsed);
  menuBtnState();
  $('nav-backdrop').addEventListener('click', () => setDrawer(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });
  window.addEventListener('resize', () => {
    if (!isPhone() && $('app').classList.contains('nav-open')) setDrawer(false);
    menuBtnState();
  });
}

const isPhone = () => window.innerWidth <= 760;

function setCollapsed(on) {
  nav.collapsed = on;
  prefs.set('nav', on ? 'collapsed' : 'open');
  $('app').classList.toggle('nav-collapsed', on);
  menuBtnState();
}

function setDrawer(open) {
  $('app').classList.toggle('nav-open', open);
  menuBtnState();
}

function menuBtnState() {
  const b = $('menu-btn');
  const phone = isPhone();
  const tip = phone ? ($('app').classList.contains('nav-open') ? 'Hide the steps' : 'Show the steps')
    : nav.collapsed ? 'Expand the menu' : 'Collapse the menu to the step numbers';
  b.title = tip;
  b.setAttribute('aria-label', tip);
  b.setAttribute('aria-expanded', String(phone ? $('app').classList.contains('nav-open') : !nav.collapsed));
}

function jumpTo(n) {
  setDrawer(false);
  markInView(n);
  $('step' + n).scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function markInView(n) {
  nav.inView = n;
  for (const s of NAV) {
    const it = nav.items[s.n];
    if (!it) continue;
    it.a.classList.toggle('active', s.n === n);
    if (s.n === n) it.a.setAttribute('aria-current', 'step'); else it.a.removeAttribute('aria-current');
  }
}

function navState(n, state) {
  const it = nav.items[n];
  if (!it) return;
  const cls = state.indexOf('done') >= 0 ? 'done' : state.indexOf('failed') >= 0 ? 'failed'
    : state.indexOf('locked') >= 0 ? 'locked' : state.indexOf('active') >= 0 ? 'todo' : '';
  if (cls !== it.state) {
    it.state = cls;
    if (cls === 'done') fill(it.num, icon('check'));
    else if (cls === 'failed') fill(it.num, icon('x'));
    else it.num.textContent = String(n);
  }
  it.a.className = 'nav-item' + (cls ? ' ' + cls : '') + (nav.inView === n ? ' active' : '');
}

function renderNav() {
  if (!nav.items[1]) return;
  const f = sel(), w = watcher.s, ph = watcher.phase();
  const port = S.portName.replace(/ \(.*\)$/, '');
  const subs = {
    1: S.board ? S.board.title + (S.board.kind === 'node' && S.chip ? ' · ' + S.chip.name : '') : 'Not chosen yet',
    2: S.connecting ? 'Connecting…' : S.chip && S.port ? S.chip.name + ' · ' + port : S.port ? port : 'Not connected',
    3: f ? f.name : 'No file yet',
    4: S.flashing ? 'Flashing…' : S.result ? (S.result.ok ? 'Done in ' + S.result.secs + ' s' : 'Failed') : 'Not flashed yet',
    5: ph === 'connected' ? w.ip : ph === 'ap' ? w.ap : S.mon.open ? 'Monitor open' : 'Monitor closed',
  };
  for (const s of NAV) {
    const it = nav.items[s.n];
    it.sub.textContent = subs[s.n];
    it.a.title = s.label + ': ' + subs[s.n];
  }
}

function render() {
  renderTop();
  renderS1();
  renderS2();
  renderS3();
  renderS4();
  renderS5();
}

function renderTop() {
  const pill = $('support-pill');
  const ok = HAS_SERIAL;
  pill.className = 'pill ' + (ok ? 'ok' : 'bad');
  pill.querySelector('.t').textContent = ok ? 'Web Serial ready' : !window.isSecureContext ? 'Needs HTTPS' : 'No Web Serial: use Chrome or Edge';
  pill.title = ok ? 'This browser can flash the board over USB.' : 'Open this page in Chrome or Edge on a computer.';
  const light = document.documentElement.getAttribute('data-theme') === 'light';
  fill($('theme-btn'), icon(light ? 'moon' : 'sun'));
  $('no-serial').classList.toggle('hidden', ok);
}

function selectBoard(b) {
  if (S.board && S.board.product !== b.product) { S.userPicked = false; S.addr = ''; }
  S.board = b;
  prefs.set('board', b.id);
  refreshFiles();
  render();
  renderNext();
}

function renderS1() {
  const done = !!S.board;
  setStep(1, done ? 'done' : 'active');
  $('s1-sub').textContent = done ? S.board.title + ' · ' + S.board.model + ' (' + S.board.variant + ')' : 'Pick the board you have, or the one you are about to flash.';
  fill($('s1-side'), done ? h('span', { class: 'pill ok' }, h('span', { class: 'dot' }), 'Selected') : null);
  fill($('s1-body'),
    h('div', { class: 'boards', role: 'radiogroup', 'aria-label': 'Board' }, BOARDS.map((b) => h('button', {
      type: 'button', class: 'board' + (S.board && S.board.id === b.id ? ' on' : ''), role: 'radio', 'aria-checked': String(!!(S.board && S.board.id === b.id)),
      'aria-label': b.title + ', ' + b.model, onclick: () => selectBoard(b),
    },
    h('span', { class: 'tick' }, icon('check')),
    h('span', { html: boardArt(b) }),
    h('span', { class: 'bname' }, b.title),
    h('span', { class: 'bmeta' }, b.model, h('br'), b.specs.join(' · '))))),
    h('p', { class: 'muted small' }, 'Not sure? Most CYDs are the classic one, with a single micro-USB port or USB-C port. A board with a USB-C port next to the micro-USB one is the 2 USB version. '
      + 'Both run the same firmware file. The Freenove ESP32-S3 display is a black board with a USB-C port on a short edge: it has its own firmware file. '
      + 'ESP32 Node is for a separate ESP32 board that sends a sensor\'s readings to your display.'),
    boardNote());
}

function boardNote() {
  const b = S.board;
  if (!b || !b.note) return null;
  return b.noteLevel === 'warn'
    ? h('div', { class: 'notice err small warnbox' }, icon('warning'), h('span', null, b.note))
    : h('div', { class: 'notice info small' }, b.note);
}

function errInfo(e, ctx) {
  const msg = String((e && (e.message || e)) || 'Unknown error');
  let hint = '';
  if (/already open|failed to open|InvalidStateError|access denied|in use|busy/i.test(msg)) {
    hint = 'The port is in use. Close the Arduino IDE Serial Monitor, a PlatformIO monitor or any other tab or program that uses it, then try again.';
  } else if (/device has been lost|disconnected|NetworkError|port is closed|device lost/i.test(msg)) {
    hint = 'The USB connection dropped. Check the cable, plug the board in again and click Connect.';
  } else if (/MD5/i.test(msg)) {
    hint = 'What the board wrote does not match the file. Try again; if it happens again, choose a lower speed under Advanced in step 2.';
  } else if (/connect|sync|timeout|timed out|head of packet|boot mode|serial data|chip/i.test(msg)) {
    hint = 'The board did not answer. Hold the BOOT button, click ' + (ctx === 'flash' ? 'Flash' : 'Connect')
      + ' again and let go of BOOT when the log shows "Chip is ESP32". Still failing? Try a lower speed under Advanced in step 2, another USB cable or another USB port.';
  }
  return { msg, hint };
}

async function choosePort(showAll) {
  try {
    const port = await navigator.serial.requestPort(showAll ? {} : { filters: USB_FILTERS });
    if (port !== S.port) {
      await stopMonitor();
      await closeLoader();
      S.port = port;
      S.portName = usbName(port.getInfo());
      S.chip = null;
      S.flashState = null;
    }
    return true;
  } catch (e) {
    if (e && e.name === 'NotFoundError') return false;
    S.connErr = errInfo(e);
    render();
    return false;
  }
}

async function onConnect(showAll) {
  S.connErr = null;
  if (!(await choosePort(showAll))) return;
  try {
    await closeLoader();
    await startLoader(els.connLog);
  } catch (e) {
    S.connErr = errInfo(e, 'connect');
    els.connLogBox.open = true;
    render();
  }
}

async function startLoader(log) {
  await stopMonitor();
  if (S.loader) return;
  logTo = log;
  S.connecting = true;
  S.connErr = null;
  render();
  const slow = setTimeout(() => { S.slow = true; render(); }, 6000);
  const transport = new Transport(S.port, false);
  const loader = new ESPLoader({ transport, baudrate: S.baud, romBaudrate: 115200, terminal: espTerminal, debugLogging: false });
  try {
    const desc = await loader.main();
    S.transport = transport;
    S.loader = loader;
    const chip = { name: loader.chip.CHIP_NAME, desc, mac: '', flash: '' };
    try { chip.mac = await loader.chip.readMac(loader); } catch (e) { }
    try { chip.flash = (await loader.detectFlashSize()) || ''; } catch (e) { }
    S.chip = chip;
    S.flashState = await readFlashState(loader);
    refreshFiles();
  } catch (e) {
    try { await transport.disconnect(); } catch (x) { }
    throw e;
  } finally {
    clearTimeout(slow);
    S.connecting = false;
    S.slow = false;
    render();
  }
}

async function readFlashState(loader) {
  try {
    const bootAt = loader.chip.BOOTLOADER_FLASH_OFFSET != null ? loader.chip.BOOTLOADER_FLASH_OFFSET : 0x1000;
    const boot = await loader.readFlash(bootAt, 0x20);
    const pt = await loader.readFlash(0x8000, 0xc00);
    const parts = parsePartitionTable(pt, 0);
    const appPart = parts ? parts.filter((p) => p.type === 0)[0] : null;
    const app = await loader.readFlash(appPart ? appPart.offset : 0x10000, 0x8000);
    const st = inspectFlash(boot, pt, app, S.board);
    espTerminal.writeLine('On the board: ' + describeFlash(st));
    return st;
  } catch (e) {
    espTerminal.writeLine('Could not read what is on the board: ' + (e && e.message));
    return null;
  }
}

async function closeLoader() {
  const t = S.transport;
  S.transport = null;
  S.loader = null;
  if (t) { try { await t.disconnect(); } catch (e) { } }
}

async function pulseReset() {
  await S.port.setSignals({ dataTerminalReady: false, requestToSend: true });
  await sleep(120);
  await S.port.setSignals({ dataTerminalReady: false, requestToSend: false });
}

async function onDisconnect() {
  if (S.loader) { try { await pulseReset(); } catch (e) { } }
  await closeLoader();
  await stopMonitor();
  S.port = null;
  S.chip = null;
  S.flashState = null;
  refreshFiles();
  render();
}

function renderS2() {
  const locked = !S.board || !HAS_SERIAL;
  const known = !!(S.chip && S.port);
  setStep(2, !S.board ? 'locked' : !HAS_SERIAL ? 'locked' : known ? 'done' : current() === 2 ? 'active' : '');
  $('s2-sub').textContent = !S.board ? 'Choose your board first.' : !HAS_SERIAL ? 'Needs Chrome or Edge on a computer.'
    : known ? S.chip.desc + ' on ' + S.portName : S.connecting ? 'Connecting…' : 'Plug in the board, then connect to its serial port.';
  fill($('s2-side'), S.loader ? h('span', { class: 'pill info', title: 'The board waits for the flasher; its display stays dark until it restarts.' }, h('span', { class: 'dot' }), 'Download mode')
    : S.mon.open ? h('span', { class: 'pill ok' }, h('span', { class: 'dot' }), 'Monitor open') : null);
  const node = !!(S.board && S.board.kind === 'node');
  const chipWrong = S.chip && S.board && S.board.chips && S.board.chips.indexOf(S.chip.name) < 0;
  const flashSmall = S.chip && S.board && S.chip.flash && S.board.flashBytes && parseInt(S.chip.flash, 10) * 1048576 < S.board.flashBytes;
  fill($('s2-body'),
    node ? h('p', null, 'Plug the board into this computer with a USB data cable. Click ', h('b', null, 'Connect'), ' and choose its port: ',
      h('b', null, 'USB JTAG/serial debug unit'), ' or ', h('b', null, 'ESP32-S3'), ' for a board on its native USB socket (S3, C3, C6), ',
      h('b', null, 'CP210x'), ', ', h('b', null, 'CH340'), ' or ', h('b', null, 'CH343'), ' for one with a USB-to-serial chip. The chip is detected here.')
      : S.board && S.board.native ? h('p', null, 'Plug the display into this computer with a USB-C data cable. Click ', h('b', null, 'Connect'), ' and choose its port: ',
        h('b', null, 'USB JTAG/serial debug unit'), ' (the ESP32-S3\'s own USB: COM3 or higher on Windows, /dev/cu.usbmodem… on macOS, /dev/ttyACM0 on Linux).')
      : h('p', null, 'Plug the display into this computer with a USB data cable. Click ', h('b', null, 'Connect'), ' and choose its port: usually ',
        h('b', null, 'USB-SERIAL CH340'), ' (COM3 or higher on Windows, /dev/cu.usbserial… on macOS, /dev/ttyUSB0 on Linux).'),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn ' + (known ? '' : 'primary'), disabled: S.connecting || S.flashing, onclick: () => onConnect(false) },
        S.connecting ? h('span', { class: 'spin' }) : icon('plug'), S.connecting ? 'Connecting…' : known ? 'Connect again' : 'Connect'),
      known ? h('button', { type: 'button', class: 'btn ghost', disabled: S.connecting || S.flashing, onclick: onDisconnect }, 'Disconnect') : null,
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'linkbtn', disabled: S.connecting || S.flashing, onclick: () => onConnect(true) }, 'My board is not in the list')),
    S.connecting && S.slow ? h('div', { class: 'notice small' }, h('b', null, 'Still trying…'),
      'Hold the BOOT button on the board until it connects. Some boards only enter download mode that way.') : null,
    S.connErr ? h('div', { class: 'notice err small', role: 'alert' }, h('b', null, S.connErr.hint ? S.connErr.msg : 'Could not connect'),
      S.connErr.hint || S.connErr.msg) : null,
    known ? h('div', { class: 'devcard' }, h('div', { class: 'kv' },
      h('span', null, 'Port'), h('span', null, S.portName),
      h('span', null, 'Chip'), h('span', null, S.chip.desc),
      S.chip.flash ? [h('span', null, 'Flash'), h('span', null, S.chip.flash)] : null,
      S.chip.mac ? [h('span', null, 'MAC address'), h('span', { class: 'mono' }, S.chip.mac)] : null,
      h('span', null, 'On the board now'), h('span', null, S.flashState ? describeFlash(S.flashState) : 'Unknown (not read)'))) : null,
    chipWrong ? h('div', { class: 'notice err small' }, node
      ? [h('b', null, 'The ESP32 Node does not run on the ' + S.chip.name + '.'), 'Its firmware is built for the ' + chipList(S.board) + '. Check the port, or choose another board.']
      : [h('b', null, 'This is an ' + S.chip.name + ', not an ' + S.board.chip + '.'),
        'The ' + S.board.title + ' has an ' + S.board.chip + '. Check that you chose the right board in step 1 and the right port.'
        + (otherDisplay(S.chip.name) ? ' A display with an ' + S.chip.name + ' is the ' + otherDisplay(S.chip.name).title + ': choose it in step 1, it has its own MicroGUI files.' : '')]) : null,
    flashSmall ? h('div', { class: 'notice small' }, h('b', null, 'Only ' + S.chip.flash + ' of flash.'),
      (S.board.product || 'MicroGUI') + ' needs ' + S.board.flash + '. Is this the right board?') : null,
    els.connHelp,
    els.connAdv,
    els.connLogBox);
}

function defaultErase() {
  const f = sel();
  return !!(f && f.info.kind === 'full' && !(S.flashState && S.flashState.ours && S.flashState.layoutOk));
}

const chipName = () => (S.chip ? S.chip.name : null);

function otherDisplay(chip) {
  if (!S.board || S.board.kind !== 'display') return null;
  return BOARDS.filter((b) => b.kind === 'display' && b.supported && b.id !== S.board.id && (b.chips || []).indexOf(chip) >= 0)[0] || null;
}

function refreshFiles() {
  for (const f of S.files) if (f.bytes) f.info = inspectImage(f.bytes, f.name, S.board, chipName());
  if (!S.userPicked && S.files.length) S.fileIdx = pickBest(S.files);
  S.ack = false;
  if (!S.eraseTouched) S.erase = defaultErase();
}

function selectFile(i) {
  S.fileIdx = i;
  S.userPicked = true;
  S.addr = '';
  S.ack = false;
  if (!S.eraseTouched) S.erase = defaultErase();
  render();
}

async function addFiles(list, source) {
  const bins = list.filter((x) => /\.bin$/i.test(x.file.name)).slice(0, 50);
  if (!bins.length) {
    S.fileMsg = source === 'folder'
      ? 'No .bin file in that folder. Choose the folder that holds the firmware files you downloaded, or choose the file itself.'
      : 'That is not a .bin file.';
    render();
    return;
  }
  S.fileMsg = '';
  S.filesLoading = true;
  render();
  const out = [];
  for (const x of bins) {
    const f = x.file;
    const e = { name: f.name, path: x.path || f.name, size: f.size, modified: f.lastModified, bytes: null, info: null };
    if (f.size > MAX_FILE) {
      e.info = { kind: 'unknown', level: 'bad', address: null, version: '', issues: [{ level: 'bad', text: 'Bigger than 16 MB: not a firmware for this board.' }] };
    } else {
      e.bytes = new Uint8Array(await f.arrayBuffer());
      e.info = inspectImage(e.bytes, f.name, S.board, chipName());
    }
    out.push(e);
  }
  const rank = { ok: 0, info: 0, warn: 1, bad: 2 };
  out.sort((a, b) => (rank[a.info.level] - rank[b.info.level]) || compareVersions(b.info.version, a.info.version)
    || ((b.modified || 0) - (a.modified || 0)));
  S.files = out;
  S.filesLoading = false;
  S.userPicked = false;
  S.addr = '';
  S.eraseTouched = false;
  S.result = null;
  refreshFiles();
  render();
}

async function chooseFolder() {
  if (window.showDirectoryPicker) {
    let dir;
    try { dir = await window.showDirectoryPicker({ id: 'cyd-firmware', mode: 'read', startIn: 'downloads' }); } catch (e) {
      if (e && e.name !== 'AbortError') { S.fileMsg = 'Could not open that folder: ' + e.message; render(); }
      return;
    }
    const out = [];
    await walkHandle(dir, '', 0, out);
    addFiles(out, 'folder');
  } else {
    $('dir-input').click();
  }
}

async function walkHandle(dir, prefix, depth, out) {
  for await (const [name, handle] of dir.entries()) {
    if (out.length >= 50) return;
    if (handle.kind === 'file' && /\.bin$/i.test(name)) out.push({ file: await handle.getFile(), path: prefix + name });
    else if (handle.kind === 'directory' && depth < 1 && name[0] !== '.') await walkHandle(handle, prefix + name + '/', depth + 1, out);
  }
}

async function chooseFiles() {
  if (window.showOpenFilePicker) {
    let handles;
    try {
      handles = await window.showOpenFilePicker({ id: 'cyd-firmware', startIn: 'downloads', multiple: true,
        types: [{ description: 'Firmware image', accept: { 'application/octet-stream': ['.bin'] } }] });
    } catch (e) {
      if (e && e.name !== 'AbortError') { S.fileMsg = 'Could not open the file: ' + e.message; render(); }
      return;
    }
    const out = [];
    for (const hd of handles) out.push({ file: await hd.getFile(), path: hd.name });
    addFiles(out, 'files');
  } else {
    $('file-input').click();
  }
}

function walkEntry(entry, prefix, depth, out) {
  return new Promise((resolve) => {
    if (entry.isFile) {
      if (!/\.bin$/i.test(entry.name) || out.length >= 50) { resolve(); return; }
      entry.file((f) => { out.push({ file: f, path: prefix + f.name }); resolve(); }, () => resolve());
    } else if (entry.isDirectory && depth < 2) {
      const reader = entry.createReader();
      const all = [];
      const more = () => reader.readEntries(async (batch) => {
        if (batch.length) { all.push(...batch); more(); return; }
        for (const c of all) await walkEntry(c, prefix + entry.name + '/', depth + 1, out);
        resolve();
      }, () => resolve());
      more();
    } else {
      resolve();
    }
  });
}

async function onDrop(e) {
  e.preventDefault();
  e.currentTarget.classList.remove('over');
  const dt = e.dataTransfer;
  const files = dt.files ? Array.prototype.slice.call(dt.files) : [];
  const entries = dt.items ? Array.prototype.map.call(dt.items, (it) => it.webkitGetAsEntry && it.webkitGetAsEntry()).filter(Boolean) : [];
  let out = [];
  if (entries.length) { for (const en of entries) await walkEntry(en, '', 0, out); }
  else out = files.map((f) => ({ file: f, path: f.name }));
  addFiles(out, entries.some((en) => en.isDirectory) ? 'folder' : 'files');
}

function levelPill(level) {
  const map = { ok: ['ok', 'Compatible'], info: ['ok', 'Compatible'], warn: ['warn', 'Check'], bad: ['bad', 'Not compatible'] };
  const m = map[level] || map.warn;
  return h('span', { class: 'pill ' + m[0] }, h('span', { class: 'dot' }), m[1]);
}

function fileIssues(f) {
  if (!f) return [];
  return f.info.issues.concat(checkAgainstBoard(f.info, S.flashState, S.board));
}

function issueList(issues) {
  return h('ul', { class: 'issues' }, issues.map((i) => h('li', { class: i.level }, icon(ISSUE_ICON[i.level] || 'info'), h('span', null, i.text))));
}

function fwLabel(inf) {
  return inf.fw ? inf.fw.product + (inf.version ? ' ' + inf.version : '') : '';
}

function renderS3() {
  const f = sel();
  const b = S.board;
  const node = !!(b && b.kind === 'node');
  const names = fileNames(b, chipName());
  const prod = b ? b.product : 'MicroGUI';
  setStep(3, !b ? 'locked' : f ? 'done' : current() === 3 ? 'active' : '');
  $('s3-sub').textContent = !b ? 'Choose your board first.' : f ? f.name + ' · ' + KIND_LABEL[f.info.kind] + (f.info.version ? ' ' + f.info.version : '')
    : node && !S.chip ? 'node-…-full-v….bin for your chip (esp32, esp32s3, esp32c3 or esp32c6).'
    : names.full + ' from your Downloads folder.';
  fill($('s3-side'), f ? levelPill(levelOf(fileIssues(f))) : null);
  const drop = h('div', {
    class: 'drop',
    ondragover: (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; e.currentTarget.classList.add('over'); },
    ondragleave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.classList.remove('over'); },
    ondrop: onDrop,
  },
  h('div', { class: 'big-ico' }, icon('file')),
  h('h3', null, 'Choose the .bin file, or drop it here'),
  node ? h('p', null, 'The file you downloaded is in your Downloads folder, one per chip: ', h('code', null, S.chip ? names.full : 'node-esp32s3-full-v….bin'), '. ',
    S.chip ? 'Your board has an ' + S.chip.name + '.' : 'The chip is in the name: esp32, esp32s3, esp32c3 or esp32c6.')
    : h('p', null, 'The file you downloaded is in your Downloads folder: ', h('code', null, names.full), '.'),
  h('div', { class: 'row' },
    h('button', { type: 'button', class: 'btn primary', onclick: chooseFiles }, icon('file'), 'Choose file…'),
    h('button', { type: 'button', class: 'btn', onclick: chooseFolder }, icon('folder'), 'Choose folder…')),
  window.showDirectoryPicker ? h('p', { class: 'muted small', style: 'margin:10px 0 0' },
    'Choose folder lists every .bin in it. If the browser refuses the whole Downloads folder, choose a folder that holds only the firmware files.') : null);

  const rows = S.files.length ? h('div', { class: 'files', role: 'radiogroup', 'aria-label': 'Firmware files' }, S.files.map((x, i) => {
    const lv = levelOf(fileIssues(x));
    const meta = [fmtSize(x.size), x.modified ? new Date(x.modified).toLocaleString() : '', x.path !== x.name ? x.path : '', fwLabel(x.info) || x.info.version, x.info.chip];
    return h('button', { type: 'button', class: 'file' + (i === S.fileIdx ? ' on' : ''), role: 'radio', 'aria-checked': String(i === S.fileIdx), onclick: () => selectFile(i) },
      h('span', { class: 'radio' }),
      h('span', { style: 'min-width:0' }, h('span', { class: 'fname' }, x.name), h('span', { class: 'fmeta' }, meta.filter(Boolean).join(' · '))),
      h('span', { class: 'tags' }, h('span', { class: 'tag ' + x.info.kind }, KIND_LABEL[x.info.kind] + (x.info.address != null ? ' · ' + hex(x.info.address) : '')), levelPill(lv)));
  })) : null;

  let detail = null;
  if (f) {
    const inf = f.info;
    const issues = fileIssues(f);
    const facts = [];
    const fact = (k, v) => facts.push(h('span', null, k + ' ', h('b', null, v)));
    fact('Type:', inf.kind === 'full' ? 'full image (bootloader, partition table and firmware)' : inf.kind === 'app' ? 'app only' : KIND_LABEL[inf.kind].toLowerCase());
    if (inf.address != null) fact('Written at:', hex(inf.address) + ' to ' + hex(inf.address + f.size));
    if (inf.chip) fact('Chip:', inf.chip);
    if (inf.kind === 'full' || inf.kind === 'app') {
      fact('Firmware:', fwLabel(inf) || (inf.desc && inf.desc.project && inf.desc.project !== 'arduino-lib-builder' ? inf.desc.project : 'not ' + prod));
    }
    if (inf.desc) {
      const idf = inf.desc.idf ? 'ESP-IDF ' + inf.desc.idf.replace(/-.*/, '') : '';
      if (inf.desc.project !== 'arduino-lib-builder') fact('Built:', [inf.desc.date, idf].filter(Boolean).join(' · '));
      else if (idf) fact('Built with:', idf);
    }
    const target = node ? (S.chip ? 'the ' + S.chip.name : 'an ' + (inf.chip || 'ESP32') + ' board') : 'the ' + b.model;
    const okLine = { level: 'ok', text: inf.kind === 'app'
      ? prod + ' app for ' + target + ': an update that keeps ' + (node ? 'the node\'s WiFi, pairing and settings.' : 'your screens, WiFi and settings.')
      : prod + ' for ' + target + ': ready to flash.' };
    const serious = issues.some((i) => i.level === 'warn' || i.level === 'bad');
    detail = h('div', { class: 'fdetail' },
      h('div', { class: 'facts' }, facts),
      issueList(serious ? issues : [okLine].concat(issues)),
      details('Advanced', 'fileAdv', h('label', { class: 'row small' }, 'Write at address',
        h('input', { type: 'text', class: 'small mono', size: '10', value: S.addr, placeholder: hex(inf.address != null ? inf.address : 0), spellcheck: 'false',
          oninput: (e) => { S.addr = e.target.value.trim(); renderS4(); } }),
        h('span', { class: 'muted' }, 'Leave it empty to use the address above.'))));
  }
  fill($('s3-body'),
    drop,
    S.fileMsg ? h('div', { class: 'notice small' }, S.fileMsg) : null,
    S.filesLoading ? h('p', { class: 'muted small' }, 'Reading the files…') : null,
    rows, detail);
}

function flashAddress(f) {
  const auto = f.info.address != null ? f.info.address : 0;
  if (!S.addr) return auto;
  const s = S.addr.toLowerCase();
  const n = /^0x[0-9a-f]+$/.test(s) ? parseInt(s, 16) : /^\d+$/.test(s) ? parseInt(s, 10) : NaN;
  if (isNaN(n) || n % 0x1000 || (S.board.flashBytes && n + f.size > S.board.flashBytes)) return NaN;
  return n;
}

function planIssues(f, addr) {
  const issues = fileIssues(f).slice();
  if (S.erase && f.info.kind === 'app') {
    issues.push({ level: 'bad', text: 'Erasing removes the bootloader and the partition table: the app image alone will not start afterwards. Switch erase off, or choose the …-full-v….bin file.' });
  }
  if (S.addr && addr !== f.info.address && !isNaN(addr)) issues.push({ level: 'warn', text: 'Written at ' + hex(addr) + ' instead of ' + hex(f.info.address || 0) + ' (Advanced, step 3).' });
  return issues;
}

function effectText(f, addr) {
  const end = addr + f.size;
  const range = hex(addr) + '–' + hex(end);
  const b = S.board;
  const node = b.kind === 'node';
  if (f.info.kind === 'full') {
    if (S.erase) {
      return 'Erases all ' + (b.flash ? b.flash.replace(/(\d)([KM]B)/, '$1 $2') + ' of' : 'the') + ' flash, then writes the bootloader, partition table and firmware. '
        + (node ? 'The node starts like new, with its setup network ' + b.setupAp + '.' : 'The board starts like new: the example project and the WiFi setup.');
    }
    if (node) return 'Writes the bootloader, partition table and firmware (' + range + '). The node\'s settings (WiFi, pairing, sensor) are cleared: it starts its setup again.';
    return 'Writes the bootloader, partition table and firmware (' + range + '). The WiFi, the login, the MQTT password' + (b.native ? ' and the paired boards' : ', the paired boards and the touch calibration') + ' are cleared; '
      + (b.storageOffset && end > b.storageOffset ? 'so is your project.' : 'your screens stay on the board.');
  }
  if (f.info.kind === 'app') {
    if (S.erase) return 'Erases the whole flash, then writes only the app (' + range + ').';
    if (otaReset(f, addr)) {
      return node ? 'Replaces only the app (' + range + ') and makes the node start it (after an update from its page it may run its second app slot). '
        + 'The node keeps its WiFi, pairing and settings.'
        : 'Replaces only the app (' + range + ') and makes the board start it. Your screens, WiFi and settings stay on the board.';
    }
    return 'Replaces only the app (' + range + '). Your screens, WiFi and settings stay on the board.';
  }
  return (S.erase ? 'Erases the whole flash, then writes ' : 'Writes ') + 'the file at ' + range + '.';
}

function otaReset(f, addr) {
  const b = S.board;
  if (!b || !b.ota || S.erase || f.info.kind !== 'app' || addr !== b.appOffset) return null;
  const od = (b.layout || []).filter((p) => p.name === 'otadata')[0];
  return od ? { data: new Uint8Array(od.size).fill(0xff), address: od.offset } : null;
}

function eraseText() {
  return S.board && S.board.kind === 'node'
    ? 'Removes everything on the board, including the node\'s WiFi, pairing and settings. Recommended for the first install, or when the board ran other firmware.'
    : 'Removes everything on the board, including your screens, WiFi and settings. Recommended for the first install, or when the board ran other firmware.';
}

function setProgress(label, frac, t0) {
  els.progLabel.textContent = label;
  const bar = els.progBar;
  const inner = bar.firstChild;
  bar.classList.toggle('indet', frac == null);
  bar.classList.toggle('fail', frac === -1);
  bar.classList.toggle('done', frac === 2);
  if (frac == null) { els.progPct.textContent = ''; inner.style.width = ''; bar.removeAttribute('aria-valuenow'); return; }
  if (frac === -1) { els.progPct.textContent = ''; return; }
  const p = Math.max(0, Math.min(1, frac === 2 ? 1 : frac));
  inner.style.width = (p * 100).toFixed(1) + '%';
  bar.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  let txt = Math.floor(p * 100) + ' %';
  if (t0 && p > 0.03 && p < 1) {
    const left = ((Date.now() - t0) / p) * (1 - p) / 1000;
    txt += ' · about ' + (left < 60 ? Math.ceil(left) + ' s' : Math.ceil(left / 60) + ' min') + ' left';
  }
  els.progPct.textContent = txt;
  const side = $('s4-side');
  if (S.flashing && side) fill(side, h('span', { class: 'pill info' }, h('span', { class: 'dot' }), Math.floor(p * 100) + ' %'));
}

async function onFlash() {
  const f = sel();
  if (!f || S.flashing) return;
  const address = flashAddress(f);
  if (isNaN(address)) return;
  S.result = null;
  S.flashing = true;
  S.progressShown = true;
  els.flashLog.textContent = '';
  logTo = els.flashLog;
  setProgress('Connecting to the board…', null);
  render();
  const guard = (e) => { e.preventDefault(); e.returnValue = ''; };
  window.addEventListener('beforeunload', guard);
  let wake = null;
  try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) { }
  const t0 = Date.now();
  let ok = false;
  try {
    await startLoader(els.flashLog);
    logTo = els.flashLog;
    S.flashing = true;
    render();
    if (S.erase) {
      setProgress('Erasing the whole flash (10 to 30 seconds)…', null);
      await S.loader.eraseFlash();
    }
    const tw = Date.now();
    setProgress('Writing ' + f.name + '…', 0, tw);
    const files = [{ data: f.bytes, address }];
    const ota = otaReset(f, address);
    if (ota) files.push(ota);
    await S.loader.writeFlash({
      fileArray: files,
      flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep',
      eraseAll: false, compress: true,
      reportProgress: (i, written, total) => {
        if (i > 0) { setProgress('Making the node start the new app…', 1, tw); return; }
        const p = total ? written / total : 0;
        setProgress(p >= 1 ? 'Verifying…' : 'Writing ' + f.name + '…', p, tw);
      },
      calculateMD5Hash: (image) => md5(image),
    });
    ok = true;
    S.result = { ok: true, secs: Math.round((Date.now() - t0) / 1000) };
    setProgress('Written and verified', 2);
  } catch (e) {
    const info = errInfo(e, 'flash');
    S.result = { ok: false, msg: info.msg, hint: info.hint };
    setProgress('Stopped: ' + info.msg, -1);
    els.flashLogBox.open = true;
  } finally {
    window.removeEventListener('beforeunload', guard);
    if (wake) { try { await wake.release(); } catch (e) { } }
    S.flashing = false;
    await closeLoader();
    render();
  }
  if (ok) {
    S.flashState = null;
    watcher.reset();
    renderNext();
    setTimeout(() => openMonitor(true, 'after flashing'), 900);
  }
}

function renderS4() {
  const f = sel();
  const locked = !S.board || !f;
  const res = S.result;
  setStep(4, locked ? 'locked' : res && res.ok ? 'done' : res && !res.ok ? 'failed active' : current() === 4 ? 'active' : '');
  $('s4-sub').textContent = locked ? 'Choose the firmware file first.' : S.flashing ? 'Flashing: keep the board plugged in.'
    : res && res.ok ? 'Done in ' + res.secs + ' s.' : res ? 'Failed: ' + res.msg : 'Write ' + f.name + ' to the board.';
  if (!S.flashing) {
    fill($('s4-side'), res ? h('span', { class: 'pill ' + (res.ok ? 'ok' : 'bad') }, h('span', { class: 'dot' }), res.ok ? 'Done' : 'Failed') : null);
  }
  if (locked) {
    fill($('s4-body'),
      h('div', { class: 'plan' },
        h('span', null, 'File'), h('span', { class: 'muted' }, 'none yet: choose it in step 3'),
        h('span', null, 'Where'), h('span', { class: 'muted' }, 'set by the file'),
        h('span', null, 'Board'), h('span', S.chip || S.port ? null : { class: 'muted' }, S.chip ? S.chip.desc + ' on ' + S.portName : S.port ? S.portName : 'not connected')),
      h('label', { class: 'optrow' },
        h('span', { class: 'switch' }, h('input', { type: 'checkbox', checked: S.erase, disabled: true }), h('span')),
        h('span', null, h('span', { class: 't' }, 'Erase the whole flash first'),
          h('span', { class: 'd' }, eraseText()))),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary big', disabled: true }, icon('bolt'), 'Flash')));
    return;
  }
  const addr = flashAddress(f);
  const badAddr = isNaN(addr);
  const issues = badAddr ? [] : planIssues(f, addr);
  const lv = levelOf(issues);
  const needAck = lv === 'warn' || lv === 'bad';
  const canFlash = HAS_SERIAL && S.port && f.bytes && !S.flashing && !S.connecting && !badAddr && (!needAck || S.ack);
  fill($('s4-body'),
    h('div', { class: 'plan' },
      h('span', null, 'File'), h('span', null, h('b', null, f.name), ' (' + fmtSize(f.size) + ')'),
      h('span', null, 'Where'), h('span', { class: 'mono' }, badAddr ? 'invalid address: ' + S.addr : hex(addr) + ' to ' + hex(addr + f.size)),
      h('span', null, 'Board'), h('span', null, S.chip ? S.chip.desc + ' on ' + S.portName : S.port ? S.portName : 'not connected')),
    badAddr ? h('div', { class: 'notice err small' }, 'The address in step 3 (Advanced) must be a multiple of 0x1000 and the file must fit in the flash.') : null,
    h('label', { class: 'optrow' },
      h('span', { class: 'switch' }, h('input', { type: 'checkbox', checked: S.erase, disabled: S.flashing,
        onchange: (e) => { S.erase = e.target.checked; S.eraseTouched = true; S.ack = false; renderS4(); } }), h('span')),
      h('span', null, h('span', { class: 't' }, 'Erase the whole flash first'),
        h('span', { class: 'd' }, eraseText()))),
    h('p', { class: 'small' }, effectText(f, addr)),
    needAck ? h('div', { class: 'notice ' + (lv === 'bad' ? 'err' : '') + ' small' },
      h('b', null, lv === 'bad' ? 'This will probably not work on this board' : 'Check before you flash'),
      issueList(issues.filter((i) => i.level === 'warn' || i.level === 'bad')),
      h('label', { class: 'check', style: 'margin-top:8px' }, h('input', { type: 'checkbox', checked: S.ack, disabled: S.flashing,
        onchange: (e) => { S.ack = e.target.checked; renderS4(); } }), h('span', null, 'Flash it anyway'))) : null,
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn primary big', disabled: !canFlash, onclick: onFlash },
        S.flashing ? h('span', { class: 'spin' }) : icon('bolt'), S.flashing ? 'Flashing…' : res && res.ok ? 'Flash again' : 'Flash'),
      !S.port && HAS_SERIAL ? h('span', { class: 'muted small' }, 'Connect the board first (step 2).') : null,
      S.flashing ? h('span', { class: 'muted small' }, 'Keep the board plugged in and this tab open.') : null),
    S.progressShown ? els.prog : null,
    res && res.ok ? h('div', { class: 'notice ok small' }, h('b', null, 'Flashed and verified in ' + res.secs + ' s.'),
      'The board is restarting; the serial monitor below opens by itself and shows how to reach ' + (S.board.kind === 'node' ? 'the node\'s page.' : 'the editor.')) : null,
    res && !res.ok ? h('div', { class: 'notice err small', role: 'alert' }, h('b', null, 'Flashing stopped'), res.hint || res.msg,
      res.hint ? h('p', { class: 'mono' }, res.msg) : null) : null,
    els.flashLogBox);
}

const term = (() => {
  const el = els.term;
  const split = new LineSplitter();
  const saved = [];
  const MAX = 3000;
  let queue = [], timer = 0, partial = 0, empty = true;
  const stamp = (d) => d.toTimeString().slice(0, 8) + '.' + String(d.getMilliseconds()).padStart(3, '0');
  let follow = true, hold = false;
  const atBottom = () => el.scrollHeight - el.scrollTop - el.clientHeight < 30;
  function keep() { if (S.autoscroll && follow && !hold) el.scrollTop = el.scrollHeight; }
  el.addEventListener('scroll', () => { if (!hold) follow = atBottom(); }, { passive: true });
  el.addEventListener('wheel', (e) => { if (e.deltaY < 0) follow = false; }, { passive: true });
  el.addEventListener('keydown', (e) => { if (/^(ArrowUp|PageUp|Home)$/.test(e.key)) follow = false; });
  el.addEventListener('pointerdown', () => { hold = true; });
  const release = () => { if (!hold) return; hold = false; follow = atBottom(); keep(); };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  if (window.ResizeObserver) new ResizeObserver(keep).observe(el);
  function showEmpty() {
    empty = true;
    follow = true;
    fill(el, h('div', { class: 'term-empty' }, 'The board\'s messages show here. The monitor opens by itself after flashing; '
      + 'click Open to watch a board that is already flashed.'));
  }
  function paint() {
    timer = 0;
    if (empty) { el.replaceChildren(); empty = false; }
    const frag = document.createDocumentFragment();
    for (const q of queue) frag.append(h('div', { class: 'ln' + (q[2] ? ' ' + q[2] : '') }, h('span', { class: 'ts' }, stamp(q[0])), q[1]));
    queue = [];
    el.append(frag);
    for (let extra = el.childElementCount - MAX; extra > 0; extra--) el.firstChild.remove();
    keep();
  }
  function push(text, cls) {
    const d = new Date();
    saved.push(stamp(d) + '  ' + text);
    if (saved.length > MAX * 2) saved.splice(0, saved.length - MAX);
    queue.push([d, text, cls]);
    if (!timer) timer = setTimeout(paint, 40);
  }
  function line(raw) {
    const t = cleanLine(raw);
    push(t, lineClass(t));
    if (watcher.feed(t)) renderNext();
  }
  showEmpty();
  return {
    data(chunk) {
      for (const l of split.push(chunk)) line(l);
      clearTimeout(partial);
      partial = setTimeout(() => { const p = split.flush(); if (p) line(p); }, 400);
    },
    sys(text) { push('› ' + text, 'sys'); },
    clear() { saved.length = 0; queue = []; showEmpty(); },
    toBottom() { follow = true; hold = false; keep(); },
    keep,
    text() { return saved.join('\n') + '\n'; },
    get empty() { return empty && !queue.length; },
  };
})();

async function openMonitor(reset, why, keepView) {
  if (!HAS_SERIAL || S.flashing || S.connecting) return;
  S.mon.err = '';
  if (!S.port && !(await choosePort(false))) return;
  if (!keepView) term.toBottom();
  if (S.mon.open) { if (reset) await resetBoard(); return; }
  if (S.loader) reset = true;
  await closeLoader();
  try {
    await S.port.open({ baudRate: S.mon.baud, bufferSize: 65536 });
  } catch (e) {
    const info = errInfo(e);
    S.mon.err = 'Could not open the port: ' + info.msg + (info.hint ? ' ' + info.hint : '');
    render();
    return;
  }
  S.mon.open = true;
  term.sys('Monitor open at ' + S.mon.baud + ' baud' + (why ? ', ' + why : ''));
  S.mon.loop = readLoop(S.port);
  render();
  if (reset) await resetBoard();
}

async function readLoop(port) {
  const dec = new TextDecoder();
  while (S.mon.open && port.readable) {
    let reader;
    try { reader = port.readable.getReader(); } catch (e) { break; }
    S.mon.reader = reader;
    try {
      for (;;) {
        const r = await reader.read();
        if (r.done) break;
        if (r.value) term.data(dec.decode(r.value, { stream: true }));
      }
    } catch (e) {
      if (S.mon.open) term.sys('Serial error: ' + e.message);
    } finally {
      try { reader.releaseLock(); } catch (e) { }
      S.mon.reader = null;
    }
  }
  if (S.mon.open) {
    S.mon.open = false;
    try { await port.close(); } catch (e) { }
    term.sys('Monitor stopped');
    render();
  }
}

async function stopMonitor() {
  if (!S.mon.open) return;
  S.mon.open = false;
  try { if (S.mon.reader) await S.mon.reader.cancel(); } catch (e) { }
  try { await S.mon.loop; } catch (e) { }
  try { await S.port.close(); } catch (e) { }
  term.sys('Monitor closed');
  render();
}

async function resetBoard() {
  if (!S.mon.open) { await openMonitor(true, 'reset'); return; }
  term.toBottom();
  term.sys('Resetting the board');
  watcher.reset();
  renderNext();
  try { await pulseReset(); } catch (e) { term.sys('Reset failed: ' + e.message); }
}

function saveLog() {
  const blob = new Blob([term.text()], { type: 'text/plain' });
  const a = h('a', { href: URL.createObjectURL(blob), download: 'microgui-serial-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.txt' });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function link(url, cls) { return h('a', { class: 'addr' + (cls ? ' ' + cls : ''), href: url, target: '_blank', rel: 'noopener' }, url); }

function pathAp(ap, node) {
  const b = S.board;
  return h('div', { class: 'path' }, h('h4', null, 'New board, or no WiFi saved yet'), h('ol', null,
    h('li', null, 'It opens the setup network ', h('b', null, ap || (b && b.setupAp) || 'MicroGUI_AP'), ': join it (no password).'),
    h('li', null, 'Open ', h('a', { href: SETUP_URL, target: '_blank', rel: 'noopener' }, SETUP_URL), ', choose your WiFi and type its password.'),
    h('li', null, node ? 'The node joins your WiFi and its setup continues at its address there.' : 'The display joins your WiFi and shows its address.')));
}
function pathWifi(node) {
  const mdns = (S.board && S.board.mdns) || 'http://microgui.local/';
  return h('div', { class: 'path' }, h('h4', null, 'WiFi already saved'),
    h('p', null, node ? 'It joins your WiFi again: open its address (on your display\'s Boards page, or in the monitor), or ' : 'It joins your WiFi again: open the address on the display, or ',
      h('a', { href: mdns, target: '_blank', rel: 'noopener' }, mdns), '.'));
}

function renderNext() {
  const w = watcher.s, ph = watcher.phase();
  const boardProd = S.board ? S.board.product : 'MicroGUI';
  const prod = w.product || boardProd, node = prod === 'ESP32 Node';
  let cls = '', title = '';
  const body = [];
  const resetBtn = h('button', { type: 'button', class: 'btn small', disabled: !HAS_SERIAL || S.flashing, onclick: resetBoard }, icon('refresh'), 'Reset board');
  if (ph === 'idle') {
    title = 'What happens next';
    body.push(h('p', null, S.mon.open ? 'Waiting for the board. If it stays quiet, click Reset board.'
      : 'After flashing, the board restarts and the monitor opens by itself. The first messages tell you how to reach ' + (node ? 'the node\'s setup page:' : 'the editor:')));
    body.push(pathAp('', node), pathWifi(node));
    if (!S.mon.open && HAS_SERIAL) body.push(h('div', null, h('button', { type: 'button', class: 'btn small', onclick: () => openMonitor(true, 'opened by hand') }, icon('terminal'), 'Watch a flashed board')));
  } else if (ph === 'starting') {
    cls = 'info';
    title = 'The board is starting…';
    body.push(h('p', null, w.formatting ? 'First start: preparing the storage for your project. This takes a few seconds.'
      : w.version ? prod + ' ' + w.version + ' is running. Waiting for the WiFi messages…' : 'Waiting for the WiFi messages…'));
  } else if (ph === 'ap') {
    cls = 'act';
    title = 'Set up the WiFi';
    body.push(h('ol', null,
      h('li', null, 'On your phone or computer, join the WiFi network ', h('b', null, w.ap), ' (no password).'),
      h('li', null, 'Open this address:', link(SETUP_URL, 'sm')),
      node ? h('li', null, 'The setup wizard opens: choose your WiFi network, type its password and press ', h('b', null, 'Connect'), '.')
        : h('li', null, 'Choose your WiFi network, type its password and press ', h('b', null, 'Connect'), '.'),
      node ? h('li', null, 'The node joins your WiFi, restarts and closes its setup network; its address appears here and on the wizard.')
        : h('li', null, 'The display joins your WiFi. Its address appears here and on the display: open it to edit your dashboard.'),
      node ? h('li', null, 'Open that address on your WiFi: the setup continues there (your display, the sensor, the trigger…).') : null));
    body.push(h('p', null, (node ? 'Your phone goes back to your WiFi when the setup network closes (or join it yourself). It may drop off for a moment while the node joins: rejoin the setup network and reload the page.'
      : 'The setup network only offers the WiFi page; the editor opens at the board\'s address on your WiFi.')
      + (w.ssid ? ' The board also keeps trying "' + w.ssid + '".' : '')));
  } else if (ph === 'joining') {
    cls = 'info';
    title = 'Joining "' + w.ssid + '"…';
    body.push(h('p', null, 'The board has this WiFi saved. If it can\'t join (password changed, out of range), it opens its setup network and this box shows the steps.'));
  } else if (ph === 'connected') {
    cls = 'ok';
    const more = node && (w.restart || w.setup);
    title = more ? 'Next: continue the setup on the node\'s page' : node ? 'Ready: open the node\'s page' : 'Ready: open the editor';
    const url = 'http://' + w.ip + '/';
    body.push(h('p', null, (w.version ? prod + ' ' + w.version : prod) + ' is on your WiFi at:'));
    body.push(link(url));
    if (w.mdns) body.push(link(w.mdns, 'sm'));
    body.push(h('div', null, h('a', { class: 'btn primary', href: url, target: '_blank', rel: 'noopener' }, icon('external'), more ? 'Continue the setup' : node ? 'Open the node page' : 'Open the editor')));
    if (w.restart) body.push(h('p', null, 'It restarts in a few seconds and closes its setup network, so your phone goes back to your WiFi.'));
    body.push(h('p', null, more ? 'Use a phone or computer on the same WiFi network: the setup continues there (your display, the sensor, the trigger…).'
      : node ? 'Use a phone or computer on the same WiFi network. The node\'s values appear on your display once it is paired (its Boards page).'
      : 'Use a phone or computer on the same WiFi network. The display shows the address too.'));
    if (!node && S.board && S.board.note) body.push(boardNote());
  } else if (ph === 'download') {
    cls = 'warn';
    title = 'The board is in download mode';
    body.push(h('p', null, 'It is waiting for a flasher instead of starting ' + prod + '. Let go of the BOOT button and click Reset board, or press RST on the board.'));
    body.push(h('div', null, resetBtn));
  } else if (ph === 'crash') {
    cls = 'bad';
    title = w.brownout ? 'Not enough power' : 'The firmware stopped';
    body.push(h('p', null, w.brownout ? 'The board restarted because its supply voltage dropped. Use another USB port or cable, or a powered hub.'
      : 'The board printed an error and restarts. Save the log (above the monitor) and report it.'));
    body.push(h('p', { class: 'mono' }, w.crash));
    body.push(h('div', null, resetBtn));
  }
  els.next.className = 'next' + (cls ? ' ' + cls : '');
  fill(els.next, h('h3', null, h('span', { class: 'dot' }), title), body);
  stepState5();
}

function stepState5() {
  setStep(5, !HAS_SERIAL ? 'locked' : watcher.phase() === 'connected' ? 'done' : current() === 5 ? 'active' : '');
  $('s5-sub').textContent = HAS_SERIAL ? monSub() : 'Needs Chrome or Edge on a computer.';
  renderNav();
}

function monSub() {
  const ph = watcher.phase(), w = watcher.s;
  if (ph === 'connected') return 'Ready at http://' + w.ip + '/';
  if (ph === 'ap') return 'Waiting for the WiFi setup on ' + w.ap;
  if (S.mon.open) return 'Monitor open at ' + S.mon.baud + ' baud.';
  return 'Opens by itself after flashing.';
}

function renderS5() {
  stepState5();
  fill($('s5-side'), S.mon.open ? h('span', { class: 'pill ok' }, h('span', { class: 'dot' }), 'Open') : null);
  els.term.classList.toggle('no-ts', !S.timestamps);
  const busy = S.flashing || S.connecting;
  fill(els.monBar,
    S.mon.open
      ? h('button', { type: 'button', class: 'btn small', onclick: stopMonitor }, icon('stop'), 'Close')
      : h('button', { type: 'button', class: 'btn small primary', disabled: busy, onclick: () => openMonitor(false) }, icon('play'), 'Open'),
    h('button', { type: 'button', class: 'btn small', disabled: busy, onclick: resetBoard, title: 'Restart the board (EN/RST) and show its start-up messages' }, icon('refresh'), 'Reset board'),
    h('select', { class: 'small', 'aria-label': 'Monitor baud rate', disabled: S.mon.open, title: S.mon.open ? 'Close the monitor to change the speed' : 'Monitor speed (MicroGUI and the ESP32 Node use 115200)',
      onchange: (e) => { S.mon.baud = parseInt(e.target.value, 10); prefs.set('monBaud', S.mon.baud); } },
    MON_BAUDS.map((b) => h('option', { value: String(b), selected: b === S.mon.baud }, String(b)))),
    h('span', { class: 'spacer' }),
    h('div', { class: 'seg' },
      h('button', { type: 'button', class: S.autoscroll ? 'on' : '', 'aria-pressed': String(S.autoscroll), title: 'Follow new lines',
        onclick: () => { S.autoscroll = !S.autoscroll; prefs.set('autoscroll', S.autoscroll ? 1 : 0); if (S.autoscroll) term.toBottom(); renderS5(); } }, 'Autoscroll'),
      h('button', { type: 'button', class: S.timestamps ? 'on' : '', 'aria-pressed': String(S.timestamps), title: 'Show the time of each line',
        onclick: () => { S.timestamps = !S.timestamps; prefs.set('timestamps', S.timestamps ? 1 : 0); renderS5(); } }, 'Time')),
    h('button', { type: 'button', class: 'btn small ghost', onclick: () => { term.clear(); }, title: 'Clear the monitor' }, icon('trash'), 'Clear'),
    h('button', { type: 'button', class: 'btn small ghost', onclick: saveLog, title: 'Save the monitor text as a .txt file' }, icon('download'), 'Save'));
  els.monErr.hidden = !S.mon.err;
  fill(els.monErr, S.mon.err ? h('div', { class: 'notice err small' }, S.mon.err) : null);
  if (els.mon.parentNode !== $('s5-body')) fill($('s5-body'), els.mon);
  term.keep();
}

function needs() {
  const pill = (ic, text) => h('span', { class: 'pill' }, icon(ic), text);
  fill($('needs'),
    pill('globe', 'Chrome or Edge on a computer'),
    pill('cable', 'A USB data cable'),
    pill('file', 'The firmware .bin file you downloaded'));
}

$('theme-btn').addEventListener('click', () => {
  const light = document.documentElement.getAttribute('data-theme') === 'light';
  const t = light ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('cyd.theme', t); } catch (e) { }
  renderTop();
});
$('file-input').addEventListener('change', (e) => {
  addFiles(Array.prototype.map.call(e.target.files, (f) => ({ file: f, path: f.name })), 'files');
  e.target.value = '';
});
$('dir-input').addEventListener('change', (e) => {
  addFiles(Array.prototype.map.call(e.target.files, (f) => ({ file: f, path: f.webkitRelativePath || f.name })), 'folder');
  e.target.value = '';
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

if (HAS_SERIAL) {
  navigator.serial.addEventListener('disconnect', (e) => {
    if (!S.port || e.target !== S.port) return;
    const info = S.port.getInfo ? S.port.getInfo() : {};
    const native = info.usbVendorId === 0x303a;
    const wasMon = S.mon.open;
    S.transport = null;
    S.loader = null;
    if (S.mon.open) { S.mon.open = false; term.sys(native ? 'The board restarts: its USB port is back in a moment' : 'Board unplugged'); }
    S.port = null;
    S.chip = null;
    S.flashState = null;
    S.gone = native ? { at: Date.now(), info, mon: wasMon || S.flashing } : null;
    if (!S.flashing) S.connErr = native ? { msg: 'The board restarted and its USB port went away for a moment.', hint: 'It reconnects by itself; if not, click Connect.' }
      : { msg: 'The board was unplugged.', hint: 'Plug it in again and click Connect.' };
    refreshFiles();
    render();
  });
  navigator.serial.addEventListener('connect', (e) => {
    const g = S.gone, port = e.target;
    if (!g || S.port || S.connecting || Date.now() - g.at > 20000) return;
    const info = port.getInfo ? port.getInfo() : {};
    if (info.usbVendorId !== g.info.usbVendorId || info.usbProductId !== g.info.usbProductId) return;
    S.gone = null;
    S.port = port;
    S.portName = usbName(info);
    S.connErr = null;
    render();
    if (g.mon && !S.flashing) setTimeout(() => openMonitor(false, 'the board is back', true), 300);
  });
}

needs();
buildNav();
render();
renderNext();
markInView(1);
