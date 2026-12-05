import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SolanaButton } from '../components/SolanaButton';

export default function AjustesHub() {
  const { user, refresh, policy } = useAuth();
  const nav = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const minLength = policy.minLength;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setToast('');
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
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      setToast('Contraseña actualizada');
      await refresh();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'No se pudo cambiar la contraseña');
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await authApi.logout();
    await refresh();
    nav('/login', { replace: true });
  }

  return (
    <div className="space-y-6 max-w-lg">
      <div>
        <h1 className="text-2xl text-text">Ajustes</h1>
        <p className="text-base text-text-muted mt-1">{user?.fullName || user?.email}</p>
      </div>

      <form onSubmit={onSubmit} className="card space-y-4">
        <h2 className="text-lg font-semibold text-text">Contraseña</h2>
        <div>
          <label className="lbl" htmlFor="clave-actual">
            Contraseña actual
          </label>
          <input
            id="clave-actual"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="inp"
          />
        </div>
        <div>
          <label className="lbl" htmlFor="clave-nueva">
            Nueva contraseña
          </label>
          <input
            id="clave-nueva"
            type="password"
            autoComplete="new-password"
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="inp"
          />
        </div>
        <div>
          <label className="lbl" htmlFor="clave-confirmar">
            Confirmar nueva
          </label>
          <input
            id="clave-confirmar"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="inp"
          />
        </div>
        {err && <p className="text-sm text-rejected-text">{err}</p>}
        {toast && <p className="text-sm text-approved-text">{toast}</p>}
        <SolanaButton type="submit" disabled={busy} className="!min-h-12">
          {busy ? 'Guardando…' : 'Cambiar contraseña'}
        </SolanaButton>
      </form>

      <SolanaButton variant="secondary" className="!min-h-12" onClick={() => logout()}>
        Salir
      </SolanaButton>
    </div>
  );
}
