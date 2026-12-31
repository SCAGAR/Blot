// Shared interface pieces: icons, dialogs, menus, toasts, drag and drop.
import { useEffect, useRef, useState } from 'preact/hooks';
import { S, subscribe, closeModal, dismissToast, emit, on } from './store.js';

const ICONS = {
  page: 'M3 4v16M21 4v16M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01', sidebar: 'M3 5h18v14H3zM9 5v14', panel: 'M3 5h18v14H3zM15 5v14', plus: 'M12 5v14M5 12h14',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  doc: 'M7 3h7l5 5v13H7zM14 3v5h5', right: 'M9 6l6 6-6 6', up: 'M6 15l6-6 6 6', left: 'M15 6l-6 6 6 6', down: 'M6 9l6 6 6-6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z', italic: 'M10 5h8M6 19h8M14 5l-4 14',
  marker: 'M4 20h7M13 5l6 6-8 8H7v-4z', tcolor: 'M6 18L12 5l6 13M8.5 13h7M5 21h14', share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4', users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 3-5 6-5s6 2 6 5M16 6a3 3 0 0 1 0 6M18 14c2 .5 3 2 3 4', brk: 'M4 12h3M10.5 12h3M17 12h3M12 3v5M12 16v5', note: 'M4 5h16v11H10l-5 4v-4H4z',
  undo: 'M4 9h10a5 5 0 0 1 0 10h-3M4 9l4-4M4 9l4 4', redo: 'M20 9H10a5 5 0 0 0 0 10h3M20 9l-4-4M20 9l-4 4',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', more: 'M5 12h.01M12 12h.01M19 12h.01',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  moon: 'M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z', focus: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  chart: 'M5 20V10M12 20V4M19 20v-7', sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  check: 'M5 12l5 5 9-10', x: 'M6 6l12 12M18 6L6 18', pen: 'M4 20l4-1L19 8l-3-3L5 16z', split: 'M3 5h18v14H3zM12 5v14',
  eraser: 'M9 20h11M5 15l9-9 5 5-9 9H8z', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', calendar: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4',
  export: 'M12 4v11M7 11l5 5 5-5M5 20h14', import: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  sync: 'M20 4v5h-5M4 20v-5h5M19 9a8 8 0 0 0-14-2M5 15a8 8 0 0 0 14 2', cards: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  type: 'M5 6V4h14v2M12 4v16M9 20h6', list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01', table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', grid: 'M3 4h7v6H3zM14 7h7v6h-7zM6 15h7v5H6zM10 7h4M17 13l-4 3', zin: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4M8 11h6M11 8v6', zout: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4M8 11h6',
  arrow: 'M5 19L19 5M10 5h9v9', fit: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5M9 9h6v6H9z', stack: 'M5 4h14v5H5zM5 11h14v4H5zM5 17h14v3H5z', pause: 'M8 5v14M16 5v14', play: 'M7 5l12 7-12 7z', copy: 'M9 9h11v11H9zM15 9V4H4v11h5', skip: 'M6 5l10 7-10 7zM18 5v14', popout: 'M14 4h6v6M20 4l-8 8M18 14v6H4V6h6', threads: 'M3 12h18M6 12a2 2 0 1 0 0-.01M12 6a2 2 0 1 0 0-.01M18 17a2 2 0 1 0 0-.01M12 8v4M18 12v3', outline: 'M4 5h4v14H4zM10 5h4v8h-4zM16 5h4v11h-4z', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4', book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
};
export function Icon({ n, s = 18 }) {
  const dots = n === 'more';
  return (
    <svg class="ico" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={dots ? 3 : 1.7} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={ICONS[n]} />
    </svg>
  );
}

