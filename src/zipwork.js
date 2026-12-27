// Runs in a background worker: builds a backup zip so the page stays responsive while you type.
// build.mjs bundles this file on its own and hands the code to sync.js as __ZIP_WORKER__.
import { zipSync } from 'fflate';

self.onmessage = e => {
  const { id, files, level } = e.data;
  try {
    const out = zipSync(files, { level: level ?? 6 });
    self.postMessage({ id, out }, [out.buffer]);
  } catch (err) {
    self.postMessage({ id, msg: String((err && err.message) || err) });
  }
};
