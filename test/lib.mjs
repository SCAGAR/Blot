import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
export const { chromium } = require('playwright');
export async function open(opts = {}) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1400, height: 875 }, serviceWorkers: opts.sw ? 'allow' : 'block', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'], ...(opts.ctx || {}) });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')));
  await page.goto('http://localhost:8123/');
  await page.waitForSelector('.app', { timeout: 15000 }).catch(async e => { console.log('BOOT FAILED. body:', (await page.evaluate(() => document.body.innerText)).slice(0, 300), '| errs:', errs.join(' ; ')); throw e; });
  await page.waitForTimeout(300);
  return { browser, ctx, page, errs };
}
let fails = 0;
export function check(name, cond, extra = '') { if (!cond) fails++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + extra)); }
export const failCount = () => fails;
