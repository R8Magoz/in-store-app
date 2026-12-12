import { useEffect, useState, type ReactNode } from 'react';

const SLOW_MS = 3000;
const RETRY_MS = 2000;

type Phase = 'probing' | 'slow' | 'ready';

/**
 * Probes /api/health on load. If the first response takes >3s (Render cold
 * start), shows a branded waiting card and keeps retrying until ok.
 */
export function ColdStartGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('probing');

  useEffect(() => {
    let cancelled = false;
    let slowTimer: ReturnType<typeof setTimeout> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    async function probe(): Promise<boolean> {
      try {
        const res = await fetch('/api/health', { credentials: 'include' });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean };
        return Boolean(res.ok && data.ok);
      } catch {
        return false;
      }
    }

    async function run() {
      slowTimer = setTimeout(() => {
        if (!cancelled) setPhase((p) => (p === 'ready' ? p : 'slow'));
      }, SLOW_MS);

      const ok = await probe();
      if (cancelled) return;

      if (ok) {
        if (slowTimer) clearTimeout(slowTimer);
        setPhase('ready');
        return;
      }

      if (slowTimer) clearTimeout(slowTimer);
      setPhase('slow');

      const loop = async () => {
        const again = await probe();
        if (cancelled) return;
        if (again) {
          setPhase('ready');
          return;
        }
        retryTimer = setTimeout(() => {
          void loop();
        }, RETRY_MS);
      };
      retryTimer = setTimeout(() => {
        void loop();
      }, RETRY_MS);
    }

    void run();
    return () => {
      cancelled = true;
      if (slowTimer) clearTimeout(slowTimer);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);

  if (phase === 'slow') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-harina px-4">
        <div className="w-full max-w-sm rounded-xl border border-border bg-sal p-6 shadow-card text-center space-y-4">
          <div
            className="mx-auto h-10 w-10 rounded-full border-2 border-teja border-t-transparent animate-spin"
            aria-hidden
          />
          <div>
            <p className="text-section font-semibold text-text">Despertando el servidor…</p>
            <p className="text-secondary text-text-muted mt-1">(hasta 1 minuto)</p>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
