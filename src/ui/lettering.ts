// LootLoop's display lettering: a chunky, rounded, hand-built stroke alphabet drawn as SVG (no font files).
// Each glyph is a single centre-line path on a 0–100 cap height; it is stroked thick with round ends, then
// layered: drop shadow, dark outline, fill (with a light top), and a thin gloss. Used for big words and numbers
// only (Play, Try again, Busted!, scores); body text stays in the system face.

interface Glyph {
  w: number; // advance of the centre line
  d: string;
}

const O = (cx: number, rx: number) =>
  `M${cx} 0C${cx + rx * 0.55} 0 ${cx + rx} 22.4 ${cx + rx} 50C${cx + rx} 77.6 ${cx + rx * 0.55} 100 ${cx} 100C${cx - rx * 0.55} 100 ${cx - rx} 77.6 ${cx - rx} 50C${cx - rx} 22.4 ${cx - rx * 0.55} 0 ${cx} 0Z`;

const G: Record<string, Glyph> = {
  A: { w: 70, d: 'M0 100L35 0L70 100M15 64H55' },
  B: { w: 56, d: 'M0 100V0H28C52 0 52 46 28 46H0M28 46C60 46 60 100 28 100H0' },
  C: { w: 62, d: 'M62 18C50 2 30-2 16 10C-5 28-5 72 16 90C30 102 50 98 62 82' },
  D: { w: 62, d: 'M0 0V100H22C70 100 70 0 22 0Z' },
  E: { w: 50, d: 'M50 0H0V100H50M0 50H40' },
  F: { w: 48, d: 'M48 0H0V100M0 50H40' },
  G: { w: 66, d: 'M62 16C50 0 30-2 16 10C-5 28-5 72 16 90C32 104 62 98 66 74V56H40' },
  H: { w: 60, d: 'M0 0V100M60 0V100M0 50H60' },
  I: { w: 0, d: 'M0 0V100' },
  J: { w: 42, d: 'M42 0V68C42 104 4 104 0 80' },
  K: { w: 58, d: 'M0 0V100M56 0L6 56M22 40L58 100' },
  L: { w: 46, d: 'M0 0V100H46' },
  M: { w: 80, d: 'M0 100V0L40 62L80 0V100' },
  N: { w: 62, d: 'M0 100V0L62 100V0' },
  O: { w: 76, d: O(38, 38) },
  P: { w: 54, d: 'M0 100V0H26C60 0 60 54 26 54H0' },
  Q: { w: 76, d: `${O(38, 38)}M50 72L80 104` },
  R: { w: 56, d: 'M0 100V0H26C60 0 60 54 26 54H0M26 54L56 100' },
  S: { w: 56, d: 'M54 16C44 0 6-4 4 24C2 48 56 46 56 74C56 104 10 104 0 84' },
  T: { w: 62, d: 'M0 0H62M31 0V100' },
  U: { w: 60, d: 'M0 0V60C0 108 60 108 60 60V0' },
  V: { w: 66, d: 'M0 0L33 100L66 0' },
  W: { w: 94, d: 'M0 0L22 100L47 32L72 100L94 0' },
  X: { w: 62, d: 'M0 0L62 100M62 0L0 100' },
  Y: { w: 62, d: 'M0 0L31 50L62 0M31 50V100' },
  Z: { w: 56, d: 'M0 0H56L0 100H56' },
  '0': { w: 56, d: O(28, 28) },
  '1': { w: 26, d: 'M0 18L26 0V100' },
  '2': { w: 54, d: 'M2 20C8-4 54-6 54 26C54 52 10 72 0 100H54' },
  '3': { w: 54, d: 'M2 12C14-6 54-4 52 24C50 46 26 48 18 48C40 48 56 56 54 76C52 104 10 104 0 86' },
  '4': { w: 58, d: 'M42 100V0L0 70H58' },
  '5': { w: 54, d: 'M52 0H8L4 44C24 34 54 38 54 68C54 104 10 104 0 86' },
  '6': { w: 54, d: 'M48 6C24-8 0 20 0 60C0 90 16 100 28 100C44 100 54 86 54 70C54 52 42 40 28 40C14 40 2 48 0 60' },
  '7': { w: 54, d: 'M0 0H54L16 100' },
  '8': { w: 56, d: 'M28 46C12 46 4 36 4 22C4 8 16 0 28 0C40 0 52 8 52 22C52 36 44 46 28 46C10 46 0 58 0 73C0 90 14 100 28 100C42 100 56 90 56 73C56 58 46 46 28 46Z' },
  '9': { w: 54, d: 'M6 94C30 108 54 80 54 40C54 10 40 0 26 0C10 0 0 14 0 30C0 48 12 60 26 60C40 60 52 52 54 40' },
  '!': { w: 0, d: 'M0 0V62M0 100V100.5' },
  '+': { w: 48, d: 'M24 32V80M0 56H48' },
  '-': { w: 38, d: 'M0 56H38' },
  '−': { w: 38, d: 'M0 56H38' },
  ',': { w: 0, d: 'M4 96L-4 114' },
  '.': { w: 0, d: 'M0 100V100.5' },
  "'": { w: 0, d: 'M0 0V26' },
  '?': { w: 50, d: 'M2 18C10-4 50-6 50 24C50 46 25 44 25 66M25 100V100.5' },
};

