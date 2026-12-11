import React from 'react';
import ReactDOM from 'react-dom/client';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import ChangePasswordPage from './pages/ChangePasswordPage';
import LoginPage from './pages/LoginPage';
import PanelPage from './pages/panel/PanelPage';
import UsuariosPage from './pages/admin/UsuariosPage';
import DirectorioPage from './pages/admin/DirectorioPage';
import BrandKitPage from './pages/dev/BrandKitPage';
import PanelFigurasPage from './pages/dev/PanelFigurasPage';
import ConteoPage from './pages/stock/ConteoPage';
import ConteoRevisarPage from './pages/stock/ConteoRevisarPage';
import CountHistoryPage from './pages/stock/CountHistoryPage';
import { ColdStartGate } from './components/ColdStartGate';
import { StoreLayout } from './components/StoreLayout';
import { AjustesLayout } from './components/AjustesLayout';
import AjustesHub from './pages/AjustesHub';
import ProductosAjustesPage from './pages/ajustes/ProductosPage';
import UnidadesPage from './pages/ajustes/UnidadesPage';
import EmpleadosPage from './pages/ajustes/EmpleadosPage';
import ExportarPage from './pages/ajustes/ExportarPage';
import EmailDiarioPage from './pages/ajustes/EmailDiarioPage';
import ClaveTabletPage from './pages/ajustes/ClaveTabletPage';
import { canAccessAdmin } from './auth/access';
import './index.css';

function Shell() {
  return (
    <ColdStartGate>
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    </ColdStartGate>
  );
}

function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-text-muted text-sm">
        Cargando sesión…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function RequirePasswordOk() {
  const { user } = useAuth();
  if (user?.passwordResetRequired) return <Navigate to="/cambiar-clave" replace />;
  return <Outlet />;
}

function RequireAdmin() {
  const { user } = useAuth();
  if (!canAccessAdmin(user)) return <Navigate to="/ajustes" replace />;
  return <Outlet />;
}

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.passwordResetRequired) return <Navigate to="/cambiar-clave" replace />;
  // Admins land on the Panel; the Tienda account on Conteo.
  return <Navigate to={canAccessAdmin(user) ? '/panel' : '/'} replace />;
}

/** The Panel is for admins and Modo encargado; anyone else goes to Conteo. */
function RequirePanel() {
  const { user } = useAuth();
  if (!canAccessAdmin(user)) return <Navigate to="/" replace />;
  return <Outlet />;
}

function LoginGate() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-text-muted text-sm">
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
      <div className="min-h-screen flex items-center justify-center text-text-muted text-sm">
        Cargando…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!user.passwordResetRequired) return <Navigate to="/" replace />;
  return <ChangePasswordPage />;
}

const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: '/login', element: <LoginGate /> },
      // Dev server, or the e2e build (VITE_DEV_ROUTES=1); never the production build.
      ...(import.meta.env.DEV || import.meta.env.VITE_DEV_ROUTES === '1'
        ? [
            { path: '/dev/marca', element: <BrandKitPage /> },
            { path: '/dev/panel-cifras', element: <PanelFigurasPage /> },
          ]
        : []),
      {
        path: '/cambiar-clave',
        element: <RequireAuth />,
        children: [{ index: true, element: <ChangePasswordGate /> }],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <RequirePasswordOk />,
            children: [
              {
                path: '/',
                element: <StoreLayout />,
                children: [
                  { index: true, element: <ConteoPage /> },
                  { element: <RequirePanel />, children: [{ path: 'panel', element: <PanelPage /> }] },
                  { path: 'conteo/revisar', element: <ConteoRevisarPage /> },
                  { path: 'historial', element: <CountHistoryPage /> },
                  { path: 'recetas', element: <Navigate to="/" replace /> },
                  { path: 'recetas/*', element: <Navigate to="/" replace /> },
                ],
              },
              {
                path: '/ajustes',
                element: <AjustesLayout />,
                children: [
                  { index: true, element: <AjustesHub /> },
                  {
                    element: <RequireAdmin />,
                    children: [
                      { path: 'productos', element: <ProductosAjustesPage /> },
                      { path: 'unidades', element: <UnidadesPage /> },
                      { path: 'empleados', element: <EmpleadosPage /> },
                      { path: 'usuarios', element: <UsuariosPage /> },
                      { path: 'proveedores', element: <DirectorioPage /> },
                      // Resumen de pedido is now the Panel's Pedidos por proveedor.
                      { path: 'resumen', element: <Navigate to="/panel" replace /> },
                      { path: 'email-diario', element: <EmailDiarioPage /> },
                      { path: 'exportar', element: <ExportarPage /> },
                      { path: 'clave', element: <ClaveTabletPage /> },
                      // Hidden surfaces → hub (APIs/tables kept).
                      { path: 'notificaciones', element: <Navigate to="/ajustes/email-diario" replace /> },
                      { path: 'merma', element: <Navigate to="/ajustes" replace /> },
                      { path: 'pedidos', element: <Navigate to="/ajustes" replace /> },
                      { path: 'stock', element: <Navigate to="/ajustes" replace /> },
                      { path: 'stock/*', element: <Navigate to="/ajustes" replace /> },
                      { path: 'catalogo', element: <Navigate to="/ajustes/productos" replace /> },
                      { path: 'tienda', element: <Navigate to="/ajustes" replace /> },
                    ],
                  },
                ],
              },
              // Legacy Oficina routes → Ajustes.
              { path: '/admin', element: <Navigate to="/panel" replace /> },
              { path: '/admin/usuarios', element: <Navigate to="/ajustes/usuarios" replace /> },
              { path: '/admin/planificar', element: <Navigate to="/panel" replace /> },
              { path: '/admin/directorio', element: <Navigate to="/ajustes/proveedores" replace /> },
              { path: '/admin/ajustes', element: <Navigate to="/ajustes" replace /> },
              { path: '/admin/catalogo', element: <Navigate to="/ajustes/productos" replace /> },
              { path: '/admin/stock', element: <Navigate to="/ajustes" replace /> },
              { path: '/admin/stock/*', element: <Navigate to="/ajustes" replace /> },
              { path: '/admin/log-conteos', element: <Navigate to="/historial" replace /> },
              { path: '/admin/log-pedidos', element: <Navigate to="/panel" replace /> },
              { path: '/admin/guias', element: <Navigate to="/" replace /> },
              { path: '/admin/guias/:idOrSlug', element: <Navigate to="/" replace /> },
              { path: '/tienda', element: <Navigate to="/" replace /> },
              { path: '/tienda/*', element: <Navigate to="/" replace /> },
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
);
