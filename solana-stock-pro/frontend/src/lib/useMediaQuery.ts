import { useEffect, useState } from 'react';

/** Laptop and tablet in landscape (from 1024px): Productos and Proveedores keep the edit panel open. */
export const WIDE_QUERY = '(min-width: 1024px)';

/** True while the media query matches; follows resizes and rotation. */
export function useMediaQuery(query: string): boolean {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