export interface LetterStyle {
  fill: string; // main colour
  top?: string; // lighter colour at the top of the letters (default: fill)
  outline: string; // dark edge
  shadow?: string; // drop shadow (default: outline)
  weight?: number; // stroke width on the 100-unit cap height (default 24)
  slant?: number; // italic skew in degrees (default 0)
  gloss?: boolean; // thin highlight along each stroke (default true)
  bounce?: number; // hand-set feel: each letter tilts and shifts a little (degrees, default 0)
}

let uid = 0;
const SPACE = 30;
const GAP = 9;

/** Width/height ratio of a word set in the lettering (for layout before rendering). */
export function measure(text: string, weight = 24) {
  let x = 0;
  let first = true;
  for (const ch of text.toUpperCase()) {
    if (ch === ' ') {
      x += SPACE;
      continue;
    }
    const g = G[ch];
    if (!g) continue;
    if (!first) x += weight + GAP;
    x += g.w;
    first = false;
  }
  return x;
}

/** An SVG (as a string) of `text` in the display lettering. Size it with CSS height; width follows. */
export function lettering(text: string, s: LetterStyle): string {
  const S = s.weight ?? 24;
  const o = Math.max(6, S * 0.32); // outline thickness
  const drop = S * 0.34;
  let x = 0;
  let first = true;
  const parts: string[] = [];
  for (const ch of text.toUpperCase()) {
    if (ch === ' ') {
      x += SPACE;
      continue;
    }
    const g = G[ch];
    if (!g) continue;
    if (!first) x += S + GAP;
    const k = parts.length;
    const b = s.bounce ?? 0;
    const tilt = b ? (k % 2 ? b : -b * 0.7) * (k % 3 === 2 ? 0.4 : 1) : 0;
    const lift = b ? (k % 2 ? -b * 0.9 : b * 0.5) : 0;
    parts.push(`<path transform="translate(${x} ${lift}) rotate(${tilt} ${g.w / 2} 50)" d="${g.d}"/>`);
    x += g.w;
    first = false;
  }
  const id = `lt${++uid}`;
  const pad = S / 2 + o + 2 + (s.bounce ?? 0) * 1.5;
  const slant = s.slant ?? 0;
  const skewPad = Math.abs(Math.tan((slant * Math.PI) / 180)) * (100 + pad);
  const vbX = -pad - (slant < 0 ? 0 : skewPad);
  const vbW = x + pad * 2 + skewPad;
  const vbY = -pad;
  const vbH = 100 + pad * 2 + drop;
  const gloss = s.gloss ?? true;
  return (
    `<svg class="lt" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" aria-hidden="true" focusable="false" style="aspect-ratio:${(vbW / vbH).toFixed(4)}">` +
    `<defs><g id="${id}" fill="none" stroke-linecap="round" stroke-linejoin="round" transform="skewX(${-slant}) translate(${slant > 0 ? 0 : 0} 0)">${parts.join('')}</g>` +
    `<linearGradient id="${id}g" x1="0" y1="${-S / 2}" x2="0" y2="${100 + S / 2}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${s.top ?? s.fill}"/><stop offset="0.55" stop-color="${s.fill}"/></linearGradient></defs>` +
    `<use href="#${id}" stroke="${s.shadow ?? s.outline}" stroke-width="${S + o * 2}" transform="translate(0 ${drop})"/>` +
    `<use href="#${id}" stroke="${s.outline}" stroke-width="${S + o * 2}"/>` +
    `<use href="#${id}" stroke="url(#${id}g)" stroke-width="${S}"/>` +
    (gloss ? `<use href="#${id}" stroke="rgba(255,255,255,0.38)" stroke-width="${S * 0.16}" transform="translate(${-S * 0.14} ${-S * 0.2})"/>` : '') +
    `</svg>`
  );
}

/** Shared styles. */
export const LT = {
  button: { fill: '#fffaf0', top: '#ffffff', outline: '#5c3500', shadow: '#5c3500', weight: 30, slant: 6 } as LetterStyle,
  ink: { fill: '#f4ecd8', top: '#ffffff', outline: '#0c0b0a', shadow: '#000000', weight: 28, slant: 6 } as LetterStyle,
  busted: { fill: '#ff5a5f', top: '#ffa08f', outline: '#2a0507', shadow: '#000000', weight: 30, slant: 8, bounce: 4 } as LetterStyle,
  best: { fill: '#f6c443', top: '#fff0a8', outline: '#3a2600', shadow: '#000000', weight: 30, slant: 8, bounce: 4 } as LetterStyle,
  gold: { fill: '#f6c443', top: '#fff0a8', outline: '#3a2600', shadow: '#000000', weight: 26, slant: 4 } as LetterStyle,
  score: { fill: '#f4ecd8', top: '#ffffff', outline: '#000000', shadow: '#000000', weight: 24, slant: 4, gloss: false } as LetterStyle,
};

/** Put lettering inside an element, keeping its accessible name as plain text. */
export function setLettering(el: HTMLElement, text: string, style: LetterStyle, label = text) {
  el.innerHTML = `${lettering(text, style)}<span class="sr">${label.replace(/</g, '&lt;')}</span>`;
}
