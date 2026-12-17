import { Fragment, useEffect, useRef, useState } from 'react';
import { SPLITS, fmt, isAK47Wild } from '../../shared/types';
import type { Card, ClientMsg, SeatView, TableView } from '../../shared/types';
import { ChipStack, FlipCard } from '../Card';
import type { Vars } from '../util';

const SWIPE = 60;

const PAIR_COLORS = ['#e8c45c', '#5cc8e8', '#e85c9a'];

/** Your cards shrink on short screens so the table above keeps enough room for the seats and boards. */
const heightCap = () => (window.innerHeight < 760 ? Math.max(48, Math.floor(window.innerHeight * 0.1)) : Infinity);

export function pendingTitle(kind: string, count: number, everyone = false): string {
  if (kind === 'arrange') return everyone ? 'Everyone is making their pairs' : 'Make your 3 pairs: tap 2 cards, then 2 more';
  if (kind === 'drop_pair') return everyone ? 'Everyone drops a pair' : 'Tap the pair you want to drop';
  return everyone ? `Everyone drops ${count} card${count > 1 ? 's' : ''}` : `Tap ${count === 1 ? 'the card' : `${count} cards`} you want to drop`;
}

export function MyCards({ s, me, picked, onTap, delay }: {
  s: TableView; me: SeatView; picked: number[]; onTap: (i: number) => void; delay: number;
}) {
  const [peek, setPeek] = useState(false);
  const p = s.pending;
  const choosing = !!p && !s.myReady && !me.folded;
  const up = peek || choosing || !!me.handName;
  const n = me.cards.length;
  const width = Math.min(window.innerWidth > 700 ? 100 : 80, heightCap(), Math.floor((Math.min(window.innerWidth, 560) - 48) / (n * 0.92 + 0.2)));
  const arranging = choosing && p!.kind === 'arrange';
  const grouped = s.pairs && !arranging && n > 2; // show locked pairs with a gap between them
  const pairOf = (i: number): number | null => {
    if (arranging) {
      const k = picked.indexOf(i);
      if (k >= 0) return Math.floor(k / 2);
      return picked.length >= 4 ? 2 : null;
    }
    return grouped ? Math.floor(i / 2) : null;
  };
  return (
    <div className={`my-cards ${me.folded ? 'folded' : ''} ${up ? 'up' : ''} ${choosing ? 'choosing' : ''}`}
      onClick={() => { if (!choosing) setPeek(v => !v); }} onContextMenu={e => e.preventDefault()}>
      {me.cards.map((c, i) => {
        const pair = pairOf(i);
        const isPicked = picked.includes(i) && !arranging;
        return (
          <div key={i} className={`my-card deal-up ${grouped && i % 2 === 1 && i < n - 1 ? 'pair-end' : ''}`}
            style={{ animationDelay: `${delay + i * 0.15}s` }}
            onClick={() => onTap(i)}>
            <div className={`tilt ${isPicked ? 'picked' : ''}`}
              style={{ '--rot': `${(i - (n - 1) / 2) * (n > 3 ? 4 : 7)}deg` } as Vars}>
              <FlipCard card={c} up={up} width={width} wild={s.wild && !!c && isAK47Wild(c)} />
              {pair != null && up && <span className="pair-tag" style={{ background: PAIR_COLORS[pair] }}>{pair + 1}</span>}
              {isPicked && <span className="drop-tag">DROP</span>}
            </div>
          </div>
        );
      })}
      {!up && !me.folded && <div className="peek-hint">Tap to look</div>}
    </div>
  );
}

/**
 * Split games: your cards in two labeled hands. Tap "Swap cards", then a card in each hand
 * to trade them. You can keep changing until showdown.
 */
