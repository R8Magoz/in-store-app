import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AlertBell } from './Alerts';
import { SolanaButton } from './SolanaButton';
import { SolanaLogo } from './SolanaLogo';

type AdminItem = { to: string; label: string; end?: boolean };

const adminNav: AdminItem[] = [
  { to: '/admin', end: true, label: 'Inicio' },
  { to: '/admin/planificar', label: 'Planificar pedido' },
  { to: '/admin/catalogo', label: 'Catálogo' },
  { to: '/admin/directorio', label: 'Directorio' },
  { to: '/admin/stock', label: 'Stock' },
  { to: '/admin/log-conteos', label: 'Log de conteos' },
  { to: '/admin/log-pedidos', label: 'Log de pedidos' },
  { to: '/admin/usuarios', label: 'Usuarios' },
  { to: '/admin/ajustes', label: 'Ajustes' },
];

function IconStore() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
      <path
        d="M4 10h16v9H4zM3 10l2.2-5h13.6L21 10M9 19v-5h6v5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconPerson() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
      <circle cx="12" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M6 19c1.2-2.4 3.2-3.5 6-3.5s4.8 1.1 6 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconGear() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6.1 6.1l1.6 1.6M16.3 16.3l1.6 1.6M17.9 6.1l-1.6 1.6M7.7 16.3l-1.6 1.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function modeClass(isActive: boolean) {
  const tone = isActive ? 'bg-teja text-sal shadow-card' : 'text-text-muted hover:text-text';
  return `inline-flex items-center justify-center gap-2 min-h-12 px-3 sm:px-4 rounded-xl text-sm font-bold ${tone}`;
}

function sectionClass(isActive: boolean) {
  const tone = isActive
    ? 'bg-sal text-text shadow-card border-border'
    : 'text-text-muted hover:text-text hover:bg-alpha-teja-7 border-transparent';
  return `flex items-center min-h-11 px-3 rounded-xl border text-sm font-semibold ${tone}`;
}

function currentSection(pathname: string) {
  const ranked = [...adminNav].sort((a, b) => b.to.length - a.to.length);
  return (
    ranked.find((item) => (item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`)))
      ?.label ?? 'Inicio'
  );
}

export function StoreLayout() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const isAdmin = user?.role === 'admin';
  const inAdmin = isAdmin && pathname.startsWith('/admin');
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  async function logout() {
    await authApi.logout();
    await refresh();
    nav('/login', { replace: true });
  }

  return (
    <div className="min-h-dvh flex flex-col bg-harina">
      <header className="sticky top-0 z-40 border-b border-border bg-sal">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3">
          <NavLink to="/" className="order-1 mr-auto rounded-xl focus-visible:ring-2 focus-visible:ring-teja" title="Ir a tienda">
            <SolanaLogo />
          </NavLink>
          <div className="order-2 flex items-center gap-1 sm:order-3">
            <AlertBell />
            <NavLink
              to="/ajustes"
              aria-label="Cuenta"
              title="Cuenta"
              className={({ isActive }) =>
                `inline-flex items-center justify-center min-h-12 min-w-12 rounded-xl ${
                  isActive ? 'bg-teja text-sal' : 'text-text hover:bg-alpha-teja-7'
                }`
              }
            >
              <IconPerson />
            </NavLink>
            <SolanaButton variant="secondary" className="!min-h-12 !text-sm" onClick={() => logout()}>
              Salir
            </SolanaButton>
          </div>
          <nav
            className="order-3 inline-flex w-full items-center gap-1 rounded-2xl border border-border bg-sal p-1 shadow-card sm:order-2 sm:ml-auto sm:w-auto"
            aria-label="Principal"
          >
            <NavLink to="/" end className={({ isActive }) => `${modeClass(isActive)} flex-1 sm:flex-none`}>
              <IconStore /> Tienda
            </NavLink>
            {isAdmin && (
              <NavLink to="/admin" className={({ isActive }) => `${modeClass(isActive || inAdmin)} flex-1 sm:flex-none`}>
                <IconGear /> Admin
              </NavLink>
            )}
          </nav>
        </div>
      </header>

      {inAdmin ? (
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-4 md:flex-row md:gap-6 md:py-6">
          <div className="w-full shrink-0 md:w-56">
            <h2 className="text-2xl text-text md:mb-3">Admin</h2>
            <div className="relative md:hidden">
              <button
                type="button"
                className="flex min-h-12 w-full items-center justify-between rounded-xl border border-border bg-sal px-3 text-left text-sm font-bold text-text shadow-card"
                aria-expanded={menuOpen}
                aria-haspopup="listbox"
                aria-label="Elegir sección"
                onClick={() => setMenuOpen((open) => !open)}
              >
                <span className="truncate">{currentSection(pathname)}</span>
                <span aria-hidden="true" className="text-text-muted">
                  {menuOpen ? '▴' : '▾'}
                </span>
              </button>
              {menuOpen && (
                <ul
                  role="listbox"
                  className="absolute left-0 right-0 top-[calc(100%+0.375rem)] z-30 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-sal py-1 shadow-card"
                >
                  {adminNav.map((item) => (
                    <li key={item.to} role="option" aria-selected={currentSection(pathname) === item.label}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className="flex min-h-11 items-center px-3 text-sm font-semibold text-text"
                        onClick={() => setMenuOpen(false)}
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <nav className="hidden flex-col gap-1 md:flex" aria-label="Administración">
              {adminNav.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => sectionClass(isActive)}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>
          <main className="min-w-0 flex-1 pb-8">
            <Outlet />
          </main>
        </div>
      ) : (
        <main className="flex-1">
          <div className="mx-auto w-full max-w-6xl px-4 py-4 md:py-6">
            <Outlet />
          </div>
        </main>
      )}
    </div>
  );
}
