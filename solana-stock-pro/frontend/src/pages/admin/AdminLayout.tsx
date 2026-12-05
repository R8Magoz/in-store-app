import { Outlet, useNavigate } from 'react-router-dom';
import { authApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { AppShell, type ShellItem } from '../../components/AppShell';

const items: readonly ShellItem[] = [
  { to: '/admin', end: true, label: 'Inicio', group: 'Operación' },
  { to: '/admin/stock', label: 'Stock', group: 'Operación' },
  { to: '/admin/planificar', label: 'Planificar', group: 'Operación' },
  { to: '/admin/log-pedidos', label: 'Pedidos', group: 'Operación' },
  { to: '/admin/catalogo', label: 'Catálogo', group: 'Catálogo' },
  { to: '/admin/directorio', label: 'Directorio', group: 'Catálogo' },
  { to: '/admin/guias', label: 'Recetas y guías', group: 'Catálogo' },
  { to: '/admin/log-conteos', label: 'Historial de conteos', group: 'Historiales' },
  { to: '/admin/log-pedidos', label: 'Historial de pedidos', group: 'Historiales' },
  { to: '/admin/usuarios', label: 'Usuarios', group: 'Administración' },
  { to: '/admin/ajustes', label: 'Ajustes', group: 'Administración' },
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
