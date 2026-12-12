import { useEffect, useState } from 'react';
import { headerDate, msToNextMinute } from '../lib/headerDate';

/**
 * Today's day and time in Madrid, next to the logo, updated every minute. Below 640px only the
 * short day ("Vie 11 dic") so the logo, the date and the three tabs stay on one row; below 360px
 * it is left out rather than wrap or push the tabs.
 */
export function HeaderClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let interval: number | undefined;
    const first = window.setTimeout(() => {
      setNow(new Date());
      interval = window.setInterval(() => setNow(new Date()), 60_000);
    }, msToNextMinute());
    return () => {
      window.clearTimeout(first);
      if (interval) window.clearInterval(interval);
    };
  }, []);
  const d = headerDate(now);
  return (
    <p className="header-clock shrink-0 whitespace-nowrap text-right text-xs text-text-muted sm:text-sm" data-testid="header-clock">
      <span className="hidden sm:inline">{d.long}</span>
      <span className="sm:hidden" aria-hidden="true">
        {d.short}
      </span>
      <span className="sr-only sm:hidden">{d.long}</span>
    </p>
  );
}
