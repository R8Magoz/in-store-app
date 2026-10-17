import React from 'react';
import ReactDOM from 'react-dom/client';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import ChangePasswordPage from './pages/ChangePasswordPage';
import LoginPage from './pages/LoginPage';
import TiendaPortalPage from './pages/TiendaPortalPage';
import UserLayout from './pages/UserLayout';
import AdminHome from './pages/admin/AdminHome';
import AdminLayout from './pages/admin/AdminLayout';
import AdminModulePlaceholder from './pages/admin/AdminModulePlaceholder';
import UsuariosPage from './pages/admin/UsuariosPage';
import CatalogoPage from './pages/admin/catalogo/CatalogoPage';
import DirectorioPage from './pages/admin/DirectorioPage';
import AjustesPage from './pages/admin/AjustesPage';
import GuidesListPage from './pages/guides/GuidesListPage';
import GuideDetailPage from './pages/guides/GuideDetailPage';
import BrandKitPage from './pages/dev/BrandKitPage';
import ProductosPage from './pages/tienda/ProductosPage';
import StockPage from './pages/stock/StockPage';
import MermaPage from './pages/stock/MermaPage';
import ConteoPage from './pages/stock/ConteoPage';
import CountHistoryPage from './pages/stock/CountHistoryPage';
import { ColdStartGate } from './components/ColdStartGate';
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
  if (user?.role !== 'admin') return <Navigate to="/tienda" replace />;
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
  if (user.role === 'user') return <Navigate to="/tienda" replace />;
  return <Navigate to="/admin" replace />;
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
              { path: '/', element: <HomeRedirect /> },
              {
                path: '/admin',
                element: <RequireAdmin />,
                children: [
                  {
                    element: <AdminLayout />,
                    children: [
                      { index: true, element: <AdminHome /> },
                      { path: 'guias', element: <GuidesListPage basePath="/admin/guias" /> },
                      { path: 'guias/:idOrSlug', element: <GuideDetailPage basePath="/admin/guias" /> },
                      { path: 'planificar', element: <AdminModulePlaceholder title="Planificar pedido" /> },
                      { path: 'catalogo', element: <CatalogoPage /> },
                      { path: 'directorio', element: <DirectorioPage /> },
                      { path: 'ajustes', element: <AjustesPage /> },
                      { path: 'stock', element: <StockPage basePath="/admin/stock" /> },
                      { path: 'stock/merma', element: <MermaPage basePath="/admin/stock" /> },
                      { path: 'stock/conteo', element: <ConteoPage basePath="/admin/stock" /> },
                      { path: 'log-conteos', element: <CountHistoryPage /> },
                      { path: 'log-pedidos', element: <AdminModulePlaceholder title="Historial de pedidos" /> },
                      { path: 'usuarios', element: <UsuariosPage /> },
                    ],
                  },
                ],
              },
              {
                path: '/tienda',
                element: <RequireUser />,
                children: [
                  {
                    element: <UserLayout />,
                    children: [
                      { index: true, element: <TiendaPortalPage /> },
                      { path: 'productos', element: <ProductosPage /> },
                      { path: 'stock', element: <StockPage basePath="/tienda/stock" /> },
                      { path: 'stock/merma', element: <MermaPage basePath="/tienda/stock" /> },
                      { path: 'stock/conteo', element: <ConteoPage basePath="/tienda/stock" /> },
                      { path: 'guias', element: <GuidesListPage basePath="/tienda/guias" /> },
                      { path: 'guias/:idOrSlug', element: <GuideDetailPage basePath="/tienda/guias" /> },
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
