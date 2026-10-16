import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { authApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { SolanaButton } from '../../components/SolanaButton';

const linkCls = ({ isActive }: { isActive: boolean }) =>
  `px-2.5 sm:px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
    isActive ? 'bg-solana-primary text-white shadow-soft' : 'text-solana-primary hover:bg-solana-light'
  }`;

const navItems = [
  { to: '/admin', end: true, label: 'Dashboard' },
  { to: '/admin/guias', label: 'Recetas y guías' },
  { to: '/admin/planificar', label: 'Planificar pedido' },
  { to: '/admin/catalogo', label: 'Catálogo' },
  { to: '/admin/directorio', label: 'Directorio' },
  { to: '/admin/log-conteos', label: 'Log de conteos' },
  { to: '/admin/log-pedidos', label: 'Log de pedidos' },
  { to: '/admin/usuarios', label: 'Usuarios' },
] as const;

export default function AdminLayout() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();

  async function logout() {
    await authApi.logout();
    await refresh();
    nav('/login', { replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col bg-solana-bg">
      <header className="border-b border-solana-border bg-white/90 backdrop-blur-sm sticky top-0 z-20 shadow-soft">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <p className="font-serif text-xl text-solana-primary shrink-0">SOLANA</p>
              <span className="text-solana-muted text-sm hidden sm:inline">Stock · Admin</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-solana-muted max-w-[160px] sm:max-w-[200px] truncate" title={user?.email ?? ''}>
                {user?.fullName ? `${user.fullName} · ` : ''}
                {user?.email}
              </span>
              <SolanaButton variant="secondary" className="!min-h-[40px] !py-2 !text-xs" onClick={() => logout()}>
                Salir
              </SolanaButton>
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-1 -mx-1 pb-0.5" aria-label="Administración">
            {navItems.map((item) => (
              <NavLink key={item.to} to={item.to} end={'end' in item ? item.end : false} className={linkCls}>
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
