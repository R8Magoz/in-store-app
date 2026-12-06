import { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SolanaLogo } from './SolanaLogo';

const ICON_STROKE = 1.75;
const ICON_GEAR = 22;

function segmentClass(isActive: boolean) {
  const tone = isActive
    ? 'bg-azulejo text-sal shadow-card'
    : 'text-text hover:bg-alpha-teja-7';
  return `inline-flex items-center justify-center min-h-[var(--target-min)] min-w-[4.5rem] px-4 text-sm font-semibold rounded-xl ${tone}`;
}

function remainingFromElevation(elevatedAt?: number, idleMs?: number) {
  if (!elevatedAt || !idleMs) return null;
  const left = Math.max(0, idleMs - (Date.now() - elevatedAt));
  const mins = Math.ceil(left / 60_000);
  return mins <= 0 ? 'Expira ya' : `${mins} min restantes`;
}

export function StoreLayout() {
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const inAjustes = pathname === '/ajustes' || pathname.startsWith('/ajustes/');
  const isNativeAdmin = user?.role === 'admin';
  const encargadoName =
    user?.elevated?.fullName || user?.elevated?.email || user?.fullName || user?.email || '';
  const [remaining, setRemaining] = useState(() =>
    remainingFromElevation(user?.elevated?.elevatedAt, user?.elevated?.idleMs),
  );

  useEffect(() => {
    if (!user?.elevated?.elevatedAt || !user.elevated.idleMs) {
      setRemaining(null);
      return;
    }
    const tick = () => setRemaining(remainingFromElevation(user.elevated?.elevatedAt, user.elevated?.idleMs));
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, [user?.elevated?.elevatedAt, user?.elevated?.idleMs]);

  async function volverAlConteo() {
    if (user?.elevated && !isNativeAdmin) {
      const { user: next } = await authApi.deelevate();
      setUser(next);
    }
    nav('/', { replace: true });
  }

  if (inAjustes) {
    return (
      <div className="min-h-dvh flex flex-col bg-harina">
        <header className="sticky top-0 z-40 border-b border-border bg-sal">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <Link to="/ajustes" className="text-base font-semibold text-text truncate block hover:underline underline-offset-2">
                {user?.elevated
                  ? `Ajustes · Modo encargado: ${encargadoName}`
                  : `Ajustes · ${encargadoName}`}
              </Link>
              {user?.elevated && remaining ? (
                <p className="text-sm text-text-muted">{remaining}</p>
              ) : null}
            </div>
            <button
              type="button"
              className="inline-flex items-center justify-center min-h-[var(--target-min)] px-3 rounded-xl border border-border bg-sal text-sm font-semibold text-text hover:bg-alpha-teja-7"
              onClick={() => void volverAlConteo()}
            >
              ← Volver al conteo
            </button>
          </div>
        </header>
        <main className="flex-1">
          <div className="mx-auto w-full max-w-6xl px-4 py-4 md:py-6">
            <Outlet />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-harina">
      <header className="sticky top-0 z-40 border-b border-border bg-sal">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-3">
          <NavLink to="/" className="shrink-0 rounded-xl focus-visible:ring-2 focus-visible:ring-teja" title="Ir a Conteo">
            <SolanaLogo />
          </NavLink>
          <nav
            className="mx-auto flex items-center gap-1 rounded-2xl border border-border bg-harina p-1"
            aria-label="Principal"
          >
            <NavLink to="/" end className={({ isActive }) => segmentClass(isActive)}>
              Conteo
            </NavLink>
            <NavLink to="/historial" className={({ isActive }) => segmentClass(isActive)}>
              Historial
            </NavLink>
          </nav>
          <NavLink
            to="/ajustes"
            aria-label="Ajustes"
            title="Ajustes"
            className={({ isActive }) =>
              `relative inline-flex items-center justify-center min-h-[var(--target-min)] min-w-[var(--target-min)] rounded-xl shrink-0 ${
                isActive ? 'bg-teja text-sal' : 'text-text hover:bg-alpha-teja-7'
              }`
            }
          >
            <Settings size={ICON_GEAR} strokeWidth={ICON_STROKE} aria-hidden="true" />
          </NavLink>
        </div>
      </header>

      <main className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-4 py-4 md:py-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
