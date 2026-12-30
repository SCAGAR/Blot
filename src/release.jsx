// The release tracker. Top to bottom: where the book stands, what to post next, goals and the schedule (folded until you
// change them), then the chapters. A chapter's c.rel = { rr, rrDone, pat, patDone }: a date and a posted tick per site.
import { useState } from 'preact/hooks';
import { S, N, toast, closeDialog, touch, setMeta, select, wcOf, statusIndex, chapterStatus, chaptersIn, chapterName } from './store.js';
import { Icon, Btn, Dialog, Field, Check } from './ui.jsx';
import { fmtNum, fmtDate, dayKey, addDays, uid } from './util.js';
import { copyChapterRR } from './panels.jsx';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const asDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const dowOf = k => asDate(k).getDay();
const day = k => fmtDate(k, { weekday: 'short', month: 'short', day: 'numeric' });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// Royal Road and Patreon dates for each chapter. Posted chapters keep their dates. Before launch the schedule starts on
// launch day; once something is posted it carries on after the last posted chapter (or from today, if that is later),
// daily for the first chapters and then on the chosen weekdays.
export function planDates(list, sc, today) {
  const posted = list.some(r => r.rrDone);
  const postDay = (k, i) => i < sc.daily || !sc.days.length || sc.days.includes(dowOf(k));
  const slot = (k, i) => { for (let g = 0; g < 8 && !postDay(k, i); g++) k = addDays(k, 1); return k; };
  const rr = [];
  let k = null, from = '';
  list.forEach((r, i) => {
    if (r.rrDone) { rr.push(r.rr || ''); if (r.rr) k = addDays(r.rr, 1); return; }
    if (!posted && k === null) { if (!sc.start) { rr.push(r.rr || ''); return; } k = sc.start; from = k; rr.push(k); k = addDays(k, 1); return; }
    if (k === null || (posted && k < today)) k = today;
    k = slot(k, i);
    if (!from) from = k;
    rr.push(k);
    k = addDays(k, 1);
  });
  const pat = list.map((r, i) => {
    if (r.patDone || !(sc.ahead > 0)) return r.pat || '';
    let d = rr[Math.max(0, i - sc.ahead)] || '';
    if (posted && d && d < today) d = today;
    return d;
  });
  return { rr, pat, from: from || today };
}
// chapters whose day has come and that are not ticked as posted: the dot on the Release button
export function dueCount() {
  const p = S.p, today = dayKey(), rels = chaptersIn().map(id => N(id).rel || {});
  const pat = p.settings.sched?.ahead > 0 || rels.some(r => r.patDone);
  return rels.filter(r => !r.rrDone && ((r.rr && r.rr <= today) || (pat && !r.patDone && r.pat && r.pat <= today))).length;
}
// how a date sits against today: words, and whether it needs you
function when(k) {
  if (!k) return { text: 'No date yet', cls: 'none' };
  const n = Math.round((asDate(k) - asDate(dayKey())) / 864e5);
  return n < 0 ? { text: `${plural(-n, 'day')} late`, cls: 'late' } : n === 0 ? { text: 'today', cls: 'now' } : { text: n === 1 ? 'tomorrow' : `in ${n} days`, cls: '' };
}
const GOAL_KINDS = {
  ready: st => `chapters at “${st}” or beyond`,
  backlog: () => 'chapters in the backlog',
  patAhead: () => 'chapters on Patreon ahead of Royal Road',
  rr: () => 'chapters posted on Royal Road',
  pat: () => 'chapters posted on Patreon',
};
const GOAL_NAMES = { ready: 'Ready before launch', backlog: 'Backlog to keep', patAhead: 'Patreon lead', rr: 'Posted on Royal Road', pat: 'Posted on Patreon' };
const SITES = { rr: { name: 'Royal Road', date: 'rr', done: 'rrDone' }, pat: { name: 'Patreon', date: 'pat', done: 'patDone' } };

