// More painted themes (see scenery.jsx): a meadow in the rain, a storm at sea, two windows, a lo-fi room, jellyfish, a
// cabin in the snow. Each is a picture painted once, with a few things in it that move by CSS.
import { rnd, noiseOf, mix, step, rgb, field, glow, dot, wash, tile, Paint, Rain, Snow } from './paint.jsx';

const css = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const blend = (a, b, t) => [0, 1, 2].map(i => mix(a[i], b[i], t));

// ---------- a meadow in the rain ----------
function meadow(g, w, h) {
  const n = noiseOf(5), r = rnd(12), k = w / h, C = o => rgb(o);
  const sky1 = C('#8b9ea6'), sky2 = C('#c3cfcd'), pale = C('#eceade'), far = C('#90a8a0'), trees = C('#5b7a68'), f1 = C('#b9c07c'), f2 = C('#7f9c4d'), f3 = C('#46703a'), gold = C('#d3bd6a');
  const at = (u, v) => {
    const x = u * k;
    if (v < 0.42 - 0.05 * n(x * 2.2, 3, 3)) { const c = n(x * 1.6 + 3, v * 5, 5), low = step(0.16, 0.42, v); return blend(blend(sky1, sky2, step(0.32, 0.68, c)), pale, low * 0.75); }
    if (v < 0.445) return far;
    if (v < 0.49 - 0.03 * n(x * 9, 8, 3)) return trees;
    const d = (v - 0.46) / 0.54, q = n(x * 3, v * 9 + 4, 4);
    return blend(blend(blend(f1, f2, step(0, 0.35, d)), f3, step(0.3, 1, d)), gold, step(0.52, 0.72, q) * (1 - d) * 0.75);
  };
  field(g, w, h, 160, (u, v, o) => { const c = at(u, v); o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; });
  g.lineCap = 'round';
  // brush strokes over it: long and flat in the sky, upright in the grass
  const many = Math.min(15000, Math.round(w * h / 90));
  for (let i = 0; i < many; i++) {
    const v = i / many, y = v * h, x = r() * w, c = at(x / w, Math.min(0.999, v + (r() - 0.5) * 0.02)), j = (r() - 0.5) * 34, sky = v < 0.43;
    g.strokeStyle = `rgba(${(c[0] + j) | 0},${(c[1] + j) | 0},${(c[2] + j * 0.8) | 0},${0.35 + r() * 0.3})`;
    const s = sky ? 1 : 0.35 + (v - 0.43) * 2.2;
    g.lineWidth = sky ? 5 + r() * 9 : 1.5 + r() * 5 * s;
    const a = sky ? -0.12 + (n(x / h * 2, v * 4, 2) - 0.5) * 1.6 : -1.75 + (r() - 0.5) * 0.7, l = sky ? 14 + r() * 34 : (8 + r() * 26) * s;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 - (sky ? 2 : 0), x + Math.cos(a) * l - (sky ? 0 : l * 0.25), y + Math.sin(a) * l); g.stroke();
  }
  // a lone tree on the far side
  const tx = w * 0.88, ty = h * 0.475, T = h * 0.17;
  g.strokeStyle = '#40483a'; g.lineWidth = T * 0.06; g.beginPath(); g.moveTo(tx, ty + 5); g.quadraticCurveTo(tx + T * 0.05, ty - T * 0.3, tx - T * 0.03, ty - T * 0.6); g.stroke();
  for (let i = 0; i < 1500; i++) { const a = r() * 7, q = Math.sqrt(r()), x = tx - T * 0.06 + Math.cos(a) * q * T * 0.52, y = ty - T * 0.68 + Math.sin(a) * q * T * 0.36 + (n(x / T * 6, 4, 3) - 0.5) * T * 0.22, l = step(-0.5, 0.6, -(Math.sin(a) * q)) ; dot(g, x, y, T * (0.008 + r() * 0.02), css(blend(C('#38523e'), C('#8aa06a'), l * 0.8 * r())), 0.75); }
}
const GRASS = [['#2f5a30', '#4d7d39', '#6f9a45', '#24482a'], ['#4b7a3a', '#75a04b', '#9ab65a', '#3a6433'], ['#8aa655', '#adba68', '#cdbf73', '#6f9449']];
function clump(layer, v) {
  return tile(`grass${layer}-${v}`, 300, 400, (g, w, h) => {
    const r = rnd(40 + layer * 10 + v), cols = GRASS[layer];
    g.lineCap = 'round';
    for (let i = 0, c = 78; i < c; i++) {
      const x = 60 + r() * (w - 120), H = h * (0.42 + r() * 0.5), lean = -14 - r() * 62, col = cols[Math.floor(r() * cols.length)], b = 1.6 + r() * 3.4, tx = x + lean, ty = h - H;
      g.fillStyle = col; g.globalAlpha = 0.92;
      g.beginPath(); g.moveTo(x - b, h); g.quadraticCurveTo(x - b * 0.6, h - H * 0.62, tx, ty); g.quadraticCurveTo(x + b * 0.9, h - H * 0.55, x + b, h); g.fill();
      if (r() < 0.2) { g.strokeStyle = layer ? '#cbb877' : '#a99b58'; g.lineWidth = 3; g.setLineDash([3, 2.4]); g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx - 7, ty - 14, tx - 17, ty - 24); g.stroke(); g.setLineDash([]); }
      else if (r() < 0.05) { const R = 7 + r() * 4; for (const [a, b2, s] of [[-0.6, 0, 1], [0.6, 0, 1], [0, -0.5, 1], [0, 0.35, 0.9]]) dot(g, tx + a * R, ty + b2 * R, R * 0.72 * s, r() < 0.5 ? '#d9452f' : '#c23425', 0.95); dot(g, tx, ty, R * 0.26, '#2b1a18'); }
    }
  });
}
const Meadow = ({ w, h }) => {
  const s = Math.max(0.62, Math.min(1.2, h / 900)), rows = [[2, 0.46, 9], [1, 0.7, 6], [0, 1, 0]], out = [];
  rows.forEach(([layer, size, up]) => {
    const W = 300 * s * size, gap = W * 0.44, c = Math.ceil(w / gap) + 2;
    for (let i = 0; i < c; i++) out.push(<i key={layer + '-' + i} class="tuft" style={`left:${Math.round(i * gap - W * 0.6)}px;bottom:${up * h / 100 * 1.6 - 6}px;width:${W}px;height:${400 * s * size}px;background-image:${clump(layer, i % 4)};animation-delay:${(-20 + i * gap / w * 3.4 + layer * 0.5).toFixed(2)}s;opacity:${layer === 2 ? 0.85 : 1}`} />);
  });
  return <>{out}</>;
};

