import { useState } from 'react';
import type { Card, ClientMsg } from '../../shared/types';
import { Button } from '../ui/Button';
import { PeelCard } from '../ui/PeelCard';

/*
 * The squeeze: your cards lie face down and you peel a corner up to sneak a look, just like at the
 * table. Everything here is local to your screen; only "Show the table" (bac_open) tells the server.
 */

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
