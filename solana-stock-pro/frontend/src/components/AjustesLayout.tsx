import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { canAccessAdmin } from '../auth/access';
import { useAuth } from '../auth/AuthContext';
import { Dialog } from './Dialog';

export const AJUSTES_NAV = [
  { to: '/ajustes/productos', label: 'Productos' },
  { to: '/ajustes/unidades', label: 'Unidades y familias' },
  { to: '/ajustes/empleados', label: 'Empleados' },
  { to: '/ajustes/proveedores', label: 'Proveedores' },
  { to: '/ajustes/usuarios', label: 'Usuarios' },
  { to: '/ajustes/email-diario', label: 'Email diario' },
  { to: '/ajustes/exportar', label: 'Exportar a Excel' },
  { to: '/ajustes/clave', label: 'Contraseña' },
] as const;

function remainingFromElevation(elevatedAt?: number, idleMs?: number) {
  if (!elevatedAt || !idleMs) return null;
  const left = Math.max(0, idleMs - (Date.now() - elevatedAt));
  const mins = Math.ceil(left / 60_000);
  return mins <= 0 ? 'expira ya' : `${mins} min`;
}

function navClass(isActive: boolean) {
  const tone = isActive
    ? 'bg-sal text-text shadow-card border-border'
    : 'text-text-muted hover:text-text hover:bg-alpha-teja-7 border-transparent';
  return `flex items-center min-h-[var(--target-min)] px-3 rounded-xl border text-sm font-semibold ${tone}`;
}

function currentLabel(pathname: string) {
  const ranked = [...AJUSTES_NAV].sort((a, b) => b.to.length - a.to.length);
  return ranked.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))?.label ?? 'Ajustes';
}

export function AjustesLayout() {
  const { user, setUser, refresh } = useAuth();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const officeAccess = canAccessAdmin(user);
  const isNativeAdmin = user?.role === 'admin';
  const encargadoName =
    user?.elevated?.fullName || user?.elevated?.email || user?.fullName || user?.email || '';
  const [remaining, setRemaining] = useState(() =>
    remainingFromElevation(user?.elevated?.elevatedAt, user?.elevated?.idleMs),
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  // Phones may break the Modo encargado line only after "Modo encargado:".
  const headerDetail = user?.elevated ? (
    <>
      <span className="whitespace-nowrap">Modo encargado:</span>{' '}
      <span className="whitespace-nowrap">
        {encargadoName}
        {remaining ? (
          <>
            {', '}
            <span data-testid="encargado-remaining">{remaining}</span>
          </>
        ) : null}
      </span>
    </>
  ) : (
    encargadoName
  );

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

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

  useEffect(() => {
    if (!menuOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  async function volverAlConteo() {
    if (user?.elevated && !isNativeAdmin) {
      const { user: next } = await authApi.deelevate();
      // Leave the admin route first: React Router 7 runs navigations as transitions, so
      // updating the user first would let the admin guard redirect to /ajustes after this.
      nav('/', { replace: true, flushSync: true });
      setUser(next);
      return;
    }
    nav('/', { replace: true });
  }

  function requestLogout() {
    setMenuOpen(false);
    setLogoutOpen(true);
  }

  async function confirmLogout() {
    setLogoutBusy(true);
    try {
      await authApi.logout();
      await refresh();
      setLogoutOpen(false);
      nav('/login', { replace: true });
    } finally {
      setLogoutBusy(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col bg-harina">
      <header className="sticky top-0 z-40 border-b border-border bg-sal">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1" data-testid="ajustes-header-title">
            <p className="text-base font-semibold text-text truncate">Ajustes</p>
            {headerDetail ? <p className="text-sm text-text-muted break-words">{headerDetail}</p> : null}
          </div>
          <button
            type="button"
            className="inline-flex items-center justify-center gap-1.5 min-h-[var(--target-min)] px-3 rounded-xl border border-border bg-sal text-sm font-semibold text-text hover:bg-alpha-teja-7"
            data-testid="ajustes-volver"
            onClick={() => void volverAlConteo()}
          >
            <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
            Volver al conteo
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-4 md:flex-row md:gap-6 md:py-6">
        {officeAccess ? (
          <aside className="w-full shrink-0 md:w-56 md:flex md:flex-col" aria-label="Menú de Ajustes">
            <div className="relative md:hidden">
              <button
                ref={menuButtonRef}
                type="button"
                className="flex min-h-[var(--target-min)] w-full items-center justify-between rounded-xl border border-border bg-sal px-3 text-left text-sm font-bold text-text shadow-card"
                aria-expanded={menuOpen}
                aria-haspopup="listbox"
                aria-label="Elegir sección de Ajustes"
                onClick={() => setMenuOpen((open) => !open)}
              >
                <span className="truncate">{currentLabel(pathname)}</span>
                {menuOpen ? (
                  <ChevronUp size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-text-muted" />
                ) : (
                  <ChevronDown size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-text-muted" />
                )}
              </button>
              {menuOpen ? (
                <ul
                  role="listbox"
                  className="absolute left-0 right-0 top-[calc(100%+0.375rem)] z-30 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-sal py-1 shadow-card"
                >
                  {AJUSTES_NAV.map((item) => (
                    <li key={item.to} role="option" aria-selected={currentLabel(pathname) === item.label}>
                      <NavLink
                        to={item.to}
                        className="flex min-h-[var(--target-min)] items-center px-3 text-sm font-semibold text-text"
                        onClick={() => {
                          setMenuOpen(false);
                          menuButtonRef.current?.focus();
                        }}
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                  <li role="option" className="mt-1 border-t border-border-light pt-1">
                    <button
                      type="button"
                      className="btn-danger flex min-h-[var(--target-min)] w-full items-center justify-start px-3 text-left text-sm font-semibold"
                      onClick={requestLogout}
                    >
                      Cerrar sesión
                    </button>
                  </li>
                </ul>
              ) : null}
            </div>

            <nav className="hidden flex-1 flex-col gap-1 md:flex" aria-label="Ajustes">
              {AJUSTES_NAV.map((item) => (
                <NavLink key={item.to} to={item.to} className={({ isActive }) => navClass(isActive)}>
                  {item.label}
                </NavLink>
              ))}
              <div className="mt-auto pt-4 border-t border-border-light">
                <button
                  type="button"
                  className="btn-danger w-full justify-start text-left"
                  onClick={requestLogout}
                >
                  Cerrar sesión
                </button>
              </div>
            </nav>
          </aside>
        ) : null}

        <main className="min-w-0 flex-1 pb-8">
          <Outlet />
        </main>
      </div>

      <Dialog
        open={logoutOpen}
        title="¿Cerrar sesión?"
        onClose={() => (!logoutBusy ? setLogoutOpen(false) : undefined)}
        destructive
        secondaryAction={{
          label: 'Cancelar',
          onClick: () => setLogoutOpen(false),
        }}
        primaryAction={{
          label: 'Cerrar sesión',
          loading: logoutBusy,
          onClick: () => void confirmLogout(),
        }}
      >
        <p>Habrá que volver a entrar con la cuenta Tienda.</p>
      </Dialog>
    </div>
  );
}
