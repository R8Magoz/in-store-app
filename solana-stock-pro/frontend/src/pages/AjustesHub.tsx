import { FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { canAccessAdmin } from '../auth/access';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Field } from '../components/Field';

/** Hub: elevate for Tienda, or land on Productos once office access is active. */
export default function AjustesHub() {
  const { user, policy, setUser, refresh } = useAuth();
  const nav = useNavigate();
  const officeAccess = canAccessAdmin(user);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [elevateEmail, setElevateEmail] = useState('');
  const [elevatePassword, setElevatePassword] = useState('');
  const [elevateErr, setElevateErr] = useState('');
  const [elevateBusy, setElevateBusy] = useState(false);
  const minLength = policy.minLength;

  if (officeAccess) {
    return <Navigate to="/ajustes/productos" replace />;
  }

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

  async function onElevate(e: FormEvent) {
    e.preventDefault();
    setElevateErr('');
    setElevateBusy(true);
    try {
      const { user: next } = await authApi.elevate({ email: elevateEmail, password: elevatePassword });
      setUser(next);
      setElevatePassword('');
    } catch (ex) {
      setElevateErr(ex instanceof Error ? ex.message : 'No se pudo abrir el modo encargado');
    } finally {
      setElevateBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-lg">
      <form className="card space-y-3" onSubmit={onElevate}>
        <h1 className="text-2xl text-text">Modo encargado</h1>
        <p className="text-base text-text-muted">
          Introduce la cuenta de un administrador. La sesión de la tienda no se cierra. Tras 10 minutos sin
          actividad de encargado, vuelves a la tienda.
        </p>
        <Field
          id="encargado-email"
          label="Correo del encargado"
          type="email"
          autoComplete="username"
          required
          value={elevateEmail}
          onChange={(e) => setElevateEmail(e.target.value)}
        />
        <Field
          id="encargado-clave"
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          required
          value={elevatePassword}
          onChange={(e) => setElevatePassword(e.target.value)}
        />
        {elevateErr && (
          <p className="text-base text-rejected-text" role="alert">
            {elevateErr}
          </p>
        )}
        <Button type="submit" loading={elevateBusy}>
          Entrar como encargado
        </Button>
      </form>

      <form onSubmit={onSubmit} className="card space-y-4">
        <h2 className="text-lg font-semibold text-text">Contraseña</h2>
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
        />
        {err && <p className="text-base text-rejected-text">{err}</p>}
        {toast && <p className="text-base text-approved-text">{toast}</p>}
        <Button type="submit" loading={busy}>
          Cambiar contraseña
        </Button>
      </form>

      <Button
        variant="secondary"
        onClick={async () => {
          await authApi.logout();
          await refresh();
          nav('/login', { replace: true });
        }}
      >
        Cerrar sesión de la tablet
      </Button>
    </div>
  );
}
