import type { ReactNode } from 'react';

/**
 * Kept for the screens' `layout` prop. The phone front end is always 'phone';
 * 'two' / 'three' were the old laptop modes (the web front end, src/web, replaces them).
 */
export type LayoutMode = 'phone' | 'two' | 'three';

/**
 * Phone game shell: one full-height column (header, content, action bar), with Table talk
 * as a bottom sheet when open.
 */
export function LayoutShell({ className = '', style, talk, talkOpen, children }: {
  className?: string; style?: React.CSSProperties;
  talk?: (as: 'sheet') => ReactNode;
  talkOpen: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`screen l-shell l-phone ${className}`} style={style}>
      <div className="l-center">{children}</div>
      {talkOpen && talk?.('sheet')}
    </div>
  );
}

/** Home column on the phone (full width). */
export function Page480({ children }: { children: ReactNode }) {
  return <div className="l-page480">{children}</div>;
}
