import type { HTMLAttributes } from 'react';

/** Raised panel: --panel fill, 3px ink ring, inner bottom bevel. */
export function Panel({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`px-panel ${className}`} {...rest} />;
}

/** Sunken panel / input well: --inset fill, same ring, no bevel. */
export function Inset({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`px-inset ${className}`} {...rest} />;
}