// the ink blot: logo, and a meter when given a fill between 0 and 1
const BLOT = 'M41 22.1Q41.7 24 40.8 25.8Q39.9 27.6 39.8 29.6Q39.8 31.6 37.9 32.6Q35.9 33.5 34.5 34.5Q33.1 35.4 32 36.9Q30.9 38.4 29.1 38.4Q27.3 38.5 25.7 37.6Q24 36.7 22.6 36.4Q21.2 36.1 18.8 37.9Q16.4 39.7 14.8 38.7Q13.1 37.7 11.3 36.6Q9.5 35.6 9.2 33.4Q8.9 31.3 8.6 29.4Q8.3 27.6 10.3 25.8Q12.3 24 11.5 22.5Q10.6 20.9 10.3 19.1Q10 17.2 10.8 15.7Q11.6 14.1 13.4 13.5Q15.1 12.9 16.1 11.3Q17.1 9.6 18.6 8.1Q20 6.6 22 7Q24 7.4 25.9 7.1Q27.9 6.9 29.3 8.4Q30.8 9.9 31.6 11.6Q32.5 13.4 32.3 15.5Q32.1 17.6 34.9 17.5Q37.6 17.4 38.9 18.9Q40.2 20.3 41 22.1z';
export function Blot({ s = 22, fill = null }) {
  const id = useRef('b' + Math.random().toString(36).slice(2, 7)).current;
  return (
    <svg class="blot" width={s} height={s} viewBox="0 0 48 48" aria-hidden="true">
      {fill !== null && <clipPath id={id}><rect x="0" y={48 - 46 * Math.min(1, fill) - 1} width="48" height="48" /></clipPath>}
      {fill !== null && <g opacity=".18"><path d={BLOT} /><circle cx="43.5" cy="39" r="2.3" /><circle cx="5.5" cy="12" r="1.7" /><circle cx="40" cy="6.5" r="1.2" /></g>}
      <g clip-path={fill !== null ? `url(#${id})` : undefined}><path d={BLOT} /><circle cx="43.5" cy="39" r="2.3" /><circle cx="5.5" cy="12" r="1.7" /><circle cx="40" cy="6.5" r="1.2" /></g>
    </svg>
  );
}

export function useStore() {
  const [, set] = useState(0);
  const seen = useRef(S.ver);
  useEffect(() => {
    const un = subscribe(() => set(v => v + 1));
    // the store may have changed between the first render and this subscription: catch up
    if (S.ver !== seen.current) set(v => v + 1);
    return un;
  }, []);
  return S;
}

// keep focus in the editor when tapping toolbar buttons
export const keepFocus = { onMouseDown: e => e.preventDefault(), tabIndex: -1 };

export function Btn({ icon, label, onClick, active, title, cls = '', keep, cap, ...rest }) {
  return (
    <button type="button" class={`btn ${icon && !label ? 'btn-ico' : ''} ${active ? 'on' : ''} ${cls}`} onClick={onClick} title={title} aria-label={title || label} aria-pressed={active === undefined ? undefined : !!active} {...(keep ? keepFocus : {})} {...rest}>
      {icon && <Icon n={icon} />}{label && <span>{label}</span>}{cap && <span class="cap">{cap}</span>}
    </button>
  );
}

