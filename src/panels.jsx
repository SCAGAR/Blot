// Corkboard, trash, and the dialogs: stats, release tracker, compile, settings, projects.
import { useEffect, useRef, useState } from 'preact/hooks';
import { db } from './db.js';
import { VERSION, NEWS } from './version.js';
import {
  S, N, emit, toast, ask, closeDialog, setPref, touch, setMeta, select, addNode, moveNode, restoreNode, purgeNode, emptyTrash,
  wcOf, docsUnder, rootOf, isRoot, dayStats, streak, passProgress, newPass, statusIndex, chapterStatus, chaptersIn, chapterName, partsAbove,
  createProject, openProject, deleteProject, flush, sessionActive, discardSession, trimSession, parkedTime, finishEditing, fire, listSnaps,
} from './store.js';
import { Icon, Blot, Btn, Seg, Dialog, Field, Check, beginDrag, LiveInput, Num } from './ui.jsx';
import { Guide } from './guide.jsx';
import { fmtNum, fmtDur, fmtDate, fmtTime, dayKey, addDays, saveBlob, safeName, uid } from './util.js';
import { compileItems, toMarkdown, toText, toHtml, htmlDocument, toDocx, toEpub, copyRich } from './io.js';
import { pickAndImportFiles, pickAndImportFolder, toScriv } from './convert.js';
import { partOf, partById, actColor } from './story.js';
import { fsOK, pickFolder, linkFolder, openFolderProject, unlinkFolder, syncNow, backupNow, setBackupFolder, restoreZip, shareProject, keepDaily, keepBackups } from './sync.js';

// ---------- corkboard ----------
export function Corkboard({ id }) {
  const n = N(id), p = S.p;
  const grid = useRef();
  if (!n || n.type !== 'folder') return null;
  const target = n.parent === 'manuscript' ? p.settings.chapterTarget : 0;
  const drag = (e, cid) => beginDrag(e, {
    label: N(cid).title, scroller: () => grid.current,
    find(x, y) {
      const el = document.elementFromPoint(x, y)?.closest('.card[data-cid]');
      if (!el || el.dataset.cid === cid) return null;
      const r = el.getBoundingClientRect();
      return { el, pos: x < r.left + r.width / 2 ? 'before' : 'after', tid: el.dataset.cid };
    },
    drop({ pos, tid }) { const i = n.children.indexOf(tid); moveNode(cid, id, pos === 'before' ? i : i + 1); },
  });
  return (
    <div class="cork" ref={grid}>
      <header class="cork-head">
        <h1>{n.title}</h1>
        <p class="muted">{n.children.length} card{n.children.length === 1 ? '' : 's'}, {fmtNum(wcOf(id))} words{target ? ` of a ${fmtNum(target)} target` : ''}</p>
      </header>
      <div class="cards">
        {n.children.map((cid, i) => {
          const c = N(cid);
          const lab = c.label && p.settings.labels.find(l => l.name === c.label);
          const stat = c.status && p.settings.statuses.find(s => s.name === c.status);
          return (
            <article class={`card ${c.type}`} key={cid} data-cid={cid} style={lab ? `--lab:${lab.color}` : ''}>
              <header onPointerDown={e => drag(e, cid)} onClick={() => select(cid)} title="Open. Press and hold to move.">
                <span class="c-num">{i + 1}</span><b>{c.title}</b>{c.type === 'folder' && <Icon n="folder" s={15} />}
              </header>
              <LiveInput multiline key={cid + ':syn'} class="c-syn" value={c.synopsis || ''} placeholder="What happens here?" aria-label={`Synopsis for ${c.title}`} onCommit={v => setMeta(cid, { synopsis: v })} />
              <footer>
                <span>{fmtNum(wcOf(cid))} words{c.pov ? `, ${c.pov}` : ''}</span>
                {(() => { const pt = partById(partOf(cid)); return pt ? <span class="c-part"><i style={`background:${actColor(pt)}`} />{pt.text || 'Untitled arc'}</span> : null; })()}
                {stat && <span class="stamp" style={`color:${stat.color}`}>{stat.name}</span>}
              </footer>
            </article>
          );
        })}
        <button class="card add" onClick={() => addNode(id, isRoot(id) && id === 'manuscript' ? 'folder' : 'doc', { title: isRoot(id) && id === 'manuscript' ? `Chapter ${n.children.length + 1}` : undefined })}>
          <Icon n="plus" s={22} /><span>{id === 'manuscript' ? 'Add a chapter' : 'Add a scene'}</span>
        </button>
      </div>
    </div>
  );
}

export function TrashView() {
  const kids = N('trash').children;
  const purge = async id => { if (await ask({ title: `Delete “${N(id).title}” forever?`, ok: 'Delete forever', danger: true })) purgeNode(id); };
  const empty = async () => { if (await ask({ title: 'Empty the trash?', body: `${kids.length} item${kids.length > 1 ? 's' : ''} will be deleted forever.`, ok: 'Empty trash', danger: true })) emptyTrash(); };
  return (
    <div class="cork">
      <header class="cork-head">
        <h1>Trash</h1>
        <p class="muted">{kids.length ? 'Deleted scenes stay here, with their text, until you empty the trash.' : 'Nothing in the trash.'}</p>
      </header>
      <div class="list">
        {kids.map(id => {
          const c = N(id);
          return (
            <div class="l-row" key={id}>
              <Icon n={c.type === 'folder' ? 'folder' : 'doc'} /><b>{c.title}</b><span class="muted">{fmtNum(wcOf(id))} words</span><span class="spacer" />
              <button class="btn" onClick={() => restoreNode(id)}>Restore</button>
              <button class="btn danger" onClick={() => purge(id)}>Delete forever</button>
            </div>
          );
        })}
      </div>
      {kids.length > 0 && <p><button class="btn danger" onClick={empty}><Icon n="trash" /><span>Empty trash</span></button></p>}
    </div>
  );
}

