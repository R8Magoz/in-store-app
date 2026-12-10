import { FormEvent, useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { User, UserRow } from '../../api/client';
import { usersApi, userFacingApiError} from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { SolanaButton } from '../../components/SolanaButton';

/** Mirrors the backend rule: admins need a real password, also in test mode. */
const ADMIN_MIN_PASSWORD_LENGTH = 10;
const ADMIN_PASSWORD_ERROR = 'Los administradores necesitan una contraseña de al menos 10 caracteres';

const ROLES: { id: 'admin' | 'user'; label: string }[] = [
  { id: 'admin', label: 'Administrador' },
  { id: 'user', label: 'Tablet tienda' },
];

function roleLabel(r: string) {
  return ROLES.find((x) => x.id === r)?.label ?? r;
}

type ModalProps = {
  open: boolean;
  editing: UserRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  actor: User | null;
  busy: boolean;
  setBusy: (v: boolean) => void;
};

function UserModal({ open, editing, onClose, onSaved, actor, busy, setBusy }: ModalProps) {
  const { policy } = useAuth();
  const minLength = policy.minLength;
  const testMode = policy.testMode;
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'user'>('user');
  const [isActive, setIsActive] = useState(true);
  const [receivesAlerts, setReceivesAlerts] = useState(true);
  const [newPasswordOptional, setNewPasswordOptional] = useState('');
  const [err, setErr] = useState('');
  const isAdminRole = role === 'admin';
  const passwordHint = isAdminRole
    ? `Mínimo ${ADMIN_MIN_PASSWORD_LENGTH} caracteres`
    : testMode
      ? 'Vacía: 0000, se cambia al entrar'
      : `Mínimo ${minLength} caracteres`;

  useEffect(() => {
    if (!open) return;
    setErr('');
    setPassword('');
    setNewPasswordOptional('');
    if (editing) {
      setFullName(editing.fullName || '');
      setEmail(editing.email);
      setRole(editing.role === 'admin' ? 'admin' : 'user');
      setIsActive(editing.isActive !== false);
      setReceivesAlerts(editing.receivesAlerts !== false);
    } else {
      setFullName('');
      setEmail('');
      setRole('user');
      setIsActive(true);
      setReceivesAlerts(true);
    }
  }, [open, editing]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    if (!fullName.trim()) {
      setErr('Indica el nombre');
      return;
    }
    if (editing) {
      if (isAdminRole && newPasswordOptional && newPasswordOptional.length < ADMIN_MIN_PASSWORD_LENGTH) {
        setErr(ADMIN_PASSWORD_ERROR);
        return;
      }
      if (newPasswordOptional && newPasswordOptional.length < minLength) {
        setErr(`La nueva contraseña temporal debe tener al menos ${minLength} caracteres`);
        return;
      }
      setBusy(true);
      try {
        await usersApi.patch(editing.id, {
          fullName: fullName.trim(),
          email: email.trim(),
          role,
          isActive,
          receivesAlerts: role === 'admin' ? receivesAlerts : false,
        });
        if (newPasswordOptional) {
          await usersApi.resetPassword(editing.id, newPasswordOptional);
        }
        await onSaved();
        onClose();
      } catch (ex) {
        setErr(userFacingApiError(ex, 'Error al guardar'));
      } finally {
        setBusy(false);
      }
    } else {
      if (!email.trim()) {
        setErr('Indica el correo');
        return;
      }
      if (isAdminRole && password.length < ADMIN_MIN_PASSWORD_LENGTH) {
        setErr(ADMIN_PASSWORD_ERROR);
        return;
      }
      if (!testMode && (!password || password.length < minLength)) {
        setErr(`La contraseña inicial debe tener al menos ${minLength} caracteres`);
        return;
      }
      if (testMode && password && password.length < minLength) {
        setErr(`La contraseña inicial debe tener al menos ${minLength} caracteres`);
        return;
      }
      setBusy(true);
      try {
        await usersApi.create({
          fullName: fullName.trim(),
          email: email.trim(),
          password: password || '',
          role,
        });
        await onSaved();
        onClose();
      } catch (ex) {
        setErr(userFacingApiError(ex, 'Error al crear'));
      } finally {
        setBusy(false);
      }
    }
  }

  return createPortal(
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-modal-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel !max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col !p-0">
        <div className="px-5 py-4 border-b border-border flex justify-between items-start gap-3">
          <div>
            <h2 id="user-modal-title" className="text-xl text-text">
              {editing ? 'Editar usuario' : 'Nuevo usuario'}
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              {editing
                ? 'Actualiza datos, rol o acceso. La contraseña solo si necesitas una nueva temporal.'
                : 'Credenciales iniciales; el usuario podrá operar según el rol.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-text-muted hover:text-teja text-sm font-bold px-2 py-1 rounded-lg"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>
        <form onSubmit={onSubmit} className="p-5 overflow-y-auto space-y-4">
          <div>
            <label className="lbl">Nombre</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="inp"
              placeholder="Nombre visible"
            />
          </div>
          <div>
            <label className="lbl">Correo electrónico</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="inp"
              autoComplete="off"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="lbl">Rol</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'admin' | 'user')}
                disabled={!!editing && !!actor && editing.id === actor.id}
                className="inp"
              >
                {ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            {editing && (
              <div className="flex flex-col justify-end">
                <label className="lbl">Estado</label>
                <label
                  className={`inline-flex items-center gap-3 rounded-[7px] border border-border px-3 py-2 min-h-[44px] bg-sal transition-colors ${
                    editing && actor && editing.id === actor.id ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer hover:bg-alpha-teja-7/80'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    disabled={!!editing && !!actor && editing.id === actor.id}
                    className="rounded border-border text-text focus:ring-teja disabled:cursor-not-allowed"
                    style={{ accentColor: 'var(--color-teja)' }}
                  />
                  <span className="text-sm font-semibold text-text">Cuenta activa</span>
                </label>
                {editing && actor && editing.id === actor.id ? (
                  <p className="mt-1 text-sm text-text-muted">No puedes desactivar tu propia cuenta</p>
                ) : null}
              </div>
            )}
          </div>
          {!editing && (
            <div>
              <label className="lbl" htmlFor="new-user-password">
                Contraseña inicial
              </label>
              <input
                id="new-user-password"
                type="password"
                required={!testMode || isAdminRole}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="inp"
                aria-describedby="new-user-password-hint"
                autoComplete="new-password"
              />
              <p id="new-user-password-hint" className="mt-1 text-sm text-text-muted">
                {passwordHint}
              </p>
            </div>
          )}
          {(role === 'admin' || editing?.role === 'admin') && (
            <label className="inline-flex items-center gap-3 rounded-[7px] border border-border px-3 py-2 min-h-[44px] bg-sal cursor-pointer hover:bg-alpha-teja-7/80">
              <input
                type="checkbox"
                checked={receivesAlerts}
                onChange={(e) => setReceivesAlerts(e.target.checked)}
                className="rounded border-border text-text focus:ring-teja"
                style={{ accentColor: 'var(--color-teja)' }}
              />
              <span className="text-sm font-semibold text-text">Recibe avisos por email</span>
            </label>
          )}
          {editing && (
            <div>
              <label className="lbl">
                Nueva contraseña temporal (opcional)
              </label>
              <input
                type="password"
                value={newPasswordOptional}
                onChange={(e) => setNewPasswordOptional(e.target.value)}
                className="inp"
                placeholder="Solo si quieres forzar un nuevo acceso temporal"
                autoComplete="new-password"
              />
            </div>
          )}
          {err && <p className="toast toast--error" role="alert">{err}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-border/50">
            <SolanaButton type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancelar
            </SolanaButton>
            <SolanaButton type="submit" disabled={busy}>
              {editing ? 'Guardar cambios' : 'Crear usuario'}
            </SolanaButton>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

export default function UsuariosPage() {
  const { user: actor } = useAuth();
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loadErr, setLoadErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);

  const load = useCallback(async () => {
    setLoadErr('');
    try {
      const { users } = await usersApi.list();
      setRows(users);
    } catch (e) {
      setLoadErr(userFacingApiError(e, 'Error al cargar'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const canEdit = (u: UserRow) => {
    if (!actor) return false;
    return actor.role === 'admin';
  };

  function openCreate() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(u: UserRow) {
    setEditing(u);
    setModalOpen(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl text-text">Usuarios</h1>
          <p className="text-sm text-text-muted mt-1 max-w-2xl leading-relaxed">
            Gestiona quién accede a Solana Stock: alta interna, roles y retirada de acceso sin perder el historial de la cuenta.
          </p>
        </div>
        <SolanaButton className="shrink-0 w-full sm:w-auto" onClick={openCreate}>
          Nuevo usuario
        </SolanaButton>
      </div>

      <section className="card !p-0 overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-border bg-surface-warm">
          <h2 className="text-sm font-semibold text-text">Equipo y accesos</h2>
        </div>
        {loadErr && <p className="p-4 text-rejected-text text-sm">{loadErr}</p>}
        <ul className="divide-y divide-border/70">
          {rows.map((u) => (
            <li
              key={u.id}
              className="px-4 sm:px-5 py-4 hover:bg-alpha-teja-7/40 transition-colors flex flex-col lg:flex-row lg:items-center gap-4"
            >
              <div className="flex-1 min-w-0 space-y-1">
                <p className="font-bold text-text text-base leading-tight truncate">
                  {u.fullName || u.email?.split('@')[0] || '—'}
                </p>
                <p className="text-sm text-text-muted truncate">{u.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:gap-3">
                <span className="inline-flex items-center rounded-full px-2.5 py-1 text-sm font-semibold bg-alpha-teja-7 text-text border border-border/60">
                  {roleLabel(u.role)}
                </span>
                <span
                  className={`inline-flex rounded-full px-2.5 py-1 text-sm font-semibold ${
                    u.isActive !== false ? 'badge badge--approved' : 'badge badge--pending'
                  }`}
                >
                  {u.isActive !== false ? 'Activa' : 'Desactivada'}
                </span>
                {canEdit(u) ? (
                  <SolanaButton variant="ghost" className="!min-h-[40px] !py-2 !text-xs !px-3" onClick={() => openEdit(u)} disabled={busy}>
                    Editar
                  </SolanaButton>
                ) : (
                  <span className="text-[11px] text-text-muted px-2">—</span>
                )}
              </div>
            </li>
          ))}
        </ul>
        {rows.length === 0 && !loadErr && (
          <p className="p-8 text-center text-sm text-text-muted">No hay usuarios que mostrar.</p>
        )}
      </section>

      <UserModal
        open={modalOpen}
        editing={editing}
        onClose={() => setModalOpen(false)}
        onSaved={load}
        actor={actor ?? null}
        busy={busy}
        setBusy={setBusy}
      />
    </div>
  );
}
