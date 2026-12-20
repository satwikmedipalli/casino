import type { ReactNode } from 'react';
import { siteOrigin } from '../native';
import { Swirl } from '../ui/Swirl';
import './type.css';
import './shell.css';

export const PROFILE_LINKS = [
  { label: 'Portfolio', href: 'https://satwikmedipalli.dev' },
  { label: 'GitHub', href: 'https://github.com/satwikmedipalli' },
  { label: 'LinkedIn', href: 'https://linkedin.com/in/medipalli-satwik' },
];
const LEGAL_LINKS = [
  { label: 'Privacy Policy', href: `${siteOrigin()}/privacy` },
  { label: 'Support', href: `${siteOrigin()}/support` },
];

/**
 * The web lobby frame (Home, Party room, Picker, setup and limits modals): fills the window,
 * never scrolls. top = CASINO wordmark + `right`; main = the screen (lay it out with grid fractions
 * so it fills); foot = credits + profile links (or your own `foot`).
 */
export function WebPage({ children, right, foot, label, legal }: {
  children: ReactNode;
  /** Top bar, right side: room name, Back, Leave. */
  right?: ReactNode;
  /** Replaces the default footer. */
  foot?: ReactNode;
  label?: string;
  /** Privacy and Support links too (Home). In the app they open in Safari. */
  legal?: boolean;
}) {
  return (
    <Swirl game="lobby" className="w-root">
      <div className="w-page" role="region" aria-label={label}>
        <div className="w-page-top">
          <span className="w-wordmark">CASINO</span>
          <div className="w-page-top-right">{right}</div>
        </div>
        <div className="w-page-main">{children}</div>
        <footer className="w-page-foot">
          {foot ?? <>
            <span>Made by Satwik Medipalli</span>
            <nav aria-label="Links">{[...PROFILE_LINKS, ...(legal ? LEGAL_LINKS : [])].map(l => <a key={l.label} href={l.href} target="_blank" rel="noreferrer">{l.label}</a>)}</nav>
          </>}
        </footer>
      </div>
    </Swirl>
  );
}
