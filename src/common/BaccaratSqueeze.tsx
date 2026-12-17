import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as RPointerEvent } from 'react';
import type { Card, ClientMsg } from '../../shared/types';
import { CardBack, CardView } from '../ui/Card';
import { Button } from '../ui/Button';
import { Icon, SUIT_ICON } from '../ui/Icon';
import { useReducedMotion } from '../ui/motion';
import { sfx } from '../sound';
import './baccaratSqueeze.css';

/*
 * The squeeze: your cards lie face down and you peel a corner up to sneak a look, just like at the
 * table. Everything here is local to your screen; only "Show the table" (bac_open) tells the server.
 *
 * Geometry: grab corner C and drag to P. The fold line is the perpendicular bisector of C→P.
 * The part of the card on C's side of that line lifts: the back is clipped away there (the face
 * underneath shows) and the lifted flap is drawn mirrored across the fold line.
 */

type Pt = { x: number; y: number };
const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;

/** Clip a polygon to the half-plane where f(p) >= 0 (f linear). Sutherland-Hodgman, one edge. */
function clip(poly: Pt[], f: (p: Pt) => number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const fa = f(a);
    const fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

const area = (poly: Pt[]) => Math.abs(poly.reduce((t, p, i) => {
  const q = poly[(i + 1) % poly.length];
  return t + p.x * q.y - q.x * p.y;
}, 0)) / 2;

/** Where the fold sits for a corner dragged to p: the kept back, the lifted flap, and how much is open (0-1). */
export function fold(w: number, h: number, corner: Pt, p: Pt) {
  const rect: Pt[] = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  const d = sub(p, corner);
  const len = Math.hypot(d.x, d.y);
  if (len < 2) return { kept: rect, flap: [] as Pt[], open: 0, line: null as [Pt, Pt] | null };
  const n = { x: d.x / len, y: d.y / len };
  const m = { x: corner.x + d.x / 2, y: corner.y + d.y / 2 };
  const side = (q: Pt) => dot(sub(q, m), n);
  const kept = clip(rect, q => side(q));
  const cut = clip(rect, q => -side(q));
  const flap = cut.map(q => { const s = side(q); return { x: q.x - 2 * s * n.x, y: q.y - 2 * s * n.y }; });
  // The fold line is where the kept and cut parts meet: the two points shared by both.
  const onLine = kept.filter(q => Math.abs(side(q)) < 0.01);
  return { kept, flap, open: area(cut) / (w * h), line: onLine.length >= 2 ? [onLine[0], onLine[onLine.length - 1]] as [Pt, Pt] : null };
}

const pts = (poly: Pt[]) => poly.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ');
const pct = (poly: Pt[], w: number, h: number) => `polygon(${poly.map(q => `${((q.x / w) * 100).toFixed(2)}% ${((q.y / h) * 100).toFixed(2)}%`).join(', ')})`;

/** A face with the rank in two corners, so a peeled corner shows a sliver of the index first. */
function SqueezeFace({ card, width }: { card: Card; width: number }) {
  const red = card[1] === 'h' || card[1] === 'd';
  const rank = card[0] === 'T' ? '10' : card[0];
  const idx = Math.max(14, Math.round(width * 0.22));
  const scale = Math.max(1, Math.round(width / 60));
  return (
    <div className={`bac-sq-face ${red ? 'red' : ''}`}>
      <CardView card={card} width={width} tilt={false} />
      {(['tl', 'br'] as const).map(c => (
        <span key={c} className={`bac-sq-index ${c}`} style={{ fontSize: idx }} aria-hidden="true">
          {rank}
          <Icon name={SUIT_ICON[card[1]]} outline={false} scale={scale} />
        </span>
      ))}
    </div>
  );
}

const TAP_STEPS = [0.3, 0.55]; // how far each tap peels the bottom-right corner (share of the diagonal)
const REVEAL_AT = 0.6;        // let go past this share of the diagonal and it turns over

/** One face-down card you can peel from any corner, or tap to peel step by step. */
export function PeelCard({ card, width, revealed, onReveal, label }: {
  card: Card; width: number; revealed: boolean; onReveal: () => void; label: string;
}) {
  const reduced = useReducedMotion();
  const w = width;
  const h = Math.round(width * 1.4);
  const corners: Pt[] = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  const [corner, setCorner] = useState<Pt>(corners[2]);
  const [p, setP] = useState<Pt>(corners[2]);
  const [taps, setTaps] = useState(0);
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const down = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const anim = useRef(0);
  const latest = useRef<Pt>(corners[2]); // newest finger position, so onUp never reads a stale render

  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  const local = (e: RPointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /** Glide the fold to a target (instant with reduced motion). */
  const glide = (to: Pt, ms = 170) => {
    cancelAnimationFrame(anim.current);
    if (reduced) { latest.current = to; setP(to); return; }
    const from = p;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - (1 - k) ** 3;
      const np = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
      latest.current = np;
      setP(np);
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };
  const reveal = () => {
    cancelAnimationFrame(anim.current);
    sfx.flip(1);
    navigator.vibrate?.(15);
    onReveal();
  };
  /** A tap: peel the bottom-right corner a bit further; the third tap turns it over. */
  const tapPeel = () => {
    const n = taps + 1;
    if (n > TAP_STEPS.length) { reveal(); return; }
    setTaps(n);
    const c = corners[2];
    setCorner(c);
    const k = TAP_STEPS[n - 1];
    glide({ x: c.x - w * k * 1.1, y: c.y - h * k * 0.9 }, 220);
  };

  const onDown = (e: RPointerEvent) => {
    if (revealed) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const q = local(e);
    down.current = { x: q.x, y: q.y, moved: false };
    // Grab the nearest corner.
    let best = corners[0];
    for (const c of corners) if (Math.hypot(c.x - q.x, c.y - q.y) < Math.hypot(best.x - q.x, best.y - q.y)) best = c;
    latest.current = best;
    if (best.x !== corner.x || best.y !== corner.y) { setCorner(best); setP(best); setTaps(0); }
    cancelAnimationFrame(anim.current);
  };
  const onMove = (e: RPointerEvent) => {
    const d = down.current;
    if (!d || revealed) return;
    const q = local(e);
    if (!d.moved && Math.hypot(q.x - d.x, q.y - d.y) < 6) return;
    d.moved = true;
    setDragging(true);
    // The finger holds the lifted corner, so the corner follows it.
    const np = { x: Math.max(-w * 0.6, Math.min(w * 1.6, q.x)), y: Math.max(-h * 0.6, Math.min(h * 1.6, q.y)) };
    latest.current = np;
    setP(np);
  };
  const onUp = () => {
    const d = down.current;
    down.current = null;
    setDragging(false);
    if (!d || revealed) return;
    if (!d.moved) { tapPeel(); return; }
    // Peel progress = how far the corner travelled along the diagonal; a fast release always flips at 100%+.
    const diag = Math.hypot(w, h);
    const travelled = Math.hypot(latest.current.x - corner.x, latest.current.y - corner.y) / diag;
    if (travelled >= REVEAL_AT) { reveal(); return; }
    // Let go too early: the card falls flat again. Peek again.
    setTaps(0);
    glide(corner);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!revealed) tapPeel(); }
  };

  if (revealed) {
    return (
      <div className={`bac-peel done ${reduced ? '' : 'px-pop'}`} style={{ width: w, height: h }}>
        <SqueezeFace card={card} width={w} />
      </div>
    );
  }
  const f = fold(w, h, corner, p);
  return (
    <div
      ref={box}
      className={`bac-peel ${dragging ? 'dragging' : ''}`}
      style={{ width: w, height: h }}
      role="button"
      tabIndex={0}
      aria-label={`${label}: face down. Drag a corner to peel, or press to peel a little more`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onKeyDown={onKey}
    >
      <div className="bac-peel-under" aria-hidden="true"><SqueezeFace card={card} width={w} /></div>
      <div className="bac-peel-back" style={{ clipPath: f.open > 0 ? pct(f.kept, w, h) : undefined }} aria-hidden="true">
        <CardBack width={w} />
      </div>
      {f.flap.length > 2 && (
        <svg className="bac-peel-flap" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
          <defs>
            <linearGradient id={`flap-${label.replace(/\W/g, '')}`} gradientUnits="userSpaceOnUse"
              x1={f.line ? (f.line[0].x + f.line[1].x) / 2 : 0} y1={f.line ? (f.line[0].y + f.line[1].y) / 2 : 0} x2={p.x} y2={p.y}>
              <stop offset="0" stopColor="var(--card-edge)" />
              <stop offset="0.35" stopColor="var(--card)" />
              <stop offset="1" stopColor="var(--card)" />
            </linearGradient>
          </defs>
          <polygon className="bac-peel-shadow" points={pts(f.flap)} />
          <polygon points={pts(f.flap)} fill={`url(#flap-${label.replace(/\W/g, '')})`} stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
          {f.line && <line x1={f.line[0].x} y1={f.line[0].y} x2={f.line[1].x} y2={f.line[1].y} className="bac-peel-crease" />}
        </svg>
      )}
      {f.open === 0 && taps === 0 && <span className="bac-peel-hint" aria-hidden="true" />}
    </div>
  );
}

/** Keys of every card being squeezed, and whether all are peeled open. */
export function squeezeKeys(sides: { side: 'player' | 'banker'; cards: Card[] }[]) {
  return sides.flatMap(s => s.cards.map((c, i) => `${s.side}${i}${c}`));
}
export type SqueezeOpen = Record<string, boolean>;
export const squeezeDone = (sides: { side: 'player' | 'banker'; cards: Card[] }[], open: SqueezeOpen) => squeezeKeys(sides).every(k => open[k]);

/** Your squeeze: peel each card, then turn the hand over for the whole table.
 * Pass open/setOpen to share the peeled state with a button outside (web dock, phone action bar); button={false} hides the inline one. */
export function SqueezeStage({ sides, send, cardW, points, open: openProp, setOpen: setOpenProp, button = true, help = true }: {
  sides: { side: 'player' | 'banker'; cards: Card[] }[];
  send: (m: ClientMsg) => void;
  cardW: number;
  points: (cards: Card[]) => number;
  open?: SqueezeOpen;
  setOpen?: (f: (o: SqueezeOpen) => SqueezeOpen) => void;
  button?: boolean;
  help?: boolean;
}) {
  const [own, setOwn] = useState<SqueezeOpen>({});
  const open = openProp ?? own;
  const setOpen = setOpenProp ?? setOwn;
  const done = squeezeDone(sides, open);
  return (
    <div className="bac-squeeze">
      <div className="bac-sq-sides">
        {sides.map(({ side, cards }) => {
          const keys = cards.map((c, i) => `${side}${i}${c}`);
          const sideDone = keys.every(k => open[k]);
          return (
            <div key={side} className={`bac-sq-side ${side}`}>
              <div className="bac-sq-head">
                <span className={`bac-side-tag ${side}`}>{side === 'player' ? 'Player' : 'Banker'}</span>
                <span className="bac-sq-points px-num" aria-live="polite">{sideDone ? points(cards) : ''}</span>
              </div>
              <div className="bac-sq-cards">
                {cards.map((c, i) => (
                  <PeelCard key={keys[i]} card={c} width={cardW} label={`${side} card ${i + 1}`}
                    revealed={!!open[keys[i]]} onReveal={() => setOpen(o => ({ ...o, [keys[i]]: true }))} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {help && <p className="bac-sq-help">{done ? 'Now show everyone.' : 'Drag a corner to peel. Tap to peel a little at a time.'}</p>}
      {button && (
        <Button color={done ? 'yellow' : 'panel'} block onClick={() => send({ t: 'bac_open' })}>
          {done ? 'Show the table' : 'Just flip them'}
        </Button>
      )}
    </div>
  );
}