// ---------- a storm at sea ----------
function stormSky(g, w, h) {
  const n = noiseOf(71), k = w / h;
  field(g, w, h, 380, (u, v, o) => {
    const x = u * k * 2.1, y = v * 3.4, q = n(x + 4, y, 4), c = n(x * 1.3 + q * 2.4, y * 1.5 + q * 1.7, 6), l = step(0.34, 0.74, c), glowy = Math.exp(-((v - 0.56) ** 2) / 0.012) * (0.5 + 0.5 * n(x, 9, 2));
    o[0] = 6 + 58 * l * (1 - v * 0.5) + 34 * glowy; o[1] = 9 + 66 * l * (1 - v * 0.5) + 74 * glowy; o[2] = 20 + 92 * l * (1 - v * 0.5) + 82 * glowy;
  });
}
function bolt(seed, x0, lean) {
  return (g, w, h) => {
    const r = rnd(seed), q = g.createRadialGradient(w * x0, h * 0.1, 0, w * x0, h * 0.1, h * 0.75);
    q.addColorStop(0, 'rgba(190,205,255,.5)'); q.addColorStop(0.4, 'rgba(130,150,230,.2)'); q.addColorStop(1, 'rgba(110,130,220,0)');
    g.fillStyle = q; g.fillRect(0, 0, w, h);
    const fork = (x, y, end, wd, dir, deep) => {
      const pts = [[x, y]];
      while (y < end) { y += h * (0.012 + r() * 0.026); x += (r() - 0.5) * h * 0.05 + dir * h * 0.008; pts.push([x, y]); if (deep < 2 && r() < 0.2) fork(x, y, y + h * (0.06 + r() * 0.16), wd * 0.45, r() < 0.5 ? -2.2 : 2.2, deep + 1); }
      for (const [lw, c] of [[wd * 7, 'rgba(140,165,255,.16)'], [wd * 3, 'rgba(180,200,255,.4)'], [wd, '#fff']]) { g.strokeStyle = c; g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); }
    };
    fork(w * x0, -5, h * 0.55, 2.4, lean, 0);
  };
}
const bolt1 = bolt(3, 0.13, 0.5), bolt2 = bolt(18, 0.76, -0.4), bolt3 = bolt(31, 0.93, -0.8);
function wave(i) { // one length of sea that joins up with itself
  return tile('wave' + i, 900, 380, (g, w, h) => {
    const r = rnd(60 + i), T = Math.PI * 2 / w, ph = i * 1.9;
    const y = x => { const a = Math.pow(0.5 + 0.5 * Math.cos(x * T * 2 + ph), 2.4), b = Math.pow(0.5 + 0.5 * Math.cos(x * T * 3 + ph * 2.1), 2), c = Math.sin(x * T * 9 + i); return 118 - a * 62 - b * 30 - c * 4; };
    const top = ['#3b6472', '#2b5463', '#1c4252', '#123240'][i], low = ['#1b3a48', '#122c39', '#0b202b', '#05131b'][i];
    const q = g.createLinearGradient(0, 20, 0, h); q.addColorStop(0, top); q.addColorStop(0.45, low); q.addColorStop(1, '#030b11');
    g.fillStyle = q; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 3) g.lineTo(x, y(x)); g.lineTo(w, h); g.fill();
    for (let j = 0; j < 150; j++) { // light and streaks running down the faces
      const x = r() * w, d = Math.pow(r(), 1.6) * 150, l = 24 + r() * 80;
      g.strokeStyle = `rgba(150,205,215,${0.05 + r() * 0.13})`; g.lineWidth = 0.8 + r() * 2;
      for (const o of [0, -w]) { g.beginPath(); for (let t = 0; t <= l; t += 8) { const X = x + t; g[t ? 'lineTo' : 'moveTo'](X + o, y(X) + d + t * 0.12); } g.stroke(); }
    }
    for (let x = 0; x < w; x += 1.1) { const up = step(112, 40, y(x)); if (up <= 0.02) continue; for (let j = 0; j < 3; j++) { const d = r() * r() * 34 * up; dot(g, x + (r() - 0.5) * 9, y(x) + d - 2 - (r() < 0.12 ? r() * 16 : 0), 0.5 + r() * 2.1 * up, '#eef8fa', (0.75 - d / 60) * up); } }
  });
}
const Wave = ({ i, h, up, s, sec }) => <div class="sea" style={`height:${380 * s}px;bottom:${(up * h).toFixed(0)}px;animation-duration:${5 + i * 0.8}s;animation-delay:-${i * 1.7}s`}><div class="sea-in" style={`background-image:${wave(i)};background-size:${900 * s}px ${380 * s}px;--t:${-900 * s}px;animation-duration:${sec}s`} /></div>;
function Storm({ w, h }) {
  const s = Math.max(0.6, Math.min(1.25, h / 900));
  return <>
    <Paint draw={bolt1} cls="bolt" w={w} h={h} /><Paint draw={bolt2} cls="bolt b" w={w} h={h} /><Paint draw={bolt3} cls="bolt c" w={w} h={h} />
    <Wave i={0} h={h} up={0.13} s={s * 0.8} sec={34} />
    <div class="ship" style={`left:${w < 700 ? 10 : 9}%;bottom:${0.13 * h + 205 * s}px;--s:${s * 1.25}`}><svg width="150" height="150" viewBox="0 0 150 150"><g fill="#0a141b"><path d="M14 112Q72 128 138 104L124 134Q76 146 32 136Z" /><path d="M50 118V24M84 118V10M112 112V34" stroke="#0a141b" stroke-width="3" /></g><g fill="#c9d3cf" opacity=".82"><path d="M52 32Q74 46 54 66ZM52 70Q80 86 53 106ZM86 18Q112 36 88 58ZM86 62Q118 82 87 106ZM114 42Q130 56 115 74Z" /></g><path d="M126 108L148 88" stroke="#0a141b" stroke-width="2.5" /><circle cx="40" cy="124" r="2.6" fill="#ffc861" /><circle cx="56" cy="127" r="2.6" fill="#ffc861" /></svg></div>
    <Wave i={1} h={h} up={0.04} s={s * 0.95} sec={26} />
    <div class="light" style={`right:${w < 700 ? 6 : 7}%;bottom:${h * 0.235}px;transform:scale(${s})`}>
      <i class="beam-l" /><svg width="170" height="330" viewBox="0 0 170 330"><path d="M-34 340L-14 296L12 284L30 258L58 247L122 244L146 262L160 288L190 300L212 340V450H-34Z" fill="#26343d" /><path d="M58 247L78 262L64 290L88 340L110 450H-34V340L-14 296L12 284L30 258Z" fill="#3a4c57" /><path d="M122 244L118 274L140 300L132 340L120 450H212V340L190 300L160 288L146 262Z" fill="#17222a" /><path d="M68 252L75 84H103L111 252Z" fill="#d9ddd6" /><path d="M73.5 120H104.5L106 154H72ZM70.6 188H107.800L109.300 222H69Z" fill="#b8352c" /><path d="M94 84H103L111 252H98Z" fill="#000" opacity=".25" /><path d="M68 84H110V78H68Z" fill="#1c262c" /><rect x="76" y="54" width="26" height="24" fill="#ffe9a6" /><path d="M72 54L89 36L106 54Z" fill="#7c2620" /><path d="M76 54V78M89 54V78M102 54V78" stroke="#1c262c" stroke-width="2" /></svg></div>
    <Wave i={2} h={h} up={-0.1} s={s * 1.1} sec={19} />
    <Rain id="storm" n={95} tilt={26} len={64} a={0.42} sec={0.55} />
    <Wave i={3} h={h} up={-0.22} s={s * 1.35} sec={14} />
  </>;
}

