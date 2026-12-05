import { Fragment, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { SolanaLogo } from './SolanaLogo';

export type ShellItem = {
  to: string;
  label: string;
  end?: boolean;
  group?: string;
};

type Props = {
  tagline: string;
  navLabel: string;
  homeTo: string;
  items: readonly ShellItem[];
  userLabel: string;
  onLogout: () => void;
  children: ReactNode;
};

function navClass({ isActive }: { isActive: boolean }) {
  return isActive ? 'shell-nav-link shell-nav-link--active' : 'shell-nav-link';
}

function NavItems({ items }: { items: readonly ShellItem[] }) {
  let lastGroup = '';
  return items.map((item) => {
    const showGroup = Boolean(item.group && item.group !== lastGroup);
    if (item.group) lastGroup = item.group;
    return (
      <Fragment key={`${item.group || ''}:${item.to}:${item.label}`}>
        {showGroup ? <p className="shell-nav-group">{item.group}</p> : null}
        <NavLink to={item.to} end={item.end} className={navClass}>
          {item.label}
        </NavLink>
      </Fragment>
    );
  });
}

function AccountMenu({
  userLabel,
  open,
  onToggle,
  onLogout,
}: {
  userLabel: string;
  open: boolean;
  onToggle: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="shell-account">
      <button
        type="button"
        className={`sidebar-user-row${open ? ' sidebar-user-row--open' : ''}`}
        aria-expanded={open}
        aria-label="Cuenta"
        onClick={onToggle}
      >
        <span className="sidebar-user-row__name">{userLabel}</span>
        <span className={`sidebar-user-row__chevron${open ? ' sidebar-user-row__chevron--open' : ''}`} aria-hidden>
          <svg width="19" height="19" viewBox="0 0 19 19" fill="none">
            <path d="M4.5 7.5 L9.5 12.5 L14.5 7.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </span>
      </button>
      {open && (
        <div className="sidebar-user-menu">
          <button type="button" className="sidebar-user-menu__item sidebar-user-menu__item--destructive" onClick={onLogout}>
            Salir
          </button>
        </div>
      )}
    </div>
  );
}

/** Same shell as the expense app: sidebar on desktop, header and bottom nav on the phone. */
export function AppShell({ tagline, navLabel, homeTo, items, userLabel, onLogout, children }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);

  function toggleMenu() {
    setMenuOpen((open) => !open);
  }

  function logout() {
    setMenuOpen(false);
    onLogout();
  }

  return (
    <div className="shell">
      <aside className="shell-sidebar dt-only">
        <NavLink to={homeTo} className="shell-brand">
          <SolanaLogo />
          <div className="sidebar-tagline">{tagline}</div>
        </NavLink>
        <nav className="shell-nav" aria-label={navLabel}>
          <NavItems items={items} />
        </nav>
        <div className="shell-user">
          <AccountMenu userLabel={userLabel} open={menuOpen} onToggle={toggleMenu} onLogout={logout} />
        </div>
      </aside>

      <div className="shell-main">
        <header className="shell-mobile-header mob-only">
          <NavLink to={homeTo} aria-label="Inicio">
            <SolanaLogo />
          </NavLink>
          <AccountMenu userLabel={userLabel} open={menuOpen} onToggle={toggleMenu} onLogout={logout} />
        </header>
        <main className="shell-content">{children}</main>
        <nav className="shell-bottom mob-only" aria-label={navLabel}>
          <NavItems items={items} />
        </nav>
      </div>
    </div>
  );
}