export function ReleaseDialog() {
  const p = S.p, st = p.settings, sc = st.sched, today = dayKey();
  const chs = chaptersIn().map(id => N(id));
  const li = statusIndex(st.launch.status);
  const isReady = c => li >= 0 && chapterStatus(c.id) >= li;
  const rel = c => c.rel || {};
  const num = new Map(chs.map((c, i) => [c.id, i + 1]));
  const onRR = chs.filter(c => rel(c).rrDone), onPat = chs.filter(c => rel(c).patDone), left = chs.filter(c => !rel(c).rrDone);
  const planned = !!sc.start || onRR.length > 0, usesPat = sc.ahead > 0 || onPat.length > 0;
  const [open, setOpen] = useState(''); // the chapter being changed
  const [part, setPart] = useState(planned ? '' : 'plan'); // which box is being changed: goals, plan
  const [all, setAll] = useState(false), [past, setPast] = useState(false);

  // every change made with a button can be taken back
  const change = (list, fn, msg, ms = 6000) => {
    const was = list.map(c => [c.id, c.rel ? { ...c.rel } : undefined]);
    for (const c of list) c.rel = fn(rel(c), c);
    touch();
    toast(msg, { ms, action: { label: 'Undo', fn: () => { for (const [id, r] of was) if (N(id)) N(id).rel = r; touch(); } } });
  };
  const setRel = (c, patch) => setMeta(c.id, { rel: { ...rel(c), ...patch } });
  const post = (c, site) => { const s = SITES[site]; change([c], r => ({ ...r, [s.done]: true, [s.date]: r[s.date] && r[s.date] <= today ? r[s.date] : today }), `“${c.title}” is marked as posted on ${s.name}.`); };
  const setSc = patch => { Object.assign(sc, patch); touch(); };
  const fill = () => {
    const plan = planDates(chs.map(rel), sc, today), kept = onRR.length, n = left.length;
    change(chs, (r, c) => ({ ...r, rr: plan.rr[num.get(c.id) - 1] || '', pat: plan.pat[num.get(c.id) - 1] || '' }),
      kept ? `Dates filled in for the ${plural(n, 'chapter')} not posted yet, carrying on from ${day(plan.from)}. Chapters already posted keep their dates.` : 'Dates filled in for every chapter.', 9000);
    setPart('');
  };

  const backlog = left.filter(isReady).length, patAhead = onPat.filter(c => !rel(c).rrDone).length;
  let runway = '', queued = 0; // how far the finished chapters, taken in order, carry the schedule
  for (const c of left) { if (!isReady(c)) break; queued++; if (rel(c).rr) runway = rel(c).rr; }
  if (!Array.isArray(st.goals) || !st.goals.length) st.goals = [{ id: 'launch', kind: 'ready', target: st.launch.target || 25 }];
  const goals = st.goals, counts = { ready: chs.filter(isReady).length, backlog, patAhead, rr: onRR.length, pat: onPat.length };
  const setGoal = (i, patch) => { Object.assign(goals[i], patch); touch(); };
  const launched = onRR.length > 0 || (sc.start && sc.start <= today);

  // where each chapter stands, one block each
  const stage = c => (rel(c).rrDone ? 'rr' : rel(c).patDone ? 'pat' : isReady(c) ? 'ready' : 'draft');
  const tally = { rr: 0, pat: 0, ready: 0, draft: 0 };
  for (const c of chs) tally[stage(c)]++;
  const STAGES = [['rr', 'on Royal Road'], ...(usesPat ? [['pat', 'only on Patreon so far']] : []), ['ready', 'finished, not posted'], ['draft', 'still being written']];
  const status = c => { const i = chapterStatus(c.id); return i >= 0 ? <span class="stamp" style={`color:${st.statuses[i].color}`}>{st.statuses[i].name}</span> : <span>No status</span>; };
  const go = c => { closeDialog(); select(c.id); };

  const next = site => {
    const s = SITES[site], c = chs.find(x => !rel(x)[s.done] && !(site === 'pat' && rel(x).rrDone));
    if (!c) return <section class={`rl-next ${site}`}><span class="rl-on">Next on {s.name}</span><p class="muted">{chs.length ? `Everything you have is on ${s.name}.` : 'Nothing yet.'}</p></section>;
    const k = rel(c)[s.date], w = when(k), ok = isReady(c);
    return (
      <section class={`rl-next ${site}`}>
        <span class="rl-on">Next on {s.name}</span>
        <p class="rl-when"><b>{k ? day(k) : w.text}</b>{k && <span class={w.cls}>{w.text}</span>}</p>
        <p class="rl-what"><button class="btn link" title="Open this chapter" onClick={() => go(c)}>{num.get(c.id)}. {chapterName(c.id)}</button><span>{fmtNum(wcOf(c.id))} words {status(c)}</span></p>
        {!ok && <p class="rl-warn">Not at “{st.launch.status}” yet.</p>}
        <p class="btn-row"><button class="btn" onClick={() => copyChapterRR(c.id, s.name)}><Icon n="copy" /><span>Copy the text</span></button>
          <button class={`btn ${ok ? 'primary' : ''}`} onClick={() => post(c, site)}><Icon n="check" /><span>Mark as posted</span></button></p>
      </section>
    );
  };
  const mark = (c, site) => {
    const s = SITES[site], r = rel(c), k = r[s.date], done = r[s.done], late = !done && k && k < today;
    return <span class={`rl-mark ${site} ${done ? 'done' : late ? 'late' : k ? '' : 'none'}`}><small>{s.name}</small>{done && <Icon n="check" s={14} />}{k ? (done ? fmtDate(k) : day(k)) : done ? 'Posted' : 'No date'}</span>;
  };
  const row = c => {
    const on = open === c.id, i = num.get(c.id), before = chs.slice(0, i).filter(x => !rel(x).rrDone);
    return (
      <li key={c.id} class={`rl-row ${stage(c)} ${on ? 'open' : ''}`}>
        <button class="rl-head" aria-expanded={on} onClick={() => setOpen(on ? '' : c.id)}>
          <span class="rl-n">{i}</span>
          <span class="rl-t"><b>{chapterName(c.id)}</b><small>{fmtNum(wcOf(c.id))} words {status(c)}</small></span>
          <span class="rl-marks">{mark(c, 'rr')}{usesPat && mark(c, 'pat')}</span>
          <Icon n="down" s={16} />
        </button>
        {on && <div class="rl-edit">
          {Object.entries(SITES).map(([k, s]) => (
            <div key={k}><Field label={s.name}><input type="date" class="field" value={rel(c)[s.date] || ''} aria-label={`${s.name} date`} onChange={e => setRel(c, { [s.date]: e.target.value })} /></Field>
              <Check label="Posted" checked={rel(c)[s.done]} onChange={v => setRel(c, { [s.done]: v })} /></div>
          ))}
          <p class="btn-row"><button class="btn" onClick={() => go(c)}><Icon n="doc" /><span>Open</span></button><button class="btn" onClick={() => copyChapterRR(c.id)}><Icon n="copy" /><span>Copy the text</span></button>
            {before.length > 1 && <button class="btn" onClick={() => change(before, r => ({ ...r, rrDone: true }), `${plural(before.length, 'chapter')} marked as posted on Royal Road.`)}>This and all before it are on Royal Road</button>}</p>
        </div>}
      </li>
    );
  };
  const shown = all ? left : left.slice(0, 10);
  const rule = [sc.start && !onRR.length ? `Launches ${day(sc.start)}.` : '',
    sc.daily > onRR.length || !sc.days.length ? `Daily${sc.days.length ? ` for the first ${plural(sc.daily, 'chapter')}, then` : ''}` : 'Posts on', sc.days.length ? sc.days.map(d => DOW[d]).join(', ') : ''].filter(Boolean).join(' ') + '.' + (sc.ahead > 0 ? ` Patreon is ${plural(sc.ahead, 'chapter')} ahead.` : '');

  return (
    <Dialog title="Release tracker" onClose={closeDialog} wide>
      {!chs.length ? <p class="muted">Add chapters to the Manuscript and they will show up here.</p> : <>
        <div class="rl-strip" role="img" aria-label={STAGES.map(([k, t]) => `${tally[k]} ${t}`).join(', ')}>{chs.map(c => <i key={c.id} class={stage(c)} title={`${num.get(c.id)}. ${chapterName(c.id)}`} />)}</div>
        <ul class="rl-key">{STAGES.map(([k, t]) => <li key={k}><i class={k} /><b>{tally[k]}</b> {t}</li>)}</ul>
        <p class="rl-sum"><b>{plural(backlog, 'chapter')} in the backlog</b>{runway ? `, enough to last through ${day(runway)}` : queued ? '' : backlog ? ', but the next one to post is not finished' : ': nothing finished is waiting to post'}.{onPat.length ? ` Patreon has ${plural(onPat.length, 'chapter')}, ${fmtNum(onPat.reduce((t, c) => t + wcOf(c.id), 0))} words, ${patAhead} ahead of Royal Road.` : ''}</p>
        <div class="rl-two">{next('rr')}{usesPat && next('pat')}</div>
      </>}

      <div class={`rl-two set ${part ? 'one' : ''}`}>
        <section>
          <h3>Goals<button class="btn" aria-expanded={part === 'goals'} onClick={() => setPart(part === 'goals' ? '' : 'goals')}>{part === 'goals' ? 'Done' : 'Edit'}</button></h3>
          {goals.map((g, gi) => {
            const k = GOAL_KINDS[g.kind] ? g.kind : 'ready', have = counts[k], met = have >= g.target;
            return (
              <div class={`pass goal-row ${met ? 'met' : ''}`} key={g.id}>
                <span><b>{have} of {g.target}</b> {GOAL_KINDS[k](st.launch.status)}{met ? ' ✓' : ''}</span>
                {part === 'goals' && <span class="goal-ed">
                  <select class="field" aria-label="What this goal counts" value={k} onChange={e => setGoal(gi, { kind: e.target.value })}>
                    {Object.keys(GOAL_KINDS).map(x => <option key={x} value={x}>{GOAL_NAMES[x]}</option>)}
                  </select>
                  <input class="field" type="number" min="1" aria-label="Target" value={g.target} onChange={e => setGoal(gi, { target: Math.max(1, +e.target.value || 1) })} />
                  <Btn icon="x" title="Remove this goal" disabled={goals.length < 2} onClick={() => { goals.splice(gi, 1); touch(); }} />
                </span>}
                <i class="bar big" style={`--v:${g.target ? Math.min(1, have / g.target) : 0}`} />
              </div>
            );
          })}
          {part === 'goals' && <>
            <p class="btn-row"><button class="btn" onClick={() => { goals.push({ id: uid(), kind: launched ? 'backlog' : 'ready', target: 10 }); touch(); }}><Icon n="plus" /><span>Add a goal</span></button></p>
            <Field label="A chapter is finished when all its scenes reach">
              <select class="field" value={st.launch.status} onChange={e => { st.launch.status = e.target.value; touch(); }}>{st.statuses.map(s => <option key={s.name}>{s.name}</option>)}</select>
            </Field>
          </>}
          {launched && goals.some(g => g.kind === 'ready') && <p><button class="btn link" onClick={() => { for (const g of goals) if (g.kind === 'ready') g.kind = 'backlog'; touch(); toast('Launch goal switched to a backlog goal.'); }}>You have launched. Track the backlog instead?</button></p>}
        </section>
        <section>
          <h3>Schedule<button class="btn" aria-expanded={part === 'plan'} onClick={() => setPart(part === 'plan' ? '' : 'plan')}>{part === 'plan' ? 'Done' : 'Edit'}</button></h3>
          {part === 'plan' ? <>
            {!planned && <p class="muted">Pick a launch day and Blot works out a date for every chapter.</p>}
            <div class="row3">
              <Field label="Launch day"><input class="field" type="date" value={sc.start} onChange={e => setSc({ start: e.target.value })} /></Field>
              <Field label="Post daily for the first"><span class="suffix"><input class="field" type="number" min="0" value={sc.daily} onChange={e => setSc({ daily: +e.target.value || 0 })} /><span>chapters</span></span></Field>
              <Field label="Patreon runs ahead by"><span class="suffix"><input class="field" type="number" min="0" value={sc.ahead} onChange={e => setSc({ ahead: +e.target.value || 0 })} /><span>chapters</span></span></Field>
            </div>
            <div class="dow"><span class="fld-l">Then post on</span>
              {DOW.map((d, i) => <button key={d} class={`tag ${sc.days.includes(i) ? 'on' : ''}`} aria-pressed={sc.days.includes(i)} onClick={() => setSc({ days: sc.days.includes(i) ? sc.days.filter(x => x !== i) : [...sc.days, i].sort() })}>{d}</button>)}</div>
          </> : <p>{planned ? rule : 'Not set yet.'}</p>}
          <p class="btn-row"><button class={`btn ${part === 'plan' ? 'primary' : ''}`} disabled={!planned || !left.length} onClick={fill} title="Gives every chapter not posted yet a date. Posted chapters keep theirs."><Icon n="calendar" /><span>Fill in dates</span></button></p>
        </section>
      </div>

      {left.length > 0 && <><h3>To post</h3><ol class="rl-list">{shown.map(row)}</ol></>}
      {left.length > 10 && <p><button class="btn link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${left.length}`}</button></p>}
      {onRR.length > 0 && <><h3><button class="rl-fold" aria-expanded={past} onClick={() => setPast(!past)}><Icon n="down" s={16} />On Royal Road<span class="muted">{plural(onRR.length, 'chapter')}</span></button></h3>{past && <ol class="rl-list">{[...onRR].reverse().map(row)}</ol>}</>}
    </Dialog>
  );
}
