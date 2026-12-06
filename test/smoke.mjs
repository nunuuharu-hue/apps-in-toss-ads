// Smoke test for the example with the fake SDK, in headless Chrome.
//   CHROME=/path/to/chrome node test/smoke.mjs
// Node 22+ (global WebSocket).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME;
if (!CHROME) { console.error('Set CHROME to a Chrome / Chromium binary'); process.exit(2); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = createServer(async (req, res) => {
  try { const p = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(await readFile(p)); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const PORT = server.address().port, DPORT = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DPORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ta-'))}`, '--no-first-run', '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });

let ws, id = 0; const wait = new Map(), errors = [];
for (let i = 0; i < 50 && !ws; i++) { try { const l = await (await fetch(`http://127.0.0.1:${DPORT}/json/list`)).json(); const t = l.find((x) => x.type === 'page'); if (t) ws = new WebSocket(t.webSocketDebuggerUrl); } catch {} if (!ws) await sleep(200); }
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value).join(' '));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.value;
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) failed++; };

await send('Runtime.enable'); await send('Page.enable');
for (const q of ['', '?race=1']) {
  console.log(`\n# example${q}`);
  errors.length = 0;
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/example/index.html${q}` });
  await sleep(1200);
  const st = await ev('__ads.adsState()');
  const bh = await ev(`getComputedStyle(document.documentElement).getPropertyValue('--toss-banner-h')`);
  check('banner slot attached and shown, height published', st.slotAttached && st.bannerOn && parseInt(bh) > 0, `--toss-banner-h ${bh}`);
  const gameBottom = await ev('document.getElementById("game").getBoundingClientRect().bottom');
  const slotTop = await ev('document.getElementById("toss-banner-slot").getBoundingClientRect().top');
  check('game area ends where the banner starts', Math.abs(gameBottom - slotTop) < 1, `${gameBottom} / ${slotTop}`);
  check('interstitial preloaded at start', st.loaded.includes('YOUR_INTERSTITIAL_GROUP_ID'));

  const h0 = await ev('document.getElementById("toss-banner-slot").getBoundingClientRect().height');
  const r1 = await ev('__ads.showInterstitial()');
  check('interstitial shown', r1 === 'shown', r1);
  check('banner was off while the full-screen ad showed', (await ev('__fake.bannerDuringShow')) === false);
  const r2 = await ev('__ads.showInterstitial()');
  check('second interstitial inside the gap is skipped', r2 === 'skipped', r2);
  const ok = await ev('__ads.showRewarded()');
  check('rewarded resolves true after userEarnedReward', ok === true);
  await sleep(700);
  const st2 = await ev('__ads.adsState()');
  const h1 = await ev('document.getElementById("toss-banner-slot").getBoundingClientRect().height');
  check('banner back after ads, slot height unchanged', st2.bannerOn && st2.fullBusy === 0 && h1 === h0, `${h0} -> ${h1}`);
  check('no page errors', errors.length === 0, errors.join(' | '));
}
ws.close(); chrome.kill(); server.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
