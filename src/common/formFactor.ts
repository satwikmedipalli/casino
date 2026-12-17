import { useEffect, useState } from 'react';

/** 'web' at 900px and wider (desktop / laptop), 'phone' below. */
export type FormFactor = 'web' | 'phone';
export const WEB_MIN_WIDTH = 900;

const QUERY = `(min-width: ${WEB_MIN_WIDTH}px)`;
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
