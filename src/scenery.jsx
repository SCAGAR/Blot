// The painted themes: a scene behind the whole app. The still part is drawn once per window size on a canvas; the few
// things that move are ordinary elements moved by CSS (Settings, Look can hold them still). Nothing here takes taps.
import { useEffect, useRef, useState } from 'preact/hooks';
import { S } from './store.js';

const rnd = seed => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// smooth noise, 0 to 1
function noiseOf(seed) {
  const r = rnd(seed), P = new Float32Array(4096).map(() => r());
  const at = (x, y) => P[(Math.imul(x, 374761) + Math.imul(y, 668265)) & 4095];
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  return (x, y, oct = 5) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < oct; i++) { s += a * n(x, y); t += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; } return s / t; };
}
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// a soft picture worked out point by point on a small grid, then stretched to the window
function field(g, w, h, cols, fn) {
  const c = document.createElement('canvas');
  c.width = cols; c.height = Math.max(8, Math.round(cols * h / w));
  const x = c.getContext('2d'), im = x.createImageData(c.width, c.height), d = im.data, o = [0, 0, 0];
  for (let j = 0, k = 0; j < c.height; j++) for (let i = 0; i < c.width; i++, k += 4) { fn(i / c.width, j / c.height, o); d[k] = o[0]; d[k + 1] = o[1]; d[k + 2] = o[2]; d[k + 3] = 255; }
  x.putImageData(im, 0, 0);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(c, 0, 0, w, h);
}
function glow(g, x, y, r, col, a) {
  const [R, G, B] = rgb(col), q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, `rgba(${R},${G},${B},${a})`); q.addColorStop(0.35, `rgba(${R},${G},${B},${a * 0.32})`); q.addColorStop(1, `rgba(${R},${G},${B},0)`);
  g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
}

// ---------- the Milky Way ----------
const STARS = ['#ffffff', '#ffffff', '#dfe8ff', '#6fa8ff', '#3f7bff', '#59e0ff', '#4dffb0', '#7dff6a', '#ffe066', '#ffb03f', '#ff6a4d', '#ff3f5e', '#ff6fc8', '#c07bff', '#8a5cff'];
// the line the galaxy runs along: corner to corner, bent a little. Returns how far off it a point is.
const offBand = (u, v, k) => { const x = (u - 0.5) * k, y = v - 0.5, L = Math.hypot(k, 1.15), along = (x * k - y * 1.15) / L, off = (x * 1.15 + y * k) / L; return [(off + 0.07 * Math.sin(along * 2.4 + 0.6)) / Math.min(1, k * 1.15), along]; }; // slimmer on a tall screen, so most of it stays black
function star(g, x, y, r, col, a) {
  g.globalAlpha = a; g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1;
}
function bright(g, x, y, r, col, spikes) {
  glow(g, x, y, r * 9, col, 0.5); glow(g, x, y, r * 3.2, col, 0.9);
  if (spikes) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const l = r * 13, q = g.createLinearGradient(x - dx * l, y - dy * l, x + dx * l, y + dy * l), [R, G, B] = rgb(col);
    q.addColorStop(0, `rgba(${R},${G},${B},0)`); q.addColorStop(0.5, 'rgba(255,255,255,.85)'); q.addColorStop(1, `rgba(${R},${G},${B},0)`);
    g.strokeStyle = q; g.lineWidth = Math.max(0.6, r * 0.45); g.beginPath(); g.moveTo(x - dx * l, y - dy * l); g.lineTo(x + dx * l, y + dy * l); g.stroke();
  }
  star(g, x, y, r, '#ffffff', 1);
}
function milkyWay(g, w, h) {
  const n = noiseOf(11), m = noiseOf(29), k = w / h;
  const HUES = ['#1f5bff', '#00c8d8', '#12c77a', '#7a35ff', '#ff2f9a', '#ff4a3a', '#ff9a2e'].map(rgb);
  field(g, w, h, 460, (u, v, o) => {
    const [off0, along] = offBand(u, v, k), x = u * k * 3.2, y = v * 3.2;
    const off = off0 + (n(x, y, 4) - 0.5) * 0.3, body = Math.exp(-(off * off) / 0.034), halo = Math.exp(-(off * off) / 0.13);
    const cloud = n(x * 1.7 + 5, y * 1.7, 6), dust = step(0.5, 0.68, m(x * 1.9, y * 1.9 + 3, 6)) * Math.exp(-(off * off) / 0.009);
    // the colour wanders along the band, through every hue
    const t = Math.max(0, Math.min(5.999, (m(x * 0.95 + 9, y * 0.95, 3) * 2.1 - 0.55) * 6)), i = Math.floor(t), f = t - i, A = HUES[i], B = HUES[i + 1];
    const lum = (body * (0.34 + 1.35 * step(0.3, 0.75, cloud)) + halo * 0.42 * step(0.42, 0.78, cloud)) * (1 - dust * 0.78), core = body * step(0.55, 0.85, cloud) * (1 - dust) * Math.exp(-(along * along) / 0.5);
    const black = step(0.03, 0.2, lum); // away from the band it is true black, so those pixels are off
    for (let q = 0; q < 3; q++) o[q] = black * (mix(A[q], B[q], f) * lum * 0.8 + [255, 220, 205][q] * core * 0.5);
  });
  const r = rnd(5), many = Math.round(w * h / 105);
  for (let i = 0; i < many; i++) {
    const u = r(), v = r(), [off] = offBand(u, v, k), near = Math.exp(-(off * off) / 0.03);
    if (r() > 0.13 + near * 0.87) continue;
    const z = r();
    star(g, u * w, v * h, 0.5 + z * z * z * z * 1.5, STARS[Math.floor(r() * STARS.length)], 0.5 + r() * 0.5);
  }
  for (let i = 0, c = Math.round(40 + w * h / 13000); i < c; i++) bright(g, r() * w, r() * h, 0.7 + r() * r() * 1.3, STARS[2 + Math.floor(r() * (STARS.length - 2))], false);
}
function twinkles(seed) {
  return (g, w, h) => { const r = rnd(seed); for (let i = 0, c = Math.round(10 + w * h / 60000); i < c; i++) bright(g, r() * w, r() * h, 1 + r() * r() * 1.7, STARS[3 + Math.floor(r() * (STARS.length - 3))], r() < 0.6); };
}