export function SplitCards({ s, me, send, delay }: { s: TableView; me: SeatView; send: (m: ClientMsg) => void; delay: number }) {
  const [peek, setPeek] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const split = SPLITS[s.split!];
  const cards = me.cards as Card[];
  const n = cards.length;
  const canSwap = s.phase === 'playing' && !me.folded;
  const up = peek || swapping || !!me.handName;
  // Short screens: smaller cards and a small swap button between the hands, so the table keeps its height.
  const short = window.innerHeight < 700;
  const width = Math.min(window.innerWidth > 700 ? 92 : 76, Math.floor(heightCap() * (short ? 0.68 : 0.8)), Math.floor((Math.min(window.innerWidth, 560) - 64) / (n * 0.95 + 0.2)));
  const groupOf = (i: number) => (i < split.sizes[0] ? 0 : 1);
  useEffect(() => { if (!canSwap) { setSwapping(false); setSel(null); } }, [canSwap]);

  const tap = (i: number) => {
    if (!swapping) return;
    if (sel == null || groupOf(sel) === groupOf(i)) { setSel(sel === i ? null : i); return; }
    const next = [...cards];
    [next[sel], next[i]] = [next[i], next[sel]];
    send({ t: 'arrange', cards: next });
    setSel(null);
  };
  const groups = [[...Array(split.sizes[0]).keys()], [...Array(n - split.sizes[0]).keys()].map(k => k + split.sizes[0])];
  const toggleSwap = () => { setSwapping(!swapping); setSel(null); setPeek(true); };
  const swapHint = sel == null ? 'Tap a card to move · Done' : 'Now tap a card in the other hand';

  return (
    <div className={`split-hand ${me.folded ? 'folded' : ''}`}>
      <div className={`my-cards split ${up ? 'up' : ''}`}
        onClick={() => { if (!swapping) setPeek(v => !v); }} onContextMenu={e => e.preventDefault()}>
        {groups.map((idxs, g) => (
          <Fragment key={g}>
          {g === 1 && short && canSwap && (
            <button className={`swap-mini ${swapping ? 'on' : ''}`} aria-label={swapping ? 'Done swapping' : 'Swap cards'}
              onClick={e => { e.stopPropagation(); toggleSwap(); }}>{swapping ? '✓' : '⇄'}</button>
          )}
          <div className="split-group">
            <div className="split-cards">
              {idxs.map(i => (
                <div key={i} className="my-card deal-up" style={{ animationDelay: `${delay + i * 0.12}s` }} onClick={() => tap(i)}>
                  <div className={`tilt ${sel === i ? 'picked' : ''}`}>
                    <FlipCard card={cards[i]} up={up} width={width} wild={false} />
                  </div>
                </div>
              ))}
            </div>
            <div className={`split-label ${s.split === 'highlow' && g === 1 ? 'low' : ''}`}>{split.labels[g]}</div>
          </div>
          </Fragment>
        ))}
        {!up && !me.folded && <div className="peek-hint">Tap to look</div>}
        {short && swapping && <div className="peek-hint">{swapHint}</div>}
      </div>
      {canSwap && !short && (
        <button className={`pill swap-btn ${swapping ? 'on' : ''}`} onClick={toggleSwap}>
          {swapping ? swapHint : '⇄ Swap cards'}
        </button>
      )}
    </div>
  );
}

export function PendingControls({ s, me, picked, setPicked, send }: {
  s: TableView; me: SeatView; picked: number[]; setPicked: (p: number[]) => void; send: (m: ClientMsg) => void;
}) {
  const p = s.pending!;
  const cards = me.cards as Card[];
  let ready = false;
  let label = '';
  let submit = () => {};
  if (p.kind === 'arrange') {
    ready = picked.length >= 4;
    label = 'Lock pairs';
    submit = () => send({ t: 'arrange', cards: [...picked, ...cards.map((_, i) => i).filter(i => !picked.includes(i))].map(i => cards[i]) });
  } else {
    const need = p.kind === 'drop_pair' ? 2 : p.count;
    ready = picked.length === need;
    label = p.kind === 'drop_pair' ? 'Drop pair' : `Drop ${need === 1 ? 'card' : `${need} cards`}`;
    submit = () => send({ t: 'discard', cards: picked.map(i => cards[i]) });
  }
  return (
    <div className="actions">
      <div className="status">{pendingTitle(p.kind, p.count)}</div>
      {s.turnMsLeft != null && (
        <div className="timer wide" key={`${s.handNo}-${s.street}-${p.kind}`}>
          <i style={{ '--from': s.turnMsLeft / s.turnMsTotal, animationDuration: `${s.turnMsLeft}ms` } as Vars} />
        </div>
      )}
      <div className="row">
        {p.kind === 'arrange' && <button className="btn" onClick={() => setPicked([])}>Reset</button>}
        <button className="btn primary" disabled={!ready} onClick={submit}>{label}</button>
      </div>
    </div>
  );
}