// ---------- stats ----------
// One measure per chart: words and minutes never share an axis.
function BarChart({ title, days, value, unit, goal, color }) {
  const [hover, setHover] = useState(-1);
  const W = 640, H = 150, L = 44, R = 8, T = 10, B = 22;
  const vals = days.map(d => Math.max(0, value(d)));
  const raw = Math.max(goal || 0, ...vals, 4);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const max = [1, 2, 2.5, 5, 10].map(m => m * mag).find(m => m >= raw) || raw;
  const slot = (W - L - R) / days.length, bw = Math.min(14, slot - 4);
  const y = v => T + (H - T - B) * (1 - v / max);
  const bar = (v, i) => {
    const x = L + i * slot + (slot - bw) / 2, top = y(v), r = Math.min(3, (H - B - top) / 2);
    return `M${x} ${H - B}V${top + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${H - B}z`;
  };
  const h = hover >= 0 ? days[hover] : null;
  return (
    <figure class="chart">
      <figcaption>{title}</figcaption>
      <div class="chart-box" onPointerLeave={() => setHover(-1)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}, last ${days.length} days`}>
          {[0, 0.5, 1].map(f => (
            <g key={f}><line class="grid" x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} /><text class="tick" x={L - 6} y={y(max * f) + 4} text-anchor="end">{fmtNum(Math.round(max * f))}</text></g>
          ))}
          {goal > 0 && <g><line class="goal" x1={L} x2={W - R} y1={y(goal)} y2={y(goal)} /><text class="tick" x={W - R} y={y(goal) - 4} text-anchor="end">goal {fmtNum(goal)}</text></g>}
          {vals.map((v, i) => v > 0 && <path key={i} d={bar(v, i)} fill={color} opacity={hover < 0 || hover === i ? 1 : 0.45} />)}
          {days.map((d, i) => (i % 7 === days.length % 7 - 1 || i === days.length - 1) && (
            <text key={d.k} class="tick" x={L + i * slot + slot / 2} y={H - 6} text-anchor="middle">{i === days.length - 1 ? 'Today' : fmtDate(d.k)}</text>
          ))}
          {days.map((d, i) => <rect key={d.k} x={L + i * slot} y={T} width={slot} height={H - T - B} fill="transparent" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} />)}
        </svg>
        {h && <div class="tip" style={`left:${((L + hover * slot + slot / 2) / W) * 100}%`}><b>{fmtNum(Math.round(vals[hover]))} {unit}</b><span>{fmtDate(h.k, { weekday: 'short', month: 'short', day: 'numeric' })}</span></div>}
      </div>
    </figure>
  );
}

export function StatsDialog() {
  const p = S.p, map = dayStats(), today = dayKey();
  const [table, setTable] = useState(false);
  const days = [];
  for (let i = 29; i >= 0; i--) { const k = addDays(today, -i); days.push({ k, written: 0, writeMs: 0, editMs: 0, covered: 0, ...(map[k] || {}) }); }
  const t = days[29];
  const week = days.slice(-7).reduce((s, d) => s + Math.max(0, d.written), 0);
  const pass = passProgress();
  const goal = p.settings.dailyGoal;
  const [allSess, setAllSess] = useState(false);
  const [edit, setEdit] = useState(null);
  const sessions = [...p.sessions].reverse().slice(0, allSess ? 500 : 12);
  const live = S.session || S.parked, isParked = !S.session && !!S.parked;
  const liveTime = () => (isParked ? parkedTime() : sessionActive());
  const liveDiscard = async () => {
    if (!await ask({ title: 'Throw away the session in progress?', body: 'Its time and words will not be counted. Your text is not touched.', ok: 'Discard it', danger: true })) return;
    discardSession();
  };
  const saveEdit = () => {
    const rec = p.sessions.find(x => x.id === edit.id);
    if (rec) {
      rec.active = Math.max(0, Math.round((+edit.min || 0) * 60000));
      if (rec.type === 'write') { rec.words = Math.round(+edit.words || 0); rec.added = Math.max(0, rec.words); rec.cut = Math.max(0, -rec.words); }
      else rec.covered = Math.max(0, Math.round(+edit.words || 0));
      rec.mod = Date.now(); // the newer copy wins on the other device
      touch('light');
      fire('sessions');
    }
    setEdit(null);
  };
  const delSess = async s => { if (await ask({ title: 'Remove this session?', body: 'It disappears from your stats and streak. Your text is not touched.', ok: 'Remove it', danger: true })) { p.sessions = p.sessions.filter(x => x.id !== s.id); p.sessionsGone = [...(p.sessionsGone || []), s.id]; setEdit(null); touch('light'); fire('sessions'); } };
  const startPass = async () => {
    const name = await ask({ title: 'Start a new edit pass', body: 'Progress through the draft starts again from zero. Past sessions stay in your history.', input: true, value: `Edit pass ${(parseInt(p.pass.name.match(/\d+/)?.[0] || '1', 10) || 1) + 1}`, ok: 'Start pass' });
    if (name) newPass(name);
  };
  return (
    <Dialog title="Writing stats" onClose={closeDialog} wide>
      <div class="figs">
        <div><b class="with-blot"><Blot s={30} fill={goal ? Math.max(0, t.written) / goal : 0} />{fmtNum(Math.max(0, t.written))}</b><span>words today{goal ? `, goal ${fmtNum(goal)}` : ''}</span></div>
        <div><b>{streak(map)}</b><span>day streak of writing or editing</span></div>
        <div><b>{fmtNum(week)}</b><span>words in the last 7 days</span></div>
        <div><b>{fmtNum(wcOf('manuscript'))}</b><span>words in the manuscript</span></div>
      </div>
      {table ? (
        <table class="tbl">
          <thead><tr><th>Day</th><th>Words written</th><th>Time editing</th><th>Words edited through</th></tr></thead>
          <tbody>{[...days].reverse().filter(d => d.written || d.editMs).map(d => (
            <tr key={d.k}><td>{fmtDate(d.k, { weekday: 'short', month: 'short', day: 'numeric' })}</td><td>{fmtNum(d.written)}</td><td>{d.editMs ? fmtDur(d.editMs) : ''}</td><td>{d.covered ? fmtNum(d.covered) : ''}</td></tr>
          ))}</tbody>
        </table>
      ) : (
        <>
          <BarChart title="Words written per day" days={days} value={d => d.written} unit="words" goal={goal} color="var(--c1)" />
          <BarChart title="Minutes spent editing per day" days={days} value={d => d.editMs / 60000} unit="min editing" color="var(--c2)" />
        </>
      )}
      <p><button class="btn link" onClick={() => setTable(!table)}>{table ? 'Show as charts' : 'Show as a table'}</button></p>

      <h3>{p.pass.name}</h3>
      <div class="pass">
        <i class="bar big" style={`--v:${pass.total ? pass.got / pass.total : 0}`} />
        <span><b>{pass.total ? Math.round(100 * pass.got / pass.total) : 0}%</b> of the draft edited, {fmtNum(pass.got)} of {fmtNum(pass.total)} words</span>
        <button class="btn" onClick={startPass}>Start a new pass</button>
      </div>
      <p class="muted small">Turn on Editing at the top of the window to track a pass. A scene counts up to the furthest point your cursor reached, or fully once you mark it done.</p>

      <h3>Goals</h3>
      <div class="row2">
        <Field label="Words per day"><input class="field" type="number" min="0" step="50" value={goal} onChange={e => { p.settings.dailyGoal = +e.target.value || 0; touch(); }} /></Field>
        <Field label="Words per chapter"><input class="field" type="number" min="0" step="100" value={p.settings.chapterTarget} onChange={e => { p.settings.chapterTarget = +e.target.value || 0; touch(); }} /></Field>
      </div>

      <h3>Sessions</h3>
      {live && (
        <p class="live-sess">
          <b>In progress:</b> {live.type === 'write' ? 'writing' : isParked ? 'editing, paused' : 'editing'}, {fmtDur(liveTime())} so far.
          {' '}<button class="btn" onClick={async () => { const m = await ask({ title: 'Trim the running timer', body: 'How many minutes should this session count for?', input: true, value: String(Math.round(liveTime() / 60000)), ok: 'Set time' }); if (m != null && m !== '' && !isNaN(+m)) trimSession(Math.max(0, +m) * 60000); }}>Trim the time</button>
          {live.type === 'edit' && <>{' '}<button class="btn" onClick={() => { closeDialog(); finishEditing(); }}>Finish it</button></>}
          {' '}<button class="btn" onClick={liveDiscard}>Discard it</button>
        </p>
      )}
      {!sessions.length && !live && <p class="muted">No sessions yet. Start typing in a scene and Blot begins counting.</p>}
      {sessions.length > 0 && (
        <table class="tbl">
          <thead><tr><th>When</th><th>Kind</th><th>Time</th><th>Result</th><th /></tr></thead>
          <tbody>{sessions.map(s => edit && edit.id === s.id ? (
            <tr key={s.id} class="editing"><td>{fmtTime(s.start)}</td><td>{s.type === 'write' ? 'Writing' : 'Editing'}</td>
              <td><span class="suffix"><input class="field" type="number" min="0" step="1" value={edit.min} aria-label="Minutes" onInput={e => setEdit({ ...edit, min: e.target.value })} /><span>min</span></span></td>
              <td><span class="suffix"><input class="field" type="number" step="1" value={edit.words} aria-label={s.type === 'write' ? 'Words written' : 'Words edited through'} onInput={e => setEdit({ ...edit, words: e.target.value })} /><span>{s.type === 'write' ? 'words' : 'edited through'}</span></span></td>
              <td class="acts"><button class="btn primary" onClick={saveEdit}>Save</button><button class="btn" onClick={() => setEdit(null)}>Cancel</button><button class="btn danger" onClick={() => delSess(s)}>Remove</button></td></tr>
          ) : (
            <tr key={s.id}><td>{fmtTime(s.start)}</td><td>{s.type === 'write' ? 'Writing' : 'Editing'}</td><td>{fmtDur(s.active)}</td>
              <td>{s.type === 'write' ? `${fmtNum(s.words)} words` : `${fmtNum(s.covered || 0)} words edited through, ${s.words > 0 ? '+' : ''}${fmtNum(s.words)} net`}</td>
              <td class="acts"><button class="btn" onClick={() => setEdit({ id: s.id, min: String(Math.round(s.active / 6000) / 10), words: String(s.type === 'write' ? s.words : s.covered || 0) })}>Edit</button></td></tr>
          ))}</tbody>
        </table>
      )}
      {p.sessions.length > 12 && <p><button class="btn link" onClick={() => setAllSess(!allSess)}>{allSess ? 'Show fewer' : `Show all ${p.sessions.length} sessions`}</button></p>}
    </Dialog>
  );
}

// ---------- release tracker ----------
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dowOf = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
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
const GOAL_KINDS = {
  ready: st => `chapters at “${st}” or beyond`,
  backlog: () => 'chapters in the backlog (finished, not yet on Royal Road)',
  patAhead: () => 'chapters on Patreon ahead of Royal Road',
  rr: () => 'chapters posted on Royal Road',
  pat: () => 'chapters posted on Patreon',
};
const GOAL_NAMES = { ready: 'Ready before launch', backlog: 'Backlog to keep', patAhead: 'Patreon lead', rr: 'Posted on Royal Road', pat: 'Posted on Patreon' };

export function ReleaseDialog() {
  const p = S.p, st = p.settings, sc = st.sched;
  const chs = chaptersIn().map(id => N(id));
  const li = statusIndex(st.launch.status);
  const isReady = c => li >= 0 && chapterStatus(c.id) >= li;
  const readyN = chs.filter(isReady).length;
  const rel = c => c.rel || {};
  const setRel = (c, patch) => setMeta(c.id, { rel: { ...rel(c), ...patch } });
  const setSc = patch => { Object.assign(sc, patch); touch(); };
  const fill = () => {
    const plan = planDates(chs.map(rel), sc, dayKey());
    let n = 0;
    chs.forEach((c, i) => { const r = rel(c); if (!r.rrDone) n++; c.rel = { ...r, rr: plan.rr[i] || '', pat: plan.pat[i] || '' }; });
    touch();
    const kept = chs.length - n;
    toast(kept ? `Dates filled in for the ${n} chapter${n === 1 ? '' : 's'} not posted yet, carrying on from ${fmtDate(plan.from, { weekday: 'short', month: 'short', day: 'numeric' })}. Chapters already posted keep their dates.` : 'Dates filled in for every chapter.', { ms: 8000 });
  };
  // how far the finished, unposted chapters carry the schedule
  let runway = '', queued = 0;
  for (const c of chs) { if (rel(c).rrDone) continue; if (!isReady(c)) break; queued++; if (rel(c).rr) runway = rel(c).rr; }
  const backlog = chs.filter(c => isReady(c) && !rel(c).rrDone).length;
  const onRR = chs.filter(c => rel(c).rrDone).length, onPat = chs.filter(c => rel(c).patDone).length;
  const patAhead = chs.filter(c => rel(c).patDone && !rel(c).rrDone).length;
  // goals: before launch, chapters ready; after it, usually a backlog to keep or a Patreon lead
  if (!Array.isArray(st.goals) || !st.goals.length) st.goals = [{ id: 'launch', kind: 'ready', target: st.launch.target || 25 }];
  const goals = st.goals;
  const counts = { ready: readyN, backlog, patAhead, rr: onRR, pat: onPat };
  const setGoal = (i, patch) => { Object.assign(goals[i], patch); touch(); };
  const launched = onRR > 0 || (sc.start && sc.start <= dayKey());
  const patWords = chs.filter(c => rel(c).patDone).reduce((t, c) => t + wcOf(c.id), 0);
  return (
    <Dialog title="Release tracker" onClose={closeDialog} wide>
      <div class="figs">
        <div><b>{backlog}</b><span>in the backlog: finished, not yet on Royal Road</span></div>
        <div><b>{onRR}</b><span>posted on Royal Road</span></div>
        <div><b>{onPat}</b><span>on Patreon{patAhead ? `, ${patAhead} ahead of Royal Road` : ''}</span></div>
        <div><b>{fmtNum(patWords)}</b><span>words on Patreon</span></div>
      </div>
      <h3>Goals</h3>
      {goals.map((g, gi) => {
        const k = GOAL_KINDS[g.kind] ? g.kind : 'ready', have = counts[k], v = g.target ? Math.min(1, have / g.target) : 0;
        return (
          <div class={`pass goal-row ${have >= g.target ? 'met' : ''}`} key={g.id}>
            <i class="bar big" style={`--v:${v}`} />
            <span><b>{have} of {g.target}</b> {GOAL_KINDS[k](st.launch.status)}{have >= g.target ? ' ✓' : ''}</span>
            <span class="goal-ed">
              <select class="field" aria-label="What this goal counts" value={k} onChange={e => setGoal(gi, { kind: e.target.value })}>
                {Object.keys(GOAL_KINDS).map(x => <option key={x} value={x}>{GOAL_NAMES[x]}</option>)}
              </select>
              <input class="field" type="number" min="1" aria-label="Target" value={g.target} onChange={e => setGoal(gi, { target: Math.max(1, +e.target.value || 1) })} />
              <Btn icon="x" title="Remove this goal" disabled={goals.length < 2} onClick={() => { goals.splice(gi, 1); touch(); }} />
            </span>
          </div>
        );
      })}
      <p class="btn-row"><button class="btn" onClick={() => { goals.push({ id: uid(), kind: launched ? 'backlog' : 'ready', target: 10 }); touch(); }}><Icon n="plus" /><span>Add a goal</span></button>
        {launched && goals.some(g => g.kind === 'ready') && <button class="btn link" onClick={() => { for (const g of goals) if (g.kind === 'ready') g.kind = 'backlog'; touch(); toast('Launch goal switched to a backlog goal.'); }}>You have launched: track the backlog instead of chapters before launch</button>}</p>
      <p class="muted">{queued ? `${queued} finished chapter${queued > 1 ? 's are' : ' is'} waiting to post${runway ? `, enough to last through ${fmtDate(runway, { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}.` : 'No finished chapters are waiting to post yet.'} A chapter counts as finished when every scene in it has reached the status you choose here.</p>
      <div class="row3">
        <Field label="Counts as finished at">
          <select class="field" value={st.launch.status} onChange={e => { st.launch.status = e.target.value; touch(); }}>{st.statuses.map(s => <option key={s.name}>{s.name}</option>)}</select>
        </Field>
      </div>

      <h3>Posting schedule</h3>
      <div class="row3">
        <Field label="Launch day"><input class="field" type="date" value={sc.start} onChange={e => setSc({ start: e.target.value })} /></Field>
        <Field label="Post daily for the first"><span class="suffix"><input class="field" type="number" min="0" value={sc.daily} onChange={e => setSc({ daily: +e.target.value || 0 })} /><span>chapters</span></span></Field>
        <Field label="Patreon runs ahead by"><span class="suffix"><input class="field" type="number" min="0" value={sc.ahead} onChange={e => setSc({ ahead: +e.target.value || 0 })} /><span>chapters</span></span></Field>
      </div>
      <div class="dow">
        <span class="fld-l">Then post on</span>
        {DOW.map((d, i) => <button key={d} class={`tag ${sc.days.includes(i) ? 'on' : ''}`} aria-pressed={sc.days.includes(i)} onClick={() => setSc({ days: sc.days.includes(i) ? sc.days.filter(x => x !== i) : [...sc.days, i].sort() })}>{d}</button>)}
        <span class="spacer" />
        <button class="btn primary" disabled={!sc.start && !chs.some(c => rel(c).rrDone)} onClick={fill} title="Gives every chapter not posted yet a Royal Road and Patreon date. Posted chapters keep theirs.">Fill in dates</button>
      </div>

      <table class="tbl rel">
        <thead><tr><th>#</th><th>Chapter</th><th>Words</th><th>Status</th><th>Royal Road</th><th>Patreon</th></tr></thead>
        <tbody>{chs.map((c, i) => {
          const si = chapterStatus(c.id), wc = wcOf(c.id), r = rel(c);
          return (
            <tr key={c.id} class={isReady(c) ? 'ready' : ''}>
              <td>{i + 1}</td>
              <td><button class="btn link" onClick={() => { closeDialog(); select(c.id); }}>{chapterName(c.id)}</button></td>
              <td>{fmtNum(wc)}{st.chapterTarget ? <i class="bar" style={`--v:${Math.min(1, wc / st.chapterTarget)}`} /> : null}</td>
              <td>{si >= 0 ? <span class="stamp" style={`color:${st.statuses[si].color}`}>{st.statuses[si].name}</span> : <span class="muted">Not set</span>}</td>
              <td><span class="cell"><input type="date" class="field" value={r.rr || ''} aria-label="Royal Road date" onChange={e => setRel(c, { rr: e.target.value })} /><Check label="Posted" checked={r.rrDone} onChange={v => setRel(c, { rrDone: v })} /></span></td>
              <td><span class="cell"><input type="date" class="field" value={r.pat || ''} aria-label="Patreon date" onChange={e => setRel(c, { pat: e.target.value })} /><Check label="Posted" checked={r.patDone} onChange={v => setRel(c, { patDone: v })} /></span></td>
            </tr>
          );
        })}</tbody>
      </table>
      {!chs.length && <p class="muted">Add chapters to the Manuscript and they will show up here.</p>}
    </Dialog>
  );
}