// ---------- koi pond ----------
function pond(g, w, h) {
  const n = noiseOf(41), k = w / h;
  field(g, w, h, 420, (u, v, o) => {
    const x = u * k * 5, y = v * 5, q = n(x * 0.7, y * 0.7, 3), a = Math.abs(n(x + q * 2.2, y + q * 1.6, 3) - 0.5) * 2;
    const light = Math.pow(1 - a, 9) * 0.55 * (0.35 + step(0.2, 0.9, 1 - v) * 0.8), deep = 0.5 + 0.5 * q, moon = Math.exp(-((u - 0.82) ** 2 * k * k + (v - 0.12) ** 2) / 0.12);
    o[0] = 2 + 6 * deep + 70 * light + 22 * moon; o[1] = 15 + 25 * deep + 165 * light + 58 * moon; o[2] = 22 + 30 * deep + 150 * light + 66 * moon;
  });
}
function lilies(g, w, h) {
  const r = rnd(77), s = Math.max(0.62, Math.min(1.15, w / 1300));
  const pad = (x, y, R, a) => {
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = 'rgba(0,8,10,.5)'; g.beginPath(); g.ellipse(7, 11, R, R * 0.97, 0, 0, 7); g.fill();
    const q = g.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.05, 0, 0, R);
    q.addColorStop(0, '#5fae62'); q.addColorStop(0.65, '#2b7a4b'); q.addColorStop(0.94, '#175238'); q.addColorStop(1, '#8a5a3c');
    g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, 0.2, Math.PI * 2 - 0.2); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(190,240,180,.24)'; g.lineWidth = 1.1;
    for (let i = 0; i < 13; i++) { const t = 0.42 + i * 0.455; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(t + 0.1) * R * 0.5, Math.sin(t + 0.1) * R * 0.5, Math.cos(t) * R * 0.93, Math.sin(t) * R * 0.93); g.stroke(); }
    g.restore();
  };
  const lotus = (x, y, R, tint) => {
    glow(g, x, y, R * 2.6, tint, 0.3);
    for (const [c, len, wd, off, a, b] of [[9, 1, 0.27, 0, '#f58abb', '#ffd9ea'], [9, 0.78, 0.25, 0.35, '#fa9fca', '#ffe9f3'], [7, 0.5, 0.2, 0.1, '#ffc4de', '#fff7fb']]) for (let i = 0; i < c; i++) {
      g.save(); g.translate(x, y); g.rotate(off + i * Math.PI * 2 / c);
      const q = g.createLinearGradient(0, 0, R * len, 0); q.addColorStop(0, b); q.addColorStop(1, a);
      g.fillStyle = q; g.strokeStyle = 'rgba(150,40,95,.28)'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(R * len * 0.35, -R * wd, R * len * 0.8, -R * wd * 0.8, R * len, 0); g.bezierCurveTo(R * len * 0.8, R * wd * 0.8, R * len * 0.35, R * wd, 0, 0); g.fill(); g.stroke(); g.restore();
    }
    glow(g, x, y, R * 0.34, '#ffd34d', 1); star(g, x, y, R * 0.13, '#ffc21f', 1);
  };
  const groups = [[0.02, 0.97, 5], [0.985, 0.9, 5], [0.97, 0.1, 4], [0.05, 0.3, 3], [0.34, 1.01, 3], [0.7, 0.0, 3]];
  groups.forEach(([u, v, c], gi) => {
    for (let i = 0; i < c; i++) { const a = r() * 7, d = i ? (62 + r() * 62) * s : 0; pad(u * w + Math.cos(a) * d, v * h + Math.sin(a) * d, (i ? 26 + r() * 26 : 62) * s, r() * 7); }
    if (gi < 4) lotus(u * w + (u < 0.5 ? 54 : -58) * s, v * h + (v < 0.5 ? 34 : -46) * s, (gi % 2 ? 30 : 38) * s, '#ff7db8');
  });
}
const KOI = [ // base, patches, size, seconds, where in the loop it starts
  ['#fff6ea', '#f2541b', 1.05, 74, 8], ['#ffb42e', '#fff0cf', 0.82, 92, 47], ['#fdfdfb', '#e2231a', 1.2, 104, 71], ['#23242c', '#ff7a1f', 0.92, 86, 30], ['#ffe9d8', '#ff8f3a', 0.66, 66, 88]];
