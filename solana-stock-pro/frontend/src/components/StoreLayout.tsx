import { Settings } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { SolanaLogo } from './SolanaLogo';

const ICON_STROKE = 1.75;
const ICON_GEAR = 22;

function segmentClass(isActive: boolean) {
  const tone = isActive
    ? 'bg-azulejo-strong text-sal shadow-card'
    : 'text-text hover:bg-alpha-teja-7';
  return `inline-flex items-center justify-center min-h-[var(--target-min)] min-w-[4.5rem] px-4 text-sm font-semibold rounded-xl ${tone}`;
}

/** Shop shell only (Conteo / Historial). Ajustes uses AjustesLayout. */
export function StoreLayout() {
  const location = useLocation();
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
