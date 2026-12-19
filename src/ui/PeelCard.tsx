import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as RPointerEvent } from 'react';
import type { Card, PeelEdge } from '../../shared/types';
import { useReducedMotion } from './motion';
import { inkOf, paintBack, paintFace, type Ink } from './peelArt';
import { sfx } from '../sound';
import '../common/baccaratSqueeze.css';

/*
 * A face-down card you bend open with a finger or the mouse. Shared by every game.
 *
 * The card is paper wrapped round a cylinder that rolls in from the side you hold. u points from that
 * side into the card; s is how far a point of the card is from the lifted end along u; c is where the
 * card leaves the table. Points with s < c climb the cylinder: the back foreshortens on the way up, then
 * the underside (the face) comes into view and lies back over the card, so you read the edge of the face
 * first. It is drawn as thin slices across u on a canvas, at most once a frame.
 */

type Pt = { x: number; y: number };
const DIRS: Record<PeelEdge, Pt> = {
  n: { x: 0, y: 1 }, s: { x: 0, y: -1 }, w: { x: 1, y: 0 }, e: { x: -1, y: 0 },
  nw: { x: 1, y: 1 }, ne: { x: -1, y: 1 }, sw: { x: 1, y: -1 }, se: { x: -1, y: -1 },
};
const unit = (p: Pt): Pt => { const l = Math.hypot(p.x, p.y) || 1; return { x: p.x / l, y: p.y / l }; };
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2);

/** Where a point at s ends up along u when the card leaves the table at c on a cylinder of radius r. */
function along(s: number, c: number, r: number) {
  const a = c - s;
  if (a <= 0) return s;
  return a < Math.PI * r ? c - r * Math.sin(a / r) : c + a - Math.PI * r;
}

/** How far the card must have lifted for the point at s to have been pulled by d. */
function liftFor(d: number, s: number, r: number) {
  if (d <= 0) return 0;
  let lo = s;
  let hi = s + d + Math.PI * r;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (along(s, m, r) - s < d) lo = m; else hi = m; }
  return hi;
}

const TAP_STEPS = [0.36, 0.62]; // how far each tap pulls the near edge across (share of the card); the third turns it
const OPEN_AT = 0.92;           // let go with the edge this far across and it turns over
const FLICK = 0.45;             // or let go moving this fast (px per ms) at least FLICK_AT across
const FLICK_AT = 0.3;
const FOLLOW_MS = 28;           // the paper trails the finger by about this much
const FLAT_MS = 260;
export const TURN_MS = 480;
export const SLOW_TURN_MS = 900;

export interface PeelProgress { edge: PeelEdge; amt: number }