const Koi = ({ i, k, path }) => (
  <div class="koi" style={{ offsetPath: `path("${path}")`, offsetDistance: k[4] + '%', '--from': k[4] + '%', '--to': k[4] + 100 + '%', animationDuration: k[3] + 's' }}>
    <svg width={150 * k[2]} height={70 * k[2]} viewBox="-85 -35 150 70">
      <defs><clipPath id={'koi' + i}><path d="M60 0C50-14 20-17-10-9C-30-4-44-2-50 0C-44 2-30 4-10 9C20 17 50 14 60 0Z" /></clipPath></defs>
      <path d="M58 8C48 22 18 25-12 17C-32 12-46 10-52 8Z" fill="#000" opacity=".28" transform="translate(-4 8)" />
      <g class="koi-tail"><path d="M-44 0C-58-4-70-18-82-16C-76-8-74-3-72 0C-74 3-76 8-82 16C-70 18-58 4-44 0Z" fill={k[0]} opacity=".82" /></g>
      <path class="koi-fin" d="M24-11C18-26 4-32-6-30C0-22 6-14 12-11Z" fill={k[0]} opacity=".7" />
      <path class="koi-fin b" d="M24 11C18 26 4 32-6 30C0 22 6 14 12 11Z" fill={k[0]} opacity=".7" />
      <path d="M60 0C50-14 20-17-10-9C-30-4-44-2-50 0C-44 2-30 4-10 9C20 17 50 14 60 0Z" fill={k[0]} />
      <g clip-path={`url(#koi${i})`} fill={k[1]}><ellipse cx="42" cy="-4" rx="13" ry="9" /><ellipse cx="10" cy="5" rx="17" ry="9" /><ellipse cx="-20" cy="-3" rx="13" ry="7" /><ellipse cx="-43" cy="1" rx="6" ry="6" /><path d="M58 0C30 3-20 2-50 0C-20-3 30-3 58 0Z" fill="#fff" opacity=".35" /></g>
      <circle cx="50" cy="-7" r="1.7" fill="#111" /><circle cx="50" cy="7" r="1.7" fill="#111" />
    </svg>
  </div>);
