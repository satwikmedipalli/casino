import { useEffect, useState } from 'react';

/** 'web' at 900px and wider (desktop / laptop), 'phone' below. Landscape phones (900+ wide but under 500 tall,
 * e.g. iPhone Pro Max sideways at 932x430) stay on the phone front end, which has a landscape layout. */
export type FormFactor = 'web' | 'phone';
export const WEB_MIN_WIDTH = 900;
export const WEB_MIN_HEIGHT = 500;

const QUERY = `(min-width: ${WEB_MIN_WIDTH}px) and (min-height: ${WEB_MIN_HEIGHT}px)`;
const now = (): FormFactor =>
  typeof window !== 'undefined' && window.matchMedia(QUERY).matches ? 'web' : 'phone';

/**
 * Which front end to show. Re-evaluated on every resize / orientation change.
 * Only the view switches: the socket and session live above this (App.tsx), so a resize never drops the game.
 */
export function useFormFactor(): FormFactor {
  const [ff, setFf] = useState<FormFactor>(now);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const on = () => setFf(mq.matches ? 'web' : 'phone');
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return ff;
}
