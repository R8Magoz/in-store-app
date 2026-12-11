import { Outlet } from 'react-router-dom';
import { AppHeader } from './AppHeader';

/** Shop shell: the app header (Conteo | Historial | Admin) and the page. Admin uses AdminLayout. */
export function StoreLayout() {
  return (
    <div className="min-h-dvh flex flex-col bg-harina">
      <AppHeader />
      <main className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-4 py-4 md:py-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
