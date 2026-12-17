import type { ReactNode } from 'react';
import { IconButton } from './Button';

/** Game title bar: optional back, title + subtitle, Chat (purple, unread badge) and React (orange) buttons. */
export function GameHeader({ title, subtitle, onBack, onChat, unread = 0, onReact, children }: {
  title: ReactNode; subtitle?: ReactNode; onBack?: () => void; onChat?: () => void; unread?: number; onReact?: () => void; children?: ReactNode;
}) {
  return (
    <header className="px-header">
      {onBack && <IconButton icon="back" label="Back" onClick={onBack} />}
      <div className="px-header-text">
        <h1 className="px-title">{title}</h1>
        {subtitle && <div className="px-header-sub">{subtitle}</div>}
      </div>
      {children}
      {onChat && <IconButton icon="chat" label="Chat" color="purple" badge={unread} onClick={onChat} />}
      {onReact && <IconButton icon="smiley" label="React" color="orange" onClick={onReact} />}
    </header>
  );
}
