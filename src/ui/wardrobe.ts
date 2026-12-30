// Wardrobe: preview, buy (with confirmation) and equip cosmetics. Never shown during play.
import { CATALOG, COLLECTIONS, itemById, type Item, type Slot } from '../cosmetics/catalog';
import { buy, equip, grant, markSeen, type Progress, type ProgressStore } from '../cosmetics/progress';
import { BAG_LOOKS, TRAIL_LOOKS, bagById, lookById, trailById } from '../rendering/outfits';
import { drawBag, drawThief, drawTrail, type TrailPoint } from '../rendering/sprites';
import { THEMES, type ThemeId } from '../rendering/theme';
import { THEME_NAMES } from '../layouts/generator';
import { settings } from '../settings';
import { drawCrouchedThief } from '../rendering/home';
import { LT, lettering, setLettering } from './lettering';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const THEME_IDS: ThemeId[] = ['relics', 'royal', 'modern', 'natural', 'vault'];

export interface WardrobeOptions {
  store: ProgressStore;
  dev: boolean;
  onEquip: (p: Progress) => void;
  onClose: () => void;
}

export function looksFor(p: Progress, preview?: Item) {
  const pick = (slot: Slot) => (preview && preview.slot === slot ? preview.id : p.equipped[slot]);
  return { outfit: lookById(pick('outfit')), bag: bagById(pick('bag')), trail: trailById(pick('trail')) };
}

