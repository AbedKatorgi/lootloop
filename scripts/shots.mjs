// Menu screenshots at phone sizes, for before/after comparisons of the interface.
// Drives the local Google Chrome (headless, throwaway profile) over the DevTools protocol against the dev
// server's ?debug hook, and plays real scripted runs (real escapes, payments and captures) to reach each state.
//
//   node scripts/shots.mjs <out-dir> [base-url]      (dev server must be running; default http://127.0.0.1:5173)
//
// Desktop Chrome emulating a phone viewport. These are NOT physical-phone screenshots.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = process.argv[2] ?? 'shots';
const base = process.env.SHOTS_URL ?? (process.argv[3] ?? 'http://127.0.0.1:5173') + '/?debug';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SIZES = (process.env.SHOTS_SIZES ?? '375x667,390x844,430x932').split(',').map((s) => s.split('x').map(Number));
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), 'lootloop-shots-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
let targets;
for (let i = 0; i < 50 && !targets; i++) {
  await sleep(200);
  targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json(), () => undefined);
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const waiting = new Map();
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.id && waiting.has(d.id)) {
    waiting.get(d.id)(d);
    waiting.delete(d.id);
  }
});
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const id = ++seq;
    waiting.set(id, (d) => (d.error ? rej(new Error(`${method}: ${d.error.message}`)) : res(d.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
const js = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const load = async () => {
  await send('Page.navigate', { url: base });
  await sleep(900);
};
const shot = async (dir, name) => {
  await sleep(450);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(dir, `${name}.png`), Buffer.from(data, 'base64'));
};

// In-page helpers: real runs through the debug hook.
const HELPERS = `
  const gl = window.__gl, s = () => gl.state, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tap = () => window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse' }));
  const escape = async (loot) => {
    const st = s();
    st.carried = loot;
    st.stats.treasuresStolen += Math.max(1, Math.round(loot / 9));
    st.sky.tile = Math.floor(st.thief.y) * st.grid.cols + Math.floor(st.thief.x); // the portal opens where the thief stands
    st.sky.phase = 'open';
    st.sky.t = 5;
    await wait(2600);
  };
  const pay = async () => { s().events.push({ type: 'bribe', tile: 0, value: 3, contact: 0.3, swipedInto: false }); await wait(100); };
  const caught = async (carried, stolen = 0) => {
    const st = s();
    st.carried = carried;
    st.stats.treasuresStolen += stolen;
    st.guard.delay = 0;
    st.thief.x = st.guard.x;
    st.thief.y = st.guard.y;
    await wait(1500);
  };
  const home = async () => { tap(); await wait(50); document.getElementById('over-home').click(); await wait(300); };
  const play = async () => { (document.getElementById('title-play') ?? { click: () => gl.start() }).click(); if (gl.mode !== 'playing') await play(); };
  const seen = () => localStorage.setItem('greedlock.hints', JSON.stringify(['intro', 'move', 'gate', 'skylight']));
`;

const STATES = {
  // Wardrobe with the welcome Tokens: outfits, then the bags tab (works on older builds too: no debug hook needed).
  wardrobe: async () => {
    await js('localStorage.clear(); localStorage.setItem("greedlock.hints", JSON.stringify(["intro","move","gate","skylight"]))');
    await load();
    await js(`document.getElementById('title-wardrobe').click(); await new Promise((r) => setTimeout(r, 400));
      const cards = [...document.querySelectorAll('.wd-card')]; cards[3]?.click();`);
  },
  'wardrobe-bags': async () => {
    await js('localStorage.clear(); localStorage.setItem("greedlock.hints", JSON.stringify(["intro","move","gate","skylight"]))');
    await load();
    await js(`document.getElementById('title-wardrobe').click(); await new Promise((r) => setTimeout(r, 300));
      document.querySelector('[data-tab="bag"]').click(); await new Promise((r) => setTimeout(r, 200));
      [...document.querySelectorAll('.wd-card')][1]?.click();`);
  },
  // A brand-new player: nothing saved.
  'home-first': async () => {
    await js('localStorage.clear()');
    await load();
  },
  // A returning player: two earlier runs, an outfit bought and equipped.
  'home-returning': async () => {
    await js('localStorage.clear(); localStorage.setItem("greedlock.hints", JSON.stringify(["intro","move","gate","skylight"]))');
    await load();
    await js(`${HELPERS} await play(); await escape(34); await escape(41); await caught(9, 2); await home();
      gl.progress.apply((p) => ({ p: { ...p, owned: [...new Set([...p.owned, 'velvet-getaway'])], equipped: { ...p.equipped, outfit: 'velvet-getaway' } }, notices: [] }));`);
    await load();
  },
  // The reported case: nothing banked, 145 lost, Open Sesame (+40) earned by paying a gate.
  'results-loss-award': async () => {
    await js('localStorage.clear(); localStorage.setItem("greedlock.hints", JSON.stringify(["intro","move","gate","skylight"]))');
    await load();
    await js(`${HELPERS} await play(); await pay(); await caught(145, 17);`);
  },
  // A good run that beats an earlier best, with heist Tokens and two awards.
  'results-new-best': async () => {
    await js('localStorage.clear(); localStorage.setItem("greedlock.hints", JSON.stringify(["intro","move","gate","skylight"]))');
    await load();
    await js(`${HELPERS} await play(); await escape(22); await caught(5, 1); await home();
      await play(); await escape(38); await escape(47); await escape(29); await caught(12, 2);`);
  },
};

const only = process.env.SHOTS_ONLY?.split(',');
try {
  await send('Page.enable');
  await send('Runtime.enable');
  for (const [w, h] of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await load();
    for (const [name, setup] of Object.entries(STATES)) {
      if (only && !only.includes(name)) continue;
      const dir = join(out, name);
      mkdirSync(dir, { recursive: true });
      await setup();
      await shot(dir, `${w}x${h}`);
      console.log(`${name} ${w}x${h}`);
    }
  }
} finally {
  ws.close();
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