export function PokerActions({ s, me, send }: { s: TableView; me?: SeatView; send: (m: ClientMsg) => void }) {
  const myTurn = s.phase === 'playing' && s.toAct === s.you && !!me;
  const [raising, setRaising] = useState(false);
  const [amount, setAmount] = useState(s.minRaiseTo);
  useEffect(() => { setRaising(false); setAmount(s.minRaiseTo); }, [s.toAct, s.street, s.handNo, s.currentBet]);

  if (me && me.chips === 0 && !(s.phase === 'playing' && me.inHand && !me.folded)) {
    return (
      <div className="actions">
        <button className="btn primary" onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</button>
      </div>
    );
  }

  if (!myTurn || !me) {
    const acting = s.seats.find(x => x.id === s.toAct);
    let text = '';
    if (s.phase === 'playing' && acting) text = `Waiting for ${acting.name}…`;
    if (s.pending) text = `Waiting for ${s.seats.filter(x => x.waiting).map(x => x.name).join(', ') || 'others'}…`;
    if (s.phase === 'choosing') text = 'New hand coming up';
    return <div className="actions"><div className="status">{text || s.log[s.log.length - 1] || ''}</div></div>;
  }

  const bets = s.seats.reduce((t, x) => t + x.bet, 0);
  const potTotal = s.pot + bets;
  const clamp = (v: number) => Math.max(s.minRaiseTo, Math.min(s.maxRaiseTo, Math.round(v)));
  const canRaise = s.maxRaiseTo > s.currentBet && s.maxRaiseTo > me.bet + s.callAmount;
  const verb = s.currentBet === 0 ? 'Bet' : 'Raise';
  const allInAmount = amount >= s.maxRaiseTo;
  const doRaise = () => send({ t: 'act', action: allInAmount ? 'allin' : 'raise', amount });

  if (raising) {
    const quick: [string, number][] = [
      ['Min', s.minRaiseTo],
      ['½ Pot', clamp(s.currentBet + (potTotal + s.callAmount) / 2)],
      ['Pot', clamp(s.currentBet + potTotal + s.callAmount)],
      ['All in', s.maxRaiseTo],
    ];
    return (
      <div className="actions raise-panel">
        <div className="row quick">
          {quick.map(([label, v]) => (
            <button key={label} className={`chip-btn ${amount === v ? 'on' : ''}`} onClick={() => setAmount(v)}>{label}</button>
          ))}
        </div>
        <input type="range" min={s.minRaiseTo} max={s.maxRaiseTo} step={s.blinds.sb}
          value={amount} onChange={e => setAmount(clamp(Number(e.target.value)))} />
        <div className="row">
          <button className="btn" onClick={() => setRaising(false)}>Back</button>
          <PushChips amount={amount} label={allInAmount ? 'All in' : `${verb} to`} onPush={doRaise} />
        </div>
      </div>
    );
  }

  return (
    <div className="actions">
      <div className="row">
        <button className="btn fold" onClick={() => send({ t: 'act', action: 'fold' })}>Fold</button>
        {s.callAmount === 0
          ? <button className="btn call" onClick={() => send({ t: 'act', action: 'check' })}>Check</button>
          : <button className="btn call" onClick={() => send({ t: 'act', action: 'call' })}>
              {s.callAmount >= me.chips ? 'All in' : 'Call'} {fmt(s.callAmount)}
            </button>}
        {canRaise && <button className="btn raise" onClick={() => setRaising(true)}>{verb}</button>}
      </div>
    </div>
  );
}

/** Drag the chip stack up toward the table to bet, like pushing chips in. Tapping the button also works. */
function PushChips({ amount, label, onPush }: { amount: number; label: string; onPush: () => void }) {
  const [dy, setDy] = useState(0);
  const start = useRef<number | null>(null);
  const armed = dy < -SWIPE;
  const reset = () => { start.current = null; setDy(0); };
  return (
    <div className="push"
      onPointerDown={e => { start.current = e.clientY; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ok */ } }}
      onPointerMove={e => { if (start.current != null) setDy(Math.max(-140, Math.min(0, e.clientY - start.current))); }}
      onPointerUp={() => { if (start.current != null && (armed || dy > -6)) onPush(); reset(); }}
      onPointerCancel={reset}>
      <div className={`push-chips ${armed ? 'armed' : ''}`} style={{ transform: `translateY(${dy}px)` }}>
        <ChipStack amount={amount} className="static" />
      </div>
      <div className="push-label">{armed ? 'Release to push' : `${label} ${fmt(amount)}`}</div>
    </div>
  );
}

const SPARK_COLORS = ['#ff2bd6', '#19e8ff', '#ffd84d', '#8b5cff', '#2bff9a', '#ffffff'];

/** Neon fireworks over the table at showdown. Deterministic per hand so re-renders don't reshuffle them. */
export function Fireworks({ seed, big }: { seed: number; big: boolean }) {
  let x = (seed * 9301 + 49297) % 233280;
  const rnd = () => { x = (x * 9301 + 49297) % 233280; return x / 233280; };
  const bursts = Array.from({ length: big ? 6 : 3 }, (_, b) => {
    const color = SPARK_COLORS[Math.floor(rnd() * SPARK_COLORS.length)];
    const n = 18;
    return {
      left: `${15 + rnd() * 70}%`, top: `${12 + rnd() * 45}%`, delay: 0.45 + b * 0.32 + rnd() * 0.15,
      sparks: Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2 + rnd() * 0.2;
        const r = 46 + rnd() * 34;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r, a: (a * 180) / Math.PI, c: rnd() < 0.7 ? color : SPARK_COLORS[Math.floor(rnd() * 6)] };
      }),
    };
  });
  return (
    <div className="fireworks" aria-hidden="true">
      {bursts.map((b, bi) => (
        <div key={bi} className="burst" style={{ left: b.left, top: b.top }}>
          {b.sparks.map((p, i) => (
            <i key={i} className="spark" style={{ '--x': `${p.x}px`, '--y': `${p.y}px`, '--a': `${p.a}deg`, '--c': p.c, '--d': `${b.delay}s` } as Vars} />
          ))}
        </div>
      ))}
    </div>
  );
}