// ---------- compile ----------
const rrOpts = { heading: 'none', sep: '* * *', sceneTitles: false, keepMarks: false };
export async function copyChapterRR(id) {
  const n = N(id);
  // the same scenes compile would use: ones switched off with “Include when compiling” stay out
  const all = docsUnder(id).filter(d => (S.texts[d] || '').trim());
  const scenes = all.filter(d => N(d).include !== false).map(d => ({ id: d, title: N(d).title, text: S.texts[d] }));
  if (!scenes.length) return toast(all.length ? 'Nothing to copy: every scene here has “Include when compiling” turned off.' : 'Nothing to copy: this is empty.');
  const items = [{ id, num: 0, title: chapterName(id), scenes }];
  try {
    await copyRich(toHtml(items, rrOpts, true), toText(items, rrOpts));
    const left = all.length - scenes.length;
    toast(`“${n.title}” copied with its formatting. Paste it into Royal Road’s editor.${left ? ` ${left} scene${left > 1 ? 's' : ''} with “Include when compiling” off ${left > 1 ? 'were' : 'was'} left out.` : ''}`);
  } catch (e) { toast('Could not copy: ' + e.message, { kind: 'err' }); }
}

// ---------- saved compile setups ----------
// A setup remembers the format and every option (not which chapters are ticked). Picking one fills them in.
const PRESET_KEYS = ['format', 'manuscript', 'heading', 'sep', 'sceneTitles', 'partTitles', 'keepMarks'];
function Presets({ o }) {
  const p = S.p, list = (p.settings.presets ||= []);
  const cur = list.find(x => PRESET_KEYS.every(k => (x.o[k] ?? null) === (o[k] ?? null)));
  const pick = name => { const x = list.find(y => y.name === name); if (x) { Object.assign(o, x.o); touch(); } };
  const saveAs = async () => {
    const name = await ask({ title: 'Save these compile settings', body: 'Give them a name, such as Royal Road, Patreon or Beta readers. The format and every option are kept.', input: true, placeholder: 'Name', ok: 'Save' });
    if (!name) return;
    const o2 = {}; for (const k of PRESET_KEYS) o2[k] = o[k];
    p.settings.presets = [...list.filter(x => x.name.toLowerCase() !== name.toLowerCase()), { name, o: o2 }];
    touch();
    toast(`Saved “${name}”.`);
  };
  const remove = async () => {
    if (!cur || !(await ask({ title: `Remove the setup “${cur.name}”?`, ok: 'Remove', danger: true }))) return;
    p.settings.presets = list.filter(x => x !== cur);
    touch();
  };
  return (
    <div class="presets">
      <Field label="Saved setups">
        <select class="field" value={cur ? cur.name : ''} onChange={e => pick(e.target.value)} aria-label="Saved compile setups">
          <option value="">{list.length ? (cur ? cur.name : 'Not saved') : 'None yet'}</option>
          {list.filter(x => x !== cur).map(x => <option key={x.name} value={x.name}>{x.name}</option>)}
        </select>
      </Field>
      <span class="btn-row"><button class="btn" onClick={saveAs}><Icon n="plus" /><span>Save as…</span></button>{cur && <button class="btn link" onClick={remove}>Remove</button>}</span>
    </div>
  );
}