export function createWardrobe(o: WardrobeOptions) {
  const root = $('wardrobe');
  const list = $('wd-list');
  const action = $<HTMLButtonElement>('wd-action');
  const confirmBox = $('wd-confirm');
  const buyBtn = $<HTMLButtonElement>('wd-buy');
  const canvas = $<HTMLCanvasElement>('wd-preview');
  let p = o.store.load();
  let tab: Slot = 'outfit';
  let selected: Item = itemById(p.equipped.outfit)!;
  let busy = false;
  let raf = 0;
  let themeIx = 0;
  let status = '';

  // Development-only controls exist only in dev-server builds with ?dev (production HTML strips them).
  for (const id of ['wd-dev', 'wd-dev-add', 'wd-dev-prestige']) {
    const el = document.getElementById(id);
    if (el && !o.dev) el.remove();
    else if (el) el.hidden = false;
  }
  if (!o.dev) root.querySelector('.wd-foot')?.remove();
  setLettering($('wd-title'), 'Wardrobe', { ...LT.ink, weight: 28 });
  const icon = (id: string) => `<svg class="i" aria-hidden="true"><use href="#i-${id}" /></svg>`;

  const stateText = (it: Item) =>
    p.equipped[it.slot] === it.id ? 'Wearing' : p.owned.includes(it.id) ? 'Owned' : it.prestige ? 'Prestige' : `${it.price!.toLocaleString()} Tokens`;
  // Same status vocabulary on tiles and in the details: icon + words, never colour alone.
  const stateHtml = (it: Item) =>
    p.equipped[it.slot] === it.id ? `${icon('check')}Wearing`
    : p.owned.includes(it.id) ? 'Owned'
    : it.prestige ? `${icon('star')}Prestige`
    : `${icon('coin')}${it.price!.toLocaleString()}`;

  function renderList() {
    list.innerHTML = '';
    for (const c of COLLECTIONS) {
      const items = CATALOG.filter((i) => i.slot === tab && i.collection === c.id);
      if (!items.length) continue;
      const h = document.createElement('h3');
      h.textContent = c.name;
      list.appendChild(h);
      const grid = document.createElement('div');
      grid.className = 'wd-grid';
      for (const it of items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'wd-card';
        b.dataset.id = it.id;
        const st = stateText(it);
        b.classList.toggle('sel', it.id === selected.id);
        b.classList.toggle('equipped', st === 'Wearing');
        b.classList.toggle('locked', !p.owned.includes(it.id));
        b.setAttribute('aria-pressed', String(it.id === selected.id));
        b.setAttribute('aria-label', `${it.name}, ${st}`);
        const cv = document.createElement('canvas');
        drawIcon(cv, it, 56);
        const n = document.createElement('span');
        n.className = 'n';
        n.textContent = it.name;
        const s = document.createElement('span');
        s.className = 's';
        s.innerHTML = stateHtml(it);
        b.classList.toggle('prestige', !!it.prestige);
        b.classList.toggle('short', !p.owned.includes(it.id) && it.price !== undefined && p.wallet < it.price);
        b.append(cv, n, s);
        if (p.newItems.includes(it.id)) {
          const nw = document.createElement('span');
          nw.className = 'new';
          nw.textContent = 'New';
          b.appendChild(nw);
        }
        b.addEventListener('click', () => select(it));
        grid.appendChild(b);
      }
      list.appendChild(grid);
    }
  }

  function renderInfo() {
    $('wd-tokens').textContent = p.wallet.toLocaleString();
    $('wd-tokens').parentElement!.setAttribute('aria-label', `Wallet: ${p.wallet.toLocaleString()} Tokens`);
    $('wd-name').textContent = selected.name;
    $('wd-desc').textContent = selected.desc;
    const owned = p.owned.includes(selected.id);
    const eq = p.equipped[selected.slot] === selected.id;
    let html: string;
    let label: string;
    let enabled = false;
    let note = '';
    const price = selected.price?.toLocaleString() ?? '';
    const coin = `<svg class="coin-ic" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="22" r="16" fill="#8f5608"/><circle cx="20" cy="19" r="16" fill="#fff3c4"/><circle cx="20" cy="19" r="11" fill="none" stroke="#e0a526" stroke-width="3"/></svg>`;
    if (eq) {
      label = 'Wearing';
      html = lettering('Wearing', LT.ink);
    } else if (owned) {
      label = 'Equip';
      html = lettering('Equip', LT.button);
      enabled = true;
    } else if (selected.prestige) {
      label = 'Prestige item, not for sale';
      html = `${icon('lock')}${lettering('Prestige', LT.ink)}`;
      note = `Earned only: ${selected.prestige.condition}.`;
    } else if (p.wallet >= selected.price!) {
      label = `Buy for ${price} Tokens`;
      html = `${lettering('Buy', LT.button)}${coin}${lettering(price, LT.button)}`;
      enabled = true;
    } else {
      label = `${price} Tokens, you have ${p.wallet.toLocaleString()}`;
      html = `${icon('lock')}${coin}${lettering(price, LT.ink)}`;
      note = `${(selected.price! - p.wallet).toLocaleString()} more Tokens. They come from escaping with loot.`;
    }
    action.innerHTML = `${html}<span class="sr">${label}</span>`;
    action.disabled = !enabled || busy;
    action.classList.toggle('game-btn-gold', enabled);
    action.classList.toggle('game-btn-ink', !enabled);
    $('wd-note').textContent = status || note;
    $('wd-note').classList.toggle('ok', !!status && !status.startsWith('Couldn'));
  }

  function refresh() {
    p = o.store.load();
    renderList();
    renderInfo();
  }

  function select(it: Item) {
    selected = it;
    status = '';
    if (p.newItems.includes(it.id)) {
      o.store.change((cur) => ({ p: markSeen(cur, [it.id]), r: true }));
      p = o.store.load();
      list.querySelector(`.wd-card[data-id="${it.id}"] .new`)?.remove();
    }
    // selecting only previews; nothing is bought or equipped
    list.querySelectorAll<HTMLButtonElement>('.wd-card').forEach((b) => {
      const on = b.dataset.id === it.id;
      b.classList.toggle('sel', on);
      b.setAttribute('aria-pressed', String(on));
    });
    renderInfo();
  }

  function setTab(t: Slot) {
    tab = t;
    root.querySelectorAll<HTMLButtonElement>('.wd-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    selected = itemById(p.equipped[t])!;
    status = '';
    renderList();
    renderInfo();
    list.scrollTop = 0;
  }

  function doEquip() {
    const out = o.store.change((cur) => {
      const n = equip(cur, selected.id);
      return n ? { p: n, r: true } : { error: 'not-owned' };
    });
    if ('error' in out) status = out.error === 'save-failed' ? "Couldn't save on this device. Nothing changed." : '';
    else {
      status = `${selected.name} equipped.`;
      o.onEquip(out.p);
    }
    refresh();
  }

  function openConfirm() {
    const left = p.wallet - selected.price!;
    $('wd-confirm-text').innerHTML = '';
    drawIcon($<HTMLCanvasElement>('wd-confirm-icon'), selected, 72);
    setLettering(buyBtn, `Buy`, LT.button, `Buy for ${selected.price!.toLocaleString()} Tokens`);
    const t = document.createElement('p');
    t.innerHTML = `<b></b> for <b class="price">${selected.price!.toLocaleString()} Tokens</b>`;
    (t.querySelector('b') as HTMLElement).textContent = selected.name;
    const s = document.createElement('small');
    s.textContent = `You'll have ${left.toLocaleString()} Tokens left.`;
    $('wd-confirm-text').append(t, s);
    confirmBox.hidden = false;
    buyBtn.disabled = false;
    $('wd-cancel').focus({ preventScroll: true });
  }
  function closeConfirm() {
    confirmBox.hidden = true;
    action.focus({ preventScroll: true });
  }

  function doBuy() {
    if (busy) return; // a second tap or click while the first is handled does nothing
    busy = true;
    buyBtn.disabled = true;
    const id = selected.id;
    const out = o.store.change((cur) => {
      const r = buy(cur, id);
      return r.ok ? { p: r.p, r: true } : { error: r.reason };
    });
    if ('error' in out)
      status =
        out.error === 'save-failed' ? "Couldn't save on this device, so nothing was bought."
        : out.error === 'owned' ? 'Already yours.'
        : out.error === 'funds' ? 'Not enough Tokens.'
        : '';
    else status = `${selected.name} is yours. Equip it to wear it.`;
    confirmBox.hidden = true;
    refresh();
    // a double tap on Buy must not land on the button underneath: hold input for a moment
    action.disabled = true;
    setTimeout(() => {
      busy = false;
      renderInfo();
      action.focus({ preventScroll: true });
    }, 400);
  }

  action.addEventListener('click', () => {
    if (busy || action.disabled) return;
    if (p.owned.includes(selected.id)) doEquip();
    else if (selected.price !== undefined && p.wallet >= selected.price) openConfirm();
  });
  buyBtn.addEventListener('click', doBuy);
  $('wd-cancel').addEventListener('click', closeConfirm);
  root.querySelectorAll<HTMLButtonElement>('.wd-tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab as Slot)));
  $('wd-back').addEventListener('click', () => close());
  $('wd-theme').addEventListener('click', () => (themeIx = (themeIx + 1) % THEME_IDS.length));
  if (o.dev) $('wd-dev-add').addEventListener('click', () => {
    o.store.change((cur) => ({ p: { ...cur, rev: cur.rev + 1, wallet: cur.wallet + 1000 }, r: true }));
    status = 'DEV: +1,000 test Tokens (development save only).';
    refresh();
  });
  if (o.dev) $('wd-dev-prestige').addEventListener('click', () => {
    o.store.change((cur) => {
      let n = cur;
      for (const it of CATALOG) if (it.prestige) n = grant(n, it.id);
      return { p: n, r: true };
    });
    status = 'DEV: prestige items granted (development save only).';
    refresh();
  });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!confirmBox.hidden) closeConfirm();
    else close();
  });
  // another tab bought or equipped something: show it
  window.addEventListener('storage', (e) => {
    if (e.key === o.store.key && !root.hidden) refresh();
  });

  // ── preview drawing ──
  // Stage: the thief in the dressing-room spotlight, in the same drawn style as Home and Results (outfits and
  // bags), or dashing past for trails. Inset: the exact in-game size on a museum floor (tap to change museum).
  const inGame = $<HTMLCanvasElement>('wd-ingame');
  const trail: TrailPoint[] = [];
  const fit = (cv: HTMLCanvasElement, dpr: number) => {
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  };
  function frame(ms: number) {
    raf = requestAnimationFrame(frame);
    const now = ms / 1000;
    const calm = settings.reducedMotion;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const L = looksFor(p, selected);
    {
      const { ctx, w, h } = fit(canvas, dpr);
      const wall = ctx.createLinearGradient(0, 0, 0, h);
      wall.addColorStop(0, '#1a1519');
      wall.addColorStop(1, '#0f0c0e');
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, w, h);
      const floor = h * 0.86;
      const spot = ctx.createRadialGradient(w / 2, floor - h * 0.3, 10, w / 2, floor - h * 0.3, Math.max(w, h) * 0.55);
      spot.addColorStop(0, 'rgba(255,236,170,0.22)');
      spot.addColorStop(1, 'rgba(255,236,170,0)');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, w, h);
      // pedestal
      ctx.fillStyle = '#2a2328';
      ctx.beginPath();
      ctx.ellipse(w / 2, floor + h * 0.02, Math.min(w * 0.3, h * 0.55), h * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a3036';
      ctx.beginPath();
      ctx.ellipse(w / 2, floor, Math.min(w * 0.3, h * 0.55), h * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
      if (tab === 'trail') {
        const ts = Math.min(h * 0.42, 90);
        const y = floor - ts * 0.55;
        const cyc = calm ? 0.6 : (now % 2.2) / 2.2;
        const x = w * 0.15 + w * 0.7 * (calm ? 0.7 : cyc < 0.35 ? (cyc / 0.35) * 0.3 : cyc < 0.6 ? 0.3 + ((cyc - 0.35) / 0.25) * 0.6 : 0.9);
        const dashing = !calm && cyc >= 0.35 && cyc < 0.6;
        if (calm) {
          trail.length = 0;
          for (let k = 0; k < 9; k++) trail.push({ x: x - (9 - k) * ts * 0.14, y, born: now - 0.02 * (9 - k), a: 0 });
        } else {
          if (dashing) trail.push({ x, y, born: now, a: 0 });
          while (trail.length && now - trail[0].born > 0.2) trail.shift();
        }
        if (trail.length) drawTrail(ctx, trail, now, ts, L.trail);
        drawThief(ctx, x, y, ts, { angle: 0, speed: calm ? 0 : dashing ? 2.5 : 1, dashing, carried: 12, t: now, look: L.outfit, bag: L.bag });
      } else {
        const u = Math.min(h * 0.74, w * 0.4);
        const lift = calm ? 0 : ((now % 4) > 3.4 ? Math.sin((((now % 4) - 3.4) / 0.6) * Math.PI) : 0);
        drawCrouchedThief(ctx, Math.min(w / 2, w - 150 - u * 0.4) + u * 0.04, floor, u, L.outfit, L.bag, lift);
      }
    }
    {
      const { ctx, w, h } = fit(inGame, dpr);
      const theme = THEMES[THEME_IDS[themeIx]];
      const ts = 41; // one tile on a 390 px-wide phone: the size the thief is drawn at in play
      for (let r = 0; r * ts < h + ts; r++) for (let c = 0; c * ts < w + ts; c++) {
        ctx.fillStyle = (r + c) % 2 ? theme.floorA : theme.floorB;
        ctx.fillRect(c * ts - ts / 2, r * ts - ts / 2, ts, ts);
      }
      drawThief(ctx, w / 2, h / 2, ts, { angle: -Math.PI / 2 + 0.5, speed: 0, dashing: false, carried: tab === 'bag' ? 30 : 12, t: calm ? 0 : now, look: L.outfit, bag: L.bag });
    }
    $('wd-ingame-label').textContent = `In game · ${THEME_NAMES[THEME_IDS[themeIx]]}`;
  }

  function open() {
    p = o.store.load();
    root.hidden = false;
    // opened after an unlock: go straight to the newest item
    const fresh = p.newItems.length ? itemById(p.newItems[p.newItems.length - 1]) : undefined;
    setTab(fresh ? fresh.slot : 'outfit');
    if (fresh) select(fresh);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
    (root.querySelector('.wd-tabs button') as HTMLButtonElement).focus({ preventScroll: true });
  }
  function close() {
    cancelAnimationFrame(raf);
    confirmBox.hidden = true;
    root.hidden = true;
    o.onClose();
  }
  return { open, close, isOpen: () => !root.hidden };
}

