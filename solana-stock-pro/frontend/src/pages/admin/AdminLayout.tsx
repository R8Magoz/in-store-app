import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { authApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { SolanaButton } from '../../components/SolanaButton';
import { SolanaLogo } from '../../components/SolanaLogo';

const linkCls = ({ isActive }: { isActive: boolean }) =>
  `inline-flex items-center min-h-11 px-3 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
    isActive ? 'bg-teja text-sal shadow-card' : 'text-text hover:bg-alpha-teja-7'
  }`;

const navItems = [
  { to: '/admin', end: true, label: 'Inicio' },
  { to: '/admin/stock', label: 'Stock' },
  { to: '/admin/planificar', label: 'Planificar pedido' },
  { to: '/admin/log-pedidos', label: 'Pedidos' },
  { to: '/admin/catalogo', label: 'Catálogo' },
  { to: '/admin/directorio', label: 'Directorio' },
  { to: '/admin/guias', label: 'Recetas y guías' },
  { to: '/admin/log-conteos', label: 'Historial de conteos' },
  { to: '/admin/log-pedidos', label: 'Historial de pedidos' },
  { to: '/admin/usuarios', label: 'Usuarios' },
  { to: '/admin/ajustes', label: 'Ajustes' },
] as const;

export default function AdminLayout() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();

  async function logout() {
    await authApi.logout();
    await refresh();
    nav('/login', { replace: true });
  }

  const who = user?.fullName || user?.email || '';

  return (
    <div className="h-dvh flex flex-col bg-harina">
      <header className="shrink-0 border-b border-border bg-sal shadow-card z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <SolanaLogo />
              <span className="text-text-muted text-sm">Administración de stock</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-text-muted max-w-[220px] truncate" title={user?.email ?? ''}>
                {who}
              </span>
              <SolanaButton variant="secondary" className="!text-sm !min-h-11" onClick={() => logout()}>
                Salir
              </SolanaButton>
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-1.5" aria-label="Administración">
            {navItems.map((item) => (
              <NavLink key={item.label} to={item.to} end={'end' in item ? item.end : false} className={linkCls}>
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="flex-1 overflow-y-auto">
        <div className="max-w-6xl w-full mx-auto px-4 py-5">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