export function Dialog({ title, onClose, wide, full, page, children, foot }) {
  return (
    <div class={`overlay ${page ? 'as-page' : ''}`} onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class={`dialog ${wide ? 'wide' : ''} ${full ? 'full' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header class="d-head"><h2>{title}</h2><Btn icon="x" title="Close" onClick={onClose} /></header>
        <div class="d-body">{children}</div>
        {foot && <footer class="d-foot">{foot}</footer>}
      </div>
    </div>
  );
}

// small question box: confirm, or ask for one line of text
export function ModalHost() {
  const m = S.ui.modal;
  // one box per question, so its text starts as the question's own value (never the last question's)
  return m ? <ModalBox m={m} key={m.id} /> : null;
}
function ModalBox({ m }) {
  const [val, setVal] = useState(m.value || '');
  const ref = useRef();
  useEffect(() => { const t = setTimeout(() => { ref.current?.focus(); ref.current?.select?.(); }, 30); return () => clearTimeout(t); }, []);
  const ok = () => closeModal(m.input ? val.trim() : true);
  return (
    <div class="overlay top" onPointerDown={e => { if (e.target === e.currentTarget) closeModal(null); }}>
      <form class="dialog small" role="alertdialog" aria-modal="true" onSubmit={e => { e.preventDefault(); ok(); }}>
        <div class="d-body">
          <h2>{m.title}</h2>
          {m.body && <p class="muted">{m.body}</p>}
          {m.list && <ul class="news">{m.list.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          {m.input && <input ref={ref} class="field" value={val} placeholder={m.placeholder || ''} onInput={e => setVal(e.target.value)} />}
        </div>
        <footer class="d-foot">
          {m.cancel !== false && <button type="button" class="btn" onClick={() => closeModal(null)}>{m.cancel || 'Cancel'}</button>}
          <button type="submit" ref={m.input ? undefined : ref} class={`btn primary ${m.danger ? 'danger' : ''}`}>{m.ok || 'OK'}</button>
        </footer>
      </form>
    </div>
  );
}

export function Toasts() {
  return (
    <div class="toasts" role="status" aria-live="polite">
      {S.ui.toasts.map(t => (
        <div class={`toast ${t.kind || ''}`} key={t.id}>
          <span>{t.msg}</span>
          {t.action && <button class="btn link" onClick={() => { dismissToast(t.id); t.action.fn(); }}>{t.action.label}</button>}
          <button class="btn btn-ico" aria-label="Dismiss" onClick={() => dismissToast(t.id)}><Icon n="x" s={14} /></button>
        </div>
      ))}
    </div>
  );
}

// popup menu
export function openMenu(e, items) {
  const r = e.currentTarget?.getBoundingClientRect?.();
  const x = e.clientX || (r ? r.left : 0), y = e.clientY || (r ? r.bottom : 0);
  S.ui.menu = { x, y, items: items.filter(Boolean) };
  emit();
}
// colour choices sit together on one row of dots
function groupSwatches(items) {
  const out = [];
  for (const it of items) {
    if (it && it.swatch) { const last = out[out.length - 1]; if (Array.isArray(last)) last.push(it); else out.push([it]); }
    else out.push(it);
  }
  return out;
}
export function MenuHost() {
  const m = S.ui.menu;
  const ref = useRef();
  useEffect(() => {
    if (!m || !ref.current) return;
    const el = ref.current, r = el.getBoundingClientRect();
    // below and to the right of the pointer if it fits; otherwise above it, or to its left; never moving the page
    const H = innerHeight, W = innerWidth;
    const top = m.y + r.height + 8 <= H ? m.y : m.y - r.height >= 8 ? m.y - r.height : Math.max(8, H - r.height - 8);
    const left = m.x + r.width + 8 <= W ? m.x : m.x - r.width >= 8 ? m.x - r.width : Math.max(8, W - r.width - 8);
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.visibility = 'visible';
  }, [m]);
  if (!m) return null;
  const close = () => { S.ui.menu = null; emit(); };
  return (
    <div class="menu-catch" onPointerDown={e => { if (e.target === e.currentTarget) close(); }} onContextMenu={e => { e.preventDefault(); close(); }}>
      <div class="menu" ref={ref} role="menu" style="visibility:hidden">
        {groupSwatches(m.items).map((it, i) => it === '-' ? <hr key={i} /> : Array.isArray(it) ? (
          <div key={i} class="menu-sw" role="group" aria-label="Colours">
            {it.map((c, k) => <button key={k} role="menuitem" aria-label={c.name || `Colour ${k + 1}`} title={c.name || ''} style={`background:${c.swatch}`} onClick={() => { close(); c.fn(); }} />)}
          </div>
        ) : it.select ? (
          <label key={i} class="menu-sel"><span>{it.select}</span>
            <select class="field" value={it.value} onChange={e => { const v = e.target.value; close(); it.fn(v); }}>
              {it.options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </label>
        ) : it.head ? (
          <div key={i} class="menu-head" role="presentation">{it.head}</div>
        ) : (
          <button key={i} role="menuitem" class={`${it.danger ? 'danger' : ''} ${it.on ? 'on' : ''}`} onClick={() => { close(); it.fn({ clientX: m.x, clientY: m.y }); }}>
            {it.dot ? <i class="m-dot" style={`background:${it.dot}`} /> : it.icon && <Icon n={it.icon} s={16} />}<span>{it.label}</span>{it.on && <Icon n="check" s={14} />}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- drag and drop that works with touch (press and hold) and mouse ----------
// On touch, press and hold starts a drag. Holding and letting go without moving opens the item's menu
// (opts.hold), so the browser's own long-press menu is never used.
let dragging = false, lastPointer = 'mouse';
if (typeof window !== 'undefined') window.addEventListener('pointerdown', e => { lastPointer = e.pointerType; }, true);
export const touchLike = () => lastPointer !== 'mouse';
export const pointerKind = () => lastPointer;
export const isDragging = () => dragging;
export function beginDrag(e, opts) {
  if (e.button > 0 || e.target.closest('input,textarea,select,a,.no-drag')) return;
  const touch = e.pointerType !== 'mouse';
  const sx = e.clientX, sy = e.clientY;
  let started = false, ghost = null, target = null, timer = null, lx = sx, ly = sy, far = 0;
  const clear = () => { if (target) target.el.classList.remove('drop-before', 'drop-after', 'drop-in'); target = null; };
  const place = () => { ghost.style.transform = `translate(${lx + 14}px, ${ly + 10}px)`; };
  const start = () => {
    started = true;
    dragging = true;
    try { navigator.vibrate?.(8); } catch {}
    ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.textContent = opts.label;
    document.body.appendChild(ghost);
    document.documentElement.classList.add('dragging');
    place();
  };
  const move = ev => {
    lx = ev.clientX; ly = ev.clientY;
    far = Math.max(far, Math.hypot(lx - sx, ly - sy));
    if (!started) {
      const d = Math.hypot(lx - sx, ly - sy);
      if (touch) { if (d > 10) stop(); return; }
      if (d < 6) return;
      start();
    }
    place();
    clear();
    const t = opts.find(lx, ly);
    if (t) { target = t; t.el.classList.add('drop-' + t.pos); }
    const sc = opts.scroller?.();
    if (sc) { const r = sc.getBoundingClientRect(); if (ly < r.top + 44) sc.scrollTop -= 14; else if (ly > r.bottom - 44) sc.scrollTop += 14; }
  };
  const tm = ev => { if (started) ev.preventDefault(); };
  function stop() {
    clearTimeout(timer);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', stop);
    window.removeEventListener('touchmove', tm);
    ghost?.remove();
    document.documentElement.classList.remove('dragging');
    clear();
    if (started) setTimeout(() => { dragging = false; }, 60);
  }
  function up() {
    const t = target, was = started;
    stop();
    if (was && touch && far < 12 && opts.hold) { opts.hold(sx, sy); return; }
    if (was && t) opts.drop(t);
  }
  if (touch) timer = setTimeout(start, 380);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', stop);
  window.addEventListener('touchmove', tm, { passive: false });
}

export function Seg({ value, options, onChange, label }) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map(o => (
        <button type="button" key={o.v} class={value === o.v ? 'on' : ''} aria-pressed={value === o.v} onClick={() => onChange(o.v)} title={o.title}>
          {o.icon && <Icon n={o.icon} s={16} />}{o.label && <span>{o.label}</span>}{o.cap && <span class="cap">{o.cap}</span>}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, hint }) {
  return (
    <label class="fld"><span class="fld-l">{label}</span>{children}{hint && <span class="fld-h">{hint}</span>}</label>
  );
}
export function Check({ label, checked, onChange, hint }) {
  return (
    <label class="chk"><input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} /><span>{label}{hint && <small>{hint}</small>}</span></label>
  );
}

// A text box that keeps what you are typing even if the screen redraws, and saves when you leave it
// (or press Enter, for one-line boxes). Use it where saving on every keystroke would be wasteful.
// A text box that saves a moment after you stop typing, when you leave it, and when Blot goes to the background,
// so nothing typed is lost if Android closes the app. While you are in it, changes from elsewhere never overwrite it.
// Give it a key per item (key={id}) when the same box shows different items, so each item's text goes to that item.
// A number you can change three ways: − and + , typing it in, or (with slider) dragging. Typing counts once you press
// Enter or leave the box; anything outside the limits goes to the nearest one.
export function Num({ label, value, onChange, min, max, step = 1, unit = '', digits = 0, slider, title, names }) {
  const [typed, setTyped] = useState(null);
  const now = useRef(value);
  now.current = value;
  const put = v => { v = Math.max(min, Math.min(max, +(+v).toFixed(Math.max(digits, 2)))); if (v !== now.current) { now.current = v; onChange(v); } };
  const done = () => { if (typed !== null) { const v = parseFloat(typed.replace(',', '.')); if (!isNaN(v)) put(v); setTyped(null); } };
  const nudge = d => put(Math.round((now.current + d * step) / step) * step);
  // holding − or + keeps going
  const hold = d => e => {
    if (e.button > 0) return;
    e.preventDefault(); // the text keeps its cursor and the on-screen keyboard stays as it is
    nudge(d);
    let t = setTimeout(function again() { nudge(d); t = setTimeout(again, 70); }, 450);
    const up = () => { clearTimeout(t); for (const x of ['pointerup', 'pointercancel', 'blur']) window.removeEventListener(x, up); };
    for (const x of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(x, up);
  };
  const key = d => e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nudge(d); } };
  const [less, more] = names || [`Less ${label.toLowerCase()}`, `More ${label.toLowerCase()}`];
  const shown = (+value).toFixed(digits);
  return (
    <div class="num-row" title={title}>
      <div><span>{label}{unit && <small class="muted"> ({unit})</small>}</span>
        <span class="num">
          <button type="button" aria-label={less} title={less} disabled={value <= min} onPointerDown={hold(-1)} onMouseDown={e => e.preventDefault()} onKeyDown={key(-1)} onContextMenu={e => e.preventDefault()}>−</button>
          <input type="text" inputMode="decimal" enterKeyHint="done" aria-label={`${label}: type a number`} value={typed ?? shown} onFocus={e => e.currentTarget.select()} onInput={e => setTyped(e.target.value)} onBlur={done}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); done(); e.currentTarget.select(); } else if (e.key === 'Escape' && typed !== null) { e.stopPropagation(); setTyped(null); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setTyped(null); nudge(e.key === 'ArrowUp' ? 1 : -1); } }} />
          <button type="button" aria-label={more} title={more} disabled={value >= max} onPointerDown={hold(1)} onMouseDown={e => e.preventDefault()} onKeyDown={key(1)} onContextMenu={e => e.preventDefault()}>+</button>
        </span>
      </div>
      {slider && <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onInput={e => put(+e.target.value)} />}
    </div>
  );
}

export function LiveInput({ value = '', onCommit, multiline, onKeyDown, delay = 800, ...rest }) {
  const [v, setV] = useState(value);
  const st = useRef({ focused: false, v: value, value, onCommit, t: 0 });
  st.current.value = value;
  st.current.onCommit = onCommit;
  useEffect(() => { if (!st.current.focused) { setV(value); st.current.v = value; } }, [value]);
  const commit = () => { const s = st.current; clearTimeout(s.t); s.t = 0; if (s.v !== s.value) { s.value = s.v; s.onCommit(s.v); } };
  useEffect(() => { const off = on('hide', commit); return () => { off(); if (st.current.focused || st.current.t) commit(); }; }, []);
  const Tag = multiline ? 'textarea' : 'input';
  return <Tag {...rest} value={v}
    onInput={e => { const s = st.current; setV(e.target.value); s.v = e.target.value; clearTimeout(s.t); s.t = setTimeout(commit, delay); rest.onInput?.(e); }}
    onFocus={() => { st.current.focused = true; }}
    onBlur={() => { st.current.focused = false; commit(); }}
    onKeyDown={e => { if (!multiline && e.key === 'Enter') e.target.blur(); onKeyDown?.(e); }} />;
}

// ---------- text boxes that grow with their text ----------
// Measuring a box makes the browser lay the page out again, so with hundreds of rows on screen, one at a time was very
// slow. All the boxes of one redraw are measured together, and a box whose text, width and font did not change is left alone.
let growing = null;
const sized = new WeakMap();
export function autosize(el) {
  if (!el) return;
  if (!growing) { growing = new Set(); queueMicrotask(autosizeNow); }
  growing.add(el);
}
export function autosizeNow() {
  const all = growing;
  growing = null;
  if (!all) return;
  const todo = [];
  for (const el of all) {
    if (!el.isConnected) continue;
    const w = el.clientWidth, sig = w + '|' + getComputedStyle(el).fontSize + '|' + (el.value || el.placeholder);
    if (w && sized.get(el) === sig) continue;
    todo.push(el);
    if (w) sized.set(el, sig); else sized.delete(el);
  }
  for (const el of todo) el.style.height = 'auto';
  const hs = todo.map(el => el.scrollHeight);
  todo.forEach((el, i) => { el.style.height = hs[i] + 'px'; });
}
