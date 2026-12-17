import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type ButtonColor = 'blue' | 'orange' | 'red' | 'yellow' | 'purple' | 'panel';

type Base = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> & {
  color?: ButtonColor;
  /** md = 52px tall (default), sm = 44px tall. */
  size?: 'md' | 'sm';
  block?: boolean;
};

/** Solid pixel button: ink ring, bottom bevel, Silkscreen label; drops 2px when pressed. */
export function Button({ color = 'blue', size = 'md', block, icon, className = '', children, type = 'button', ...rest }: Base & {
  icon?: IconName; children?: ReactNode;
}) {
  return (
    <button type={type} className={`px-btn px-btn--${color} px-btn--${size} ${block ? 'px-btn--block' : ''} ${className}`} {...rest}>
      {icon && <Icon name={icon} scale={2} />}
      {children}
    </button>
  );
}

/** Icon-only button. `label` is required and becomes the aria-label. Optional count badge. */
export function IconButton({ icon, label, color = 'panel', size = 'sm', badge, className = '', type = 'button', ...rest }: Base & {
  icon: IconName; label: string; badge?: number;
}) {
  const aria = badge ? `${label}, ${badge} unread` : label;
  return (
    <button type={type} className={`px-btn px-btn--${color} px-btn--${size} px-btn--icon ${className}`} aria-label={aria} title={label} {...rest}>
      <Icon name={icon} scale={2} />
      {!!badge && <span className="px-badge" aria-hidden="true">{badge > 9 ? '9+' : badge}</span>}
    </button>
  );
}
