import React from 'react';
import ReactDOM from 'react-dom/client';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import ChangePasswordPage from './pages/ChangePasswordPage';
import LoginPage from './pages/LoginPage';
import AdminHome from './pages/admin/AdminHome';
import PlanificarPage from './pages/admin/PlanificarPage';
import PedidosPage from './pages/admin/PedidosPage';
import UsuariosPage from './pages/admin/UsuariosPage';
import CatalogoPage from './pages/admin/catalogo/CatalogoPage';
import DirectorioPage from './pages/admin/DirectorioPage';
import AjustesPage from './pages/admin/AjustesPage';
import BrandKitPage from './pages/dev/BrandKitPage';
import ProductosPage from './pages/tienda/ProductosPage';
import StockPage from './pages/stock/StockPage';
import MermaPage from './pages/stock/MermaPage';
import ConteoPage from './pages/stock/ConteoPage';
import ConteoRevisarPage from './pages/stock/ConteoRevisarPage';
import CountHistoryPage from './pages/stock/CountHistoryPage';
import GuidesListPage from './pages/guides/GuidesListPage';
import GuideDetailPage from './pages/guides/GuideDetailPage';
import { ColdStartGate } from './components/ColdStartGate';
import { StoreLayout } from './components/StoreLayout';
import AjustesHub from './pages/AjustesHub';
import ProductosAjustesPage from './pages/ajustes/ProductosPage';
import EmpleadosPage from './pages/ajustes/EmpleadosPage';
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

function RequireUser() {
  const { user } = useAuth();
  if (user?.role === 'admin') return <Navigate to="/admin" replace />;
  return <Outlet />;
}

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.passwordResetRequired) return <Navigate to="/cambiar-clave" replace />;
  return <Navigate to="/" replace />;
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
      ...(import.meta.env.DEV
        ? [{ path: '/dev/marca', element: <BrandKitPage /> }]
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
                  { path: 'conteo/revisar', element: <ConteoRevisarPage /> },
                  { path: 'historial', element: <CountHistoryPage /> },
                  { path: 'recetas', element: <GuidesListPage basePath="/recetas" /> },
                  { path: 'recetas/:idOrSlug', element: <GuideDetailPage basePath="/recetas" /> },
                  { path: 'ajustes', element: <AjustesHub /> },
                  {
                    path: 'ajustes/productos',
                    element: <RequireAdmin />,
                    children: [{ index: true, element: <ProductosAjustesPage /> }],
                  },
                  {
                    path: 'ajustes/empleados',
                    element: <RequireAdmin />,
                    children: [{ index: true, element: <EmpleadosPage /> }],
                  },
                  {
                    path: 'admin',
                    element: <RequireAdmin />,
                    children: [
                      { index: true, element: <AdminHome /> },
                      { path: 'guias', element: <Navigate to="/" replace /> },
                      { path: 'guias/:idOrSlug', element: <Navigate to="/" replace /> },
                      { path: 'planificar', element: <PlanificarPage /> },
                      { path: 'catalogo', element: <CatalogoPage /> },
                      { path: 'directorio', element: <DirectorioPage /> },
                      { path: 'ajustes', element: <AjustesPage /> },
                      { path: 'stock', element: <StockPage basePath="/admin/stock" /> },
                      { path: 'stock/merma', element: <MermaPage basePath="/admin/stock" /> },
                      { path: 'stock/conteo', element: <Navigate to="/" replace /> },
                      { path: 'log-conteos', element: <CountHistoryPage /> },
                      { path: 'log-pedidos', element: <PedidosPage /> },
                      { path: 'usuarios', element: <UsuariosPage /> },
                    ],
                  },
                  {
                    path: 'tienda',
                    element: <RequireUser />,
                    children: [
                      { index: true, element: <Navigate to="/" replace /> },
                      { path: 'productos', element: <ProductosPage /> },
                      { path: 'stock', element: <StockPage basePath="/tienda/stock" /> },
                      { path: 'stock/merma', element: <MermaPage basePath="/tienda/stock" /> },
                      { path: 'stock/conteo', element: <Navigate to="/" replace /> },
                      { path: 'guias', element: <Navigate to="/" replace /> },
                      { path: 'guias/:idOrSlug', element: <Navigate to="/" replace /> },
                    ],
                  },
                ],
              },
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