function Pond({ w, h }) {
  const loops = [[0.5, 0.5, 0.42, 0.36, 1], [0.24, 0.6, 0.2, 0.3, -1], [0.55, 0.45, 0.4, 0.42, -1], [0.78, 0.5, 0.18, 0.34, 1], [0.4, 0.4, 0.33, 0.26, 1]].map(([x, y, a, b, d]) => {
    x *= w; y *= h; a = Math.max(a * w, 70); b *= h; const q = 0.62;
    const p = [[x + a, y], [x + a * 0.95, y + b * q * d], [x + a * 0.5, y + b * d * 0.9], [x, y + b * d * 0.8], [x - a * 0.5, y + b * d * 0.7], [x - a * 0.9, y + b * q * d * 1.1], [x - a, y], [x - a * 1.08, y - b * q * d], [x - a * 0.4, y - b * d * 1.15], [x, y - b * d * 0.85], [x + a * 0.4, y - b * d * 0.55], [x + a * 1.04, y - b * q * d]].map(z => z.map(Math.round).join(' '));
    return `M${p[0]}C${p[1]} ${p[2]} ${p[3]}C${p[4]} ${p[5]} ${p[6]}C${p[7]} ${p[8]} ${p[9]}C${p[10]} ${p[11]} ${p[0]}Z`;
  });
  return <><div class="koi-all">{KOI.slice(0, w < 700 ? 3 : 5).map((k, i) => <Koi key={i} i={i} k={k} path={loops[i]} />)}</div><Paint draw={lilies} w={w} h={h} />{[[18, 34, 0], [84, 62, 5], [64, 22, 9]].map(([x, y, d], i) => <i key={i} class="ripple" style={`left:${x}%;top:${y}%;animation-delay:-${d}s`} />)}</>;
}

// ---------- sky lanterns ----------
function lanternSky(g, w, h) {
  const r = rnd(3), n = noiseOf(8), sea = h * 0.8;
  const q = g.createLinearGradient(0, 0, 0, sea);
  q.addColorStop(0, '#03041a'); q.addColorStop(0.42, '#150f43'); q.addColorStop(0.72, '#43205f'); q.addColorStop(0.9, '#a03f57'); q.addColorStop(1, '#f08a4a');
  g.fillStyle = q; g.fillRect(0, 0, w, sea);
  for (let i = 0; i < w * h / 3200; i++) star(g, r() * w, r() * r() * sea * 0.8, 0.4 + r() * 0.8, '#ffffff', 0.25 + r() * 0.6);
  const mx = w * 0.83, my = h * 0.15, R = Math.max(26, Math.min(58, w * 0.045));
  glow(g, mx, my, R * 5, '#ffe9c4', 0.35); star(g, mx, my, R, '#fff3d8', 1);
  for (const [a, b, c] of [[-0.3, -0.2, 0.2], [0.25, 0.1, 0.26], [-0.1, 0.42, 0.15]]) star(g, mx + a * R, my + b * R, c * R, '#e9d5ae', 0.6);
  [[0.17, '#5b2a5e', 5], [0.115, '#321a4b', 9], [0.055, '#160d2f', 15]].forEach(([up, col, f], j) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, sea);
    for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, sea - h * up * (0.25 + 1.35 * n(x / h * f * 0.4 + j * 40, j * 7.3, 5) ** 1.5 * 1.6));
    g.lineTo(w, sea); g.fill();
  });
  const l = g.createLinearGradient(0, sea, 0, h); l.addColorStop(0, '#b0573f'); l.addColorStop(0.16, '#5a2a52'); l.addColorStop(1, '#070722');
  g.fillStyle = l; g.fillRect(0, sea, w, h - sea);
  // far lanterns, each with its light on the water
  g.globalCompositeOperation = 'lighter';
  for (let i = 0, c = Math.round(46 + w / 18); i < c; i++) {
    const z = r(), x = r() * w, y = sea - (0.03 + Math.pow(r(), 0.8) * 0.72) * h, s = 0.9 + z * z * 3.2;
    glow(g, x, y, s * 6.5, '#ff8a2a', 0.55); g.fillStyle = z > 0.5 ? '#ffd98a' : '#ffb45a'; g.fillRect(x - s * 0.7, y - s, s * 1.4, s * 2);
    if (y > h * 0.4) { const yy = sea + (sea - y) * 0.36; if (yy < h) { g.fillStyle = 'rgba(255,160,70,.16)'; for (let t = -3; t < 4; t++) g.fillRect(x - s * (3 - Math.abs(t) * 0.7) + (r() - 0.5) * 4, yy + t * 4, s * (6 - Math.abs(t) * 1.4), 1.4); } }
  }
  g.fillStyle = 'rgba(255,190,120,.09)';
  for (let i = 0; i < 90; i++) { const y = sea + Math.pow(r(), 1.7) * (h - sea); g.fillRect(r() * w, y, 20 + r() * 90, 1.2); }
  g.globalCompositeOperation = 'source-over';
}
const LANTERNS = [[6, 1.25, 62, 0.1], [17, 0.7, 88, 0.55], [27, 0.5, 104, 0.3], [71, 0.55, 98, 0.8], [80, 0.95, 74, 0.42], [92, 1.35, 58, 0.72], [12, 0.55, 96, 0.86], [87, 0.6, 90, 0.12], [48, 0.42, 112, 0.6], [97, 0.75, 80, 0.33], [2, 0.8, 84, 0.45], [60, 0.45, 108, 0.05]];
const Lanterns = ({ w }) => <div class="lanterns">{LANTERNS.slice(0, w < 700 ? 8 : 12).map(([x, s, sec, at], i) => (
  <div key={i} class="lan" style={`left:${x}%;--at:${(100 - at * 130).toFixed(1)}vh;animation-duration:${sec}s;animation-delay:-${(sec * at).toFixed(1)}s`}><div class="lan-in" style={`--s:${s};animation-duration:${7 + i % 5}s`}>
    <svg width="60" height="78" viewBox="0 0 60 78"><defs><radialGradient id={'lan' + i} cx=".5" cy=".82" r=".85"><stop offset="0" stop-color="#fff3b8" /><stop offset=".3" stop-color="#ffc04d" /><stop offset=".7" stop-color="#f0702a" /><stop offset="1" stop-color="#a8301f" /></radialGradient></defs>
      <path d="M12 8Q30-3 48 8L54 58Q30 68 6 58Z" fill={`url(#lan${i})`} /><path d="M22 5L18 61M38 5L42 61M30 2V63" stroke="#8a2a18" stroke-width=".9" opacity=".4" fill="none" /><ellipse cx="30" cy="59" rx="24" ry="5.5" fill="#ffe9a0" /><path d="M30 62V76M24 70H36" stroke="#ffcf7a" stroke-width="1.2" opacity=".7" /></svg>
  </div></div>))}</div>;

