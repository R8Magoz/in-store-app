import { Settings } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { SolanaLogo } from './SolanaLogo';
import { useAuth } from '../auth/AuthContext';
import { canAccessAdmin } from '../auth/access';

const ICON_STROKE = 1.75;
const ICON_GEAR = 24;

function segmentClass(isActive: boolean) {
  const tone = isActive
    ? 'bg-azulejo-strong text-sal shadow-card'
    : 'text-text hover:bg-alpha-teja-7';
  return `inline-flex items-center justify-center min-h-[var(--target-min)] min-w-[4.5rem] px-4 text-sm font-semibold rounded-xl ${tone}`;
}

/** Shop shell: Panel (admins and Modo encargado only), Conteo, Historial. Ajustes uses AjustesLayout. */
export function StoreLayout() {
  const location = useLocation();
  const { user } = useAuth();
  const showPanel = canAccessAdmin(user);
  return (
    <div className="min-h-dvh flex flex-col bg-harina">
      <header className="sticky top-0 z-40 border-b border-border bg-sal">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-2 px-4 py-2">
          <NavLink
            to="/"
            className="shrink-0 inline-flex items-center rounded-md focus-visible:ring-2 focus-visible:ring-teja"
            title="Ir a Conteo"
            data-testid="store-logo"
          >
            <SolanaLogo variant="header" />
          </NavLink>
          <nav
            className="mx-auto flex items-center gap-1 rounded-2xl border border-border bg-harina p-1"
            aria-label="Principal"
          >
            {showPanel ? (
              <NavLink to="/panel" className={({ isActive }) => segmentClass(isActive)}>
                Panel
              </NavLink>
            ) : null}
            <NavLink
              to="/"
              end
              className={() => {
                const path = location.pathname;
                return segmentClass(path === '/' || path.startsWith('/conteo'));
              }}
            >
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
            data-testid="store-gear"
            className={({ isActive }) =>
              `relative inline-flex items-center justify-center h-[var(--target-min)] w-[var(--target-min)] rounded-xl shrink-0 ${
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
