import { Outlet, useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AppShell, type ShellItem } from '../components/AppShell';

const items: readonly ShellItem[] = [
  { to: '/tienda', end: true, label: 'Inicio' },
  { to: '/tienda/stock', label: 'Stock' },
  { to: '/tienda/productos', label: 'Productos' },
  { to: '/tienda/guias', label: 'Recetas y guías' },
];

export default function UserLayout() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();
  const userLabel = user?.fullName || user?.email || 'Cuenta';

  async function logout() {
    await authApi.logout();
    await refresh();
    nav('/login', { replace: true });
  }

  return (
    <AppShell tagline="Portal tienda" navLabel="Portal" homeTo="/tienda" items={items} userLabel={userLabel} onLogout={logout}>
      <Outlet />
    </AppShell>
  );
}
