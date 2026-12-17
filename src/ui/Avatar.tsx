import type { CSSProperties } from 'react';

/** The fixed colour for a seat (0-8), as a CSS variable. */
export function playerColor(seat: number): string {
  return `var(--player-${((seat % 9) + 9) % 9})`;
}

export function initialOf(name: string): string {
  const ch = [...name.trim()][0];
  return ch ? ch.toUpperCase() : '?';
}

/** Rounded square in the player's colour with their initial in Silkscreen. 24-64px; the initial is never under 14px. */
export function AvatarTile({ name, seat, size = 24, className = '', title, house }: {
  name: string; seat: number; size?: number; className?: string; title?: string; house?: boolean;
}) {
  const px = Math.min(64, Math.max(24, Math.round(size)));
  const style = {
    '--av': playerColor(seat),
    width: px, height: px,
    fontSize: `${Math.max(14, Math.round(px * 0.5))}px`,
    borderRadius: `${Math.max(3, Math.round(px / 5))}px`,
    boxShadow: `0 0 0 ${px < 32 ? 2 : 3}px var(--ink)`,
  } as CSSProperties;
  return (
    <span className={`px-avatar ${house ? 'px-avatar--house' : ''} ${className}`} style={style} title={title ?? name} aria-hidden="true">
      {initialOf(name)}
    </span>
  );
}