export function CompileDialog() {
  const p = S.p, o = p.settings.compile;
  const chs = chaptersIn().filter(id => N(id).include !== false);
  const [only, setOnly] = useState(() => new Set(chs));
  const set = patch => { Object.assign(o, patch); touch(); };
  const items = () => compileItems(only, o);
  const words = chs.filter(id => only.has(id)).reduce((s, id) => s + wcOf(id), 0);
  const name = safeName(p.name);
  const save = async () => {
    if (o.format === 'scriv') {
      flush();
      const blob = await toScriv(p, { versions: listSnaps });
      if (await saveBlob(blob, `${name}.scriv.zip`)) toast(`Saved ${name}.scriv.zip${blob.snapshots ? `, with ${blob.snapshots} saved version${blob.snapshots > 1 ? 's' : ''} as snapshots` : ''}. Unzip it on your computer and open the .scrivx file inside with Scrivener.`, { ms: 10000 });
      return;
    }
    const it = items();
    if (!it.length) return toast('Choose at least one chapter that has text.');
    let blob, ext;
    if (o.format === 'docx') { blob = toDocx(it, o, { title: p.name, author: p.author }); ext = 'docx'; }
    else if (o.format === 'epub') { blob = toEpub(it, o, { title: p.name, author: p.author }); ext = 'epub'; }
    else if (o.format === 'html') { blob = new Blob([htmlDocument(it, o, p.name)], { type: 'text/html' }); ext = 'html'; }
    else if (o.format === 'txt') { blob = new Blob([toText(it, o)], { type: 'text/plain' }); ext = 'txt'; }
    else { blob = new Blob([toMarkdown(it, o)], { type: 'text/markdown' }); ext = 'md'; }
    if (await saveBlob(blob, `${name}.${ext}`)) toast(`Saved ${name}.${ext}`);
  };
  const copy = async () => {
    const it = items();
    if (!it.length) return toast('Choose at least one chapter that has text.');
    try {
      if (o.format === 'md') await navigator.clipboard.writeText(toMarkdown(it, o));
      else if (o.format === 'txt') await navigator.clipboard.writeText(toText(it, o));
      else await copyRich(toHtml(it, o), toText(it, o));
      toast('Copied');
    } catch (e) { toast('Could not copy: ' + e.message, { kind: 'err' }); }
  };
  const toggle = id => { const s = new Set(only); s.has(id) ? s.delete(id) : s.add(id); setOnly(s); };
  return (
    <Dialog title="Compile and export" onClose={closeDialog} wide
      foot={<><span class="muted">{only.size} chapter{only.size === 1 ? '' : 's'}, {fmtNum(words)} words</span><span class="spacer" /><button class="btn" onClick={copy} disabled={o.format === 'scriv'}>Copy</button><button class="btn primary" onClick={save}>Save file</button></>}>
      <div class="cols">
        <div>
          <div class="m-head"><b>Chapters</b><span><button class="btn link" onClick={() => setOnly(new Set(chs))}>All</button><button class="btn link" onClick={() => setOnly(new Set())}>None</button></span></div>
          <div class="picklist">
            {chs.map(id => <Check key={id} label={chapterName(id)} hint={[...partsAbove(id).map(x => N(x).title), fmtNum(wcOf(id)) + ' words'].join(', ')} checked={only.has(id)} onChange={() => toggle(id)} />)}
            {!chs.length && <p class="muted">The Manuscript is empty.</p>}
          </div>
        </div>
        <div class="form">
          <Presets o={o} />
          <Field label="Format">
            <select class="field" value={o.format} onChange={e => set({ format: e.target.value })}>
              <option value="md">Markdown (.md)</option><option value="docx">Word (.docx)</option><option value="epub">E-book (.epub)</option><option value="scriv">Scrivener project (.scriv, zipped)</option><option value="html">Web page (.html)</option><option value="txt">Plain text (.txt)</option>
            </select>
          </Field>
          {o.format === 'scriv' && <p class="warn small">Exports the whole project (every chapter, scene, note, synopsis, label and status), not just the chapters ticked here. It follows Scrivener 3’s own layout but has not been opened in Scrivener itself yet, so open it once and check it before relying on it.</p>}
          {o.format === 'docx' && <Check label="Standard manuscript format" hint="Times New Roman, double spaced, page numbers. Turn off for a clean reading copy." checked={o.manuscript} onChange={v => set({ manuscript: v })} />}
          <Field label="Chapter headings">
            <select class="field" value={o.heading} onChange={e => set({ heading: e.target.value })}>
              <option value="title">Chapter title</option><option value="both">Chapter 3: Title</option><option value="num">Chapter 3</option><option value="none">No headings</option>
            </select>
          </Field>
          <Field label="Between scenes">
            <select class="field" value={o.sep} onChange={e => set({ sep: e.target.value })}>
              <option value="* * *">* * *</option><option value="***">***</option><option value="---">---</option><option value="#">#</option><option value="blank">Blank line</option>
            </select>
          </Field>
          <Check label="Include scene titles" checked={o.sceneTitles} onChange={v => set({ sceneTitles: v })} />
          {chs.some(id => partsAbove(id).length) && <Check label="Include part titles" hint="A heading for each arc or section before its first chapter." checked={!!o.partTitles} onChange={v => set({ partTitles: v })} />}
          <Check label="Keep highlights" hint="Notes are always left out." checked={o.keepMarks} onChange={v => set({ keepMarks: v })} />
          <p class="muted small">Posting to Royal Road? Press and hold a chapter in the binder and choose “Copy for Royal Road”, then paste into their editor. Italics and bold carry over.</p>
        </div>
      </div>
    </Dialog>
  );
}

