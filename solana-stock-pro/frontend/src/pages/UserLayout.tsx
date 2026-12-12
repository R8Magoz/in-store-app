import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SolanaButton } from '../components/SolanaButton';
import { SolanaLogo } from '../components/SolanaLogo';

const linkCls = ({ isActive }: { isActive: boolean }) =>
  `inline-flex items-center min-h-11 px-3 py-2 rounded-lg text-secondary font-semibold transition-colors whitespace-nowrap ${
    isActive ? 'bg-teja text-sal shadow-card' : 'text-text hover:bg-alpha-teja-7'
  }`;

export default function UserLayout() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();

  async function logout() {
    await authApi.logout();
    await refresh();
    nav('/login', { replace: true });
  }

  return (
    <div className="h-dvh flex flex-col bg-harina">
      <header className="shrink-0 border-b border-border bg-sal shadow-card z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <SolanaLogo />
              <p className="text-secondary text-text-muted">Portal tienda</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-secondary text-text-muted max-w-[220px] truncate">{user?.fullName || user?.email}</span>
              <SolanaButton variant="secondary" className="!text-secondary !min-h-11" onClick={() => logout()}>
                Salir
              </SolanaButton>
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-1.5" aria-label="Portal">
            <NavLink to="/tienda" end className={linkCls}>
              Inicio
            </NavLink>
            <NavLink to="/tienda/stock" className={linkCls}>
              Stock
            </NavLink>
            <NavLink to="/tienda/productos" className={linkCls}>
              Productos
            </NavLink>
            <NavLink to="/tienda/guias" className={linkCls}>
              Recetas y guías
            </NavLink>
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
