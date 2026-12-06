import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { canAccessAdmin } from '../auth/access';
import { useAuth } from '../auth/AuthContext';
import { AlertBell } from './Alerts';
import { Button } from './Button';
import { SolanaLogo } from './SolanaLogo';
import { TabBar } from './TabBar';

type AdminItem = { to: string; label: string; end?: boolean };

const adminNav: AdminItem[] = [
  { to: '/admin', end: true, label: 'Inicio' },
  { to: '/admin/planificar', label: 'Planificar pedido' },
  { to: '/ajustes/productos', label: 'Productos' },
  { to: '/ajustes/empleados', label: 'Empleados' },
  { to: '/admin/directorio', label: 'Proveedores' },
  { to: '/admin/stock', label: 'Stock' },
  { to: '/admin/log-conteos', label: 'Historial' },
  { to: '/admin/log-pedidos', label: 'Pedidos' },
  { to: '/admin/usuarios', label: 'Usuarios' },
  { to: '/admin/ajustes', label: 'Ajustes tienda' },
];

function IconList() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
      <path
        d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconClock() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 8v5l3 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconBook() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
      <path
        d="M6 4h9a3 3 0 0 1 3 3v13H8a2 2 0 0 0-2 2V4z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M6 19a2 2 0 0 1 2-2h10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconGear() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
      <path
        d="M10.2 3.6h3.6l.4 2.1 1.9.8 1.9-1.1 2.5 2.5-1.1 1.9.8 1.9 2.1.4v3.6l-2.1.4-.8 1.9 1.1 1.9-2.5 2.5-1.9-1.1-1.9.8-.4 2.1h-3.6l-.4-2.1-1.9-.8-1.9 1.1-2.5-2.5 1.1-1.9-.8-1.9L3.6 13.8v-3.6l2.1-.4.8-1.9-1.1-1.9 2.5-2.5 1.9 1.1 1.9-.8.4-2.1z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function sectionClass(isActive: boolean) {
  const tone = isActive
    ? 'bg-sal text-text shadow-card border-border'
    : 'text-text-muted hover:text-text hover:bg-alpha-teja-7 border-transparent';
  return `flex items-center min-h-[var(--target-min)] px-3 rounded-xl border text-sm font-semibold ${tone}`;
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
  const officeAccess = canAccessAdmin(user);
  const inAdmin = officeAccess && pathname.startsWith('/admin');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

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

  async function logout() {
    await authApi.logout();
    await refresh();
    nav('/login', { replace: true });
  }

  const tabs = [
    { to: '/', end: true, label: 'Conteo', icon: <IconList /> },
    { to: '/historial', label: 'Historial', icon: <IconClock /> },
    { to: '/recetas', label: 'Recetas', icon: <IconBook /> },
  ];

  return (
    <div className="min-h-dvh flex flex-col bg-harina">
      <header className="sticky top-0 z-40 border-b border-border bg-sal">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-3">
          <NavLink to="/" className="mr-auto rounded-xl focus-visible:ring-2 focus-visible:ring-teja" title="Ir a Conteo">
            <SolanaLogo />
          </NavLink>
          <div className="flex items-center gap-1">
            {officeAccess ? <AlertBell /> : null}
            <NavLink
              to="/ajustes"
              aria-label="Ajustes"
              title="Ajustes"
              className={({ isActive }) =>
                `relative inline-flex items-center justify-center min-h-[var(--target-min)] min-w-[var(--target-min)] rounded-xl ${
                  isActive ? 'bg-teja text-sal' : 'text-text hover:bg-alpha-teja-7'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <IconGear />
                  {isActive ? (
                    <span aria-hidden="true" className="absolute inset-x-2 bottom-1 h-0.5 rounded-full bg-sal" />
                  ) : null}
                </>
              )}
            </NavLink>
            <Button variant="secondary" onClick={() => logout()}>
              Salir
            </Button>
          </div>
        </div>
      </header>

      {inAdmin ? (
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-4 md:flex-row md:gap-6 md:py-6 pb-24">
          <div className="w-full shrink-0 md:w-56">
            <h2 className="text-2xl text-text md:mb-3">Oficina</h2>
            <div className="relative md:hidden">
              <button
                ref={menuButtonRef}
                type="button"
                className="flex min-h-[var(--target-min)] w-full items-center justify-between rounded-xl border border-border bg-sal px-3 text-left text-sm font-bold text-text shadow-card"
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
                  ref={menuRef}
                  role="listbox"
                  className="absolute left-0 right-0 top-[calc(100%+0.375rem)] z-30 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-sal py-1 shadow-card"
                >
                  {adminNav.map((item) => (
                    <li key={item.to} role="option" aria-selected={currentSection(pathname) === item.label}>
                      <NavLink
                        to={item.to}
                        end={item.end}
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
        <main className="flex-1 pb-24">
          <div className="mx-auto w-full max-w-6xl px-4 py-4 md:py-6">
            <Outlet />
          </div>
        </main>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-sal">
        <div className="mx-auto max-w-7xl">
          <TabBar items={tabs} />
        </div>
      </div>
    </div>
  );
}
