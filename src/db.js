// Thin promise wrapper around IndexedDB. Everything Blot stores on the device lives here.
const NAME = 'blot', VER = 1;
let dbp = null;

// The connection is opened once and reused. The browser can close it behind Blot's back (storage cleared, the tab a
// long time in the background, another copy of Blot upgrading the database): then it is forgotten and the next read
// or write opens a new one, instead of every save failing until Blot is reloaded. A failed open is not kept either.
function open() {
  if (dbp) return dbp;
  const mine = (dbp = new Promise((res, rej) => {
    const rq = indexedDB.open(NAME, VER);
    rq.onupgradeneeded = () => {
      const d = rq.result;
      if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('texts')) d.createObjectStore('texts', { keyPath: 'k' }).createIndex('pid', 'pid');
      if (!d.objectStoreNames.contains('snaps')) {
        const s = d.createObjectStore('snaps', { keyPath: 'id', autoIncrement: true });
        s.createIndex('doc', 'doc');
        s.createIndex('pid', 'pid');
      }
      if (!d.objectStoreNames.contains('ink')) d.createObjectStore('ink', { keyPath: 'k' }).createIndex('pid', 'pid');
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
    };
    rq.onsuccess = () => {
      const d = rq.result;
      d.onclose = () => { if (dbp === mine) dbp = null; };
      d.onversionchange = () => { d.close(); if (dbp === mine) dbp = null; };
      res(d);
    };
    rq.onerror = () => { if (dbp === mine) dbp = null; rej(rq.error); };
  }));
  return mine;
}

const wrap = rq => new Promise((res, rej) => { rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });

// a transaction, on a fresh connection if the old one turns out to be closed
async function transaction(name, mode) {
  for (let i = 0; ; i++) {
    const d = await open();
    try { return d.transaction(name, mode); }
    catch (e) { if (i || e.name !== 'InvalidStateError') throw e; if (dbp) { try { (await dbp).close(); } catch {} } dbp = null; }
  }
}
async function store(name, mode = 'readonly') {
  return (await transaction(name, mode)).objectStore(name);
}

export const db = {
  async get(s, key) { return wrap((await store(s)).get(key)); },
  async put(s, val, key) { return wrap((await store(s, 'readwrite')).put(val, key)); },
  async del(s, key) { return wrap((await store(s, 'readwrite')).delete(key)); },
  async all(s) { return wrap((await store(s)).getAll()); },
  async byIndex(s, index, key) { return wrap((await store(s)).index(index).getAll(key)); },
  async delByIndex(s, index, key) {
    const st = await store(s, 'readwrite');
    const keys = await wrap(st.index(index).getAllKeys(key));
    await Promise.all(keys.map(k => wrap(st.delete(k))));
  },
  async putMany(s, vals) {
    if (!vals.length) return;
    const tx = await transaction(s, 'readwrite');
    const st = tx.objectStore(s);
    vals.forEach(v => st.put(v));
    return new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
  },
};
