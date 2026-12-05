import { Outlet, useNavigate } from 'react-router-dom';
import { authApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { AppShell, type ShellItem } from '../../components/AppShell';

const items: readonly ShellItem[] = [
  { to: '/admin', end: true, label: 'Inicio' },
  { to: '/admin/guias', label: 'Recetas y guías' },
  { to: '/admin/stock', label: 'Stock' },
  { to: '/admin/planificar', label: 'Planificar pedido' },
  { to: '/admin/catalogo', label: 'Catálogo' },
  { to: '/admin/directorio', label: 'Directorio' },
  { to: '/admin/ajustes', label: 'Ajustes' },
  { to: '/admin/log-conteos', label: 'Historial de conteos' },
  { to: '/admin/log-pedidos', label: 'Historial de pedidos' },
  { to: '/admin/usuarios', label: 'Usuarios' },
];

export default function AdminLayout() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();
  const userLabel = user?.fullName || user?.email || 'Cuenta';

  async function logout() {
    await authApi.logout();
    await refresh();
    nav('/login', { replace: true });
  }

  return (
    <AppShell tagline="Control de stock" navLabel="Administración" homeTo="/admin" items={items} userLabel={userLabel} onLogout={logout}>
      <Outlet />
    </AppShell>
  );
}