// ---------- windows: the frame, and what stands on the sill ----------
function Frame({ w, h, cls, children }) {
  const f = Math.round(Math.max(9, Math.min(24, w * 0.015))), sill = Math.round(Math.max(34, h * 0.075)), wide = w >= 900;
  return <div class={`win ${cls}`} style={`--f:${f}px;--sill:${sill}px`}>
    {wide && <><i class="mul" style="left:25%" /><i class="mul" style="left:75%" /></>}<i class="mul h" />
    <i class="edge" /><i class="sill" />{children}
  </div>;
}
// towers against the sky with some windows lit. cols: window colours
function towers(g, r, w, base, o) {
  for (let x = -20; x < w + 20;) {
    const W = o.w0 + r() * o.w1, H = o.h0 + Math.pow(r(), 1.7) * o.h1, y = base - H;
    const q = g.createLinearGradient(0, y, 0, base); q.addColorStop(0, o.top); q.addColorStop(1, o.low);
    g.fillStyle = q; g.fillRect(x, y, W, H + 4);
    if (r() < 0.35) g.fillRect(x + W * 0.3, y - 8 - r() * 16, W * 0.18, 26); if (r() < 0.25) g.fillRect(x + W * 0.5, y - 30 * r() - 10, 1.6, 40);
    const s = o.s, bank = r() < 0.4;
    for (let a = x + s; a < x + W - s; a += s * 2) for (let b = y + s * 1.6; b < base; b += s * 2.5) if (r() < o.lit * (bank ? 1.6 : 0.8)) { g.fillStyle = o.cols[Math.floor(r() * o.cols.length)]; g.globalAlpha = 0.4 + r() * 0.6; g.fillRect(a, b, s, s * 1.3); g.globalAlpha = 1; }
    x += W + (r() < 0.3 ? r() * 10 : 0);
  }
}
const SIGNS = ['ラーメン', '居酒屋', 'カラオケ', '喫茶', '本', '薬', 'ホテル', '寿司', '夜空'];
function tokyo(g, w, h) {
  const r = rnd(23), n = noiseOf(14), k = w / h, hz = h * 0.8, wide = w >= 700;
  const S0 = ['#17184f', '#4a2f8a', '#b84c95', '#ff8f7a', '#ffc98a'].map(rgb);
  field(g, w, h, 300, (u, v, o) => {
    const t = Math.min(3.999, Math.max(0, v / 0.74) * 4), i = Math.floor(t), c = blend(S0[i], S0[i + 1], t - i), x = u * k, m = n(x * 1.3 + 2, v * 7, 5), cl = step(0.5, 0.68, m) * (1 - step(0.62, 0.78, v)), q = blend(c, v < 0.3 ? [150, 90, 180] : [255, 190, 170], cl * 0.62);
    o[0] = q[0]; o[1] = q[1]; o[2] = q[2];
  });
  for (let i = 0; i < 90; i++) dot(g, r() * w, r() * h * 0.3, 0.4 + r() * 0.9, '#fff', 0.3 + r() * 0.6);
  // Mount Fuji, far off
  const fx = w * (wide ? 0.13 : 0.3), F = Math.min(h * 0.24, w * 0.4);
  g.fillStyle = '#6d4a93'; g.beginPath(); g.moveTo(fx - F * 1.75, hz); g.quadraticCurveTo(fx - F * 0.55, hz - F * 0.5, fx - F * 0.17, hz - F * 1.35); g.quadraticCurveTo(fx, hz - F * 1.31, fx + F * 0.17, hz - F * 1.35); g.quadraticCurveTo(fx + F * 0.55, hz - F * 0.5, fx + F * 1.75, hz); g.fill();
  g.fillStyle = '#f6dcea'; g.beginPath(); g.moveTo(fx - F * 0.17, hz - F * 1.35); g.quadraticCurveTo(fx, hz - F * 1.31, fx + F * 0.17, hz - F * 1.35); g.lineTo(fx + F * 0.36, hz - F * 0.93); for (const [a, b] of [[0.25, 1.02], [0.16, 0.86], [0.06, 1.0], [-0.05, 0.84], [-0.16, 1.0], [-0.26, 0.88], [-0.36, 0.93]]) g.lineTo(fx + F * a, hz - F * b); g.fill();
  const warm = ['#ffd98a', '#ffe9bd', '#ffb765', '#bfe4ff'];
  towers(g, r, w, hz, { w0: 22, w1: 40, h0: h * 0.06, h1: h * 0.19, top: '#6a4593', low: '#a8568f', s: 2.2, lit: 0.18, cols: warm });
  // Skytree and Tokyo Tower
  const sx = w * (wide ? 0.215 : 0.12), sh = h * 0.42;
  g.fillStyle = '#54408c'; g.beginPath(); g.moveTo(sx - sh * 0.032, hz); g.lineTo(sx - sh * 0.011, hz - sh * 0.72); g.lineTo(sx + sh * 0.011, hz - sh * 0.72); g.lineTo(sx + sh * 0.032, hz); g.fill(); g.fillRect(sx - sh * 0.027, hz - sh * 0.6, sh * 0.054, sh * 0.028); g.fillRect(sx - sh * 0.022, hz - sh * 0.74, sh * 0.044, sh * 0.024); g.fillRect(sx - 1.2, hz - sh, 2.4, sh * 0.3);
  glow(g, sx, hz - sh * 0.59, sh * 0.09, '#7fd0ff', 0.8);
  const tx = w * (wide ? 0.855 : 0.8), th = h * 0.56, half = y => { const t = (hz - y) / th; return th * (0.15 * Math.pow(1 - t, 2.3) + 0.008); };
  glow(g, tx, hz - th * 0.36, th * 0.6, '#ff7a2a', 0.42);
  g.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    const a = hz - th * Math.pow(i / 24, 0.92) * 0.9, b = hz - th * Math.pow((i + 1) / 24, 0.92) * 0.9, A = half(a), B = half(b);
    g.strokeStyle = i % 5 === 4 ? '#fff0dc' : '#ff6b2c'; g.lineWidth = Math.max(1, th * 0.0062 * (1.5 - i / 24));
    g.beginPath(); g.moveTo(tx - A, a); g.lineTo(tx - B, b); g.moveTo(tx + A, a); g.lineTo(tx + B, b); g.stroke();
    g.lineWidth *= 0.5; g.strokeStyle = '#ffb06a'; g.beginPath(); g.moveTo(tx - A, a); g.lineTo(tx + B, b); g.moveTo(tx + A, a); g.lineTo(tx - B, b); g.moveTo(tx - B, b); g.lineTo(tx + B, b); g.stroke();
  }
  g.fillStyle = '#fff1d8'; g.fillRect(tx - th * 0.062, hz - th * 0.41, th * 0.124, th * 0.042); g.fillRect(tx - th * 0.026, hz - th * 0.69, th * 0.052, th * 0.026); g.fillStyle = '#ff6b2c'; g.fillRect(tx - 1.6, hz - th, 3.2, th * 0.13);
  g.fillStyle = '#e24a2b'; g.fillRect(tx - th * 0.062, hz - th * 0.395, th * 0.124, th * 0.008);
  towers(g, r, w, hz + h * 0.04, { w0: 34, w1: 58, h0: h * 0.05, h1: h * 0.1, top: '#36296b', low: '#55307a', s: 3.2, lit: 0.27, cols: warm });
  towers(g, r, w, h, { w0: 70, w1: 90, h0: h * 0.15, h1: h * 0.13, top: '#1b1640', low: '#251a4c', s: 5, lit: 0.27, cols: warm });
  // neon signs down the near buildings
  const neon = ['#ff3f8e', '#35e0ff', '#ffd23f', '#7dff9a', '#ff6a3d', '#c77bff'];
  const fs = Math.max(12, Math.min(20, w * 0.0135));
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${fs}px "Noto Sans CJK JP","Noto Sans JP","Yu Gothic","Meiryo",sans-serif`;
  (wide ? [0.035, 0.085, 0.15, 0.205, 0.31, 0.44, 0.6, 0.705, 0.785, 0.835, 0.905, 0.965] : [0.07, 0.3, 0.55, 0.72, 0.93]).forEach((u, i) => {
    const word = SIGNS[i % SIGNS.length], c = neon[(i * 5 + 1) % neon.length], x = u * w, y = h * (0.765 + (i * 37 % 10) * 0.006), H = word.length * fs * 1.12 + 10, W = fs + 10;
    glow(g, x, y + H / 2, H * 0.95, c, 0.42);
    g.fillStyle = 'rgba(16,10,36,.88)'; g.fillRect(x - W / 2, y, W, H); g.strokeStyle = c; g.lineWidth = 1.6; g.strokeRect(x - W / 2, y, W, H);
    g.fillStyle = i % 3 ? '#fff' : c; g.shadowColor = c; g.shadowBlur = 9; [...word].forEach((ch, j) => g.fillText(ch === 'ー' ? '|' : ch, x, y + 5 + fs * 0.56 + j * fs * 1.12)); g.shadowBlur = 0;
  });
}
function Tokyo({ w, h }) {
  const wide = w >= 700, s = Math.max(0.6, Math.min(1.1, w / 1400));
  return <><Paint draw={tokyo} w={w} h={h} />
    {[[wide ? 85.5 : 80, 24, 0], [wide ? 21.5 : 12, 38, 1.1]].map(([x, y, d]) => <i key={x} class="blink" style={`left:${x}%;top:${y}%;animation-delay:-${d}s`} />)}
    <i class="plane" />
    <div class="train" style={`top:${h * 0.79}px`}>{[0, 1, 2, 3, 4, 5].map(i => <b key={i} />)}</div>
    <Frame w={w} h={h} cls="w-tokyo">
      <svg class="on-sill" style={`left:3.5%;--s:${s}`} width="170" height="150" viewBox="0 0 170 150"><path d="M46 112H124L116 146H54Z" fill="#2c4a6e" /><path d="M42 104H128V114H42Z" fill="#3d6391" /><path d="M84 106C80 84 104 82 92 60C84 48 70 50 62 40M91 68C104 60 112 62 124 50" stroke="#4a2f27" stroke-width="7" fill="none" stroke-linecap="round" /><g fill="#2f6b4c"><ellipse cx="52" cy="36" rx="38" ry="15" /><ellipse cx="94" cy="24" rx="36" ry="16" /><ellipse cx="130" cy="46" rx="30" ry="13" /></g><g fill="#5a9a62"><ellipse cx="46" cy="30" rx="26" ry="8" /><ellipse cx="90" cy="17" rx="25" ry="8" /><ellipse cx="127" cy="41" rx="19" ry="6" /></g></svg>
      <svg class="on-sill" style={`right:4%;--s:${s}`} width="120" height="150" viewBox="0 0 120 150"><g class="paw"><path d="M88 84Q80 50 92 32Q106 24 110 40Q112 66 104 92Z" fill="#fffaf0" stroke="#d8c9b4" /><path d="M92 38L104 36" stroke="#e8909a" stroke-width="3" stroke-linecap="round" /></g><path d="M22 146Q8 96 40 80H82Q112 98 100 146Z" fill="#fffaf0" /><path d="M28 34L30 8L50 24ZM92 34L90 8L70 24Z" fill="#fffaf0" /><path d="M33 28L34 16L44 24ZM87 28L86 16L76 24Z" fill="#f2a0a4" /><ellipse cx="60" cy="50" rx="40" ry="33" fill="#fffaf0" /><path d="M38 48Q44 41 50 48M70 48Q76 41 82 48" stroke="#2b1c22" stroke-width="3" fill="none" stroke-linecap="round" /><path d="M57 57H63L60 61ZM60 61Q55 68 50 64M60 61Q65 68 70 64" stroke="#2b1c22" stroke-width="1.8" fill="#e8707a" /><path d="M30 80Q60 94 90 80" stroke="#d8322c" stroke-width="8" fill="none" /><circle cx="60" cy="92" r="8" fill="#ffc93a" stroke="#b9851a" /><ellipse cx="60" cy="122" rx="15" ry="20" fill="#ffc93a" stroke="#b9851a" stroke-width="1.5" /><path d="M60 110V134M54 117H66M54 126H66" stroke="#b9851a" stroke-width="2" /></svg>
    </Frame></>;
}

// the city at night through a wet window: everything beyond the glass is out of focus
function wetCity(g, w, h) {
  const r = rnd(88), wide = w >= 700;
  wash(g, 0, 0, w, h, [[0, '#0a1126'], [0.5, '#182644'], [0.8, '#3a3350'], [1, '#1a1426']]);
  g.filter = `blur(${wide ? 7 : 5}px)`;
  towers(g, r, w, h * 0.9, { w0: 50, w1: 90, h0: h * 0.18, h1: h * 0.4, top: '#0c1426', low: '#1b2440', s: 7, lit: 0.13, cols: ['#ffc26a', '#ffdf9e', '#7fd4e8'] });
  towers(g, r, w, h, { w0: 90, w1: 120, h0: h * 0.12, h1: h * 0.3, top: '#070c18', low: '#121a30', s: 10, lit: 0.15, cols: ['#ffb45a', '#ffd68f', '#ff8f6a', '#69c9dd'] });
  g.filter = 'none';
  g.globalCompositeOperation = 'lighter';
  const cols = ['#ff9d3c', '#ffc45e', '#ff5b4a', '#2fb8c9', '#ff6aa0', '#ffb14a', '#6a8cff', '#46d6a0'].map(rgb);
  for (let i = 0, c = Math.round(50 + w / 18); i < c; i++) {
    const x = r() * w, y = h * (0.36 + Math.pow(r(), 0.7) * 0.56), R = (9 + Math.pow(r(), 2) * 34) * (wide ? 1 : 0.7), [a, b, d] = cols[Math.floor(r() * cols.length)], k = 0.2 + r() * 0.4, q = g.createRadialGradient(x, y, 0, x, y, R);
    q.addColorStop(0, `rgba(${a},${b},${d},${k * 0.7})`); q.addColorStop(0.82, `rgba(${a},${b},${d},${k})`); q.addColorStop(0.93, `rgba(${a},${b},${d},${k * 1.25})`); q.addColorStop(1, `rgba(${a},${b},${d},0)`);
    g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2);
  }
  g.globalCompositeOperation = 'source-over';
}
function bead(g, x, y, a, b) { // a drop: dark at the top, the lights upside down at its foot
  const q = g.createLinearGradient(0, y - b, 0, y + b); q.addColorStop(0, 'rgba(6,10,22,.62)'); q.addColorStop(0.5, 'rgba(110,140,170,.2)'); q.addColorStop(1, 'rgba(255,226,180,.66)');
  g.fillStyle = q; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(5,8,18,.36)'; g.lineWidth = 0.7; g.stroke();
  if (a > 1.6) dot(g, x - a * 0.32, y - b * 0.38, a * 0.2, '#fff', 0.85);
}
function drops(g, w, h) {
  const r = rnd(4);
  for (let i = 0, c = Math.min(4200, w * h / 330); i < c; i++) { const s = 0.6 + Math.pow(r(), 5) * 6.2; bead(g, r() * w, r() * h, s, s * (1 + r() * 0.35)); }
  for (let i = 0; i < w / 60; i++) { let x = r() * w, y = r() * h * 0.5; const end = y + h * (0.15 + r() * 0.45); while (y < end) { bead(g, x, y, 0.8 + r() * 1.5, 1 + r() * 2.4); y += 5 + r() * 14; x += (r() - 0.5) * 2; } bead(g, x, y + 4, 3.6, 5.2); }
}
const Runner = ({ i, w }) => { const r = rnd(500 + i), s = 0.8 + r() * 0.7, sec = 9 + r() * 15; return <i class="runner" style={`left:${((i + r()) / (w < 700 ? 9 : 20) * 100).toFixed(1)}%;--s:${s.toFixed(2)};animation-duration:${sec.toFixed(1)}s;animation-delay:-${(r() * sec).toFixed(1)}s`} />; };
const Steam = ({ x, y }) => <g class="steam" transform={`translate(${x} ${y})`} fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M0 0C-10-14 10-24 0-40" /><path d="M16 2C6-14 26-26 14-46" /><path d="M32 0C24-12 42-22 32-38" /></g>;
function WetWindow({ w, h }) {
  const s = Math.max(0.6, Math.min(1.1, w / 1400));
  return <><Paint draw={wetCity} w={w} h={h} />
    {[['#ff4436', 86, 21, 0], ['#ff4436', 88.5, 27, 9], ['#ffe6b0', 90, 24, 4], ['#ffe6b0', 87, 31, 15], ['#ff4436', 85, 35, 20], ['#ffe6b0', 91, 19, 12]].map(([c, y, t, d], i) => <i key={i} class={`car ${i % 2 ? 'r' : ''}`} style={`--c:${c};top:${y}%;animation-duration:${t}s;animation-delay:-${d}s`} />)}
    <Rain id="far" n={50} tilt={7} len={30} a={0.2} sec={1.3} />
    <Paint draw={drops} w={w} h={h} />{Array.from({ length: w < 700 ? 9 : 20 }, (_, i) => <Runner key={i} i={i} w={w} />)}
    <Frame w={w} h={h} cls="w-wet"><i class="lampglow" />
      <svg class="on-sill" style={`left:4%;--s:${s}`} width="190" height="140" viewBox="0 0 190 140"><g><path d="M10 112H138V134H10Z" fill="#7a3b3a" /><path d="M10 116H134V130H10Z" fill="#e9dcc0" /><path d="M10 112H30V134H10Z" fill="#8f4a44" /><path d="M20 90H146V112H20Z" fill="#2f5560" /><path d="M20 94H142V108H20Z" fill="#efe4cc" /><path d="M20 90H40V112H20Z" fill="#3c6a75" /><path d="M14 72H126V90H14Z" fill="#c08a3e" /><path d="M14 75H122V87H14Z" fill="#f3ead6" /><path d="M14 72H32V90H14Z" fill="#d39b4b" /></g><Steam x={48} y={28} /><path d="M38 34H92V58Q92 72 78 72H52Q38 72 38 58Z" fill="#d8cbb8" /><path d="M92 40Q110 40 106 54Q102 64 90 62" stroke="#d8cbb8" stroke-width="7" fill="none" /><ellipse cx="65" cy="34" rx="27" ry="6" fill="#4a2a1c" /></svg>
      <svg class="on-sill" style={`right:5%;--s:${s}`} width="90" height="130" viewBox="0 0 90 130"><g class="flame"><path d="M45 20Q60 42 45 56Q30 42 45 20Z" fill="#ffb03a" /><path d="M45 34Q52 46 45 55Q38 46 45 34Z" fill="#fff2b8" /></g><path d="M16 60H74V122Q74 128 68 128H22Q16 128 16 122Z" fill="rgba(255,196,120,.38)" stroke="rgba(255,226,180,.7)" stroke-width="2" /><path d="M20 82H70V124H20Z" fill="#f3e3c3" opacity=".92" /><path d="M45 56V82" stroke="#3a2a20" stroke-width="2.4" /></svg>
    </Frame></>;
}

// ---------- a lo-fi room ----------
function room(g, w, h) {
  const r = rnd(66), desk = h * 0.83;
  wash(g, 0, 0, w, h, [[0, '#2b1f42'], [0.55, '#4a2f56'], [1, '#5d3a56']]);
  glow(g, w * 0.93, h * 0.6, h * 0.75, '#ff9a5a', 0.5); glow(g, w * 0.1, h * 0.36, h * 0.6, '#6f7fe0', 0.3);
  g.fillStyle = 'rgba(255,220,230,.035)'; for (let x = 0; x < w; x += 46) g.fillRect(x, 0, 20, desk);
  wash(g, 0, desk, w, h - desk, [[0, '#8a5548'], [0.08, '#6d4040'], [1, '#371f30']]);
  g.strokeStyle = 'rgba(30,10,20,.16)'; for (let i = 0; i < 16; i++) { const y = desk + 6 + r() * (h - desk); g.lineWidth = 0.7 + r(); g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + r() * 8 - 4, w * 0.7, y + r() * 8 - 4, w, y); g.stroke(); }
  // grain, like old film
  for (let i = 0, c = Math.min(26000, w * h / 45); i < c; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,235,220,.05)' : 'rgba(20,5,25,.09)'; g.fillRect(r() * w, r() * h, 1.4, 1.4); }
}
function Lights({ w }) {
  const pts = [], gap = Math.max(52, w / 24), spans = w < 700 ? 2 : 4, L = w / spans;
  for (let x = gap / 2; x < w; x += gap) { const t = (x % L) / L; pts.push([x, 10 + 4 * 34 * t * (1 - t)]); }
  let d = 'M0 10'; for (let i = 0; i < spans; i++) d += `Q${(i + 0.5) * L} 78 ${(i + 1) * L} 10`;
  const c = ['#ffd27a', '#ff9f8a', '#ffc4d6', '#a9d8c8', '#ffe6a8'];
  return <svg class="lights" width={w} height="110"><path d={d} fill="none" stroke="#1c1430" stroke-width="2.5" />{pts.map(([x, y], i) => <g key={i} class={'bulb b' + i % 3}><circle cx={x} cy={y + 12} r="21" fill={c[i % 5]} opacity=".16" /><circle cx={x} cy={y + 12} r="11" fill={c[i % 5]} opacity=".25" /><path d={`M${x - 2.5} ${y}h5v6h-5z`} fill="#1c1430" /><ellipse cx={x} cy={y + 12} rx="5" ry="6.8" fill={c[i % 5]} /></g>)}</svg>;
}
function Lofi({ w, h }) {
  const s = Math.max(0.5, Math.min(1.12, w / 1460, h / 860)), wide = w >= 700, foot = h * 0.17 - 26 * s;
  const book = (x, W, H, c, k) => <g key={x}><rect x={x} y={96 - H} width={W} height={H} rx="1.5" fill={c} /><path d={`M${x + 2} ${96 - H + 9}h${W - 4}M${x + 2} 84h${W - 4}`} stroke={k} stroke-width="2.4" opacity=".75" /></g>;
  return <><Paint draw={room} w={w} h={h} /><Lights w={w} />
    <svg class="lo-l" style={`bottom:${foot}px;--s:${s}`} width="390" height="560" viewBox="0 0 390 560">
      <defs><linearGradient id="lofs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2560" /><stop offset=".6" stop-color="#5a4a9c" /><stop offset="1" stop-color="#e08aa0" /></linearGradient><clipPath id="lofw"><rect x="44" y="60" width="270" height="330" /></clipPath></defs>
      <rect x="32" y="48" width="294" height="354" rx="4" fill="#e6cdb8" /><rect x="44" y="60" width="270" height="330" fill="url(#lofs)" />
      <g clip-path="url(#lofw)"><circle cx="238" cy="126" r="58" fill="#fff0c8" opacity=".14" /><circle cx="238" cy="126" r="31" fill="#fff0c8" /><circle cx="250" cy="118" r="28" fill="#28306c" opacity=".88" />{[[70, 90], [110, 130], [150, 86], [92, 190], [180, 170], [278, 200], [140, 220], [64, 150]].map(([x, y], i) => <circle key={i} class={'bulb b' + i % 3} cx={x} cy={y} r={1.3 + i % 2} fill="#fff" />)}<path d="M44 390V310H78V280H112V326H140V262H176V318H206V292H240V334H262V270H292V306H314V390Z" fill="#251d48" /><path d="M52 322h6v7h-6zM64 336h6v7h-6zM86 292h6v7h-6zM98 310h6v7h-6zM148 276h6v7h-6zM160 292h6v7h-6zM148 310h6v7h-6zM216 304h6v7h-6zM270 284h6v7h-6zM280 302h6v7h-6zM228 322h6v7h-6z" fill="#ffd27a" /></g>
      <path d="M175 60H183V390H175ZM44 214H314V222H44Z" fill="#e6cdb8" /><path d="M20 400H338V416H20Z" fill="#f3dcc6" />
      <path d="M22 40Q70 150 34 330Q22 380 14 404H2V40ZM336 40Q288 150 324 330Q336 380 344 404H356V40Z" fill="#c9657a" /><path d="M2 40H356V54H2Z" fill="#7a4038" /><path d="M14 60Q34 200 12 390M344 60Q324 200 346 390" stroke="#a24a62" stroke-width="4" fill="none" />
      <g class="tail"><path d="M116 392Q84 402 80 436Q80 456 94 452" stroke="#20182c" stroke-width="13" fill="none" stroke-linecap="round" /></g>
      <path d="M108 400Q100 330 138 316Q178 326 176 400Z" fill="#20182c" /><path d="M116 306L112 276L132 290H148L168 276L164 306Q162 326 140 326Q118 326 116 306Z" fill="#20182c" />
      <g transform="translate(212 330)"><path d="M10 40H62L56 70H16Z" fill="#d98a5a" /><path d="M36 42Q30 10 8 2Q14 28 34 42Q30-4 40-22Q50 4 40 42Q48 14 70 6Q64 30 40 44Z" fill="#4f9a72" /></g>
      <g transform="translate(40 452)"><path d="M0 74H150V96H0Z" fill="#3f6f7a" /><path d="M0 79H146V91H0Z" fill="#f2e6d0" /><path d="M10 52H140V74H10Z" fill="#d9705f" /><path d="M10 57H136V69H10Z" fill="#f2e6d0" /><Steam x={56} y={0} /><path d="M46 4H98V34Q98 52 82 52H62Q46 52 46 34Z" fill="#a9d8c8" /><path d="M98 12Q116 12 113 26Q109 38 96 36" stroke="#a9d8c8" stroke-width="7" fill="none" /><ellipse cx="72" cy="5" rx="26" ry="5.500" fill="#5a3324" /></g>
      <g transform="translate(228 470)"><path d="M8 72Q0 6 52 4Q104 6 96 72" fill="none" stroke="#f0d9c4" stroke-width="9" /><rect x="0" y="42" width="24" height="42" rx="11" fill="#d9705f" /><rect x="80" y="42" width="24" height="42" rx="11" fill="#d9705f" /></g>
    </svg>
    <svg class="lo-r" style={`bottom:${foot}px;--s:${s}`} width="390" height="600" viewBox="0 0 390 600">
      <defs><radialGradient id="lofg" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#ffdf9a" stop-opacity=".75" /><stop offset="1" stop-color="#ffb060" stop-opacity="0" /></radialGradient></defs>
      <g transform="translate(20 110)">{[[18, 20, 78, '#d9705f', '#ffe2b8'], [40, 14, 88, '#3f6f7a', '#f2e6d0'], [56, 24, 70, '#e0a94e', '#7a4038'], [82, 16, 84, '#7a4a8a', '#ffd6e0'], [100, 20, 74, '#4f9a72', '#f2e6d0'], [122, 13, 90, '#c9657a', '#fff'], [137, 22, 80, '#2f3f78', '#ffd27a']].map(a => book(...a))}
        <g transform="translate(176 42)"><rect width="74" height="54" rx="5" fill="#e6cdb8" /><rect x="8" y="8" width="58" height="26" rx="3" fill="#d9705f" /><circle cx="24" cy="21" r="7" fill="#fff4e4" /><circle cx="50" cy="21" r="7" fill="#fff4e4" /><path d="M18 54L24 42H50L56 54Z" fill="#b89a84" /></g>
        <path d="M276 66H330L324 96H282Z" fill="#a9d8c8" /><g class="ivy"><path d="M300 68Q262 72 268 120Q272 150 258 178M306 68Q344 80 336 130Q330 164 344 206M303 66Q306 40 290 28M303 66Q312 38 330 34" stroke="#4f9a72" stroke-width="3.5" fill="none" /><g fill="#6fb884">{[[268, 104], [264, 126], [270, 146], [258, 172], [338, 108], [336, 136], [331, 160], [342, 184], [344, 206], [290, 30], [298, 48], [330, 36], [314, 48], [282, 76], [326, 82]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="11" ry="7" transform={`rotate(${i * 47} ${x} ${y})`} />)}</g></g>
        <path d="M0 96H350V108H0Z" fill="#8a5548" /><path d="M30 108V126M320 108V126" stroke="#5d3a3a" stroke-width="7" /></g>
      <path d="M236 420L188 590H384L330 420Z" fill="url(#lofg)" /><path d="M306 580V470Q306 400 284 392" stroke="#2b1f3c" stroke-width="7" fill="none" /><path d="M262 580H350V588H262Z" fill="#2b1f3c" /><path d="M250 366H318L344 424H224Z" fill="#ffcf7a" /><path d="M224 420H344V428H224Z" fill="#ffe9b8" />
      <g transform="translate(14 478)"><path d="M0 52H212V94Q212 100 206 100H6Q0 100 0 94Z" fill="#7a4038" /><path d="M14 22H198L212 54H0Z" fill="#a35a48" /><circle cx="24" cy="78" r="7" fill="#e6cdb8" /><circle cx="46" cy="78" r="7" fill="#e6cdb8" /><path d="M150 72H196M150 80H196M150 88H196" stroke="#4a2530" stroke-width="3" />
        <g transform="translate(92 38) scale(1 .22)"><circle r="76" fill="#17121f" /><g class="spin"><circle r="62" fill="none" stroke="#3a3148" stroke-width="3" /><circle r="48" fill="none" stroke="#3a3148" stroke-width="3" /><path d="M0 0L30-68A76 76 0 0 1 52-54Z M0 0L-30 68A76 76 0 0 1 -52 54Z" fill="#fff" opacity=".17" /><circle r="26" fill="#ff9f8a" /><path d="M0-26A26 26 0 0 1 26 0H0Z" fill="#ffe6a8" /></g><circle r="4" fill="#fff" /></g>
        <path d="M190 24V8L128 34" stroke="#e6cdb8" stroke-width="4.500" fill="none" stroke-linecap="round" stroke-linejoin="round" /><circle cx="190" cy="27" r="7" fill="#e6cdb8" /></g>
      <g class="notes" fill="#ffe6a8">{[[70, 0], [120, 5], [100, 10]].map(([x, d], i) => <g key={i} transform={`translate(${x} 470)`}><path style={`animation-delay:-${d}s`} d={i % 2 ? 'M0 0V-24L18-29V-5M0-17L18-22' : 'M0 0V-25Q12-20 11-9'} stroke="#ffe6a8" stroke-width="3" fill="none" /></g>)}</g>
    </svg></>;
}

// ---------- jellyfish ----------
function abyss(g, w, h) {
  const r = rnd(9), n = noiseOf(33), k = w / h;
  field(g, w, h, 260, (u, v, o) => { const ray = step(0.45, 0.8, n(u * k * 5 - v * 1.6, 2, 3)) * Math.pow(1 - v, 2.6), top = Math.pow(1 - v, 3); o[0] = 4 * ray; o[1] = 34 * top * 0.7 + 64 * ray; o[2] = 62 * top + 96 * ray; });
  for (let i = 0, c = w * h / 5200; i < c; i++) dot(g, r() * w, r() * h, 0.4 + r() * 1, ['#8fe9ff', '#ffffff', '#c9a6ff', '#7dffd8'][Math.floor(r() * 4)], 0.12 + r() * 0.5);
}
const JELLY = [[7, 1.15, 95, 0.36, '#58e6ff', '#2c7dff'], [18, 0.55, 130, 0.8, '#ff8fe0', '#a04dff'], [85, 1.35, 110, 0.55, '#ff7fd0', '#7a3dff'], [94, 0.6, 140, 0.18, '#7dffd0', '#1fa8c8'], [76, 0.5, 150, 0.9, '#8fb8ff', '#5a4dff'], [27, 0.42, 160, 0.14, '#7dffd0', '#2c9dff'], [50, 0.7, 125, 0.68, '#c9a0ff', '#5a3dff'], [62, 0.38, 170, 0.35, '#ffb08f', '#ff4d9a']];
const Jelly = ({ w }) => <>{JELLY.slice(0, w < 700 ? 6 : 8).map(([x, s, sec, at, a, b], i) => (
  <div key={i} class="lan" style={`left:${x}%;--at:${(100 - at * 130).toFixed(1)}vh;animation-duration:${sec}s;animation-delay:-${(sec * at).toFixed(1)}s`}><div class="jel" style={`--s:${w < 700 ? s * 0.72 : s};--c:${a};animation-duration:${11 + i % 4 * 2}s`}>
    <svg width="170" height="330" viewBox="-85 -80 170 330"><defs><radialGradient id={'jl' + i} cx=".5" cy=".7" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".75" /><stop offset=".3" stop-color={a} stop-opacity=".55" /><stop offset=".8" stop-color={b} stop-opacity=".34" /><stop offset="1" stop-color={a} stop-opacity=".9" /></radialGradient></defs>
      <g class="legs" fill="none" stroke={a} stroke-linecap="round"><path d="M-46 4C-58 60-30 96-48 160S-34 214-42 240M-28 8C-36 70-12 110-28 176M28 8C36 66 14 112 30 180M46 4C60 56 34 100 50 156S36 210 44 236M0 10C-8 70 10 130 0 206" stroke-width="1.5" opacity=".6" /><path d="M-14 6C-34 40 2 62-16 98S-2 132-10 154M14 6C34 38-2 66 16 100S4 134 10 150" stroke={b} stroke-width="10" opacity=".4" /><path d="M-14 6C-34 40 2 62-16 98S-2 132-10 154M14 6C34 38-2 66 16 100S4 134 10 150" stroke-width="2.6" opacity=".75" /></g>
      <g class="bell" style={`animation-delay:-${i * 0.7}s`}><path d="M-62 8C-66-46-34-72 0-72S66-46 62 8Q52 0 42 10Q32 0 21 11Q10 1 0 11Q-10 1-21 11Q-32 0-42 10Q-52 0-62 8Z" fill={`url(#jl${i})`} stroke={a} stroke-width="1.4" /><g fill="none" stroke="#fff" stroke-width="2.4" opacity=".5"><ellipse cx="-17" cy="-26" rx="12" ry="9" /><ellipse cx="17" cy="-26" rx="12" ry="9" /><ellipse cx="0" cy="-42" rx="12" ry="8" /></g><path d="M-44-30Q-32-58-6-63" stroke="#fff" stroke-width="3.500" opacity=".6" fill="none" stroke-linecap="round" /></g></svg>
  </div></div>))}</>;

