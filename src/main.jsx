import { render } from 'preact';
import { db } from './db.js';
import { S, init, toast, flush } from './store.js';
import * as sync from './sync.js';
import * as io from './io.js';
import * as convert from './convert.js';
import { VERSION, NEWS } from './version.js';
import * as store from './store.js';
import * as story from './story.js';
import { App } from './app.jsx';
import { ed } from './edref.js';
import { startPicker } from './picker.js';

async function boot() {
  const el = document.getElementById('app');
  window.__stage = 'lock';
  // one window at a time, so two copies can never save over each other
  if (navigator.locks) {
    // After a reload the previous page can take a moment to let go, so try for a few seconds.
    const grab = () => new Promise(res => navigator.locks.request('blot-main', { ifAvailable: true }, lock => {
      if (!lock) return res(false);
      res(true);
      return new Promise(() => {});
    }).catch(() => res(true)));
    let got = false;
    for (let i = 0; i < 14 && !got; i++) { got = await grab(); if (!got) await new Promise(r => setTimeout(r, 250)); }
    if (!got) {
      el.innerHTML = '<div class="boot"><p style="max-width:24em;text-align:center;color:var(--ink);font-size:16px;line-height:1.5">Blot is already open in another window or tab. Close this one and carry on there.<br><br><button class="btn primary" onclick="location.reload()">Try again</button></p></div>';
      return;
    }
  }
  window.__stage = 'init';
  startPicker();
  render(<App />, el);
  try { await init(); window.__stage = 'ready'; }
  catch (e) {
    console.error(e);
    el.innerHTML = `<div class="boot"><p style="max-width:26em;text-align:center;color:var(--ink);font-size:16px;line-height:1.5">Blot could not open its storage on this device (${e.message || e}). Private or incognito windows block it; open Blot in a normal window.</p></div>`;
    return;
  }
  window.__blot = { S, store, sync, ed, io, convert, story, db };
  // a project sent here with Share: the service worker kept the file; ask before adding it
  if (new URLSearchParams(location.search).has('received')) {
    history.replaceState(null, '', location.pathname);
    try {
      const c = await caches.open('incoming-share'), r = await c.match('incoming.zip');
      if (r) {
        const blob = await r.blob(), nm = decodeURIComponent(r.headers.get('x-name') || 'shared.zip');
        await c.delete('incoming.zip');
        if (await store.ask({ title: 'Add the project you were sent?', body: `“${nm}” will be added to this device as a new project. Your other projects are not touched.`, ok: 'Add it' })) {
          const name = await sync.restoreZip(new File([blob], nm, { type: 'application/zip' }));
          toast(`Added “${name}”.`);
        }
      }
    } catch (e) { toast(e.message || 'Could not open the shared file.', { kind: 'err' }); }
  }
  // after an update: say so once, with what changed
  if (S.prefs && S.prefs.seenVersion !== VERSION) {
    // (versions before this one did not record themselves: a project older than an hour means this is an update)
    const updated = !!S.prefs.seenVersion || (!!S.p && Date.now() - (S.p.created || Date.now()) > 3600e3);
    store.setPref('seenVersion', VERSION);
    if (updated) setTimeout(() => toast(`Blot is updated to version ${VERSION}.`, { ms: 12000, action: { label: 'What’s new', fn: () => store.ask({ title: `What’s new in ${VERSION}`, list: NEWS, ok: 'Got it', cancel: false }) } }), 1200);
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const had = !!navigator.serviceWorker.controller;
    const offer = w => toast('A new version of Blot is ready.', { ms: 0, action: { label: 'Reload', fn: () => { store.saveForReload(); w.postMessage('skip'); } } });
    navigator.serviceWorker.register('sw.js').then(reg => {
      if (!reg) return;
      // a tablet can keep Blot open for days: look for a new version whenever it comes back online or to the front
      const look = () => { if (navigator.onLine) reg.update().catch(() => {}); };
      addEventListener('online', look);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look(); });
      setInterval(look, 3600e3);
      if (reg.waiting && had) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
      });
    }).catch(console.error);
    let done = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !done) { done = true; location.reload(); } });
  }
}
boot();
