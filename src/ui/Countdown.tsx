import { useEffect, useState } from 'react';

/** Current time, refreshed every `ms` while mounted. */
export function useNow(ms = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** "m:ss" for a number of milliseconds left (rounded up, never negative). */
export function mss(msLeft: number): string {
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Shrinking bar for a deadline. Turns red in the last `warnMs`. */
export function CountdownBar({ deadline, total, warnMs = 5000, className = '' }: {
  deadline: number; total: number; warnMs?: number; className?: string;
}) {
  const now = useNow();
  const left = Math.max(0, deadline - now);
  const pct = total > 0 ? Math.min(100, (left / total) * 100) : 0;
  return (
    <div className={`px-count ${left <= warnMs ? 'warn' : ''} ${className}`} role="progressbar" aria-label="Time left"
      aria-valuemin={0} aria-valuemax={Math.round(total / 1000)} aria-valuenow={Math.ceil(left / 1000)}>
      <div className="px-count-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** m:ss text for a deadline. */
export function Timer({ deadline, className = '' }: { deadline: number; className?: string }) {
  const now = useNow();
  return <span className={`px-timer px-num ${className}`}>{mss(deadline - now)}</span>;
}
