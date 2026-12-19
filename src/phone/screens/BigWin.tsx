import { useEffect, useMemo, useState } from 'react';
import { fmt, GAMES, isHouseGame } from '../../../shared/types';
import type { ClientMsg, TableView } from '../../../shared/types';
import { Button } from '../../ui/Button';
import { CardView } from '../../ui/Card';
import { Panel } from '../../ui/Panel';
import { Swirl } from '../../ui/Swirl';
import { useReducedMotion } from '../../ui/motion';
import { lastResultOf } from '../../common/nightApi';
import '../styles/win.css';

const CONFETTI = ['--yellow', '--orange', '--green-win', '--blue', '--purple', '--card'];

/** Counts 0 -> target over 0.8s. Instant with reduced motion. */
function useCountUp(target: number, reduced: boolean): number {
  const [v, setV] = useState(reduced ? target : 0);
  useEffect(() => {
    if (reduced) { setV(target); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 800);
      setV(Math.round(target * (1 - (1 - p) * (1 - p))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return v;
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 28 }, (_, i) => ({
    left: (i * 37) % 100, y: (i * 53) % 90, d: 3 + ((i * 7) % 5) * 0.6, delay: -((i * 11) % 30) / 10, c: CONFETTI[i % CONFETTI.length],
  })), []);
  return (
    <div className="win-confetti" aria-hidden="true">
      {bits.map((b, i) => <i key={i} style={{ left: `${b.left}%`, '--y': `${b.y}%`, '--d': `${b.d}s`, '--delay': `${b.delay}s`, '--c': `var(${b.c})` } as React.CSSProperties} />)}
    </div>
  );
}

/** Full-screen celebration for the player whose win is in lastResult.big. Others get WinToast. */
export function BigWin({ s, send }: { s: TableView; send: (m: ClientMsg) => void }) {
  const lr = lastResultOf(s);
  const reduced = useReducedMotion();
  const [dismissed, setDismissed] = useState<number>(-1);
  const active = !!lr && lr.big.includes(s.you) && dismissed < lr.handNo
    // A new deal ends it by itself.
    && !(s.phase === 'playing' && s.handNo > lr.handNo)
    // Never cover the Picker: when it's your pick, the Big win steps aside.
    && !(s.phase === 'choosing' && s.chooserId === s.you);
  const w = lr?.winners.find(x => x.id === s.you);
  // House games: the server fills winners too, so tell them apart by game. Their total is the round net.
  const house = !!lr && isHouseGame(lr.game);
  const total = lr ? (house ? lr.nets[s.you] ?? 0 : w?.amount ?? lr.nets[s.you] ?? 0) : 0;
  const shown = useCountUp(active ? total : 0, reduced);
  if (!lr || !active) return null;

  const me = s.seats.find(x => x.id === s.you);
  const myHole = me?.cards.filter((c): c is string => !!c) ?? [];
  const full = w?.handName ?? '';
  const cut = full.indexOf(', ');
  const hand = cut < 0 ? full : full.slice(0, cut);
  const detail = cut < 0 ? undefined : full.slice(cut + 2);
  const name = me?.name ?? 'You';
  const showCards = !house && !lr.foldWin && !!w?.cards?.length;
  const gameName = GAMES.find(g => g.id === lr.game)?.name ?? 'Casino';
  const pots = lr.pots?.[s.you]?.length ? lr.pots[s.you] : [{ label: 'Pot', amount: total }];
  const best = lr.bestTonight?.includes(s.you);

  return (
    <Swirl game="win" className="win-screen" fixed>
      <Confetti />
      <div role="dialog" aria-modal="true" aria-label="Big win" style={{ display: 'contents' }}>
        <h2 className="win-title">{house ? `${name} beats the house` : `${name} takes the pot`}</h2>
        {hand && !house && !lr.foldWin && <div className="win-title win-title--hand">{hand.toUpperCase()}</div>}
        <div className="win-sub">{house ? gameName : detail ?? (lr.foldWin ? 'Everyone folded' : '')}</div>
        {showCards && (
          <div className="win-cards">
            {w!.cards!.map(c => <CardView key={c} card={c} width={50} ring={myHole.includes(c)} />)}
          </div>
        )}
        {!house && (
          <div className="win-eq">
            {pots.map((p, i) => (
              <div key={p.label} style={{ display: 'contents' }}>
                {i > 0 && <span className="win-eq-op">+</span>}
                <Panel><span className="px-label">{p.label}</span><span className="px-num">{fmt(p.amount)}</span></Panel>
              </div>
            ))}
          </div>
        )}
        <div className="win-total px-num" aria-label={`Total won ${fmt(total)}`}>+{fmt(shown)}</div>
        <div className="win-now">You now have <b>{fmt(me?.chips ?? 0)}</b>{best ? ' · best hand tonight' : ''}</div>
        <div className="win-foot">
          <div className="win-actions"><Button block color="blue" onClick={() => setDismissed(lr.handNo)}>Next hand</Button></div>
          {s.canShow && <div className="win-actions"><Button block size="sm" color="panel" onClick={() => send({ t: 'show_cards' })}>Show cards</Button></div>}
          {s.hostId === s.you && !s.practice && (
            <div className="win-actions"><Button block size="sm" color="panel" onClick={() => { if (confirm('End the night for everyone?')) send({ t: 'end_night', tz: new Date().getTimezoneOffset() }); }}>End the night</Button></div>
          )}
        </div>
      </div>
    </Swirl>
  );
}
