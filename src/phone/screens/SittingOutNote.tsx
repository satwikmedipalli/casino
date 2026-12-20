import type { TableView } from '../../../shared/types';
import { Panel } from '../../ui/Panel';
import './sittingOut.css';

/** Drop this into any game screen: tells a player who joined mid-round that they are dealt in next round. */
export function SittingOutNote({ s }: { s: TableView }) {
  const me = s.seats.find(x => x.id === s.you);
  if (!me?.sittingOut) return null;
  return (
    <Panel className="m2-sitout" role="status">
      <span className="px-label">You join next round</span>
      <span className="px-num">You are in the party. You get dealt in when this round ends.</span>
    </Panel>
  );
}
