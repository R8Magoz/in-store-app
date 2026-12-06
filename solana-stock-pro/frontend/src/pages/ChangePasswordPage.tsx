import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi, userFacingApiError} from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SolanaButton } from '../components/SolanaButton';
import { SolanaLogo } from '../components/SolanaLogo';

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
      setErr(userFacingApiError(ex, 'Error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10 bg-harina">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-2">
          <SolanaLogo />
        </div>
        <p className="text-center text-text-muted text-sm mb-8">Nueva contraseña obligatoria</p>

        <div className="card">
          <h1 className="text-lg font-semibold text-text mb-1">Definir contraseña</h1>
          <p className="text-xs text-text-muted mb-6">
            Es tu primer acceso o se ha restablecido la cuenta. Sustituye la contraseña temporal por una definitiva.
          </p>

          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="lbl">Contraseña actual (temporal)</label>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="inp"
              />
            </div>
            <div>
              <label className="lbl">Nueva contraseña</label>
              <input
                type="password"
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="inp"
              />
            </div>
            <div>
              <label className="lbl">Confirmar nueva</label>
              <input
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="inp"
              />
            </div>
            {err && (
              <p className="toast toast--error" role="alert">
                {err}
              </p>
            )}
            <SolanaButton type="submit" className="w-full" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar y continuar'}
            </SolanaButton>
          </form>
        </div>
        {user && <p className="text-center text-[11px] text-text-faint mt-4 truncate max-w-full">{user.email}</p>}
      </div>
    </div>
  );
}
