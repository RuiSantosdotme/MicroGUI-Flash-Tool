export class LineSplitter {
  constructor() { this.buf = ''; }
  push(text) {
    this.buf += text;
    const out = [];
    for (;;) {
      const i = this.buf.search(/\r\n|\n|\r/);
      if (i < 0) break;
      if (this.buf[i] === '\r' && i === this.buf.length - 1) break;
      out.push(this.buf.slice(0, i));
      this.buf = this.buf.slice(i + (this.buf[i] === '\r' && this.buf[i + 1] === '\n' ? 2 : 1));
    }
    if (this.buf.length > 2000) { out.push(this.buf); this.buf = ''; }
    return out;
  }
  flush() { const s = this.buf; this.buf = ''; return s; }
}

export function cleanLine(s) {
  return s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
}

export function lineClass(s) {
  if (/guru meditation|abort\(\)|panic|backtrace|brownout|assert failed|\berror\b|\bfailed\b|could not/i.test(s)) return 'bad';
  if (/\bwarn(ing)?\b|connection lost|no valid filesystem/i.test(s)) return 'warn';
  if (/WiFi: connected|([Mm]icroGUI|CYD Studio|ESP32 Node) \S+ ready|access point '.*' (started|is on)/.test(s)) return 'ok';
  if (/^(ets |rst:|configsip|clk_drv|mode:|load:|entry 0x|ho \d|boot:|SPIWP|E \(\d+\)|I \(\d+\))/.test(s)) return 'dim';
  return '';
}

const IP = '(\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3})';

export class BoardWatcher {
  constructor() { this.reset(); }

  reset() {
    this.s = { booted: false, reset: '', product: '', version: '', formatting: false, ap: '', apOn: false, ssid: '', ip: '', mdns: '', crash: '', brownout: false, download: false, restart: false, setup: false };
  }

  phase() {
    const s = this.s;
    if (s.download) return 'download';
    if (s.crash) return 'crash';
    if (s.ip) return 'connected';
    if (s.apOn) return 'ap';
    if (s.ssid) return 'joining';
    if (s.booted || s.version) return 'starting';
    return 'idle';
  }

  feed(line) {
    const s = this.s;
    const before = JSON.stringify(s);
    let m;
    if ((m = /^rst:0x[0-9a-f]+ \(([A-Z0-9_]+)\)/.exec(line))) {
      this.reset();
      this.s.booted = true;
      this.s.reset = m[1];
      if (/boot:0x[0-9a-f]+ \((DOWNLOAD|UART)/i.test(line)) this.s.download = true;
      return true;
    }
    if (/^ets [A-Z][a-z]{2} +\d/.test(line)) { if (!s.booted) { this.reset(); this.s.booted = true; } return JSON.stringify(this.s) !== before; }
    if (/boot:0x[0-9a-f]+ \((DOWNLOAD|UART)|waiting for download/i.test(line)) s.download = true;
    else if (/^(load:|entry 0x)/.test(line)) s.download = false;
    if ((m = /([Mm]icroGUI|CYD Studio|ESP32 Node) (\S+) ready/.exec(line))) {
      s.product = m[1] === 'microGUI' ? 'MicroGUI' : m[1]; s.version = m[2]; s.booted = true; s.download = false;
      const mode = /, mode (\w+)/.exec(line);
      if (mode) s.setup = mode[1] === 'setup';
      else s.restart = false;
    }
    if (/setup: continues on '/.test(line)) s.setup = true;
    if (/WiFi: joined from the setup network|WiFi: setup done, restarting/.test(line)) s.restart = true;
    if (/LittleFS: no valid filesystem/.test(line)) s.formatting = true;
    if (/default project restored/.test(line)) s.formatting = false;
    if ((m = /WiFi: open access point '([^']+)' (?:started|is on)/.exec(line))) {
      s.ap = m[1]; s.apOn = true;
      if (!s.product) s.product = /^ESP32[-_]Node/.test(m[1]) ? 'ESP32 Node' : /^[Mm]icroGUI[-_]/.test(m[1]) ? 'MicroGUI' : /^CYD-Studio-/.test(m[1]) ? 'CYD Studio' : '';
    }
    if (/WiFi: access point closed/.test(line)) s.apOn = false;
    if ((m = /WiFi: connecting to '([^']*)'/.exec(line))) s.ssid = m[1];
    if ((m = new RegExp('WiFi: connected, IP ' + IP).exec(line))) s.ip = m[1];
    if (/WiFi: connection lost/.test(line)) s.ip = '';
    if ((m = /mDNS: (https?:\/\/[^\s/]+\/?)/.exec(line))) s.mdns = m[1].replace(/\/?$/, '/');
    if (/Guru Meditation Error|abort\(\) was called|assert failed|panic'ed/.test(line)) s.crash = line.trim();
    if (/Brownout detector was triggered/.test(line)) { s.brownout = true; s.crash = line.trim(); }
    return JSON.stringify(s) !== before;
  }
}
