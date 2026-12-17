import type { ReactNode } from 'react';

/**
 * Shared shell for the three house games (Blackjack, Baccarat, Craps).
 * Every part is a slot so each game fills only what it has; empty slots render nothing.
 * A's GameHeader / TurnBanner / ResultsGrid and B's feed plug in through these props.
 */
export interface HouseLayoutProps {
  header?: ReactNode;
  banner?: ReactNode;
  /** The table itself: bank panel, felt, roll panel. */
  table?: ReactNode;
  /** The player's own area: seat, cards, bet, action buttons. */
  mine?: ReactNode;
  chips?: ReactNode;
  feed?: ReactNode;
  results?: ReactNode;
  className?: string;
}

export function HouseLayout({ header, banner, table, mine, chips, feed, results, className }: HouseLayoutProps) {
  return (
    <section className={`house-layout${className ? ` ${className}` : ''}`}>
      {header}
      {banner}
      {table}
      {mine}
      {chips}
      {feed}
      {results}
    </section>
  );
}
