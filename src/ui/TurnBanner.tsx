import type { ReactNode } from 'react';
import { CountdownBar, Timer } from './Countdown';

/**
 * Whose turn it is. Red when it's you, a neutral panel otherwise. With a deadline it shows
 * m:ss and a bar; with onExtend it shows the "+30s" extension chip button.
 */
export function TurnBanner({ mine, title, detail, deadline, total, onExtend, extensionsLeft = 0 }: {
  mine: boolean; title: ReactNode; detail?: ReactNode; deadline?: number; total?: number;
  onExtend?: () => void; extensionsLeft?: number;
}) {
  return (
    <div className={`px-banner ${mine ? 'px-banner--mine' : ''}`} role="status">
      <div className="px-banner-row">
        <div className="px-banner-text">
          <div className="px-banner-title">{title}</div>
          {detail && <div className="px-banner-detail">{detail}</div>}
        </div>
        {deadline !== undefined && <Timer deadline={deadline} className="px-banner-timer" />}
        {onExtend && <ExtendButton onExtend={onExtend} extensionsLeft={extensionsLeft} />}
      </div>
      {deadline !== undefined && total !== undefined && <CountdownBar deadline={deadline} total={total} />}
    </div>
  );
}

/** The "+30s" extension chip on its own, for screens without a TurnBanner (Craps). */
export function ExtendButton({ onExtend, extensionsLeft, className = '' }: { onExtend: () => void; extensionsLeft: number; className?: string }) {
  return (
    <button type="button" className={`px-extend ${className}`} onClick={onExtend} disabled={extensionsLeft <= 0}
      aria-label={`Add 30 seconds, ${extensionsLeft} left`}>
      <span className="px-extend-chip" aria-hidden="true">+30s</span>
      <span className="px-extend-left px-num" aria-hidden="true">{extensionsLeft} left</span>
    </button>
  );
}
