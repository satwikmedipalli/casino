// Pixel card art for the peel, painted on canvases: the back, and a face with real pip rows ("sides")
// and no corner index, so a slow peel shows how many pips sit along an edge before it shows the rank.
import type { Card } from '../../shared/types';
import { SUIT_ICON, SUIT_PLAIN } from './Icon';

export interface Ink { card: string; edge: string; ink: string; red: string; stripe: string }

/** The token colours as the canvas needs them, read from any element on the table. */
export function inkOf(el: Element): Ink {
  const css = getComputedStyle(el);
  const v = (n: string) => css.getPropertyValue(n).trim();
  return { card: v('--card'), edge: v('--card-edge'), ink: v('--ink'), red: v('--card-rank-red'), stripe: v('--card-red') };
}

const L = 0.25;
const R = 0.75;
const C = 0.5;
/** Pip centres (x, y as shares of the card), as on a real deck: long side shows 0, 2, 3 or 4, short side 0, 1 or 2. */
const PIPS: Record<string, [number, number][]> = {
  A: [[C, 0.5]],
  2: [[C, 0.15], [C, 0.85]],
  3: [[C, 0.15], [C, 0.5], [C, 0.85]],
  4: [[L, 0.15], [R, 0.15], [L, 0.85], [R, 0.85]],
  5: [[L, 0.15], [R, 0.15], [C, 0.5], [L, 0.85], [R, 0.85]],
  6: [[L, 0.15], [R, 0.15], [L, 0.5], [R, 0.5], [L, 0.85], [R, 0.85]],
  7: [[L, 0.15], [R, 0.15], [C, 0.325], [L, 0.5], [R, 0.5], [L, 0.85], [R, 0.85]],
  8: [[L, 0.15], [R, 0.15], [C, 0.325], [L, 0.5], [R, 0.5], [C, 0.675], [L, 0.85], [R, 0.85]],
  9: [[L, 0.15], [R, 0.15], [L, 0.383], [R, 0.383], [C, 0.5], [L, 0.617], [R, 0.617], [L, 0.85], [R, 0.85]],
  T: [[L, 0.15], [R, 0.15], [C, 0.267], [L, 0.383], [R, 0.383], [L, 0.617], [R, 0.617], [C, 0.733], [L, 0.85], [R, 0.85]],
};

