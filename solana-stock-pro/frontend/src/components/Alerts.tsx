import { useCallback, useEffect, useState } from 'react';
import type { AppNotification } from '../api/client';
import { notificationsApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';

function useAlerts() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await notificationsApi.list();
      setItems(res.notifications);
      setUnread(res.unread);
    } catch {
      /* The count screen stays usable if alerts fail. */
    }
  }, [isAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  return { isAdmin, items, unread, reload: load };
}

export function AlertStrip() {
  const { isAdmin, items } = useAlerts();
  if (!isAdmin) return null;
  const unread = items.filter((item) => !item.readAt).slice(0, 3);
  if (!unread.length) return null;
  return (
    <section className="rounded-xl border border-border bg-pending-bg px-3 py-3 text-pending-text" aria-label="Alertas">
      <p className="font-semibold">Alertas</p>
      <ul className="mt-1 space-y-1">
        {unread.map((item) => (
          <li key={item.id} className="text-base">
            {item.title}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AlertBell() {
  const { isAdmin, items, unread, reload } = useAlerts();
  const [open, setOpen] = useState(false);
  if (!isAdmin) return null;

  async function read(id: string) {
    await notificationsApi.markRead(id);
    await reload();
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={unread > 0 ? `Alertas, ${unread} sin leer` : 'Alertas'}
        className="relative inline-flex items-center justify-center min-h-12 min-w-12 rounded-xl text-text hover:bg-alpha-teja-7"
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
          <path
            d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2H4.5L6 16z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M10 19a2 2 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        {unread > 0 && (
          <span className="absolute top-1 right-1 min-w-5 h-5 px-1 rounded-full bg-teja text-sal text-xs font-bold inline-flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-40 w-72 max-w-[80vw] rounded-xl border border-border bg-sal shadow-card p-2">
          {items.length === 0 && <p className="px-2 py-3 text-base text-text-muted">No hay alertas.</p>}
          <ul className="max-h-80 overflow-y-auto">
            {items.slice(0, 12).map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`w-full text-left min-h-12 px-2 py-2 rounded-lg ${item.readAt ? 'text-text-muted' : 'text-text'}`}
                  onClick={() => read(item.id)}
                >
                  <span className="block font-semibold">{item.title}</span>
                  <span className="block text-sm">{item.body}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
