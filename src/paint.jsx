// Tools the painted themes share: seeded chance and noise, soft glows, a canvas that draws once per size, small pictures
// used over and over, and rain or snow made of one such picture sliding down.
import { useEffect, useRef } from 'preact/hooks';

export const rnd = seed => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// smooth noise, 0 to 1
export function noiseOf(seed) {
  const r = rnd(seed), P = new Float32Array(4096).map(() => r());
  const at = (x, y) => P[(Math.imul(x, 374761) + Math.imul(y, 668265)) & 4095];
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  return (x, y, oct = 5) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < oct; i++) { s += a * n(x, y); t += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; } return s / t; };
}
export const mix = (a, b, t) => a + (b - a) * t;
export const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// a soft picture worked out point by point on a small grid, then stretched to the window
export function field(g, w, h, cols, fn) {
  const c = document.createElement('canvas');
  c.width = cols; c.height = Math.max(8, Math.round(cols * h / w));
  const x = c.getContext('2d'), im = x.createImageData(c.width, c.height), d = im.data, o = [0, 0, 0];
  for (let j = 0, k = 0; j < c.height; j++) for (let i = 0; i < c.width; i++, k += 4) { fn(i / c.width, j / c.height, o); d[k] = o[0]; d[k + 1] = o[1]; d[k + 2] = o[2]; d[k + 3] = 255; }
  x.putImageData(im, 0, 0);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(c, 0, 0, w, h);
}
export function glow(g, x, y, r, col, a) {
  const [R, G, B] = rgb(col), q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, `rgba(${R},${G},${B},${a})`); q.addColorStop(0.35, `rgba(${R},${G},${B},${a * 0.32})`); q.addColorStop(1, `rgba(${R},${G},${B},0)`);
  g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
}

export function dot(g, x, y, r, col, a = 1) { g.globalAlpha = a; g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1; }
export function wash(g, x, y, w, h, stops) { const q = g.createLinearGradient(0, y, 0, y + h); stops.forEach(([a, c]) => q.addColorStop(a, c)); g.fillStyle = q; g.fillRect(x, y, w, h); }

export function Paint({ draw, w, h, cls = '', raw }) {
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

// a picture drawn once and kept, as a css url
const kept = new Map();
export function tile(key, w, h, draw, k = 1.5) {
  if (!kept.has(key)) {
    if (kept.size > 60) kept.clear();
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const g = c.getContext('2d');
    g.scale(k, k);
    try { draw(g, w, h); } catch (e) { console.error(e); }
    kept.set(key, `url(${c.toDataURL()})`);
  }
  return kept.get(key);
}
// rain: slanted streaks. n streaks to a tile, tilt in degrees, one tile's fall takes sec seconds
export function Rain({ id, n = 60, tilt = 12, len = 34, col = '220,235,255', a = 0.4, sec = 0.9, wide = 1 }) {
  const bg = tile('rain' + id, 420, 640, (g, w, h) => {
    const r = rnd(900 + n);
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = r() * h, l = len * (0.5 + r() * 0.9), k = a * (0.35 + r() * 0.65);
      for (const o of [0, -h]) { const q = g.createLinearGradient(0, y + o, 0, y + o + l); q.addColorStop(0, `rgba(${col},0)`); q.addColorStop(1, `rgba(${col},${k})`); g.fillStyle = q; g.fillRect(x, y + o, wide * (0.7 + r() * 0.6), l); }
    }
  });
  return <div class="fall-tilt" style={`transform:rotate(${tilt}deg)`}><div class="fall" style={`background-image:${bg};--t:640px;background-size:420px 640px;animation-duration:${sec}s`} /></div>;
}
export function Snow({ id, n, r0, r1, a, sec, drift }) {
  const bg = tile('snow' + id, 460, 600, (g, w, h) => {
    const r = rnd(700 + n);
    for (let i = 0; i < n; i++) { const x = 6 + r() * (w - 12), y = 6 + r() * (h - 12), s = r0 + r() * (r1 - r0), q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(0.5, `rgba(255,255,255,${a * 0.7})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2); }
  });
  return <div class="fall-tilt drift" style={`animation-duration:${drift}s`}><div class="fall" style={`background-image:${bg};--t:600px;background-size:460px 600px;animation-duration:${sec}s`} /></div>;
}
