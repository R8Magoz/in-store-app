import React from 'react';
import ReactDOM from 'react-dom/client';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import ChangePasswordPage from './pages/ChangePasswordPage';
import LoginPage from './pages/LoginPage';
import ControlPage from './pages/panel/ControlPage';
import TendenciasPage from './pages/panel/TendenciasPage';
import UsuariosPage from './pages/admin/UsuariosPage';
import DirectorioPage from './pages/admin/DirectorioPage';
import BrandKitPage from './pages/dev/BrandKitPage';
import PanelFigurasPage from './pages/dev/PanelFigurasPage';
import ConteoPage from './pages/stock/ConteoPage';
import ConteoRevisarPage from './pages/stock/ConteoRevisarPage';
import CountHistoryPage from './pages/stock/CountHistoryPage';
import CountOverviewPage from './pages/stock/CountOverviewPage';
import { ColdStartGate } from './components/ColdStartGate';
import { StoreLayout } from './components/StoreLayout';
import { AdminLayout } from './components/AdminLayout';
import AdminHub from './pages/AdminHub';
import ProductosAjustesPage from './pages/ajustes/ProductosPage';
import UnidadesPage from './pages/ajustes/UnidadesPage';
import EmpleadosPage from './pages/ajustes/EmpleadosPage';
import ExportarPage from './pages/ajustes/ExportarPage';
import ConteosEmailPage from './pages/ajustes/ConteosEmailPage';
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
      <div className="min-h-screen flex items-center justify-center text-text-muted text-secondary">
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
  if (!canAccessAdmin(user)) return <Navigate to="/admin" replace />;
  return <Outlet />;
}

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.passwordResetRequired) return <Navigate to="/cambiar-clave" replace />;
  // Everyone lands on Conteo, admins included.
  return <Navigate to="/" replace />;
}

/** Old Ajustes routes: /ajustes/x becomes /admin/x (query kept). */
function AjustesRedirect() {
  const { pathname, search } = useLocation();
  return <Navigate to={`${pathname.replace(/^\/ajustes/, '/admin')}${search}`} replace />;
}

function LoginGate() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-text-muted text-secondary">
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
      <div className="min-h-screen flex items-center justify-center text-text-muted text-secondary">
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
                  { path: 'panel', element: <Navigate to="/admin/control" replace /> },
                  { path: 'conteo/revisar', element: <ConteoRevisarPage /> },
                  { path: 'historial', element: <CountHistoryPage /> },
                  { path: 'historial/:id', element: <CountOverviewPage /> },
                  { path: 'recetas', element: <Navigate to="/" replace /> },
                  { path: 'recetas/*', element: <Navigate to="/" replace /> },
                ],
              },
              {
                path: '/admin',
                element: <AdminLayout />,
                children: [
                  { index: true, element: <AdminHub /> },
                  {
                    element: <RequireAdmin />,
                    children: [
                      { path: 'control', element: <ControlPage /> },
                      { path: 'tendencias', element: <TendenciasPage /> },
                      // The old Panel is now Control de stock (and Tendencias).
                      { path: 'panel', element: <Navigate to="/admin/control" replace /> },
                      { path: 'productos', element: <ProductosAjustesPage /> },
                      { path: 'unidades', element: <UnidadesPage /> },
                      { path: 'empleados', element: <EmpleadosPage /> },
                      { path: 'usuarios', element: <UsuariosPage /> },
                      { path: 'proveedores', element: <DirectorioPage /> },
                      // Resumen de pedido is Control de stock's Pedidos por proveedor.
                      { path: 'resumen', element: <Navigate to="/admin/control" replace /> },
                      // Conteos y email: one page; the old addresses redirect to it.
                      { path: 'conteos-y-email', element: <ConteosEmailPage /> },
                      { path: 'email-diario', element: <Navigate to="/admin/conteos-y-email" replace /> },
                      { path: 'conteos', element: <Navigate to="/admin/conteos-y-email" replace /> },
                      { path: 'exportar', element: <ExportarPage /> },
                      { path: 'clave', element: <ClaveTabletPage /> },
                      // Hidden surfaces (APIs and tables kept).
                      { path: 'notificaciones', element: <Navigate to="/admin/conteos-y-email" replace /> },
                      { path: 'merma', element: <Navigate to="/admin" replace /> },
                      { path: 'pedidos', element: <Navigate to="/admin" replace /> },
                      { path: 'stock', element: <Navigate to="/admin" replace /> },
                      { path: 'stock/*', element: <Navigate to="/admin" replace /> },
                      { path: 'catalogo', element: <Navigate to="/admin/productos" replace /> },
                      { path: 'tienda', element: <Navigate to="/admin" replace /> },
                      // Legacy Oficina routes.
                      { path: 'planificar', element: <Navigate to="/admin/control" replace /> },
                      { path: 'directorio', element: <Navigate to="/admin/proveedores" replace /> },
                      { path: 'ajustes', element: <Navigate to="/admin" replace /> },
                      { path: 'log-pedidos', element: <Navigate to="/admin/control" replace /> },
                    ],
                  },
                  { path: 'log-conteos', element: <Navigate to="/historial" replace /> },
                  { path: 'guias', element: <Navigate to="/" replace /> },
                  { path: 'guias/:idOrSlug', element: <Navigate to="/" replace /> },
                ],
              },
              // "Ajustes" is now "Admin": old links keep working.
              { path: '/ajustes', element: <AjustesRedirect /> },
              { path: '/ajustes/*', element: <AjustesRedirect /> },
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
