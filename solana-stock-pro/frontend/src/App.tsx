import type { ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { TestModeBanner } from './components/TestModeBanner';
import ChangePasswordPage from './pages/ChangePasswordPage';
import LoginPage from './pages/LoginPage';
import TiendaPortalPage from './pages/TiendaPortalPage';
import AdminHome from './pages/admin/AdminHome';
import AdminLayout from './pages/admin/AdminLayout';
import AdminModulePlaceholder from './pages/admin/AdminModulePlaceholder';
import UsuariosPage from './pages/admin/UsuariosPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-solana-muted text-sm">
        Cargando sesión…
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function RequirePasswordOk({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user?.passwordResetRequired) {
    return <Navigate to="/cambiar-clave" replace />;
  }
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== 'admin') {
    return <Navigate to="/tienda" replace />;
  }
  return <>{children}</>;
}

function RequireUser({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user?.role === 'admin') {
    return <Navigate to="/admin" replace />;
  }
  return <>{children}</>;
}

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.passwordResetRequired) return <Navigate to="/cambiar-clave" replace />;
  if (user.role === 'user') return <Navigate to="/tienda" replace />;
  return <Navigate to="/admin" replace />;
}

function LoginGate() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-solana-muted text-sm">
        Cargando…
      </div>
    );
  }
  if (user) {
    if (user.passwordResetRequired) return <Navigate to="/cambiar-clave" replace />;
    return <HomeRedirect />;
  }
  return <LoginPage />;
}

function ChangePasswordGate() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-solana-muted text-sm">
        Cargando…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!user.passwordResetRequired) return <Navigate to="/" replace />;
  return <ChangePasswordPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <TestModeBanner />
      <Routes>
        <Route path="/login" element={<LoginGate />} />
        <Route
          path="/cambiar-clave"
          element={
            <RequireAuth>
              <ChangePasswordGate />
            </RequireAuth>
          }
        />
        <Route
          path="/"
          element={
            <RequireAuth>
              <RequirePasswordOk>
                <Outlet />
              </RequirePasswordOk>
            </RequireAuth>
          }
        >
          <Route index element={<HomeRedirect />} />
          <Route
            path="admin"
            element={
              <RequireAdmin>
                <AdminLayout />
              </RequireAdmin>
            }
          >
            <Route index element={<AdminHome />} />
            <Route path="planificar" element={<AdminModulePlaceholder title="Planificar pedido" />} />
            <Route path="catalogo" element={<AdminModulePlaceholder title="Catálogo" />} />
            <Route path="directorio" element={<AdminModulePlaceholder title="Directorio" />} />
            <Route path="log-conteos" element={<AdminModulePlaceholder title="Log de conteos" />} />
            <Route path="log-pedidos" element={<AdminModulePlaceholder title="Log de pedidos" />} />
            <Route path="usuarios" element={<UsuariosPage />} />
          </Route>
          <Route
            path={`tienda`}
            element={
              <RequireUser>
                <TiendaPortalPage />
              </RequireUser>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
