import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SolanaButton } from '../components/SolanaButton';

export default function LoginPage() {
  const nav = useNavigate();
  const { refresh } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await authApi.login({ email, password });
      await refresh();
      nav('/', { replace: true });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Error de acceso');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <p className="font-serif text-3xl md:text-4xl text-center text-solana-primary mb-1">SOLANA</p>
        <p className="text-center text-solana-muted text-sm mb-8">Stock Pro — acceso interno</p>

        <div className="bg-white rounded-2xl border border-solana-border shadow-floating p-6 md:p-8">
          <h1 className="text-lg font-bold text-solana-primary mb-1">Iniciar sesión</h1>
          <p className="text-xs text-solana-muted mb-6">Credenciales asignadas por administración.</p>

          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-solana-primary mb-1.5">
                Email
              </label>
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border-2 border-solana-border bg-solana-bg/40 px-3 py-2.5 text-sm focus:outline-none focus:border-solana-terracotta min-h-[44px]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-solana-primary mb-1.5">
                Contraseña
              </label>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border-2 border-solana-border bg-solana-bg/40 px-3 py-2.5 text-sm focus:outline-none focus:border-solana-terracotta min-h-[44px]"
              />
            </div>
            {err && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</p>
            )}
            <SolanaButton type="submit" className="w-full" disabled={busy}>
              {busy ? 'Entrando…' : 'Entrar'}
            </SolanaButton>
          </form>
        </div>
        <p className="text-center text-[11px] text-solana-muted mt-6">Uso exclusivo del equipo SOLANA.</p>
      </div>
    </div>
  );
}
