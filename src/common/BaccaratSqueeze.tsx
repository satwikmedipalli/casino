import { useEffect, useRef, useState } from 'react';
import type { BacFocus, Card, ClientMsg } from '../../shared/types';
import { PeelCard, type PeelProgress } from '../ui/PeelCard';
import { cardCheck, peelFeed } from './peelFeed';
import { focusName, isSlowTurn, type Bac } from './baccarat';

/*
 * The card everyone is watching, big in the middle of the table. The squeezer bends it open here, the
 * others see it bend (never what it is), and a card nobody squeezes is turned over slowly by the table.
 */

const SEND_MS = 120; // how often your own peel goes out to the others

/** Passes your peel on at a low rate; the last position always goes out. */
function usePeelSender(send: (m: ClientMsg) => void) {
  const st = useRef({ at: 0, timer: 0, next: null as PeelProgress | null }).current;
  useEffect(() => () => clearTimeout(st.timer), []);
  return (p: PeelProgress) => {
    st.next = p;
    if (st.timer) return;
    st.timer = window.setTimeout(() => {
      st.timer = 0;
      st.at = performance.now();
      if (st.next) send({ t: 'bac_peel', edge: st.next.edge, amt: Math.round(st.next.amt * 100) / 100 });
    }, Math.max(0, SEND_MS - (performance.now() - st.at)));
  };
}

function FocusCard({ f, card, mine, width, send }: { f: BacFocus; card: Card | null; mine: boolean; width: number; send: (m: ClientMsg) => void }) {
  const [at, setAt] = useState<PeelProgress>({ edge: f.edge, amt: f.amt });
  useEffect(() => { setAt({ edge: f.edge, amt: f.amt }); }, [f]);
  useEffect(() => peelFeed.on(p => { if (p.side === f.side && p.i === f.i) setAt({ edge: p.edge, amt: p.amt }); }), [f.side, f.i]);
  const onPeel = usePeelSender(send);
  const label = focusName(f);
  const opened = useRef(0);
  const [again, setAgain] = useState(0);
  useEffect(() => cardCheck.on(() => {
    if (f.open || !opened.current || Date.now() - opened.current < 1000) return;
    opened.current = 0;
    setAgain(n => n + 1);
  }), [f.open]);
  // Keep the same element from face down to open, so the card turns from however it was bent.
  return mine
    ? <PeelCard key={again} card={card} width={width} revealed={f.open} label={label} onPeel={onPeel}
        onReveal={() => { opened.current = Date.now(); if (!f.open) send({ t: 'bac_open', side: f.side, i: f.i }); }} />
    : <PeelCard card={card} width={width} revealed={f.open} label={label} watch={f.by ? at : undefined} slow={isSlowTurn(f)} />;
}

export function BacFocusStage({ b, handNo, width, send }: { b: Bac; handNo: number; width: number; send: (m: ClientMsg) => void }) {
  const { bac } = b;
  const f = bac.focus;
  return (
    <div className="bac-focus">
      {f
        ? <FocusCard key={`${handNo}${f.side}${f.i}`} f={f} mine={!!f.by && f.by === b.me?.id} width={width} send={send}
            card={f.open ? bac[f.side][f.i] : bac.myCard} />
        : <div className="bac-focus-empty" style={{ width, height: Math.round(width * 1.4) }} />}
      <span className="bac-focus-name">{f ? focusName(f) : 'Dealing'}</span>
    </div>
  );
}
