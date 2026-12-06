import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi, settingsApi } from '../api/client';
import { canAccessAdmin } from '../auth/access';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Field } from '../components/Field';

export default function AjustesHub() {
  const { user, refresh, policy, setUser } = useAuth();
  const officeAccess = canAccessAdmin(user);
  const isNativeAdmin = user?.role === 'admin';
  const nav = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [emails, setEmails] = useState('');
  const [mailMsg, setMailMsg] = useState('');
  const [elevateEmail, setElevateEmail] = useState('');
  const [elevatePassword, setElevatePassword] = useState('');
  const [elevateErr, setElevateErr] = useState('');
  const [elevateBusy, setElevateBusy] = useState(false);

  useEffect(() => {
    if (!officeAccess) return;
    settingsApi
      .get()
      .then(({ settings }) => setEmails((settings.notifyEmails || []).join('\n')))
      .catch(() => setMailMsg('No se pudieron cargar los correos de aviso'));
  }, [officeAccess]);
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

  async function onDeelevate() {
    const { user: next } = await authApi.deelevate();
    setUser(next);
  }

  async function logout() {
    await authApi.logout();
    await refresh();
    nav('/login', { replace: true });
  }

  const officeLinks = [
    { to: '/admin/usuarios', label: 'Usuarios', hint: 'Cuentas de la tienda' },
    { to: '/ajustes/productos', label: 'Productos', hint: 'Unidades, mínimos, máximos y frecuencia' },
    { to: '/ajustes/empleados', label: 'Empleados', hint: 'Quién hace el conteo' },
    { to: '/admin/directorio', label: 'Proveedores', hint: 'Directorio de compra' },
    { to: '/admin/planificar', label: 'Planificar pedido', hint: 'Resumen por proveedor' },
    { to: '/admin/stock/merma', label: 'Merma', hint: 'Caducado, roto u otro' },
    { to: '/admin', label: 'Inicio oficina', hint: 'Niveles y avisos' },
  ];

  return (
    <div className="space-y-6 max-w-lg">
      <div>
        <h1 className="text-2xl text-text">Ajustes</h1>
        <p className="text-base text-text-muted mt-1">{user?.fullName || user?.email}</p>
        {user?.elevated ? (
          <p className="text-sm text-text-muted mt-1">
            Modo encargado: {user.elevated.fullName || user.elevated.email}
          </p>
        ) : null}
      </div>

      {!officeAccess && user?.role === 'user' ? (
        <form className="card space-y-3" onSubmit={onElevate}>
          <h2 className="text-lg font-semibold text-text">Modo encargado</h2>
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
      ) : null}

      {officeAccess && (
        <ul className="card p-0 divide-y divide-border-light overflow-hidden">
          {officeLinks.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="flex flex-col justify-center min-h-[var(--target-min)] px-4 py-3">
                <span className="text-base font-semibold text-text">{item.label}</span>
                <span className="text-sm text-text-muted">{item.hint}</span>
              </Link>
            </li>
          ))}
          <li>
            <a href="#notificaciones" className="flex flex-col justify-center min-h-[var(--target-min)] px-4 py-3">
              <span className="text-base font-semibold text-text">Notificaciones</span>
              <span className="text-sm text-text-muted">Alertas de stock bajo y conteos cerrados</span>
            </a>
          </li>
        </ul>
      )}

      {officeAccess && (
        <form
          id="notificaciones"
          className="card space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setMailMsg('');
            const notifyEmails = emails
              .split(/[\n,]+/)
              .map((email) => email.trim().toLowerCase())
              .filter(Boolean);
            try {
              const { settings } = await settingsApi.patch({ notifyEmails });
              setEmails((settings.notifyEmails || []).join('\n'));
              setMailMsg('Correos de aviso guardados');
            } catch (ex) {
              setMailMsg(ex instanceof Error ? ex.message : 'No se pudieron guardar los correos');
            }
          }}
        >
          <h2 className="text-lg font-semibold text-text">Notificaciones</h2>
          <p className="text-base text-text-muted">
            Un correo por cada conteo cerrado y un resumen al día si algo queda sin stock o bajo la mitad del mínimo.
          </p>
          <label className="lbl" htmlFor="correos-aviso">
            Correos de aviso
          </label>
          <textarea
            id="correos-aviso"
            className="inp min-h-24"
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
          />
          {mailMsg && <p className="text-base text-text">{mailMsg}</p>}
          <Button type="submit">Guardar correos</Button>
        </form>
      )}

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

      {user?.elevated && !isNativeAdmin ? (
        <Button variant="secondary" onClick={() => void onDeelevate()}>
          Salir del modo encargado
        </Button>
      ) : null}

      <Button variant="secondary" onClick={() => logout()}>
        Salir
      </Button>
    </div>
  );
}
