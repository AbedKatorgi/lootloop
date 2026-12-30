// Awards: every achievement, its reward and progress. Unlocked automatically from game events.
import { ACHIEVEMENTS, type Stats } from '../cosmetics/economy';
import { itemById } from '../cosmetics/catalog';
import type { Progress, ProgressStore } from '../cosmetics/progress';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// Your own pacing, from this browser only: lets you check the economy against your real play.
function pace(p: Progress): string {
  if (p.play.secs < 60) return '';
  const m = Math.round(p.play.secs / 60);
  const t = m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  return ` Played ${t} over ${p.play.runs} run${p.play.runs === 1 ? '' : 's'} · ${((p.earned.runs / p.play.secs) * 60).toFixed(1)} Tokens per minute from runs.`;
}

export function createAwards(o: { store: ProgressStore; onClose: () => void }) {
  const root = $('awards');
  function render() {
    const p = o.store.load();
    $('aw-tokens').textContent = `${p.wallet.toLocaleString()} Tokens`;
    const got = ACHIEVEMENTS.filter((a) => p.ach.includes(a.id)).length;
    $('aw-sub').textContent = `${got} of ${ACHIEVEMENTS.length} unlocked. Lifetime: ${p.life.escapes} escape${p.life.escapes === 1 ? '' : 's'} · ${p.life.banked.toLocaleString()} loot banked · ${p.life.themes.length} of 5 museums escaped.${pace(p)}`;
    const st: Stats = { life: p.life, run: null, lastEscapeHadLegend: false };
    const list = $('aw-list');
    list.innerHTML = '';
    for (const a of ACHIEVEMENTS) {
      const done = p.ach.includes(a.id);
      const li = document.createElement('li');
      li.className = `${done ? 'done' : ''} ${a.item ? 'prestige' : ''}`;
      const ic = document.createElement('span');
      ic.className = 'ic';
      ic.textContent = done ? '✓' : a.item ? '★' : '·';
      const tx = document.createElement('span');
      tx.className = 'tx';
      const b = document.createElement('b');
      b.textContent = a.name;
      const sm = document.createElement('small');
      sm.textContent = a.desc;
      tx.append(b, sm);
      // lifetime goals show progress; one-run goals can't carry progress between runs
      const prog = !done && a.progress && !a.id.startsWith('crown') ? a.progress(st) : null;
      if (prog) {
        const bar = document.createElement('div');
        bar.className = 'aw-bar';
        const i = document.createElement('i');
        i.style.width = `${(100 * prog[0]) / prog[1]}%`;
        bar.appendChild(i);
        const ps = document.createElement('small');
        ps.textContent = `${prog[0].toLocaleString()} / ${prog[1].toLocaleString()}`;
        tx.append(bar, ps);
      }
      const rw = document.createElement('span');
      rw.className = 'rw';
      rw.textContent = a.item ? itemById(a.item)!.name : `${a.reward} Tokens`;
      li.append(ic, tx, rw);
      li.setAttribute('aria-label', `${a.name}: ${a.desc}. ${done ? 'Unlocked' : 'Locked'}. Reward: ${rw.textContent}`);
      list.appendChild(li);
    }
  }
  function open() {
    render();
    root.hidden = false;
    $('aw-back').focus({ preventScroll: true });
  }
  function close() {
    root.hidden = true;
    o.onClose();
  }
  $('aw-back').addEventListener('click', close);
  root.addEventListener('keydown', (e) => e.key === 'Escape' && close());
  return { open, close, isOpen: () => !root.hidden };
}
