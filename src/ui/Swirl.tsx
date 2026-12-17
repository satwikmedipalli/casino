import type { ReactNode } from 'react';

export type SwirlGame = 'lobby' | 'poker' | 'bj' | 'bac' | 'craps' | 'win';

/**
 * Game backdrop: a repeating-conic-gradient swirl in two close shades of the game's
 * background, one turn per 90s (static with reduced motion), plus the CRT overlay.
 * `fixed` fills the viewport; otherwise it fills its positioned parent.
 */
export function Swirl({ game, fixed = true, crt = true, children, className = '' }: {
  game: SwirlGame; fixed?: boolean; crt?: boolean; children?: ReactNode; className?: string;
}) {
  return (
    <div className={`arcade px-swirl px-swirl--${game} ${fixed ? 'px-swirl--fixed' : ''} ${className}`}>
      <div className="px-swirl-bg" aria-hidden="true"><div className="px-swirl-spin" /></div>
      <div className="px-swirl-content">{children}</div>
      {crt && <CrtOverlay fixed={fixed} />}
    </div>
  );
}

/** Scanlines + vignette over everything. Never catches taps. */
export function CrtOverlay({ fixed = true }: { fixed?: boolean }) {
  return <div className={`px-crt ${fixed ? 'px-crt--fixed' : ''}`} aria-hidden="true" />;
}
