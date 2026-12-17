import type { ReactNode } from 'react';

/**
 * Phone shell for a house game: a fixed top (header + banner), one scrolling middle
 * (table, your spot, feed, results) and the action bar pinned as the last row, never inside the scroller.
 * Every part is a slot so each game fills only what it has; empty slots render nothing.
 */
export interface HouseLayoutProps {
  header?: ReactNode;
  banner?: ReactNode;
  /** The table itself: bank panel, felt, roll panel. */
  table?: ReactNode;
  /** The player's own area: seat, cards, bet. */
  mine?: ReactNode;
  chips?: ReactNode;
  feed?: ReactNode;
  results?: ReactNode;
  /** The action bar: bet / insurance / play buttons. Always on screen. */
  actions?: ReactNode;
  className?: string;
}

export function HouseLayout({ header, banner, table, mine, chips, feed, results, actions, className }: HouseLayoutProps) {
  return (
    <section className={`house-layout${className ? ` ${className}` : ''}`}>
      <div className="house-top">
        {header}
        {banner}
      </div>
      <div className="house-scroll">
        {table}
        {mine}
        {chips}
        {feed}
        {results}
      </div>
      {actions && <div className="house-actions" role="group" aria-label="Your actions">{actions}</div>}
    </section>
  );
}
