import type React from 'react';

export type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

export const initials = (name: string) => name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
/** A stable color per player so everyone is easy to tell apart. */
export const hueOf = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

export async function shareTable(code: string, toast: (m: string) => void) {
  const url = `${location.origin}/?code=${code}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Casino', text: `Join my table. Code: ${code}`, url });
    else { await navigator.clipboard.writeText(url); toast('Link copied'); }
  } catch { /* cancelled */ }
}
