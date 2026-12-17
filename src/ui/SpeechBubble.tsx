import type { ReactNode } from 'react';

/** Cream bubble, ink outline, VT323 text in ink. The tail points toward the speaker. */
export function SpeechBubble({ children, tail = 'bottom', className = '' }: {
  children: ReactNode; tail?: 'bottom' | 'left' | 'right' | 'none'; className?: string;
}) {
  return <div className={`px-bubble px-bubble--${tail} ${className}`}>{children}</div>;
}