// ---------- settings ----------
// Names are typed into boxes that keep what is being typed even when the screen redraws, and are renamed when the
// box is left (or Enter is pressed). A name already in the list is refused and the box goes back to the old name.
function ListEditor({ list, field, withColor }) {
  const p = S.p;
  const [gen, setGen] = useState(0);
  const rename = (item, name) => {
    name = name.trim();
    if (!name || list.some(x => x !== item && x.name === name)) { if (name) toast(`There is already a ${field} called “${name}”.`); setGen(g => g + 1); return; }
    for (const n of Object.values(p.nodes)) if (n[field] === item.name) n[field] = name;
    if (field === 'status' && p.settings.launch.status === item.name) p.settings.launch.status = name;
    item.name = name;
    touch();
  };
  return (
    <div class="list-ed">
      {list.map((item, i) => (
        <div key={i}>
          {withColor && <input type="color" value={item.color} aria-label="Colour" onChange={e => { item.color = e.target.value; touch(); }} />}
          <LiveInput key={`${i}:${gen}`} class="field" value={item.name} delay={600000} aria-label={`Name of ${field} ${i + 1}`} onCommit={v => rename(item, v)} />
          <Btn icon="x" title="Remove" onClick={() => { list.splice(i, 1); touch(); }} />
        </div>
      ))}
      <button class="btn" onClick={() => { list.push({ name: 'New ' + field + ' ' + (list.length + 1), color: '#8b94a8' }); touch(); }}><Icon n="plus" /><span>Add</span></button>
    </div>
  );
}

// ---------- themes: star favourites, tuck the ones you rarely use into their own folder ----------
// [id, name, group]
export const THEMES = [
  ['paper', 'Paper', 'Light'], ['sepia', 'Sepia', 'Light'], ['frost', 'Frost', 'Light'], ['matcha', 'Matcha', 'Light'], ['jade', 'Jade pavilion', 'Light'], ['parchment', 'Parchment and quill', 'Light'], ['legal', 'Legal pad', 'Light'], ['eink', 'E-ink', 'Light'],
  ['ink', 'Ink', 'Dark'], ['black', 'OLED black', 'Dark'], ['deepsea', 'Deep sea', 'Dark'], ['twilight', 'Twilight', 'Dark'], ['aurora', 'Aurora', 'Dark'], ['shatter', 'Shatter', 'Dark'], ['grimoire', 'Arcane grimoire', 'Dark'], ['hoard', 'Dragon’s hoard', 'Dark'], ['eclipse', 'Eclipse', 'Dark'],
  ['cosmos', 'Starfield', 'Live themes'], ['koi', 'Koi pond', 'Live themes'], ['lanterns', 'Sky lanterns', 'Live themes'], ['glass', 'Stained glass', 'Live themes'], ['meadow', 'Rainy meadow', 'Live themes'], ['storm', 'Raging storm', 'Live themes'], ['tokyo', 'Tokyo window', 'Live themes'], ['wetcity', 'Rainy city window', 'Live themes'], ['lofi', 'Lo-fi room', 'Live themes'], ['jelly', 'Jellyfish', 'Live themes'], ['cabin', 'Snowed in', 'Live themes'], ['campfire', 'Campfire', 'Live themes'],
  ['candle', 'Candlelight', 'Late night'], ['darkroom', 'Darkroom', 'Late night'], ['driftwood', 'Driftwood', 'Late night'],
  ['comic', 'Comic book', 'For fun'], ['desktop95', 'Desktop ’95', 'For fun'], ['chalk', 'Chalkboard', 'For fun'], ['synth', 'Synthwave', 'For fun'], ['terminal', 'Terminal', 'For fun'], ['blueprint', 'Blueprint', 'For fun'], ['gameboy', 'Pocket LCD', 'For fun'],
  ['custom', 'My own', 'For fun']];