/** Two #rrggbb colours, `share` of the first. */
function mix(a: string, b: string, share: number) {
  const n = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map(i => Math.round(n(a, i) * share + n(b, i) * (1 - share))).join(', ')})`;
}

function sheet(w: number, h: number, dpr: number) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const g = c.getContext('2d')!;
  return { c, g };
}

/** The card's ink ring and paper; everything after is clipped to the paper. Sizes in device pixels. */
function paper(g: CanvasRenderingContext2D, W: number, H: number, ol: number, r: number, k: Ink) {
  g.fillStyle = k.ink;
  g.beginPath();
  g.roundRect(0, 0, W, H, r + ol);
  g.fill();
  g.fillStyle = k.card;
  g.beginPath();
  g.roundRect(ol, ol, W - 2 * ol, H - 2 * ol, r);
  g.fill();
  g.clip();
}

/** One suit as square pixels, centred on x, y; upside down in the lower half like a real card. */
function pip(g: CanvasRenderingContext2D, suit: string, x: number, y: number, px: number, colour: string, down: boolean) {
  const grid = SUIT_PLAIN[SUIT_ICON[suit]];
  const gw = grid[0].length;
  const gh = grid.length;
  g.fillStyle = colour;
  const x0 = Math.round(x - (gw * px) / 2);
  const y0 = Math.round(y - (gh * px) / 2);
  grid.forEach((row, j) => {
    for (let i = 0; i < gw; i++) if (row[i] === 'x') g.fillRect(x0 + i * px, y0 + (down ? gh - 1 - j : j) * px, px, px);
  });
}

/**
 * The face, or plain paper when the card is unknown (someone else is peeling it).
 * index: the rank in two corners, only once the card is open.
 */
export function paintFace(card: Card | null, w: number, h: number, ol: number, dpr: number, k: Ink, index: boolean) {
  const { c, g } = sheet(w, h, dpr);
  const W = c.width;
  const H = c.height;
  paper(g, W, H, ol * dpr, 2 * dpr, k);
  if (!card) return c;
  const suit = card[1];
  const colour = suit === 'h' || suit === 'd' ? k.red : k.ink;
  const font = (n: number) => `${Math.round(n)}px VT323, ui-monospace, monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  /** Draw it, then again turned half way round. */
  const twice = (fn: () => void) => {
    fn();
    g.save();
    g.translate(W, H);
    g.rotate(Math.PI);
    fn();
    g.restore();
  };
  const spots = PIPS[card[0]];
  if (spots) {
    const px = Math.max(1, Math.round((W * (card[0] === 'A' ? 0.4 : 0.185)) / 10));
    for (const [x, y] of spots) pip(g, suit, x * W, y * H, px, colour, y > 0.5);
  } else {
    // Court card: a double frame (the "picture" edge), a suit in two corners and a double-ended letter.
    const t = Math.max(1, Math.round(W * 0.014));
    const m = Math.round(W * 0.13);
    g.fillStyle = k.edge;
    g.fillRect(m, m, W - 2 * m, H - 2 * m);
    g.fillStyle = k.card;
    g.fillRect(m + t * 3, m + t * 3, W - 2 * (m + t * 3), H - 2 * (m + t * 3));
    g.strokeStyle = colour;
    g.lineWidth = t * 1.5;
    g.strokeRect(m, m, W - 2 * m, H - 2 * m);
    g.fillStyle = colour;
    g.fillRect(m, Math.round(H / 2 - t / 2), W - 2 * m, t);
    const px = Math.max(1, Math.round((W * 0.15) / 10));
    twice(() => {
      pip(g, suit, m + t * 5 + px * 6, m + t * 5 + px * 6, px, colour, false);
      g.fillStyle = colour;
      g.font = font(W * 0.62);
      g.fillText(card[0], W * 0.54, H * 0.335);
    });
  }
  if (index) {
    twice(() => {
      const size = W * 0.2;
      g.font = font(size);
      g.fillStyle = k.card;
      g.fillRect(ol * dpr, ol * dpr, W * 0.125, size * 0.9);
      g.fillStyle = colour;
      g.fillText(card[0] === 'T' ? '10' : card[0], ol * dpr + W * 0.067, ol * dpr + size * 0.48, W * 0.12);
    });
  }
  return c;
}

/** The back, matching CardBack (blocks.css): diagonal stripes in a cream border. */
export function paintBack(w: number, h: number, ol: number, dpr: number, k: Ink) {
  const { c, g } = sheet(w, h, dpr);
  const W = c.width;
  const H = c.height;
  paper(g, W, H, ol * dpr, 2 * dpr, k);
  const cw = w - 2 * ol;
  const border = Math.max(2, Math.round(cw * 0.09)) * dpr;
  const s = Math.max(2, Math.round(cw * 0.07)) * dpr;
  const x0 = ol * dpr + border;
  const y0 = x0;
  const pw = W - 2 * x0;
  const ph = H - 2 * y0;
  g.fillStyle = k.ink;
  g.fillRect(x0 - dpr, y0 - dpr, pw + 2 * dpr, ph + 2 * dpr);
  g.beginPath();
  g.rect(x0, y0, pw, ph);
  g.clip();
  g.fillStyle = k.stripe;
  g.fillRect(x0, y0, pw, ph);
  g.strokeStyle = mix(k.stripe, k.ink, 0.62);
  g.lineWidth = s;
  const step = s * 2 * Math.SQRT2;
  for (let x = x0 - ph - step; x < x0 + pw + step; x += step) {
    g.beginPath();
    g.moveTo(x, y0 - s);
    g.lineTo(x + ph + 2 * s, y0 + ph + s);
    g.stroke();
  }
  return c;
}
