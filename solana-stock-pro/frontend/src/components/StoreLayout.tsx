import { useEffect, useRef, useState } from 'react';
import { BookOpen, Clock, List, Settings } from 'lucide-react';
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

const ICON_STROKE = 1.75;
const ICON_TAB = 18;
const ICON_GEAR = 22;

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
    {
      to: '/',
      end: true,
      label: 'Conteo',
      icon: <List size={ICON_TAB} strokeWidth={ICON_STROKE} aria-hidden="true" />,
    },
    {
      to: '/historial',
      label: 'Historial',
      icon: <Clock size={ICON_TAB} strokeWidth={ICON_STROKE} aria-hidden="true" />,
    },
    {
      to: '/recetas',
      label: 'Recetas',
      icon: <BookOpen size={ICON_TAB} strokeWidth={ICON_STROKE} aria-hidden="true" />,
    },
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
                  <Settings size={ICON_GEAR} strokeWidth={ICON_STROKE} aria-hidden="true" />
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