const THEME_GROUPS = ['Light', 'Dark', 'Live themes', 'Late night', 'For fun'];
function ThemePicker() {
  const pr = S.prefs, fav = pr.themeFav || [], away = pr.themeAway || [];
  const toggle = (k, v) => { const l = pr[k] || []; setPref(k, l.includes(v) ? l.filter(x => x !== v) : [...l, v]); };
  const chip = ([v, label]) => (
    <span key={v} class={`theme-chip ${pr.theme === v ? 'on' : ''}`}>
      <button class={`theme t-${v} ${pr.theme === v ? 'on' : ''}`} aria-pressed={pr.theme === v} onClick={() => setPref('theme', v)}><i />{label}</button>
      <button class={`th-star ${fav.includes(v) ? 'on' : ''}`} aria-pressed={fav.includes(v)} title={fav.includes(v) ? 'Take off your favourites' : 'Add to your favourites'} aria-label={`${label}: ${fav.includes(v) ? 'favourite' : 'not a favourite'}`} onClick={() => toggle('themeFav', v)}>{fav.includes(v) ? '★' : '☆'}</button>
      <button class="th-more" title={away.includes(v) ? 'Bring back to the main list' : 'Move to Rarely used'} aria-label={away.includes(v) ? `Bring ${label} back to the main list` : `Move ${label} to Rarely used`} onClick={() => toggle('themeAway', v)}>{away.includes(v) ? '↑' : '↓'}</button>
    </span>
  );
  const favs = THEMES.filter(t => fav.includes(t[0]));
  const main = THEMES.filter(t => !away.includes(t[0]) && !fav.includes(t[0]));
  const tucked = THEMES.filter(t => away.includes(t[0]) && !fav.includes(t[0]));
  return (
    <div class="fld">
      <span class="fld-l">Theme</span>
      {favs.length > 0 && <div class="th-group"><span class="fld-l small">★ Favourites</span><div class="themes">{favs.map(chip)}</div></div>}
      {THEME_GROUPS.map(g => { const l = main.filter(t => t[2] === g); return l.length > 0 && <div class="th-group" key={g}><span class="fld-l small">{g}{g === 'Live themes' && <span class="muted">: a moving scene behind the whole app</span>}{g === 'Late night' && <span class="muted">: easy on the eyes on a dark OLED screen</span>}</span><div class="themes">{l.map(chip)}</div></div>; })}
      <p class="muted small">Tap ☆ to keep a theme with your favourites at the top. Tap ↓ to move one you rarely use into the folder below.</p>
      {tucked.length > 0 && <details class="th-away" open={S.ui.themeAwayOpen} onToggle={e => { S.ui.themeAwayOpen = e.currentTarget.open; }}>
        <summary>Rarely used ({tucked.length})</summary>
        <div class="themes">{tucked.map(chip)}</div>
      </details>}
    </div>
  );
}

