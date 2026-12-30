// Save export / import. Importing always asks before replacing the current progress.
import { exportCode, importCode, type Progress, type ProgressStore } from '../cosmetics/progress';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const summary = (p: Progress) => `${p.wallet.toLocaleString()} Tokens, ${p.owned.length - 3} items, ${p.ach.length} achievements`;

export function createSaveData(o: { store: ProgressStore; onReplaced: () => void }) {
  const root = $('savedata');
  const code = $<HTMLTextAreaElement>('sd-code');
  const msg = $('sd-msg');
  let pending: Progress | null = null;
  const say = (t: string, warn = false) => {
    msg.textContent = t;
    msg.classList.toggle('warn', warn);
  };

  $('save-open').addEventListener('click', () => {
    $('settings').hidden = true;
    root.hidden = false;
    code.value = '';
    say('');
    $('sd-export').focus({ preventScroll: true });
  });
  $('sd-back').addEventListener('click', () => {
    root.hidden = true;
    $('sd-confirm').hidden = true;
    $('settings').hidden = false;
  });
  $('sd-export').addEventListener('click', () => {
    code.value = exportCode(o.store.load());
    code.select();
    say('This code is your whole save. Keep it private; anyone with it can copy your progress.');
  });
  $('sd-copy').addEventListener('click', () => {
    if (!code.value) code.value = exportCode(o.store.load());
    void navigator.clipboard?.writeText(code.value).then(
      () => say('Copied.'),
      () => say('Couldn’t copy automatically. Select the code and copy it.', true),
    );
  });
  $('sd-import').addEventListener('click', () => {
    const r = importCode(code.value);
    if (!r.ok) return say(r.reason, true);
    pending = r.p;
    const cur = o.store.load();
    const box = $('sd-confirm-text');
    box.innerHTML = '';
    const t = document.createElement('p');
    t.textContent = 'Replace your progress with this save?';
    const a = document.createElement('small');
    a.textContent = `Now: ${summary(cur)}.`;
    const b = document.createElement('small');
    b.textContent = `Imported: ${summary(r.p)}.`;
    const c = document.createElement('small');
    c.textContent = 'Your current progress will be overwritten. Export it first if you might want it back.';
    box.append(t, a, b, c);
    $('sd-confirm').hidden = false;
    $('sd-cancel').focus({ preventScroll: true });
  });
  $('sd-cancel').addEventListener('click', () => {
    pending = null;
    $('sd-confirm').hidden = true;
  });
  $('sd-replace').addEventListener('click', () => {
    if (!pending) return;
    const next = pending;
    pending = null;
    const out = o.store.change((cur) => ({ p: { ...next, rev: Math.max(next.rev, cur.rev) + 1, run: null }, r: true }));
    $('sd-confirm').hidden = true;
    if ('error' in out) return say('Couldn’t save on this device. Nothing was changed.', true);
    say('Progress replaced.');
    o.onReplaced();
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') ($('sd-confirm').hidden ? $('sd-back') : $('sd-cancel')).click();
  });
}