// ---------- a cabin in the snow ----------
function winter(g, w, h) {
  const r = rnd(52), n = noiseOf(19), wide = w >= 700;
  wash(g, 0, 0, w, h, [[0, '#050a24'], [0.45, '#10245a'], [0.75, '#34508a'], [1, '#6d86b8']]);
  for (let i = 0; i < w * h / 2600; i++) dot(g, r() * w, r() * h * 0.62, 0.4 + Math.pow(r(), 4) * 1.4, '#fff', 0.35 + r() * 0.65);
  const ridge = (base, up, f, seed, col, snow) => { const y = x => base - h * up * (0.2 + 1.5 * Math.pow(n(x / h * f + seed, seed, 5), 1.4)); if (snow) { g.fillStyle = snow; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w + 4; x += 4) g.lineTo(x, y(x)); g.lineTo(w, h); g.fill(); } g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w + 4; x += 4) g.lineTo(x, y(x) + (snow ? h * 0.012 + h * 0.07 * n(x / h * 14, seed + 3, 3) : 0)); g.lineTo(w, h); g.fill(); };
  ridge(h * 0.74, 0.34, 1.7, 11, '#2b4178', '#b9cbee');
  const pine = (x, y, H, col, snow) => { for (let i = 0; i < 5; i++) { const t = i / 5, W = H * (0.09 + t * 0.17), a = y - H * (1 - t * 0.8), b = a + H * 0.32; g.fillStyle = col; g.beginPath(); g.moveTo(x, a); g.lineTo(x - W, b); g.quadraticCurveTo(x, b - H * 0.05, x + W, b); g.fill(); if (snow) { g.fillStyle = snow; g.beginPath(); g.moveTo(x, a); g.lineTo(x - W * 0.82, b - H * 0.055); g.quadraticCurveTo(x - W * 0.3, b - H * 0.12, x - W * 0.05, b - H * 0.07); g.quadraticCurveTo(x + W * 0.1, b - H * 0.17, x + W * 0.42, b - H * 0.15); g.fill(); } } };
  for (let x = -10; x < w + 20; x += 9 + r() * 15) pine(x, h * (0.76 + r() * 0.02), h * (0.07 + r() * 0.07), '#1a2c55');
  wash(g, 0, h * 0.752, w, h * 0.25, [[0, '#8ea5d2'], [0.3, '#7088bd'], [1, '#3a4d86']]);
  for (let x = -20; x < w + 40; x += 26 + r() * 50) { const u = x / w; if (wide ? u > 0.79 && u < 0.97 : u > 0.5 && u < 0.98) continue; pine(x, h * (0.8 + r() * 0.05), h * (0.15 + r() * 0.13), '#10203f', '#a9bfe6'); }
  // the cabin
  const s = h / 900 * (wide ? 1 : 0.72), cx = w * (wide ? 0.88 : 0.74), cy = h * 0.845;
  glow(g, cx, cy - 30 * s, 270 * s, '#ffae4d', 0.5);
  g.save(); g.translate(cx, cy); g.scale(s, s);
  g.fillStyle = '#5a3526'; g.fillRect(-88, -84, 176, 88); g.strokeStyle = '#3a2018'; g.lineWidth = 2.4; for (let y = -72; y < 4; y += 12) { g.beginPath(); g.moveTo(-88, y); g.lineTo(88, y); g.stroke(); }
  g.fillStyle = '#5a3526'; g.beginPath(); g.moveTo(-88, -84); g.lineTo(0, -148); g.lineTo(88, -84); g.fill();
  g.fillStyle = '#6c5a5a'; g.fillRect(38, -172, 24, 58); g.fillStyle = '#eef4ff'; g.fillRect(34, -178, 32, 10);
  g.fillStyle = '#eef4ff'; g.beginPath(); g.moveTo(-112, -70); g.quadraticCurveTo(-116, -86, -98, -92); g.lineTo(-6, -164); g.quadraticCurveTo(0, -169, 6, -164); g.lineTo(98, -92); g.quadraticCurveTo(116, -86, 112, -70); g.lineTo(0, -146); g.fill();
  for (const [x, y, a, b] of [[-68, -62, 42, 38], [26, -62, 42, 38], [-13, -122, 26, 24]]) { g.fillStyle = '#ffd27a'; g.fillRect(x, y, a, b); const q = g.createLinearGradient(0, y, 0, y + b); q.addColorStop(0, '#fff0bd'); q.addColorStop(1, '#ff9f3f'); g.fillStyle = q; g.fillRect(x + 2, y + 2, a - 4, b - 4); g.strokeStyle = '#3a2018'; g.lineWidth = 3; g.strokeRect(x, y, a, b); g.beginPath(); g.moveTo(x + a / 2, y); g.lineTo(x + a / 2, y + b); g.moveTo(x, y + b / 2); g.lineTo(x + a, y + b / 2); g.stroke(); g.fillStyle = '#eef4ff'; g.fillRect(x - 3, y + b, a + 6, 5); }
  g.fillStyle = '#8c2f24'; g.fillRect(-16, -54, 32, 58); dot(g, 9, -24, 2.4, '#ffd27a'); dot(g, 0, -38, 8, '#2f6b4c'); dot(g, 0, -38, 4.4, '#8c2f24');
  g.restore();
  glow(g, cx - 46 * s, cy + 22 * s, 95 * s, '#ffb45a', 0.4); glow(g, cx + 48 * s, cy + 22 * s, 95 * s, '#ffb45a', 0.4);
  g.fillStyle = '#a5b9e2'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h * 0.9); g.bezierCurveTo(w * 0.2, h * 0.84, w * 0.35, h * 0.93, w * 0.55, h * 0.9); g.bezierCurveTo(w * 0.75, h * 0.86, w * 0.85, h * 0.89, w, h * 0.865); g.lineTo(w, h); g.fill();
  wash(g, 0, h * 0.93, w, h * 0.07, [[0, 'rgba(70,95,155,0)'], [1, 'rgba(70,95,155,.7)']]);
}
const Winter = ({ w, h }) => { const wide = w >= 700, s = h / 900 * (wide ? 1 : 0.72); return <><Paint draw={winter} w={w} h={h} /><i class="aur" /><i class="aur b" /><div class="smoke" style={`left:${w * (wide ? 0.88 : 0.74) + 50 * s}px;top:${h * 0.845 - 178 * s}px`}><i /><i /><i /><i /></div><Snow id="far" n={60} r0={1.2} r1={2.4} a={0.7} sec={26} drift={17} /><Snow id="near" n={20} r0={3} r1={6.5} a={0.8} sec={13} drift={11} /></>; };

export const MORE = {
  meadow: p => <><Paint draw={meadow} {...p} /><Meadow {...p} /><Rain id="mead" n={105} tilt={15} len={52} col="255,255,255" a={0.85} sec={0.75} /></>,
  storm: p => <><Paint draw={stormSky} {...p} /><Storm {...p} /></>,
  tokyo: p => <Tokyo {...p} />,
  wetcity: p => <WetWindow {...p} />,
  lofi: p => <Lofi {...p} />,
  jelly: p => <><Paint draw={abyss} {...p} /><Jelly {...p} /></>,
  cabin: p => <Winter {...p} />,
};