// ---------- stained glass ----------
function glass(g, w, h, dpr) {
  const W = Math.round(w * dpr), H = Math.round(h * dpr), im = g.createImageData(W, H), d = im.data, r = rnd(19), n = noiseOf(63);
  const cell = Math.max(46, Math.min(84, w / 17)) * dpr, cw = Math.ceil(W / cell) + 3, ch = Math.ceil(H / cell) + 3, px = [], py = [], col = [];
  const cx = W * (w < 700 ? 0.5 : 0.84), cy = H * (w < 700 ? 0.14 : 0.27), R = Math.min(W * (w < 700 ? 0.42 : 0.2), H * 0.3);
  const pal = [['#0b2f9e', '#1546d8', '#0a7bd0', '#3a1fb0'], ['#5a1fc0', '#8a1fb8', '#1746d0', '#0f8fb8'], ['#c0163f', '#e0245a', '#8a1fa8', '#e2561f'], ['#f0901a', '#f5b81f', '#d8321f', '#0f9a6a']].map(p => p.map(rgb));
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    px.push((i - 1 + 0.12 + r() * 0.76) * cell); py.push((j - 1 + 0.12 + r() * 0.76) * cell);
    const band = Math.max(0, Math.min(3, Math.floor((j / ch) * 3.4 + r() * 1.1 - 0.2))), c = pal[band][Math.floor(r() * 4)], l = 0.7 + r() * 0.5;
    col.push([c[0] * l, c[1] * l, c[2] * l]);
  }
  const rose = [['#ffd23f', '#ffb01f'], ['#e2204a', '#c0103a'], ['#1f5bff', '#0a9ad8'], ['#8a2be2', '#e2459a'], ['#12a874', '#f5a81f']].map(p => p.map(rgb)), rings = [0.17, 0.42, 0.68, 0.87, 1.0], parts = [1, 8, 12, 24, 32];
  const lead = 2.1 * dpr;
  for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k += 4) {
    let c, e;
    const dx = x - cx, dy = y - cy, rr = Math.hypot(dx, dy) / R;
    if (rr < 1.03) { // the rose window: rings of petals
      let i = 0; while (i < 4 && rr > rings[i]) i++;
      const seg = parts[i], an = (Math.atan2(dy, dx) / (Math.PI * 2) + 1 + (i % 2 ? 0 : 0.5 / seg)) * seg, f = an - Math.floor(an), wide = rr * R * Math.PI * 2 / seg;
      const inn = i ? rings[i - 1] : 0, mid = (rr - inn) / (rings[i] - inn), petal = i ? (Math.sin(f * Math.PI) - mid * 0.9) : 1;
      c = rose[i][i === 0 ? 0 : (petal > 0.12 ? 0 : 1)];
      e = Math.min(Math.abs(rr - rings[i]) * R, i ? Math.abs(rr - inn) * R : 99, seg > 1 ? Math.min(f, 1 - f) * wide : 99, i && i < 4 ? Math.abs(petal - 0.12) * (rings[i] - inn) * R * 0.8 : 99, Math.abs(rr - 1.02) * R);
      if (rr > 1) e = 0;
    } else {
      const ci = Math.floor(x / cell) + 1, cj = Math.floor(y / cell) + 1;
      let a = 1e12, b = 1e12, ia = 0, ib = 0;
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { if (i < 0 || j < 0 || i >= cw || j >= ch) continue; const q = j * cw + i, u = px[q] - x, v = py[q] - y, s = u * u + v * v; if (s < a) { b = a; ib = ia; a = s; ia = q; } else if (s < b) { b = s; ib = q; } }
      e = Math.min((b - a) / (2 * Math.hypot(px[ia] - px[ib], py[ia] - py[ib]) || 1), (rr - 1.03) * R);
      c = col[ia];
    }
    const t = step(lead * 0.7, lead * 1.5, e), shade = (0.62 + 0.38 * step(0, 15 * dpr, e)) * (0.72 + 0.56 * n(x / dpr / 26, y / dpr / 26, 3)), metal = 14 + 34 * (1 - Math.min(1, e / lead));
    d[k] = mix(metal, c[0] * shade, t); d[k + 1] = mix(metal, c[1] * shade, t); d[k + 2] = mix(metal + 4, c[2] * shade, t); d[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}

// ---------- putting it on the screen ----------
function Paint({ draw, w, h, cls = '', raw }) {
  const ref = useRef();
  useEffect(() => {
    const c = ref.current, dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt((raw ? 1.6e6 : 3e6) / (w * h)));
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    if (!raw) g.scale(dpr, dpr);
    try { draw(g, w, h, dpr); } catch (e) { console.error(e); } // a theme must never stop the app
  }, [draw, w, h]);
  return <canvas ref={ref} class={cls} />;
}
const tw1 = twinkles(101), tw2 = twinkles(202);
const SCENES = {
  cosmos: p => <><Paint draw={milkyWay} {...p} /><Paint draw={tw1} cls="tw" {...p} /><Paint draw={tw2} cls="tw b" {...p} /><i class="shoot" /><i class="shoot b" /></>,
  koi: p => <><Paint draw={pond} {...p} /><Pond {...p} /></>,
  lanterns: p => <><Paint draw={lanternSky} {...p} /><Lanterns {...p} /></>,
  glass: p => <><Paint draw={glass} raw {...p} /><i class="sunbeam" /></>,
};
export function Scenery() {
  const th = S.prefs.theme, on = !!SCENES[th];
  const [size, setSize] = useState([innerWidth, innerHeight]);
  useEffect(() => {
    if (!on) return;
    let t;
    // the keyboard on a phone makes the window shorter for a while: keep the taller picture
    const fit = () => { clearTimeout(t); t = setTimeout(() => setSize(s => (innerWidth === s[0] && innerHeight <= s[1] ? s : [innerWidth, innerHeight])), 200); };
    fit();
    window.addEventListener('resize', fit);
    return () => { clearTimeout(t); window.removeEventListener('resize', fit); };
  }, [on]);
  if (!on) return null;
  const [w, h] = size;
  return <div class={`scenery s-${th}`} aria-hidden="true" key={th} style={`width:${w}px;height:${h}px`}>{SCENES[th]({ w, h })}</div>;
}
