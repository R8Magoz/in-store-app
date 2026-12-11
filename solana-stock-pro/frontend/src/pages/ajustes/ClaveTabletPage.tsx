import { FormEvent, useState } from 'react';
import { authApi, userFacingApiError} from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';

/** Change the Tienda tablet password (only reachable after elevation / admin). */
export default function ClaveTabletPage() {
  const { policy, refresh } = useAuth();
  const minLength = policy.minLength;
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);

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
      setErr(userFacingApiError(ex, 'No se pudo cambiar la contraseña'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-lg">
      <div>
        <h1 className="text-2xl text-text">Contraseña</h1>
        <p className="text-base text-text-muted mt-1">
          Cambia la contraseña de la cuenta Tienda de esta tablet.
        </p>
      </div>
      <form onSubmit={onSubmit} className="card space-y-4">
        <Field
          id="clave-actual"
          label="Contraseña actual"
          type="password"
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
        />
        <Field
          id="clave-nueva"
          label="Nueva contraseña"
          type="password"
          autoComplete="new-password"
          required
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        <Field
          id="clave-confirmar"
          label="Confirmar nueva"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={err || undefined}
        />
        {toast ? <p className="text-base text-approved-text">{toast}</p> : null}
        <Button type="submit" loading={busy}>
          Cambiar contraseña
        </Button>
      </form>
    </div>
  );
}
