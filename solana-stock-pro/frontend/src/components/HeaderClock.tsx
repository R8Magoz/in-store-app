import { useEffect, useState } from 'react';
import { headerDate, msToNextMinute } from '../lib/headerDate';

/**
 * Today's day and time in Madrid at the right of the header, updated every minute. The 15px tabs
 * never shrink for it: below 640px only the short day ("Vie 11 dic"), below 420px only "11 dic",
 * and below 360px it is left out.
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
    <p className="header-clock shrink-0 whitespace-nowrap text-right text-secondary text-text-muted" data-testid="header-clock">
      <span className="hidden sm:inline">{d.long}</span>
      <span className="hidden min-[420px]:inline sm:hidden" aria-hidden="true">
        {d.short}
      </span>
      <span className="min-[420px]:hidden" aria-hidden="true">
        {d.tiny}
      </span>
      <span className="sr-only sm:hidden">{d.long}</span>
    </p>
  );
}
