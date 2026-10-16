import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { User, UserRow } from '../../api/client';
import { usersApi } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { SolanaButton } from '../../components/SolanaButton';

const ROLES: { id: 'admin' | 'user'; label: string }[] = [
  { id: 'admin', label: 'Administrador' },
  { id: 'user', label: 'Usuario' },
];

function roleLabel(r: string) {
  return ROLES.find((x) => x.id === r)?.label ?? r;
}

/** Etiqueta de portal según rol */
function portalAccess(role: string) {
  return role === 'user' ? 'Tienda' : 'Admin';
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
  const passwordPlaceholder = testMode ? '0000 por defecto' : `Mínimo ${minLength} caracteres`;
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'user'>('user');
  const [isActive, setIsActive] = useState(true);
  const [newPasswordOptional, setNewPasswordOptional] = useState('');
  const [err, setErr] = useState('');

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
    } else {
      setFullName('');
      setEmail('');
      setRole('user');
      setIsActive(true);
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
        });
        if (newPasswordOptional) {
          await usersApi.resetPassword(editing.id, newPasswordOptional);
        }
        await onSaved();
        onClose();
      } catch (ex) {
        setErr(ex instanceof Error ? ex.message : 'Error al guardar');
      } finally {
        setBusy(false);
      }
    } else {
      if (!email.trim()) {
        setErr('Indica el correo');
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
        setErr(ex instanceof Error ? ex.message : 'Error al crear');
      } finally {
        setBusy(false);
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-solana-primary/35 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-modal-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-solana-bg w-full max-w-lg rounded-2xl shadow-floating border border-solana-border overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-solana-border/60 bg-white/80 flex justify-between items-start gap-3">
          <div>
            <h2 id="user-modal-title" className="font-serif text-xl text-solana-primary">
              {editing ? 'Editar usuario' : 'Nuevo usuario'}
            </h2>
            <p className="text-xs text-solana-muted mt-0.5">
              {editing
                ? 'Actualiza datos, rol o acceso. La contraseña solo si necesitas una nueva temporal.'
                : 'Credenciales iniciales; el usuario podrá operar según el rol.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-solana-muted hover:text-solana-terracotta text-sm font-bold px-2 py-1 rounded-lg"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>
        <form onSubmit={onSubmit} className="p-5 overflow-y-auto space-y-4">
          <div>
            <label className="block text-[11px] font-bold text-solana-primary uppercase tracking-wide mb-1">Nombre</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border-2 border-solana-border px-3 py-2.5 text-sm min-h-[44px] text-solana-primary placeholder:text-solana-muted/50 focus:outline-none focus:border-solana-terracotta focus:ring-1 focus:ring-solana-terracotta/25"
              placeholder="Nombre visible"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-solana-primary uppercase tracking-wide mb-1">Correo electrónico</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border-2 border-solana-border px-3 py-2.5 text-sm min-h-[44px] text-solana-primary focus:outline-none focus:border-solana-terracotta focus:ring-1 focus:ring-solana-terracotta/25"
              autoComplete="off"
            />
          </div>
          {!editing && (
            <div>
              <label className="block text-[11px] font-bold text-solana-primary uppercase tracking-wide mb-1">
                Contraseña inicial
              </label>
              <input
                type="password"
                required={!testMode}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border-2 border-solana-border px-3 py-2.5 text-sm min-h-[44px] text-solana-primary focus:outline-none focus:border-solana-terracotta focus:ring-1 focus:ring-solana-terracotta/25"
                placeholder={passwordPlaceholder}
                autoComplete="new-password"
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-solana-primary uppercase tracking-wide mb-1">Rol</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'admin' | 'user')}
                disabled={!!editing && !!actor && editing.id === actor.id}
                className="w-full rounded-xl border-2 border-solana-border px-3 py-2.5 text-sm min-h-[44px] bg-white text-solana-primary focus:outline-none focus:border-solana-terracotta disabled:opacity-60"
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
                <label className="block text-[11px] font-bold text-solana-primary uppercase tracking-wide mb-1">Estado</label>
                <label
                  className={`inline-flex items-center gap-3 rounded-xl border-2 border-solana-border px-3 py-2 min-h-[44px] bg-white transition-colors ${
                    editing && actor && editing.id === actor.id ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer hover:bg-solana-light/80'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    disabled={!!editing && !!actor && editing.id === actor.id}
                    className="rounded border-solana-border text-solana-primary focus:ring-solana-terracotta disabled:cursor-not-allowed"
                  />
                  <span className="text-sm font-semibold text-solana-primary">Cuenta activa</span>
                </label>
              </div>
            )}
          </div>
          {editing && (
            <div>
              <label className="block text-[11px] font-bold text-solana-primary uppercase tracking-wide mb-1">
                Nueva contraseña temporal (opcional)
              </label>
              <input
                type="password"
                value={newPasswordOptional}
                onChange={(e) => setNewPasswordOptional(e.target.value)}
                className="w-full rounded-xl border-2 border-solana-border px-3 py-2.5 text-sm min-h-[44px] text-solana-primary focus:outline-none focus:border-solana-terracotta focus:ring-1 focus:ring-solana-terracotta/25"
                placeholder={testMode ? passwordPlaceholder : 'Solo si quieres forzar un nuevo acceso temporal'}
                autoComplete="new-password"
              />
            </div>
          )}
          {err && <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{err}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-solana-border/50">
            <SolanaButton type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancelar
            </SolanaButton>
            <SolanaButton type="submit" disabled={busy}>
              {editing ? 'Guardar cambios' : 'Crear usuario'}
            </SolanaButton>
          </div>
        </form>
      </div>
    </div>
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
      setLoadErr(e instanceof Error ? e.message : 'Error al cargar');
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
          <h1 className="text-2xl md:text-3xl font-serif text-solana-primary">Usuarios</h1>
          <p className="text-sm text-solana-muted mt-1 max-w-2xl leading-relaxed">
            Gestiona quién accede a SOLANA Stock: alta interna, roles y retirada de acceso sin perder el historial de la cuenta.
          </p>
        </div>
        <SolanaButton className="shrink-0 w-full sm:w-auto" onClick={openCreate}>
          Nuevo usuario
        </SolanaButton>
      </div>

      <section className="rounded-2xl border border-solana-border bg-white overflow-hidden shadow-soft">
        <div className="px-4 sm:px-5 py-3 border-b border-solana-border flex flex-wrap items-center justify-between gap-2 bg-[rgba(60,10,55,0.03)]">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-solana-primary">Equipo y accesos</h2>
          <button
            type="button"
            className="text-xs font-semibold text-solana-terracotta hover:underline underline-offset-2"
            onClick={() => load()}
            disabled={busy}
          >
            Actualizar lista
          </button>
        </div>
        {loadErr && <p className="p-4 text-red-700 text-sm">{loadErr}</p>}
        <ul className="divide-y divide-solana-border/70">
          {rows.map((u) => (
            <li
              key={u.id}
              className="px-4 sm:px-5 py-4 hover:bg-solana-light/40 transition-colors flex flex-col lg:flex-row lg:items-center gap-4"
            >
              <div className="flex-1 min-w-0 space-y-1">
                <p className="font-bold text-solana-primary text-base leading-tight truncate">
                  {u.fullName || u.email?.split('@')[0] || '—'}
                </p>
                <p className="text-sm text-solana-muted truncate">{u.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:gap-3">
                <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide bg-solana-light text-solana-primary border border-solana-border/60">
                  {roleLabel(u.role)}
                </span>
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                    u.isActive !== false ? 'bg-emerald-50 text-emerald-900 border border-emerald-200' : 'bg-neutral-100 text-neutral-600 border border-neutral-200'
                  }`}
                >
                  {u.isActive !== false ? 'Activo' : 'Inactivo'}
                </span>
                <span className="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-white text-solana-primary border border-solana-border/80">
                  Acceso: {portalAccess(u.role)}
                </span>
                {canEdit(u) ? (
                  <SolanaButton variant="ghost" className="!min-h-[40px] !py-2 !text-xs !px-3" onClick={() => openEdit(u)} disabled={busy}>
                    Editar
                  </SolanaButton>
                ) : (
                  <span className="text-[11px] text-solana-muted px-2">—</span>
                )}
              </div>
            </li>
          ))}
        </ul>
        {rows.length === 0 && !loadErr && (
          <p className="p-8 text-center text-sm text-solana-muted">No hay usuarios que mostrar.</p>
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