export function SettingsDialog({ tab: first }) {
  const [tab, setTab] = useState(first || 'look');
  const p = S.p, pr = S.prefs, s = S.sync;
  const zipRef = useRef();
  const choose = async () => {
    const h = await pickFolder();
    if (!h) return;
    const r = await linkFolder(h);
    if (r.other) {
      if (await ask({ title: `That folder holds “${r.other.name}”`, body: 'It is a different Blot project. Open it instead of linking this one?', ok: 'Open that project' })) { await openFolderProject(h); closeDialog(); }
    } else toast('Project folder linked. Your scenes are saved there as Markdown files.');
  };
  const importTarget = () => { const sel = N(S.sel); return sel && sel.type === 'folder' && rootOf(sel.id) !== 'trash' ? sel.id : 'manuscript'; };
  const doRestore = async e => {
    try { const name = await restoreZip(e.target.files[0]); toast(`Restored “${name}”.`); closeDialog(); }
    catch (err) { toast(err.message, { kind: 'err' }); }
    e.target.value = '';
  };
  const cu = pr.custom || { bg: '#1b1026', ink: '#f1e8ff', acc: '#ff5fa2' };
  const setCu = (k, v) => setPref('custom', { ...cu, [k]: v });
  return (
    <Dialog title="Settings" onClose={closeDialog} wide>
      <Seg label="Settings section" value={tab} onChange={setTab} options={[{ v: 'look', label: 'Look' }, { v: 'writing', label: 'Writing' }, { v: 'project', label: 'Project' }, { v: 'files', label: 'Files and backups' }, { v: 'guide', label: 'Guide' }]} />
      {tab === 'look' && (
        <div class="form pad">
          <ThemePicker />
          {pr.theme === 'custom' && <div class="row3">
            <Field label="Page"><input type="color" value={cu.bg} onInput={e => setCu('bg', e.target.value)} /></Field>
            <Field label="Text"><input type="color" value={cu.ink} onInput={e => setCu('ink', e.target.value)} /></Field>
            <Field label="Accent"><input type="color" value={cu.acc} onInput={e => setCu('acc', e.target.value)} /></Field>
          </div>}
          <Check label="Moving backgrounds" hint="Live themes move gently behind the page. Turn off to hold them still, which also saves a little battery." checked={pr.themeMove !== false} onChange={v => setPref('themeMove', v)} />
          <Check label="Names under buttons" hint="Shows a small caption under the binder and inspector buttons. Turn off for a tidier look once you know them." checked={pr.labels !== false} onChange={v => setPref('labels', v)} />
          <Field label="Typeface for your text"><Seg label="Typeface" value={pr.font} onChange={v => setPref('font', v)} options={[{ v: 'serif', label: 'Literata' }, { v: 'sans', label: 'Hanken Grotesk' }, { v: 'mono', label: 'Typewriter' }]} /></Field>
          <div class="page-set">
            <Num slider label="Text size" value={pr.size} min={12} max={48} names={['Smaller text', 'Larger text']} onChange={v => setPref('size', v)} />
            <Num slider label="Line spacing" value={pr.lh} min={1} max={3} step={0.05} digits={2} onChange={v => setPref('lh', v)} />
            <Num slider label="Space between paragraphs" unit="lines" value={pr.gap ?? 0.85} min={0} max={3} step={0.05} digits={2} title="Only how the page looks. To leave real space that also shows when you compile, press Enter on an empty line." onChange={v => setPref('gap', v)} />
            <Num slider label="Page width" unit="px" value={pr.fill ? Math.min(2000, innerWidth) : pr.width} min={320} max={2000} step={20} onChange={v => { S.prefs.fill = false; setPref('width', v); }} />
            <Num slider label="Margins" unit="px" value={pr.side ?? 28} min={0} max={240} step={4} onChange={v => setPref('side', v)} />
          </div>
          <Check label="Fill the screen" hint="Lets the text use all the room between the side panels, less the margins. Only on this device." checked={!!pr.fill} onChange={v => setPref('fill', v)} />
          <Check label="Swipe to open the side panels" hint="With a finger: swipe right across the page for the binder, left for the inspector. Swipe the other way to put one away." checked={pr.swipe !== false} onChange={v => setPref('swipe', v)} />
        </div>
      )}
      {tab === 'writing' && (
        <div class="form pad">
          <Check label="Curly quotes and dashes" hint="Turns straight quotes into “curly” ones, two hyphens into a dash and three dots into an ellipsis." checked={pr.smart} onChange={v => setPref('smart', v)} />
          <p class="muted small">Press Enter once for a new paragraph. Blot shows a gap between paragraphs and writes a blank line between them in your Markdown files.</p>
          <Check label="Typewriter mode in focus mode" hint="In focus mode, keeps the line you are typing in the middle of the screen and softens the edges of the page. Also a button at the top left of focus mode." checked={pr.typewriter} onChange={v => setPref('typewriter', v)} />
          {pr.typewriter && <Field label={`Typewriter shading at the top and bottom: ${pr.twShade ?? 55}%`}><input type="range" min="0" max="100" step="5" value={pr.twShade ?? 55} onInput={e => setPref('twShade', +e.target.value)} /></Field>}
          <Check label="Show planned chapters in the binder" hint="When the manuscript follows the outline, chapters you have planned but not written appear in the binder in their place." checked={pr.ghosts !== false} onChange={v => setPref('ghosts', v)} />
          <Check label="Dim everything but the current paragraph" checked={pr.dim} onChange={v => setPref('dim', v)} />
          <Field label={`Wait before marking: ${(pr.markWait ?? 1.5) === 0 ? 'mark at once' : (pr.markWait ?? 1.5) + ' seconds'}`} hint="Spelling, slips and Prose lens marks stay off the sentence you are typing in until you pause this long, or move to another sentence."><input type="range" min="0" max="5" step="0.5" value={pr.markWait ?? 1.5} onInput={e => setPref('markWait', +e.target.value)} /></Field>
          <Field label="Colour the highlight button uses first"><Seg label="Highlight colour" value={pr.hlColor || 'y'} onChange={v => setPref('hlColor', v)} options={[{ v: 'y', label: 'Yellow' }, { v: 'r', label: 'Red' }, { v: 'g', label: 'Green' }, { v: 'b', label: 'Blue' }, { v: 'p', label: 'Purple' }]} /></Field>
          <Check label="Space opens a floating window" hint="With a scene, chapter or arc selected in the binder, Space opens it in a window you can move over your writing." checked={pr.spaceFloat !== false} onChange={v => setPref('spaceFloat', v)} />
          <Check label="Plain text editor" hint="A basic text box with no live formatting. Try this if typing misbehaves with your keyboard." checked={pr.plain} onChange={v => setPref('plain', v)} />
          <h3>Grammar checking</h3>
          <Field label="LanguageTool server" hint="The public server is free and needs a connection. To keep text on your own network, run LanguageTool yourself and put its address here.">
            <LiveInput class="field" value={pr.ltUrl} delay={1500} onCommit={v => setPref('ltUrl', v.trim() || 'https://api.languagetool.org/v2')} />
          </Field>
          <Field label="Language"><select class="field" value={pr.ltLang} onChange={e => setPref('ltLang', e.target.value)}><option value="en-US">English (US)</option><option value="en-GB">English (UK)</option><option value="en-AU">English (Australia)</option><option value="en-CA">English (Canada)</option></select></Field>
        </div>
      )}
      {tab === 'project' && (
        <div class="form pad">
          <div class="row2">
            <Field label="Project name"><LiveInput key={p.id + ':name'} class="field" value={p.name} onCommit={v => { if (v.trim()) { p.name = v.trim(); touch(); } }} /></Field>
            <Field label="Author or pen name"><LiveInput key={p.id + ':author'} class="field" value={p.author} placeholder="Shown on compiled manuscripts" onCommit={v => { p.author = v.trim(); touch(); }} /></Field>
          </div>
          <div class="row2">
            <div><h3>Statuses</h3><p class="muted small">In order, from least to most finished.</p><ListEditor list={p.settings.statuses} field="status" withColor /></div>
            <div><h3>Labels</h3><p class="muted small">Colour the binder and index cards.</p><ListEditor list={p.settings.labels} field="label" withColor /></div>
          </div>
          <Field label="Quick tags for notes" hint="Separate with commas. They appear as buttons when you write a note.">
            <LiveInput key={p.id + ':tags'} class="field" value={p.settings.tags.join(', ')} onCommit={v => { p.settings.tags = v.split(',').map(x => x.trim()).filter(Boolean); touch(); }} />
          </Field>
        </div>
      )}
      {tab === 'guide' && <Guide />}
      {tab === 'files' && (
        <div class="form pad">
          <h3>Project folder</h3>
          {!fsOK && <p class="warn">This browser cannot save into a folder. Open Blot in Chrome or Edge to use a project folder. Until then, download backups below.</p>}
          {fsOK && !s.linked && <>
            <p class="warn">No folder chosen yet, so there are no files to find: your writing is currently stored inside the browser only.</p>
            <p>Tap the button, browse to where you want the project (for example Documents, or an SD card), make a new folder there with the folder-plus icon, open it, and tap “Use this folder”. Blot then keeps every scene there as a Markdown file, one folder per chapter. Obsidian can open it, Syncthing can sync it, and Blot saves a dated backup there each day you write.</p>
            <p><button class="btn primary" onClick={choose}>Choose a folder for this project</button></p>
          </>}
          {fsOK && s.linked && <>
            <p>Saving to the folder named <b>{s.name}</b>. The browser only tells Blot the folder’s name, not its full location, so if you lose track of it, search your file manager for “_blot”, which sits inside it. {s.state === 'perm' ? 'Blot needs your permission to use the folder again.' : s.state === 'err' ? s.msg : s.last ? `Last saved ${fmtTime(s.last)}.${s.msg ? ' ' + s.msg : ''}` : ''}</p>
            <p class="btn-row">
              <button class="btn primary" onClick={() => syncNow(true)}>{s.state === 'perm' ? 'Reconnect folder' : 'Save and check for changes now'}</button>
              <button class="btn" onClick={choose}>Use a different folder</button>
              <button class="btn" onClick={unlinkFolder}>Stop using a folder</button>
            </p>
            <p class="muted small">Edits made to the files elsewhere, in Obsidian or on another device, are picked up when you return to Blot. If a scene changed in two places, the newer one wins and the other is kept in that scene’s History.</p>
            <Field label="Daily backups kept in the project folder" hint="One zip for each day you write, in _blot/backups. The oldest go first.">
              <select class="field" value={String(keepDaily())} onChange={e => setPref('dailyKeep', Number(e.target.value))}>
                {[7, 14, 30, 60, 90, 180, 365].map(n => <option key={n} value={String(n)}>{n} days</option>)}
              </select>
            </Field>
          </>}
          <h3>Backups</h3>
          <p>A backup is one zip file holding the whole project: every scene as Markdown, your project details, wiki pictures, pen marks, and the versions in History that you saved yourself or that a conflict kept. Choose a backup folder on this device, ideally on an SD card, and Blot saves a fresh backup there about every 20 minutes while you work, and whenever you tap the shield button under the binder. It keeps the newest {keepBackups()} of this project’s backups and never touches other projects’ zips.</p>
          {fsOK && <p>{S.bak.name ? <>Backup folder: <b>{S.bak.name}</b>.{S.bak.last ? ` Last backup ${fmtTime(S.bak.last)}.` : ''}</> : 'No backup folder chosen yet.'}</p>}
          {fsOK && <Field label="Backups kept in the backup folder" hint="Each one is the whole project at that moment. A text-only novel of 200,000 words makes a zip of about 350 KB.">
            <select class="field" value={String(keepBackups())} onChange={e => setPref('bakKeep', Number(e.target.value))}>
              {[10, 30, 60, 100, 200, 500].map(n => <option key={n} value={String(n)}>{n} backups{n === 30 ? ' (about 10 hours of writing)' : n === 100 ? ' (about 33 hours of writing)' : ''}</option>)}
            </select>
          </Field>}
          <p class="btn-row">
            {fsOK && <button class="btn primary" onClick={async () => { const h = await pickFolder(); if (h) { await setBackupFolder(h); const w = await backupNow(true); if (w) toast(`Backup saved to ${w}.`); } }}>{S.bak.name ? 'Change backup folder' : 'Choose a backup folder'}</button>}
            <button class="btn" onClick={async () => { const w = await backupNow(true); if (w) toast(`Backup saved to ${w}.`); }}><Icon n="shield" /><span>Back up now</span></button>
            <button class="btn" onClick={() => zipRef.current.click()}><Icon n="import" /><span>Restore from a backup</span></button>
            <input ref={zipRef} type="file" accept=".zip" hidden onChange={doRestore} />
          </p>
          <h3>Send to another device</h3>
          <p>Share the whole project, with pictures, to another Android phone or tablet through Quick Share, Nearby Share, Bluetooth or any app on the share sheet. On the other device, choose <b>Blot</b> in the share sheet if it is listed (once Blot is installed there), or open the zip with “Restore from a backup”. The copy arrives as a new project, so nothing there is overwritten.</p>
          <p class="btn-row"><button class="btn primary" onClick={async () => { const r = await shareProject(); if (r === 'saved') toast('This browser cannot share files directly, so the zip was saved instead.'); }}><Icon n="share" /><span>Share this project</span></button></p>
          <StorageStatus />
          <h3>Import</h3>
          <p>Bring in Markdown, text, RTF and Word files, a whole folder of them, or a Scrivener project. Imports land in the folder selected in the binder, or in the Manuscript. You can also press and hold any folder in the binder and choose an import from its menu.</p>
          <ul class="tips">
            <li><b>A folder</b> (for example everything you exported from Scrivener with File, Export, Files, as Markdown): subfolders become folders and each file becomes a scene, in name order. A folder called Draft or Manuscript goes into the book; anything beside it goes into Notes.</li>
            <li><b>A Scrivener project:</b> choose the folder whose name ends in <code>.scriv</code>, or zip that folder first. Chapters, scenes, synopses, document notes, labels, statuses and comments come across.</li>
            <li><b>Single files:</b> names like <code>ch001-s01-the-gate.md</code> are sorted into chapters, and one long file is split at its headings.</li>
          </ul>
          <p class="btn-row"><button class="btn" onClick={() => { closeDialog(); pickAndImportFiles(importTarget()); }}><Icon n="import" /><span>Import files</span></button>
            {fsOK && <button class="btn" onClick={() => { closeDialog(); pickAndImportFolder(importTarget()); }}><Icon n="folder" /><span>Import a whole folder</span></button>}</p>
        </div>
      )}
    </Dialog>
  );
}

