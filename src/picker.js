// The list under every drop-down box. Android draws its own for a <select>, and a second tap on the box closes that
// one and opens it again with the same tap. This one closes, follows the theme, and works for every select in the app.
// The <select> itself stays: it holds the value, and choosing here sends the same change event.
let open = null; // { sel, box, at }
let pressed = null; // the select the finger or mouse went down on

const usable = el => el instanceof HTMLSelectElement && !el.disabled && !el.multiple && el.size < 2;
export const pickerOpen = () => !!open;
export function closePicker() {
  if (!open) return false;
  open.box.remove();
  open.sel.removeAttribute('aria-expanded');
  open = null;
  return true;
}

function place() {
  if (!open) return;
  const { sel, box } = open, r = sel.getBoundingClientRect();
  if (!sel.isConnected || !r.width || r.bottom < 0 || r.top > innerHeight) { closePicker(); return; }
  const under = innerHeight - r.bottom - 12, over = r.top - 12, up = under < Math.min(box.scrollHeight, 260) && over > under;
  box.style.minWidth = r.width + 'px';
  box.style.maxHeight = Math.max(120, Math.min(440, up ? over : under)) + 'px';
  box.style.left = Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8)) + 'px';
  box.style.top = up ? '' : r.bottom + 4 + 'px';
  box.style.bottom = up ? innerHeight - r.top + 4 + 'px' : '';
}

function light(i) {
  const all = [...open.box.querySelectorAll('[role=option]')];
  if (!all.length) return;
  open.at = Math.max(0, Math.min(all.length - 1, i));
  all.forEach((b, k) => b.classList.toggle('at', k === open.at));
  const b = all[open.at], v = open.box;
  if (b.offsetTop < v.scrollTop) v.scrollTop = b.offsetTop - 4;
  else if (b.offsetTop + b.offsetHeight > v.scrollTop + v.clientHeight) v.scrollTop = b.offsetTop + b.offsetHeight - v.clientHeight + 4;
}

function choose(o) {
  const { sel } = open, now = sel.value;
  closePicker();
  if (!sel.isConnected || o.value === now) return;
  sel.value = o.value;
  sel.dispatchEvent(new Event('input', { bubbles: true }));
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}

function show(sel) {
  closePicker();
  const box = document.createElement('div');
  box.className = 'picker';
  box.setAttribute('role', 'listbox');
  let group = null, at = 0, n = 0;
  for (const o of sel.options) {
    if (o.hidden) continue;
    const g = o.parentElement.tagName === 'OPTGROUP' ? o.parentElement : null;
    if (g && g !== group) { const h = document.createElement('div'); h.className = 'menu-head'; h.textContent = g.label; box.append(h); }
    group = g;
    if (o.disabled) continue;
    const b = document.createElement('button');
    b.type = 'button'; b.tabIndex = -1;
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(o.selected));
    b.textContent = o.textContent;
    if (o.selected) { b.className = 'on'; at = n; }
    n++;
    b.onclick = () => choose(o);
    box.append(b);
  }
  box.onmousedown = e => e.preventDefault(); // the box keeps the focus
  document.body.append(box);
  open = { sel, box, at };
  sel.setAttribute('aria-expanded', 'true');
  place();
  light(at);
}

let typed = '', typedAt = 0;
function keys(e) {
  if (!open) {
    if (usable(e.target) && !e.ctrlKey && !e.metaKey && (e.key === ' ' || e.key === 'Enter' || e.key === 'F4' || (e.altKey && /^Arrow(Up|Down)$/.test(e.key)))) { e.preventDefault(); e.stopPropagation(); show(e.target); }
    return;
  }
  if (e.key === 'Tab') { closePicker(); return; }
  if (e.ctrlKey || e.metaKey) return;
  const all = [...open.box.querySelectorAll('[role=option]')], k = e.key;
  e.preventDefault(); e.stopPropagation();
  if (k === 'Escape' || k === 'F4' || (e.altKey && k === 'ArrowUp')) closePicker();
  else if (k === 'ArrowDown') light(open.at + 1);
  else if (k === 'ArrowUp') light(open.at - 1);
  else if (k === 'Home') light(0);
  else if (k === 'End') light(all.length - 1);
  else if (k === 'Enter' || k === ' ') all[open.at]?.click();
  else if (k.length === 1) {
    typed = Date.now() - typedAt < 800 ? typed + k.toLowerCase() : k.toLowerCase();
    typedAt = Date.now();
    const i = all.findIndex(b => b.textContent.trim().toLowerCase().startsWith(typed));
    if (i >= 0) light(i);
  }
}

export function startPicker() {
  window.addEventListener('pointerdown', e => {
    pressed = usable(e.target) ? e.target : null;
    if (!open || open.box.contains(e.target) || e.target === open.sel) return;
    closePicker();
    // a tap beside a window or menu only closes the list, not what is under it
    if (e.target.matches?.('.overlay, .menu-catch')) e.stopPropagation();
  }, true);
  // stops the browser's own list; the click that follows opens or closes ours
  window.addEventListener('mousedown', e => { if (e.button === 0 && usable(e.target)) { e.preventDefault(); e.target.focus({ preventScroll: true }); } }, true);
  window.addEventListener('click', e => {
    if (!usable(e.target) || pressed !== e.target) return; // a tap on a box's name also "clicks" the box
    pressed = null;
    if (open?.sel === e.target) closePicker(); else show(e.target);
  }, true);
  window.addEventListener('keydown', keys, true);
  window.addEventListener('scroll', e => { if (open && !open.box.contains(e.target)) place(); }, true);
  window.addEventListener('resize', place);
  window.addEventListener('blur', closePicker);
}
