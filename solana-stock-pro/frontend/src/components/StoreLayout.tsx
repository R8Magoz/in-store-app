import type { ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { AlertBell } from './Alerts';
import { SolanaLogo } from './SolanaLogo';

type Tab = {
  to: string;
  label: string;
  end?: boolean;
  icon: () => ReactNode;
};

function IconCount() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path d="M9 7h10M9 12h10M9 17h10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="5" cy="7" r="1.2" fill="currentColor" />
      <circle cx="5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="5" cy="17" r="1.2" fill="currentColor" />
    </svg>
  );
}

function IconHistory() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 8v4.5l3 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconRecipes() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path d="M7 4.5h10a1 1 0 0 1 1 1V20l-6-3-6 3V5.5a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function IconGear() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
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

const tabs: Tab[] = [
  { to: '/', label: 'Conteo', end: true, icon: IconCount },
  { to: '/historial', label: 'Historial', icon: IconHistory },
  { to: '/recetas', label: 'Recetas', icon: IconRecipes },
];

function tabClass(isActive: boolean, stacked: boolean) {
  const layout = stacked
    ? 'flex flex-col items-center justify-center gap-0.5 min-h-12 px-2 text-xs'
    : 'flex items-center gap-3 min-h-12 px-3 rounded-xl text-base';
  const tone = isActive ? 'bg-teja text-sal' : 'text-text hover:bg-alpha-teja-7';
  return `${layout} font-semibold ${tone}`;
}

export function StoreLayout() {
  return (
    <div className="h-dvh flex flex-col md:flex-row bg-harina">
      <aside className="hidden md:flex w-56 shrink-0 flex-col border-r border-border bg-sal">
        <div className="px-4 py-4">
          <SolanaLogo />
        </div>
        <nav className="flex flex-col gap-1 px-3" aria-label="Principal">
          {tabs.map((tab) => (
            <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => tabClass(isActive, false)}>
              <tab.icon />
              {tab.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="shrink-0 flex items-center justify-between gap-3 border-b border-border bg-sal px-4 h-14">
          <div className="md:hidden">
            <SolanaLogo />
          </div>
          <div className="ml-auto flex items-center">
            <AlertBell />
          <NavLink
            to="/ajustes"
            aria-label="Ajustes"
            className={({ isActive }) =>
              `inline-flex items-center justify-center min-h-12 min-w-12 rounded-xl ${
                isActive ? 'bg-teja text-sal' : 'text-text hover:bg-alpha-teja-7'
              }`
            }
          >
            <IconGear />
          </NavLink>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto pb-24 md:pb-8">
          <div className="mx-auto w-full max-w-6xl px-4 py-4 md:py-6">
            <Outlet />
          </div>
        </main>
      </div>

      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-3 border-t border-border bg-sal"
        aria-label="Principal"
      >
        {tabs.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => tabClass(isActive, true)}>
            <tab.icon />
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
