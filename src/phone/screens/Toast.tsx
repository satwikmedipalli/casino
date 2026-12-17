import { useEffect, useState } from 'react';
import { fmt, GAMES, isHouseGame } from '../../../shared/types';
import type { TableView } from '../../../shared/types';
import { AvatarTile } from '../../ui/Avatar';
import { Panel } from '../../ui/Panel';
import { lastResultOf } from '../../common/nightApi';
import '../styles/win.css';

/** Small banner for other players' big wins. The winner sees the full BigWin screen instead. */
export function WinToast({ s }: { s: TableView }) {
  const lr = lastResultOf(s);
  const [shown, setShown] = useState<number | null>(null);
  const mine = !!lr && lr.big.includes(s.you);
  const key = lr && lr.big.length && !mine ? lr.handNo : null;
  useEffect(() => {
    if (key == null) return;
    setShown(key);
    const t = setTimeout(() => setShown(null), 4500);
    return () => clearTimeout(t);
  }, [key]);
  if (!lr || shown == null || shown !== lr.handNo || mine) return null;
  const rows = lr.big.filter(id => id !== s.you).map(id => {
    const seatIdx = s.seats.findIndex(x => x.id === id);
    const w = lr.winners.find(x => x.id === id);
    const house = isHouseGame(lr.game);
    const amount = house ? lr.nets[id] ?? 0 : w?.amount ?? lr.nets[id] ?? 0;
    return { id, name: s.seats[seatIdx]?.name ?? '?', seat: Math.max(0, seatIdx), amount, hand: house ? undefined : w?.handName?.split(' · ')[0], house };
  });
  const gameName = GAMES.find(g => g.id === lr.game)?.name ?? '';
  return (
    <div className="win-toast arcade" role="status" aria-live="polite">
      {rows.slice(0, 2).map(r => (
        <Panel key={r.id}>
          <AvatarTile name={r.name} seat={r.seat} size={32} />
          <div className="win-toast-text">
            <div>{r.name} {r.house ? 'wins big' : 'takes the pot'} <span className="px-gain px-num">+{fmt(r.amount)}</span></div>
            {(r.hand || r.house) && <div className="win-toast-hand">{r.hand ?? gameName}</div>}
          </div>
        </Panel>
      ))}
    </div>
  );
}