function StorageStatus() {
  const [st, setSt] = useState(null);
  const check = async () => {
    const persisted = await navigator.storage?.persisted?.().catch(() => false);
    const est = await navigator.storage?.estimate?.().catch(() => null);
    setSt({ persisted: !!persisted, used: est?.usage || 0, quota: est?.quota || 0 });
  };
  useEffect(() => { check(); }, []);
  if (!st) return null;
  const mb = n => (n / 1048576).toFixed(n > 1048576 * 100 ? 0 : 1) + ' MB';
  return (
    <>
      <h3>Storage on this device</h3>
      {st.persisted
        ? <p>Protected. The browser will not clear Blot’s storage on its own. Using {mb(st.used)}.</p>
        : <><p class="warn">Not protected yet. The browser may clear Blot’s storage if the device runs very low on space. Installing Blot to the home screen usually fixes this; a project folder or backup folder keeps you safe either way.</p>
          <p><button class="btn" onClick={async () => { await navigator.storage?.persist?.(); check(); }}>Ask the browser to protect it</button></p></>}
      <h3>This version</h3>
      <p>Blot {VERSION}. <button class="btn link" onClick={() => ask({ title: `What’s new in ${VERSION}`, list: NEWS, ok: 'Got it', cancel: false })}>What’s new</button></p>
    </>
  );
}

// ---------- projects ----------
export function ProjectsDialog() {
  const zipRef = useRef();
  const create = async () => {
    const name = await ask({ title: 'New project', input: true, placeholder: 'Title of the book', ok: 'Create project' });
    if (!name) return;
    await openProject(await createProject(name));
    closeDialog();
  };
  const fromFolder = async () => {
    const h = await pickFolder();
    if (!h) return;
    if (await openFolderProject(h)) { closeDialog(); toast('Project opened from its folder.'); }
    else toast('That folder has no Blot project in it. Pick the folder that contains “_blot”.', { kind: 'warn', ms: 8000 });
  };
  const renameAny = async pr => {
    const name = await ask({ title: 'Rename project', input: true, value: pr.name, ok: 'Rename' });
    if (!name || name === pr.name) return;
    if (pr.id === S.p.id) { S.p.name = name; touch(); return; }
    const rec = await db.get('projects', pr.id);
    if (!rec) return;
    rec.name = name;
    await db.put('projects', rec);
    pr.name = name;
    emit();
  };
  const remove = async pr => {
    if (await ask({ title: `Delete “${pr.name}” from this device?`, body: 'Its scenes and history are removed from Blot here. Files in a project folder are left untouched.', ok: 'Delete project', danger: true })) await deleteProject(pr.id);
  };
  const doRestore = async e => {
    try { const name = await restoreZip(e.target.files[0]); toast(`Restored “${name}”.`); closeDialog(); }
    catch (err) { toast(err.message, { kind: 'err' }); }
    e.target.value = '';
  };
  return (
    <Dialog title="Projects" onClose={closeDialog}>
      <div class="list">
        {S.projects.map(pr => (
          <div class={`l-row ${pr.id === S.p.id ? 'cur' : ''}`} key={pr.id}>
            <Blot s={20} /><b>{pr.name}</b><span class="muted">{pr.id === S.p.id ? 'Open now' : 'Changed ' + fmtTime(pr.mod)}</span><span class="spacer" />
            <Btn icon="type" title="Rename project" onClick={() => renameAny(pr)} />
            {pr.id !== S.p.id && <button class="btn" onClick={async () => { await openProject(pr.id); closeDialog(); }}>Open</button>}
            <Btn icon="trash" title="Delete project" onClick={() => remove(pr)} />
          </div>
        ))}
      </div>
      <p class="btn-row">
        <button class="btn primary" onClick={create}><Icon n="plus" /><span>New project</span></button>
        {fsOK && <button class="btn" onClick={fromFolder}><Icon n="folder" /><span>Open a project folder</span></button>}
        <button class="btn" onClick={() => zipRef.current.click()}><Icon n="import" /><span>Restore from a backup</span></button>
        <input ref={zipRef} type="file" accept=".zip" hidden onChange={doRestore} />
      </p>
    </Dialog>
  );
}
