import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SolanaButton } from '../components/SolanaButton';

export default function ChangePasswordPage() {
  const nav = useNavigate();
  const { refresh, user, policy } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const minLength = policy.minLength;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    if (newPassword !== confirm) {
      setErr('Las contraseñas nuevas no coinciden');
      return;
    }
    if (newPassword.length < minLength) {
      setErr(`Mínimo ${minLength} caracteres`);
      return;
    }
    setBusy(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword });
      await refresh();
      nav('/', { replace: true });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <p className="font-serif text-3xl text-center text-solana-primary mb-1">SOLANA</p>
        <p className="text-center text-solana-muted text-sm mb-8">Nueva contraseña obligatoria</p>

        <div className="bg-white rounded-2xl border border-solana-border shadow-floating p-6 md:p-8">
          <h1 className="text-lg font-bold text-solana-primary mb-1">Definir contraseña</h1>
          <p className="text-xs text-solana-muted mb-6">
            Es tu primer acceso o se ha restablecido la cuenta. Sustituye la contraseña temporal por una
            definitiva.
          </p>

          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-solana-primary mb-1.5">
                Contraseña actual (temporal)
              </label>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border-2 border-solana-border bg-solana-bg/40 px-3 py-2.5 text-sm min-h-[44px]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-solana-primary mb-1.5">
                Nueva contraseña
              </label>
              <input
                type="password"
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border-2 border-solana-border bg-solana-bg/40 px-3 py-2.5 text-sm min-h-[44px]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-solana-primary mb-1.5">
                Confirmar nueva
              </label>
              <input
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="w-full rounded-xl border-2 border-solana-border bg-solana-bg/40 px-3 py-2.5 text-sm min-h-[44px]"
              />
            </div>
            {err && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</p>
            )}
            <SolanaButton type="submit" className="w-full" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar y continuar'}
            </SolanaButton>
          </form>
        </div>
        {user && (
          <p className="text-center text-[11px] text-solana-muted mt-4 truncate max-w-full">{user.email}</p>
        )}
      </div>
    </div>
  );
}