/** One face-down card: drag any side or corner to bend it, swipe across to open it, or tap to peel step by step. */
export function PeelCard({ card, width, revealed, onReveal, label, onPeel, watch, slow }: {
  /** null = not known here (someone else is peeling it, or the table is about to turn it). */
  card: Card | null;
  width: number; revealed: boolean; onReveal?: () => void; label: string;
  /** How far it is bent right now (0 = flat), for showing the peel to others. Called as it moves. */
  onPeel?: (p: PeelProgress) => void;
  /** Someone else's peel: the card follows this and cannot be touched. */
  watch?: PeelProgress;
  /** Turn it over slowly when it opens. */
  slow?: boolean;
}) {
  const reduced = useReducedMotion();
  const w = Math.round(width);
  const h = Math.round(width * 1.4);
  const ol = w < 40 ? 2 : 3;
  const readOnly = !!watch || !onReveal;
  const [dragging, setDragging] = useState(false);
  const [touched, setTouched] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  // Everything that moves lives here, outside React, so a drag never re-renders.
  const m = useRef({
    u: DIRS.s as Pt, c: 0,                       // the bend on screen
    grab: 0, want: 0, wantU: DIRS.s as Pt,       // the bend the finger asks for
    edge: 's' as PeelEdge, taps: 0, turn: revealed ? 1 : 0, raf: 0, last: 0,
    down: null as null | { x: number; y: number; edge: PeelEdge | null; moved: boolean; trail: { t: number; x: number; y: number }[] },
  }).current;
  const art = useRef<{ key: string; back: HTMLCanvasElement; face: HTMLCanvasElement; open: HTMLCanvasElement; ink: Ink } | null>(null);
  const spare = useRef<HTMLCanvasElement[]>([]);
  /** A cleared working canvas, reused between frames. */
  const scratch = (i: number, sw: number, sh: number, dpr: number) => {
    const o = (spare.current[i] ??= document.createElement('canvas'));
    o.width = Math.ceil(sw * dpr);
    o.height = Math.ceil(sh * dpr);
    return o.getContext('2d')!;
  };
  const props = useRef({ card, revealed, onReveal, onPeel, reduced });
  props.current = { card, revealed, onReveal, onPeel, reduced };

  const r = w * 0.13; // how tightly the paper curls
  const W = w + 2 * ol;
  const H = h + 2 * ol;
  const pad = Math.round(h * 0.55); // room for the lifted part to hang past the card
  /** Card length along u. */
  const span = (u: Pt) => Math.abs(u.x) * W + Math.abs(u.y) * H;

  const draw = () => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const key = `${props.current.card}|${w}|${dpr}`;
    if (art.current?.key !== key) {
      const k = inkOf(cv);
      art.current = {
        key, ink: k, back: paintBack(W, H, ol, dpr, k),
        face: paintFace(props.current.card, W, H, ol, dpr, k, false), open: paintFace(props.current.card, W, H, ol, dpr, k, true),
      };
    }
    const CW = W + 2 * pad;
    const CH = H + 2 * pad;
    if (cv.width !== Math.round(CW * dpr)) { cv.width = Math.round(CW * dpr); cv.height = Math.round(CH * dpr); }
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, CW, CH);
    g.translate(CW / 2, CH / 2);
    bend(g, dpr, art.current, m.u, m.c, m.turn);
  };

  /** Paint the card, centred on 0,0, lifted to c from the side u points away from. turn 0..1 = turning over for good. */
  const bend = (g: CanvasRenderingContext2D, dpr: number, a: NonNullable<typeof art.current>, u: Pt, c: number, turn: number) => {
    if (turn >= 1) { g.drawImage(a.open, -W / 2, -H / 2, W, H); return; }
    const len = span(u);
    if (c <= 0.5) { g.drawImage(a.back, -W / 2, -H / 2, W, H); return; }
    const cross = Math.abs(u.x) * H + Math.abs(u.y) * W;
    const ang = Math.atan2(u.y, u.x);
    // The card seen square-on to u: x runs 0..len from the lifted end. The face is the mirror image underneath.
    const square = (img: HTMLCanvasElement, mirror: boolean) => {
      const q = scratch(mirror ? 0 : 1, len, cross, dpr);
      q.scale(dpr, dpr);
      q.translate(len / 2, cross / 2);
      q.rotate(-ang);
      if (mirror) q.scale(-1, 1);
      q.drawImage(img, -W / 2, -H / 2, W, H);
      return q.canvas;
    };
    const back = square(a.back, false);
    const face = square(a.face, true);
    g.save();
    g.rotate(ang);
    // Turning over rolls the card sideways by its own length; keep what you can see of it centred.
    const lo = c - len > (Math.PI * r) / 2 ? along(len, c, r) : c - r;
    const hi = Math.max(along(0, c, r), Math.min(c, len));
    const home = (lo + (c < len ? Math.max(hi, len) : hi) - len) / 2;
    g.translate(-len / 2 - home * ease(Math.min(1, turn * 3)), -cross / 2);

    /** Slices of one side of the paper between two angles round the curl, shaded, as its own layer. */
    const layer = (img: HTMLCanvasElement, from: number, to: number, shade: (th: number) => number) => {
      const x0 = c - r - 2;
      const q = scratch(img === face ? 2 : 3, Math.max(r, c + r - Math.PI * r) + 4, cross + 24, dpr);
      const o = q.canvas;
      q.scale(dpr, dpr);
      q.translate(-x0, 12);
      const top = Math.min(to, c / r);
      const n = Math.max(1, Math.ceil(((top - from) * r) / 1.5));
      for (let i = 0; i < n; i++) {
        const t0 = from + ((top - from) * i) / n;
        const t1 = from + ((top - from) * (i + 1)) / n;
        slice(q, img, c - t1 * r, c - t0 * r, c - r * Math.sin(t1), c - r * Math.sin(t0), (r * (1 - Math.cos((t0 + t1) / 2))), shade((t0 + t1) / 2));
      }
      // Past the curl the rest of the paper lies flat, face up.
      if (to >= Math.PI && c > Math.PI * r) slice(q, img, 0, c - Math.PI * r, 2 * c - Math.PI * r, c, 2 * r, shade(Math.PI));
      return { o, x0 };
    };
    const slice = (q: CanvasRenderingContext2D, img: HTMLCanvasElement, s0: number, s1: number, xa: number, xb: number, z: number, dark: number) => {
      const a0 = Math.max(0, s0);
      const a1 = Math.min(len, s1);
      if (a1 - a0 < 0.01) return;
      // Part of the slice may hang off the far end of the card while it turns over.
      const f = (s: number) => xa + ((xb - xa) * (s - s0)) / (s1 - s0);
      const X0 = f(a0);
      const X1 = f(a1);
      const grow = 1 + z / (len * 5); // nearer the eye
      q.save();
      q.translate(X0, cross / 2);
      q.scale(X1 >= X0 ? 1 : -1, grow);
      const dw = Math.abs(X1 - X0) + 0.6;
      q.drawImage(img, a0 * dpr, 0, Math.max(0.5, (a1 - a0) * dpr), img.height, 0, -cross / 2, dw, cross);
      if (dark) {
        q.globalCompositeOperation = 'source-atop';
        q.fillStyle = dark > 0 ? `rgba(14, 22, 27, ${dark})` : `rgba(255, 255, 255, ${-dark})`;
        q.fillRect(0, -cross / 2, dw, cross);
      }
      q.restore();
    };
    const put = ({ o, x0 }: { o: HTMLCanvasElement; x0: number }) => g.drawImage(o, x0, -12, o.width / dpr, o.height / dpr);

    // 1. The part still flat on the table.
    if (c < len) g.drawImage(back, c * dpr, 0, (len - c) * dpr, back.height, c, 0, len - c, cross);
    // 2. The back climbing the curl: darker as it turns away. Steps, not a smooth blend, to sit with the pixel art.
    const steps = (v: number) => Math.round(v * 12) / 12;
    const rim = (th: number) => r * (1 - Math.sin(th)) < 1.4; // the ink line where the paper turns out of sight
    const q90 = Math.PI / 2;
    const up = layer(back, 0, q90, th => (rim(th) ? 0.9 : steps(0.55 * Math.sin(th) ** 2)));
    const high = Math.min(1, c / (q90 * r));
    g.save();
    g.shadowColor = `rgba(14, 22, 27, ${0.45 * high})`;
    g.shadowBlur = 10 * dpr * high;
    const rot = (x: number, y: number) => { g.shadowOffsetX = (x * u.x - y * u.y) * dpr; g.shadowOffsetY = (x * u.y + y * u.x) * dpr; };
    rot(-2 * high, 0);
    put(up);
    g.restore();
    if (c <= q90 * r) { g.restore(); return; }
    // 3. The face coming over the top: in its own shade at the curl, a soft highlight where it rolls over, then flat.
    const over = layer(face, q90, Math.PI, th => {
      const k = (th - q90) / q90;
      return rim(th) ? 0.9 : steps(0.6 * (1 - k) ** 1.1);
    });
    const lift = clamp((c - q90 * r) / (q90 * r), 0, 1) * (1 - turn);
    g.save();
    g.shadowColor = `rgba(14, 22, 27, ${0.5 * lift})`;
    g.shadowBlur = 12 * dpr * lift;
    rot(7 * lift, 0);
    put(over);
    // The paper's own thickness along the lifted end.
    g.shadowColor = a.ink.edge;
    g.shadowBlur = 0;
    rot(2, 0);
    put(over);
    g.restore();
  };

  // ---------- movement ----------
  const stop = () => { cancelAnimationFrame(m.raf); m.raf = 0; };
  const tell = (amt: number) => props.current.onPeel?.({ edge: m.edge, amt: clamp(amt, 0, 1) });

  /** The card trails the finger (or the other player's finger) until it gets there. */
  const follow = (ms = FOLLOW_MS) => {
    if (m.raf) return;
    m.last = performance.now();
    const tick = (t: number) => {
      const k = props.current.reduced ? 1 : 1 - Math.exp(-Math.max(1, t - m.last) / ms);
      m.last = t;
      const goal = liftFor(m.want, m.grab, r);
      m.c += (goal - m.c) * k;
      m.u = unit({ x: m.u.x + (m.wantU.x - m.u.x) * k, y: m.u.y + (m.wantU.y - m.u.y) * k });
      const there = Math.abs(goal - m.c) < 0.3 && Math.hypot(m.u.x - m.wantU.x, m.u.y - m.wantU.y) < 0.003;
      if (there) { m.c = goal; m.u = m.wantU; }
      draw();
      m.raf = there ? 0 : requestAnimationFrame(tick);
    };
    m.raf = requestAnimationFrame(tick);
  };

  /** Move c (and settle u onto a straight axis when turning) over ms. */
  const animate = (ms: number, fn: (k: number) => void, done?: () => void) => {
    stop();
    if (props.current.reduced) { fn(1); draw(); done?.(); return; }
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = clamp((t - t0) / ms, 0, 1);
      fn(k);
      draw();
      if (k < 1) m.raf = requestAnimationFrame(tick);
      else { m.raf = 0; done?.(); }
    };
    m.raf = requestAnimationFrame(tick);
  };

  /** Lay it flat again. */
  const flat = () => {
    const from = m.c;
    m.want = 0;
    m.taps = 0;
    tell(0);
    animate(FLAT_MS, k => { m.c = from * (1 - k) ** 2.2; });
  };

  /** Carry the bend right across until the card has turned over, sliding back to where it lay. */
  const turnOver = (ms: number) => {
    if (m.turn > 0) return;
    const c0 = m.c;
    const u0 = m.u;
    const ax: Pt = Math.abs(u0.x) / W >= Math.abs(u0.y) / H ? { x: Math.sign(u0.x) || 1, y: 0 } : { x: 0, y: Math.sign(u0.y) || 1 };
    m.turn = 0.0001;
    animate(ms, k => {
      const e = ease(k);
      m.u = unit({ x: u0.x + (ax.x - u0.x) * Math.min(1, e * 1.6), y: u0.y + (ax.y - u0.y) * Math.min(1, e * 1.6) });
      m.c = c0 + (span(m.u) + Math.PI * r - c0) * e;
      m.turn = Math.max(0.0001, k);
    });
  };

  const reveal = () => {
    if (m.turn > 0) return;
    m.down = null;
    setDragging(false);
    sfx.flip(1);
    navigator.vibrate?.(15);
    turnOver(TURN_MS);
    props.current.onReveal?.();
  };

  // The art depends on the pixel font, the card and the size.
  useEffect(() => {
    art.current = null;
    draw();
    let on = true;
    document.fonts?.load('40px VT323').then(() => { if (on) { art.current = null; draw(); } });
    return () => { on = false; };
  }, [card, w]);
  useEffect(() => stop, []);

  // Opened from outside (the server, a button, the clock): turn it from however it lies now.
  useEffect(() => {
    if (revealed && m.turn === 0) {
      m.down = null;
      setDragging(false);
      if (m.c < 1) m.u = m.wantU = DIRS.w;
      turnOver(slow ? SLOW_TURN_MS : TURN_MS);
    } else if (!revealed && m.turn >= 1) { stop(); m.turn = 0; m.c = 0; m.want = 0; m.taps = 0; draw(); }
  }, [revealed]);

  useEffect(() => {
    if (!watch || m.turn > 0) return;
    const u = unit(DIRS[watch.edge]);
    if (m.c < 1) m.u = u;
    m.wantU = u;
    m.grab = 0;
    m.want = watch.amt * span(u);
    follow(120);
  }, [watch?.edge, watch?.amt, w]);

  /** The side or corner under the finger; null in the middle, where the way you drag decides. */
  const edgeAt = (x: number, y: number): PeelEdge | null => {
    const fx = x / w;
    const fy = y / h;
    const v = fy < 0.24 ? 'n' : fy > 0.76 ? 's' : '';
    const e = fx < 0.3 ? 'w' : fx > 0.7 ? 'e' : '';
    return (v + e || null) as PeelEdge | null;
  };

  const local = (e: RPointerEvent): Pt => {
    const b = box.current!.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };

  const onDown = (e: RPointerEvent) => {
    if (readOnly || m.turn > 0 || m.down || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const q = local(e);
    m.down = { x: q.x, y: q.y, edge: edgeAt(q.x, q.y), moved: false, trail: [] };
  };

  const onMove = (e: RPointerEvent) => {
    const d = m.down;
    if (!d || m.turn > 0) return;
    const q = local(e);
    const v = { x: q.x - d.x, y: q.y - d.y };
    if (!d.moved) {
      if (Math.hypot(v.x, v.y) < 4) return;
      d.moved = true;
      setDragging(true);
      setTouched(true);
      // Pulled away from the card, or from the middle: lift the side behind the finger instead.
      const out = d.edge && DIRS[d.edge].x * v.x + DIRS[d.edge].y * v.y < 0;
      if (!d.edge || out) d.edge = Math.abs(v.x) > Math.abs(v.y) ? (v.x > 0 ? 'w' : 'e') : v.y > 0 ? 'n' : 's';
      m.edge = d.edge;
      m.taps = 0;
      if (m.c < 1) m.u = unit(DIRS[d.edge]);
      stop();
    }
    const now = performance.now();
    d.trail.push({ t: now, x: v.x, y: v.y });
    while (d.trail.length > 2 && now - d.trail[0].t > 90) d.trail.shift();
    // A side lifts nearly square, tilting a little with the finger; a corner folds whichever way it is pulled.
    const dir = DIRS[d.edge!];
    const corner = d.edge!.length === 2;
    let u: Pt;
    if (corner) {
      const lean = unit({ x: dir.x * W, y: dir.y * H });
      u = unit({ x: lean.x * 40 + Math.max(0, v.x * dir.x) * dir.x, y: lean.y * 40 + Math.max(0, v.y * dir.y) * dir.y });
    } else {
      const fwd = Math.max(40, v.x * dir.x + v.y * dir.y);
      const side = clamp((dir.x ? v.y : v.x) / fwd, -1, 1) * 0.22;
      u = unit(dir.x ? { x: dir.x, y: side } : { x: side, y: dir.y });
    }
    m.wantU = u;
    // How far in from the lifted end the finger took hold.
    const from = { x: u.x > 0 ? -W / 2 : W / 2, y: u.y > 0 ? -H / 2 : H / 2 };
    m.grab = clamp((d.x - w / 2 - from.x) * u.x + (d.y - h / 2 - from.y) * u.y, 0, span(u) * 0.3);
    m.want = clamp(v.x * u.x + v.y * u.y, 0, span(u));
    follow();
    tell(m.want / span(u));
    if (m.want >= span(u) * 0.99) reveal(); // pulled clean across
  };

  const onUp = (e: RPointerEvent) => {
    const d = m.down;
    m.down = null;
    setDragging(false);
    if (!d || m.turn > 0) return;
    if (e.type === 'pointercancel') { flat(); return; }
    if (!d.moved) { tapPeel(); return; }
    const a = d.trail[0];
    const b = d.trail[d.trail.length - 1];
    const speed = b.t > a.t ? ((b.x - a.x) * m.wantU.x + (b.y - a.y) * m.wantU.y) / Math.max(16, b.t - a.t) : 0;
    const still = performance.now() - b.t > 80;
    const amt = m.want / span(m.wantU);
    if (amt >= OPEN_AT || (!still && speed >= FLICK && amt >= FLICK_AT)) reveal();
    else flat();
  };

  /** A tap or a key: lift the near edge a bit further; the third one turns the card over. */
  const tapPeel = () => {
    if (readOnly || m.turn > 0) return;
    setTouched(true);
    if (m.taps >= TAP_STEPS.length) { reveal(); return; }
    m.edge = 's';
    m.wantU = DIRS.s;
    if (m.c < 1) m.u = DIRS.s;
    m.grab = 0;
    m.want = TAP_STEPS[m.taps++] * H;
    tell(m.want / H);
    stop();
    follow(110);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) tapPeel(); }
    if (e.key === 'Escape' && m.taps) flat();
  };

  const name = card && `${card[0] === 'T' ? '10' : card[0]} of ${{ s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }[card[1]]}`;
  const hands = readOnly || revealed
    ? { role: 'img', 'aria-label': revealed && name ? `${label}: ${name}` : `${label}: face down` }
    : {
      role: 'button', tabIndex: 0, onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp, onKeyDown: onKey,
      'aria-label': `${label}: face down. Drag a side or corner to peel, swipe across to open, or press to peel a little more`,
    };
  return (
    <div ref={box} className={`bac-peel ${dragging ? 'dragging' : ''} ${revealed ? 'done' : ''} ${readOnly ? 'watch' : ''}`} style={{ width: w, height: h }} {...hands}>
      <canvas ref={canvas} className="bac-peel-canvas" aria-hidden="true"
        style={{ left: -pad - ol, top: -pad - ol, width: W + 2 * pad, height: H + 2 * pad }} />
      {!readOnly && !revealed && !touched && <span className="bac-peel-hint" aria-hidden="true" />}
    </div>
  );
}
