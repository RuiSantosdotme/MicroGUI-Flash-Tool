const ACCENT = ['#4f8cff', '#22d3ee'];

const n1 = (v) => Math.round(v * 10) / 10;
function R(x, y, w, h, rx, fill, more) {
  return '<rect x="' + n1(x) + '" y="' + n1(y) + '" width="' + n1(w) + '" height="' + n1(h) + '"'
    + (rx ? ' rx="' + n1(rx) + '"' : '') + ' fill="' + fill + '"' + (more ? ' ' + more : '') + '/>';
}
function C(cx, cy, r, fill, more) {
  return '<circle cx="' + n1(cx) + '" cy="' + n1(cy) + '" r="' + n1(r) + '" fill="' + fill + '"' + (more ? ' ' + more : '') + '/>';
}
function roundRect(x, y, w, h, r) {
  return 'M' + n1(x + r) + ' ' + n1(y) + 'h' + n1(w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + n1(h - 2 * r)
    + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + r + 'h' + n1(-(w - 2 * r)) + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + -r
    + 'v' + n1(-(h - 2 * r)) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + -r + 'z';
}
function circlePath(cx, cy, r) {
  return 'M' + n1(cx + r) + ' ' + n1(cy) + 'a' + r + ' ' + r + ' 0 1 0 ' + n1(-2 * r) + ' 0a' + r + ' ' + r + ' 0 1 0 ' + n1(2 * r) + ' 0z';
}

function svg(id, defs, body) {
  return '<svg class="art" viewBox="0 0 200 118" aria-hidden="true"><defs>'
    + '<linearGradient id="g-' + id + '" x1="0" x2="1"><stop offset="0" stop-color="' + ACCENT[0] + '"/><stop offset="1" stop-color="' + ACCENT[1] + '"/></linearGradient>'
    + '<filter id="s-' + id + '" x="-8%" y="-8%" width="116%" height="124%"><feDropShadow dx="0" dy="1.4" stdDeviation="1.6" flood-color="#000" flood-opacity=".32"/></filter>'
    + defs + '</defs>' + body + '</svg>';
}

export function cydArt(b) {
  const id = b.id, k = 2;
  const bx = 19, by = 9, W = 86 * k, H = 50 * k;
  const pcb = '#f2b33d', edge = '#c4881c', tin = '#e3e6ea', tinEdge = '#aab1bb';
  const holes = [[bx + 8, by + 8], [bx + W - 8, by + 8], [bx + 8, by + H - 8], [bx + W - 8, by + H - 8]];

  const ports = (b.ports || []).map((p) => {
    const cy = by + p.at * H;
    if (p.type === 'c') {
      return R(bx - 5, cy - 9, 12, 18, 3, '#cfd4db', 'stroke="#868d99" stroke-width=".7"')
        + R(bx - 4.3, cy - 6, 1.6, 12, .8, '#7c8390');
    }
    return R(bx - 5, cy - 7.5, 12, 15, 1.2, '#cfd4db', 'stroke="#868d99" stroke-width=".7"')
      + R(bx - 4.3, cy - 5, 1.4, 10, .4, '#7c8390');
  }).join('');

  const outline = roundRect(bx, by, W, H, 3.2);
  const cut = holes.map((h) => circlePath(h[0], h[1], 3.2)).join('');
  const board = '<path d="' + outline + '" fill="' + pcb + '" filter="url(#s-' + id + ')"/>'
    + '<path d="' + outline + cut + '" fill="' + pcb + '" fill-rule="evenodd" stroke="' + edge + '" stroke-width=".8"/>'
    + holes.map((h) => '<path d="' + circlePath(h[0], h[1], 5.4) + circlePath(h[0], h[1], 3.2) + '" fill="' + tin + '" fill-rule="evenodd" stroke="' + tinEdge + '" stroke-width=".5"/>').join('');

  const pads = [[bx + 6, by + 22], [bx + 11.5, by + 26], [bx + 6, by + 33], [bx + 6, by + 38.5], [bx + 11, by + 47], [bx + 6, by + 56]]
    .map((p) => '<ellipse cx="' + n1(p[0]) + '" cy="' + n1(p[1]) + '" rx="1.7" ry="1.1" fill="' + tin + '" stroke="' + tinEdge + '" stroke-width=".4"/>').join('')
    + [[bx + 11, by + 34], [bx + 12, by + 62], [bx + 5, by + 68], [bx + 11, by + 74]].map((p) => C(p[0], p[1], .8, '#9a6a12')).join('');

  const sx = bx + W - 8;
  const ldr = R(sx - 3, by + 16, 6, 9.6, .8, '#efeadf', 'stroke="#b8ac8c" stroke-width=".5"')
    + '<path d="M' + n1(sx - 1.6) + ' ' + n1(by + 17.6) + 'h3.2v1.6h-3.2v1.6h3.2v1.6h-3.2v1.6h3.2" fill="none" stroke="#b0612a" stroke-width=".7"/>';
  const mx = bx + 8.4 * k, mw = 69.2 * k;
  const wx = mx + mw + 2, ww = bx + W - wx;
  const win = R(wx, by + 32, ww + .4, 36, .8, '#15171c')
    + '<path d="M' + n1(wx + ww / 2) + ' ' + n1(by + 38) + 'l3 5.2h-6z" fill="none" stroke="#e8e8e8" stroke-width=".6" opacity=".75"/>'
    + C(wx + ww / 2, by + 53, 2.8, 'none', 'stroke="#e8e8e8" stroke-width=".6" opacity=".75"')
    + '<path d="M' + n1(wx + ww / 2 - 2) + ' ' + n1(by + 55) + 'l4 -4" stroke="#e8e8e8" stroke-width=".6" opacity=".75"/>';
  const traces = '<path d="M' + n1(sx) + ' ' + n1(by + 71) + 'v7l-3 4M' + n1(sx) + ' ' + n1(by + 78) + 'l3 4" fill="none" stroke="' + edge + '" stroke-width=".9" opacity=".55"/>';

  const my = by - .3, mh = H + .6;
  const ax = mx + 16.4, ay = by + 6.8, aw = 57.6 * k, ah = 43.2 * k;
  let fpc = R(mx + 1.8, by + 4, 5.6, 22, .6, '#ddd3b8');
  for (let i = 0; i < 5; i++) fpc += R(mx + 2.6, by + 6 + i * 4, 4, 1.2, 0, '#c9a227');
  const module = R(mx, my, mw, mh, 1.4, '#3b414c')
    + R(mx + .8, my + .8, mw - 1.6, mh - 1.6, 1, '#0b0e13', 'stroke="#5d6470" stroke-width=".5"') + fpc;

  const tw = (aw - 12) / 2, ty = ay + 14, th = 30;
  const t1 = ax + 4, t2 = ax + 8 + tw;
  const gx = t2 + tw / 2, gy = ty + th - 6, gr = 10.5, ga = Math.PI * (1 - 0.68);
  const chartY = ty + th + 4, chartH = ay + ah - 4 - chartY, cw = aw - 8;
  const pts = [0, .45, .32, .62, .5, .78, .66, .9].map((v, i, a) => [t1 + 4 + (cw - 8) * i / (a.length - 1), chartY + chartH - 5 - v * (chartH - 12)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + n1(p[0]) + ' ' + n1(p[1])).join('');
  const area = line + 'L' + n1(pts[pts.length - 1][0]) + ' ' + n1(chartY + chartH - 3) + 'L' + n1(pts[0][0]) + ' ' + n1(chartY + chartH - 3) + 'z';
  const ui = R(ax, ay, aw, ah, 0, '#0e1422')
    + R(ax, ay, aw, 10, 0, '#151c2c')
    + C(ax + 6, ay + 5, 2.4, 'url(#g-' + id + ')') + R(ax + 11, ay + 3.8, 26, 2.4, 1.2, '#cfd6e4')
    + C(ax + aw - 7, ay + 5, 1.8, '#22c55e')
    + R(t1, ty, tw, th, 3, '#18203a') + R(t1 + 4, ty + 4, 16, 2, 1, '#7d8799')
    + R(t1 + 4, ty + 10, 22, 6.5, 2, '#eef2f8') + R(t1 + 28, ty + 13.5, 7, 3, 1.5, '#7d8799')
    + R(t1 + 4, ty + 22, tw - 8, 3.4, 1.7, '#26304a') + R(t1 + 4, ty + 22, (tw - 8) * .62, 3.4, 1.7, 'url(#g-' + id + ')')
    + R(t2, ty, tw, th, 3, '#18203a') + R(t2 + 4, ty + 4, 14, 2, 1, '#7d8799')
    + '<path d="M' + n1(gx - gr) + ' ' + n1(gy) + 'A' + gr + ' ' + gr + ' 0 0 1 ' + n1(gx + gr) + ' ' + n1(gy) + '" fill="none" stroke="#26304a" stroke-width="3.4" stroke-linecap="round"/>'
    + '<path d="M' + n1(gx - gr) + ' ' + n1(gy) + 'A' + gr + ' ' + gr + ' 0 0 1 ' + n1(gx + gr * Math.cos(ga)) + ' ' + n1(gy - gr * Math.sin(ga)) + '" fill="none" stroke="#22c55e" stroke-width="3.4" stroke-linecap="round"/>'
    + R(t1, chartY, cw, chartH, 3, '#18203a')
    + '<path d="' + area + '" fill="url(#a-' + id + ')"/>'
    + '<path d="' + line + '" fill="none" stroke="url(#g-' + id + ')" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<path d="M' + n1(ax + aw * .58) + ' ' + n1(ay) + 'H' + n1(ax + aw * .78) + 'L' + n1(ax + aw * .5) + ' ' + n1(ay + ah) + 'H' + n1(ax + aw * .3) + 'z" fill="#fff" opacity=".045"/>';

  const defs = '<linearGradient id="a-' + id + '" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + ACCENT[1] + '" stop-opacity=".3"/><stop offset="1" stop-color="' + ACCENT[1] + '" stop-opacity="0"/></linearGradient>';
  return svg(id, defs, ports + board + pads + ldr + win + traces + module + ui);
}

export function nodeArt(b) {
  const id = b.id;
  const px = 20, py = 18, pw = 146, ph = 82;
  const pinX0 = px + (pw - 18 * 7.5) / 2;
  const outline = roundRect(px, py, pw, ph, 3);
  let pins = '', labels = '';
  for (let i = 0; i < 19; i++) {
    const x = pinX0 + i * 7.5;
    for (const y of [py + 4.4, py + ph - 4.4]) pins += C(x, y, 2.3, '#d4d8de', 'stroke="#99a0ab" stroke-width=".5"') + C(x, y, 1, '#5b6270');
    labels += R(x - .7, py + 8.8, 1.4, 2.6, .3, '#aeb6c3', 'opacity=".5"') + R(x - .7, py + ph - 11.4, 1.4, 2.6, .3, '#aeb6c3', 'opacity=".5"');
  }
  const usb = R(px - 5, 45.8, 21.7, 26.4, 3, '#cfd4db', 'stroke="#868d99" stroke-width=".7"')
    + R(px - 4.2, 49.5, 2, 19, 1, '#7f8794') + R(px - 1, 48, 15, 1.2, .6, '#f1f3f5', 'opacity=".7"');
  const button = (y) => R(px + 4, y, 12.5, 8, 1, '#d0d4da', 'stroke="#99a0ab" stroke-width=".5"') + R(px + 7, y + 1.8, 6.5, 4.4, 1.4, '#2a2e35');
  const parts = button(30) + button(80)
    + R(46, 51, 15, 15, 1, '#262a31', 'stroke="#3d434e" stroke-width=".6"') + C(48.6, 53.6, .9, '#4b525e')
    + R(73, 35.5, 11, 4.5, .4, '#c4c9d0') + R(70, 40, 17, 9, .8, '#262a31')
    + [72, 77.5, 83].map((x) => R(x, 49, 2, 2.6, 0, '#c4c9d0')).join('')
    + C(46.2, 35.2, 4, '#ff4d4d', 'opacity=".22"') + R(44, 34, 4.4, 2.4, .5, '#ff4d4d')
    + [[66, 56, 4, 2], [66, 61, 4, 2], [93, 44, 2, 4], [96, 70, 4, 2], [80, 73, 2, 4], [40, 70, 4, 2], [100, 56, 2, 4]]
      .map((p, i) => R(p[0], p[1], p[2], p[3], .3, i % 2 ? '#8b919c' : '#c9a87a')).join('');
  let mpads = '';
  for (let i = 0; i < 14; i++) mpads += R(114.5 + i * 3.75, 32.5, 1.6, 2.2, .2, '#c9a227') + R(114.5 + i * 3.75, 83.3, 1.6, 2.2, .2, '#c9a227');
  for (let i = 0; i < 10; i++) mpads += R(112, 42.2 + i * 3.75, 2.2, 1.6, .2, '#c9a227');
  let qr = R(148, 66, 11, 11, .5, '#a3aab4');
  [[149, 67], [155, 67], [149, 73], [152.5, 70.5], [155.5, 73.5]].forEach((q) => { qr += R(q[0], q[1], 3, 3, 0, '#5f6672'); });
  const module = R(112, 32.5, 75, 53, 1.5, '#15171b', 'stroke="#3a404b" stroke-width=".6"') + mpads
    + R(114.5, 35, 51, 48, 1.2, 'url(#m-' + id + ')', 'stroke="#8f96a2" stroke-width=".5"')
    + R(120, 42, 22, 2.2, 1.1, '#8a919c') + R(120, 47, 30, 1.6, .8, '#9ba2ad') + R(120, 51, 26, 1.6, .8, '#9ba2ad') + R(120, 55, 18, 1.6, .8, '#9ba2ad') + qr
    + '<path d="M170 39h13v5.5h-10v5.5h10v5.5h-10v5.5h10v5.5h-10v5.5h10" fill="none" stroke="#2a2e36" stroke-width="1.4"/>';
  const defs = '<linearGradient id="m-' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6e9ed"/><stop offset="1" stop-color="#b6bcc5"/></linearGradient>';
  return svg(id, defs, usb
    + '<path d="' + outline + '" fill="#1b1e24" stroke="#4a5160" stroke-width=".8" filter="url(#s-' + id + ')"/>'
    + pins + labels + parts + module);
}

export function freenoveArt(b) {
  const id = b.id, k = 2;
  const bx = 14, by = 9, W = 86 * k, H = 50 * k;
  const pcb = '#17191d', edge = '#33363d', tin = '#d9b45a', tinEdge = '#a8853a';
  const holes = [[bx + 4 * k, by + 4 * k], [bx + W - 4 * k, by + 4 * k], [bx + 4 * k, by + H - 4 * k], [bx + W - 4 * k, by + H - 4 * k]];
  const usb = R(bx + W - 6, by + H / 2 - 9, 12, 18, 3, '#cfd4db', 'stroke="#868d99" stroke-width=".7"')
    + R(bx + W + 2.7, by + H / 2 - 6, 1.6, 12, .8, '#7c8390');
  const outline = roundRect(bx, by, W, H, 3.5 * k);
  const cut = holes.map((h) => circlePath(h[0], h[1], 1.6 * k)).join('');
  const board = '<path d="' + outline + '" fill="' + pcb + '" filter="url(#s-' + id + ')"/>'
    + '<path d="' + outline + cut + '" fill="' + pcb + '" fill-rule="evenodd" stroke="' + edge + '" stroke-width=".8"/>'
    + holes.map((h) => '<path d="' + circlePath(h[0], h[1], 2.8 * k) + circlePath(h[0], h[1], 1.6 * k) + '" fill="' + tin + '" fill-rule="evenodd" stroke="' + tinEdge + '" stroke-width=".5"/>').join('');
  let ant = '<path d="M' + n1(bx + 3) + ' ' + n1(by + 18 * k) + 'v' + n1(14 * k) + '" stroke="' + tin + '" stroke-width="1" fill="none" opacity=".8"/>';
  for (let i = 0; i < 6; i++) ant += '<path d="M' + n1(bx + 3) + ' ' + n1(by + (19 + i * 2.2) * k) + 'h4v' + n1(1.1 * k) + 'h-4" stroke="' + tin + '" stroke-width=".8" fill="none" opacity=".8"/>';
  const mx = bx + 8.22 * k, mw = 69.2 * k, my = by - .3, mh = H + .6;
  const ax = bx + 10.96 * k, ay = by + 3.2 * k, aw = (69.01 - 10.96) * k, ah = 43.6 * k;
  const module = R(mx, my, mw, mh, 1.4, '#2a2e36')
    + R(mx + .8, my + .8, mw - 1.6, mh - 1.6, 1, '#090b0f', 'stroke="#4d535e" stroke-width=".5"');
  const tw = (aw - 12) / 2, ty = ay + 14, th = 30;
  const t1 = ax + 4, t2 = ax + 8 + tw;
  const gx = t2 + tw / 2, gy = ty + th - 6, gr = 10.5, ga = Math.PI * (1 - 0.68);
  const chartY = ty + th + 4, chartH = ay + ah - 4 - chartY, cw = aw - 8;
  const pts = [0, .45, .32, .62, .5, .78, .66, .9].map((v, i, a) => [t1 + 4 + (cw - 8) * i / (a.length - 1), chartY + chartH - 5 - v * (chartH - 12)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + n1(p[0]) + ' ' + n1(p[1])).join('');
  const area = line + 'L' + n1(pts[pts.length - 1][0]) + ' ' + n1(chartY + chartH - 3) + 'L' + n1(pts[0][0]) + ' ' + n1(chartY + chartH - 3) + 'z';
  const ui = R(ax, ay, aw, ah, 0, '#0e1422')
    + R(ax, ay, aw, 10, 0, '#151c2c')
    + C(ax + 6, ay + 5, 2.4, 'url(#g-' + id + ')') + R(ax + 11, ay + 3.8, 26, 2.4, 1.2, '#cfd6e4')
    + C(ax + aw - 7, ay + 5, 1.8, '#22c55e')
    + R(t1, ty, tw, th, 3, '#18203a') + R(t1 + 4, ty + 4, 16, 2, 1, '#7d8799')
    + R(t1 + 4, ty + 10, 22, 6.5, 2, '#eef2f8') + R(t1 + 28, ty + 13.5, 7, 3, 1.5, '#7d8799')
    + R(t1 + 4, ty + 22, tw - 8, 3.4, 1.7, '#26304a') + R(t1 + 4, ty + 22, (tw - 8) * .62, 3.4, 1.7, 'url(#g-' + id + ')')
    + R(t2, ty, tw, th, 3, '#18203a') + R(t2 + 4, ty + 4, 14, 2, 1, '#7d8799')
    + '<path d="M' + n1(gx - gr) + ' ' + n1(gy) + 'A' + gr + ' ' + gr + ' 0 0 1 ' + n1(gx + gr) + ' ' + n1(gy) + '" fill="none" stroke="#26304a" stroke-width="3.4" stroke-linecap="round"/>'
    + '<path d="M' + n1(gx - gr) + ' ' + n1(gy) + 'A' + gr + ' ' + gr + ' 0 0 1 ' + n1(gx + gr * Math.cos(ga)) + ' ' + n1(gy - gr * Math.sin(ga)) + '" fill="none" stroke="#22c55e" stroke-width="3.4" stroke-linecap="round"/>'
    + R(t1, chartY, cw, chartH, 3, '#18203a')
    + '<path d="' + area + '" fill="url(#a-' + id + ')"/>'
    + '<path d="' + line + '" fill="none" stroke="url(#g-' + id + ')" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
  const defs = '<linearGradient id="a-' + id + '" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + ACCENT[1] + '" stop-opacity=".3"/><stop offset="1" stop-color="' + ACCENT[1] + '" stop-opacity="0"/></linearGradient>';
  return svg(id, defs, usb + board + ant + module + ui);
}

export function boardArt(b) {
  return b.kind === 'node' ? nodeArt(b) : b.id === 'freenove-fnk0104' ? freenoveArt(b) : cydArt(b);
}
