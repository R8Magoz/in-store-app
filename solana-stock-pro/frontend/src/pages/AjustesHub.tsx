import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi, settingsApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { SolanaButton } from '../components/SolanaButton';

export default function AjustesHub() {
  const { user, refresh, policy } = useAuth();
  const isAdmin = user?.role === 'admin';
  const nav = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [emails, setEmails] = useState('');
  const [mailMsg, setMailMsg] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    settingsApi
      .get()
      .then(({ settings }) => setEmails((settings.notifyEmails || []).join('\n')))
      .catch(() => setMailMsg('No se pudieron cargar los correos de aviso'));
  }, [isAdmin]);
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

      {isAdmin && (
        <ul className="card !p-0 divide-y divide-border-light overflow-hidden">
          {[
            { to: '/admin/usuarios', label: 'Usuarios', hint: 'Cuentas de la tienda' },
            { to: '/admin/catalogo', label: 'Catálogo', hint: 'Productos, familias, mínimos y frecuencia' },
            { to: '/admin/directorio', label: 'Proveedores', hint: 'Directorio de compra' },
            { to: '/admin/planificar', label: 'Planificar pedido', hint: 'Un pedido por proveedor' },
            { to: '/admin/stock/merma', label: 'Merma', hint: 'Caducado, roto u otro' },
          ].map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="flex flex-col justify-center min-h-12 px-4 py-3">
                <span className="text-base font-semibold text-text">{item.label}</span>
                <span className="text-sm text-text-muted">{item.hint}</span>
              </Link>
            </li>
          ))}
          <li>
            <a href="#notificaciones" className="flex flex-col justify-center min-h-12 px-4 py-3">
              <span className="text-base font-semibold text-text">Notificaciones</span>
              <span className="text-sm text-text-muted">Alertas de stock bajo y conteos cerrados</span>
            </a>
          </li>
        </ul>
      )}

      {isAdmin && (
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
          <textarea id="correos-aviso" className="inp min-h-24" value={emails} onChange={(e) => setEmails(e.target.value)} />
          {mailMsg && <p className="text-base text-text">{mailMsg}</p>}
          <SolanaButton type="submit" className="!min-h-12">
            Guardar correos
          </SolanaButton>
        </form>
      )}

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