/** Small static icon for a catalog card. */
export function drawIcon(cv: HTMLCanvasElement, it: Item, size = 46) {
  const k = size / 46;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = size * dpr;
  cv.height = size * dpr;
  cv.style.width = cv.style.height = `${size}px`;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
  if (it.slot === 'outfit') {
    drawThief(ctx, 23, 23 + 2, 40, { angle: -Math.PI / 2 + 0.6, speed: 0, dashing: false, carried: 0, t: 0, look: lookById(it.id) });
  } else if (it.slot === 'bag') {
    ctx.save();
    ctx.translate(23 + 8, 23);
    ctx.rotate(-Math.PI / 2 + 0.3);
    drawBag(ctx, 0, 13, BAG_LOOKS.find((b) => b.id === it.id) ?? BAG_LOOKS[0]);
    ctx.restore();
  } else {
    const T = TRAIL_LOOKS.find((t) => t.id === it.id) ?? TRAIL_LOOKS[0];
    const pts: TrailPoint[] = [];
    for (let k = 0; k < 9; k++) pts.push({ x: 5 + k * 3.3, y: 38 - k * 2.8, born: -0.02 * (9 - k), a: -0.7 });
    drawTrail(ctx, pts, 0, 26, T);
    drawThief(ctx, 36, 15, 24, { angle: -0.7, speed: 2.5, dashing: true, carried: 0, t: 0 });
  }
}
