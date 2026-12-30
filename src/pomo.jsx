// A small pomodoro for focus mode: a ring at the top right that empties as the time goes. Tap it to start or pause.
// It is there unless turned off, with its name beside it until it has been started once.
// What is kept is the time it ends, not a count, so a sleeping tablet, a reload or a closed app cannot put it out.
// Settings are per device in prefs.pomo = { on, work, brk, chime }, the run in prefs.pomoRun = { phase, end, left, done, day, held }:
// end is when a running phase ends (0 when paused), left what remains of a paused one, both in ms (left null: not begun,
// so the whole length, whatever it is set to).
import { useEffect, useState } from 'preact/hooks';
import { S, setPref, emit, toast, togglePause } from './store.js';
import { Icon, Check, Num, keepFocus } from './ui.jsx';
import { dayKey } from './util.js';

const MIN = 60000;
export const pomoSet = () => ({ on: true, work: 25, brk: 5, chime: true, ...S.prefs.pomo });
const long = n => n > 0 && n % 4 === 0; // every fourth break is three times as long
export const phaseMs = (phase, done) => { const p = pomoSet(); return (phase === 'work' ? p.work : long(done) ? p.brk * 3 : p.brk) * MIN; };
const fresh = (done, held) => ({ phase: 'work', end: 0, left: null, done, day: dayKey(), held });
// The editing timer rests with you. A break pauses it (held remembers that the break did), and the next round of work
// carries on with it. One you paused or resumed yourself is left as you put it.
const rest = r => { if (S.mode === 'edit' && S.session && !S.session.paused) { togglePause(); return true; } return !!r.held; };
const wake = r => { if (r.held && S.mode === 'edit' && S.session?.paused) togglePause(); };
export function pomoRun() {
  const r = S.prefs.pomoRun;
  if (!r) return fresh(0);
  return !r.end && r.phase === 'work' && r.day !== dayKey() ? fresh(0) : r; // the count starts over each day
}
export const pomoLeft = (r = pomoRun(), now = Date.now()) => Math.max(0, r.end ? r.end - now : r.left ?? phaseMs(r.phase, r.done));

