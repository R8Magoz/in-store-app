import { useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SolanaButton } from '../components/SolanaButton';

export default function TiendaPortalPage() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();

  async function logout() {
    await authApi.logout();
    await refresh();
    nav('/login', { replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-solana-border bg-white/90 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <p className="font-serif text-xl text-solana-primary">SOLANA</p>
            <p className="text-xs text-solana-muted">Portal tienda</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-solana-muted max-w-[160px] truncate">{user?.email}</span>
            <SolanaButton variant="secondary" className="!min-h-[40px] !py-2 !text-xs" onClick={() => logout()}>
              Salir
            </SolanaButton>
          </div>
        </div>
      </header>
      <main className="flex-1 max-w-6xl mx-auto px-4 py-10 w-full">
        <div className="rounded-2xl border border-solana-border bg-white p-8 shadow-floating max-w-lg">
          <h1 className="text-xl font-serif text-solana-primary mb-2">Conteo y operaciones</h1>
          <p className="text-sm text-solana-muted leading-relaxed">
            Tu rol tiene acceso al portal de tienda. El módulo de stock en React integrado llegará enlazado desde
            aquí; este sprint cubre solo autenticación y usuarios.
          </p>
        </div>
      </main>
    </div>
  );
}
