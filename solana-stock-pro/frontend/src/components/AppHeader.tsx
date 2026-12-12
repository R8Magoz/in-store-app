import { useEffect, useRef, type MouseEvent } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { HeaderClock } from './HeaderClock';
import { SolanaLogo } from './SolanaLogo';

/** Conteo and Historial are azulejo when active; Admin is sol, so Admin mode is obvious. */
function segmentClass(isActive: boolean, admin = false) {
  const tone = isActive
    ? admin
      ? 'bg-sol border-sol-border text-text shadow-card'
      : 'bg-azulejo-strong border-azulejo-strong text-sal shadow-card'
    : 'border-transparent text-text hover:bg-alpha-teja-7';
  // Three 15px segments must fit a 375px phone next to the logo; the date shortens or goes first (HeaderClock).
  return `inline-flex items-center justify-center min-h-[var(--target-min)] min-w-[3.5rem] px-2 sm:min-w-[4.5rem] sm:px-4 text-body font-semibold rounded-xl border ${tone}`;
}

/**
 * The one header of the app, for every account: logo, the tabs Conteo | Historial | Admin and,
 * at the right edge, today's date and time (Madrid), on one row on every size.
 * Leaving Admin for Conteo or Historial ends Modo encargado (the Tienda account), as the old
 * "Volver al conteo" did; the next Admin tap asks for the password again.
 */
export function AppHeader({ width = 'max-w-6xl' }: { width?: 'max-w-6xl' | 'max-w-7xl' }) {
  const { pathname } = useLocation();
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const inAdmin = pathname === '/admin' || pathname.startsWith('/admin/');
  const inConteo = pathname === '/' || pathname.startsWith('/conteo');
  const endsEncargado = Boolean(user?.elevated) && user?.role !== 'admin';

  async function leaveAdmin(e: MouseEvent<HTMLAnchorElement>, to: string) {
    if (!endsEncargado) return;
    e.preventDefault();
    const { user: next } = await authApi.deelevate();
    // Leave the admin route first: React Router 7 runs navigations as transitions, so updating
    // the user first would let the admin guard redirect back to /admin.
    nav(to, { flushSync: true });
    setUser(next);
  }

  // The header's height as --app-header-h, so content that sticks under it (the Conteo family
  // labels) sits right below it on every size.
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const set = () => document.documentElement.style.setProperty('--app-header-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <header ref={headerRef} className="sticky top-0 z-40 border-b border-border bg-sal">
      <div className={`mx-auto flex w-full ${width} items-center gap-1.5 px-4 py-2 sm:gap-2`}>
        <NavLink
          to="/"
          className="shrink-0 inline-flex items-center rounded-md focus-visible:ring-2 focus-visible:ring-teja"
          title="Ir a Conteo"
          data-testid="store-logo"
          onClick={(e) => void leaveAdmin(e, '/')}
        >
          <SolanaLogo variant="header" />
        </NavLink>
        <nav
          className="mx-auto flex items-center gap-0.5 rounded-2xl border border-border bg-harina p-0.5 sm:gap-1 sm:p-1"
          aria-label="Principal"
        >
          <NavLink to="/" end className={() => segmentClass(inConteo)} onClick={(e) => void leaveAdmin(e, '/')}>
            Conteo
          </NavLink>
          <NavLink
            to="/historial"
            className={({ isActive }) => segmentClass(isActive)}
            onClick={(e) => void leaveAdmin(e, '/historial')}
          >
            Historial
          </NavLink>
          <NavLink to="/admin" className={() => segmentClass(inAdmin, true)} data-testid="tab-admin">
            Admin
          </NavLink>
        </nav>
        {/* Date and time at the right edge, in line with the page content's right edge. */}
        <HeaderClock />
      </div>
    </header>
  );
}
