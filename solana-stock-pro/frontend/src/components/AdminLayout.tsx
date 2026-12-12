import { ChevronDown, ChevronUp } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { canAccessAdmin } from '../auth/access';
import { useAuth } from '../auth/AuthContext';
import { AppHeader } from './AppHeader';
import { Dialog } from './Dialog';

/**
 * The Admin menu: Control de stock (the Admin landing page) and Tendencias, a thin divider,
 * then the office pages; Cerrar sesión last (below). `divider` draws the line above an item.
 */
export const ADMIN_NAV: readonly { to: string; label: string; divider?: boolean }[] = [
  { to: '/admin/control', label: 'Control de stock' },
  { to: '/admin/tendencias', label: 'Tendencias' },
  { to: '/admin/productos', label: 'Productos', divider: true },
  { to: '/admin/unidades', label: 'Unidades y familias' },
  { to: '/admin/empleados', label: 'Empleados' },
  { to: '/admin/proveedores', label: 'Proveedores' },
  { to: '/admin/usuarios', label: 'Usuarios' },
  { to: '/admin/email-diario', label: 'Email diario' },
  { to: '/admin/conteos', label: 'Conteos' },
  { to: '/admin/exportar', label: 'Exportar a Excel' },
  { to: '/admin/clave', label: 'Contraseña' },
];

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
  const ranked = [...ADMIN_NAV].sort((a, b) => b.to.length - a.to.length);
  return ranked.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))?.label ?? 'Admin';
}

export function AdminLayout() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const officeAccess = canAccessAdmin(user);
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
      <AppHeader width="max-w-7xl" />

      {/* The sidebar stretches to the content height (the row does not grow to fill the screen), so
          Cerrar sesión ends where the last element of the page content ends. */}
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 pt-4 pb-8 md:flex-row md:gap-6 md:pt-6">
        {officeAccess ? (
          <aside className="w-full shrink-0 md:w-56 md:flex md:flex-col" aria-label="Menú de Admin">
            {headerDetail ? (
              <p className="mb-2 px-1 text-sm text-text-muted break-words md:mb-3" data-testid="admin-quien">
                {headerDetail}
              </p>
            ) : null}
            <div className="relative md:hidden">
              <button
                ref={menuButtonRef}
                type="button"
                className="flex min-h-[var(--target-min)] w-full items-center justify-between rounded-xl border border-border bg-sal px-3 text-left text-sm font-bold text-text shadow-card"
                aria-expanded={menuOpen}
                aria-haspopup="listbox"
                aria-label="Elegir sección de Admin"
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
                  {ADMIN_NAV.map((item) => (
                    <li
                      key={item.to}
                      role="option"
                      aria-selected={currentLabel(pathname) === item.label}
                      className={item.divider ? 'mt-1 border-t border-border-light pt-1' : undefined}
                    >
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
                  {/* Inset 8px left, right and below (pb-1 plus the list's py-1), divider above. */}
                  <li role="option" className="mt-1 border-t border-border-light px-2 pt-2 pb-1">
                    <button
                      type="button"
                      className="btn-primary flex min-h-[var(--target-min)] w-full items-center justify-center px-3 text-sm font-semibold"
                      onClick={requestLogout}
                    >
                      Cerrar sesión
                    </button>
                  </li>
                </ul>
              ) : null}
            </div>

            <nav className="hidden flex-1 flex-col gap-1 md:flex" aria-label="Admin">
              {ADMIN_NAV.map((item) => (
                <Fragment key={item.to}>
                  {item.divider ? <hr className="my-2 border-border-light" aria-hidden="true" /> : null}
                  <NavLink to={item.to} className={({ isActive }) => navClass(isActive)}>
                    {item.label}
                  </NavLink>
                </Fragment>
              ))}
              <div className="mt-auto pt-4 border-t border-border-light">
                <button
                  type="button"
                  className="btn-primary w-full justify-center"
                  onClick={requestLogout}
                >
                  Cerrar sesión
                </button>
              </div>
            </nav>
          </aside>
        ) : null}

        <main className="min-w-0 flex-1">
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