let ac = null;
function chime(up) {
  if (!pomoSet().chime || !ac) return;
  try {
    ac.resume?.();
    (up ? [523.25, 783.99] : [783.99, 523.25]).forEach((f, i) => {
      const t = ac.currentTime + 0.05 + i * 0.42, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0004, t + 1.9);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 2);
    });
  } catch { /* no sound on this device */ }
}
export function pomoToggle() {
  const r = pomoRun(), now = Date.now();
  try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.(); } catch { /* no sound on this device */ }
  S.ui.pomoSay = '';
  if (!r.end && r.phase === 'work') wake(r);
  setPref('pomoRun', r.end ? { ...r, end: 0, left: pomoLeft(r, now) } : { ...r, end: now + pomoLeft(r, now), left: 0, day: dayKey(), held: r.phase === 'break' && r.held });
}
export const pomoReset = () => { const r = pomoRun(); setPref('pomoRun', fresh(r.done, r.held)); };
export function pomoSkip() {
  const r = pomoRun();
  S.ui.pomoSay = '';
  if (r.phase === 'break') setPref('pomoRun', fresh(r.done, r.held));
  else setPref('pomoRun', { phase: 'break', end: Date.now() + phaseMs('break', r.done || 1), left: 0, done: r.done, day: dayKey(), held: rest(r) });
}
// a phase that has run out: work goes straight on to the break; after the break it waits for you
export function pomoCheck(now = Date.now()) {
  const r = pomoRun();
  if (!r.end || now < r.end) return false;
  const seen = now - r.end < 5000; // not when it ran out while the app was closed or asleep
  let next, msg;
  if (r.phase === 'work') {
    const done = r.done + 1, end = r.end + phaseMs('break', done);
    next = end > now ? { phase: 'break', end, left: 0, done, day: dayKey(), held: rest(r) } : fresh(done);
    msg = long(done) ? 'Four done. Take a longer break.' : 'Time for a break.';
  } else { next = fresh(r.done, r.held); msg = 'Break over. Ready when you are.'; }
  setPref('pomoRun', next);
  if (seen) { chime(next.phase === 'work'); if (S.ui.focus) { S.ui.pomoSay = msg; emit(); setTimeout(() => { if (S.ui.pomoSay === msg) { S.ui.pomoSay = ''; emit(); } }, 9000); } else toast(msg); }
  return true;
}
export function Pomo() {
  const p = pomoSet(), r = pomoRun(), shown = p.on && S.ui.focus, [, tick] = useState(0);
  useEffect(() => {
    if (!p.on || !r.end) return;
    const go = () => { if (!pomoCheck() && shown) tick(x => x + 1); };
    go();
    const t = setInterval(go, 1000);
    document.addEventListener('visibilitychange', go);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', go); };
  }, [p.on, r.end, shown]);
  if (!shown) return null;
  const left = pomoLeft(r), all = phaseMs(r.phase, r.done || 1), part = Math.max(0, Math.min(1, left / all)), begun = !r.end && left < all;
  const s = Math.ceil(left / 1000), exact = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, C = 2 * Math.PI * 10;
  // whole minutes while it runs, so nothing flickers at the edge of your eye; the last minute and a pause show seconds
  const text = r.end && s > 60 ? `${Math.ceil(s / 60)}` : exact, what = r.phase === 'work' ? 'Writing' : 'Break';
  return (
    <div class={`pomo ${r.phase} ${r.end ? 'going' : 'held'}`}>
      {S.ui.pomoSay && <span class="pomo-say" role="status">{S.ui.pomoSay}</span>}
      {begun && <button class="pomo-x" title="Start this one over" aria-label="Start this one over" {...keepFocus} onClick={pomoReset}><Icon n="undo" s={15} /></button>}
      {(begun || r.phase === 'break') && <button class="pomo-x" title={r.phase === 'work' ? 'Skip to the break' : 'Skip the break'} aria-label={r.phase === 'work' ? 'Skip to the break' : 'Skip the break'} {...keepFocus} onClick={pomoSkip}><Icon n="skip" s={15} /></button>}
      <button class="pomo-main" title={`${what}: ${exact} left. Tap to ${r.end ? 'pause' : 'start'}.`} aria-label={`Pomodoro, ${what.toLowerCase()}: ${exact} left. ${r.end ? 'Pause' : 'Start'}`} {...keepFocus} onClick={pomoToggle}>
        {!S.prefs.pomoRun && <span class="pomo-name">Pomodoro</span>}<span class="pomo-t">{text}</span>
        <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="10" class="pr-bg" /><circle cx="13" cy="13" r="10" class="pr" stroke-dasharray={C} stroke-dashoffset={C * (1 - part)} transform="rotate(-90 13 13)" />{r.end ? <path class="pr-in" d="M10.500 9.500v7M15.500 9.500v7" /> : <path class="pr-in go" d="M11 9.200l5.800 3.800-5.800 3.800z" />}</svg>
      </button>
    </div>
  );
}
// its settings, in the focus mode box
export function PomoSettings() {
  const p = pomoSet(), r = pomoRun();
  const set = (k, v) => {
    setPref('pomo', { ...p, [k]: v });
    if (k === 'on' && !v) setPref('pomoRun', fresh(r.done));
  };
  return <>
    <button class={`btn ${p.on ? 'on' : ''}`} aria-pressed={p.on} title="A small timer at the top right: write for a while, then take a short break" {...keepFocus} onClick={() => set('on', !p.on)}><Icon n="clock" /><span>Pomodoro</span></button>
    {p.on && <><Num label="Write for" unit="min" value={p.work} min={1} max={180} step={5} onChange={v => set('work', v)} /><Num label="Break" unit="min" value={p.brk} min={1} max={60} onChange={v => set('brk', v)} /><Check label="Chime" checked={p.chime} onChange={v => set('chime', v)} /></>}
  </>;
}
