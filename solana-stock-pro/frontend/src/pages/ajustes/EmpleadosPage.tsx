import { ChevronDown, ChevronRight } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { Employee } from '../../api/client';
import { employeesApi, userFacingApiError } from '../../api/client';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field } from '../../components/Field';

export default function EmpleadosPage() {
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [deactivateTarget, setDeactivateTarget] = useState<Employee | null>(null);
  const [inactiveOpen, setInactiveOpen] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const { employees: rows } = await employeesApi.list({ inactive: true });
      setEmployees(rows);
    } catch (e) {
      setEmployees([]);
      setErr(userFacingApiError(e, 'No se pudieron cargar los empleados'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const active = useMemo(() => (employees || []).filter((e) => e.isActive), [employees]);
  const inactive = useMemo(() => (employees || []).filter((e) => !e.isActive), [employees]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await employeesApi.create({ name: name.trim() });
      setName('');
      await load();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo crear'));
    } finally {
      setBusy(false);
    }
  }

  async function saveRename(id: string) {
    setBusy(true);
    setErr('');
    try {
      await employeesApi.patch(id, { name: editName.trim() });
      setEditingId(null);
      await load();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo renombrar'));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeactivate() {
    if (!deactivateTarget) return;
    setBusy(true);
    setErr('');
    try {
      await employeesApi.patch(deactivateTarget.id, { isActive: false });
      setDeactivateTarget(null);
      await load();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo desactivar'));
    } finally {
      setBusy(false);
    }
  }

  async function reactivate(id: string) {
    setBusy(true);
    setErr('');
    try {
      await employeesApi.patch(id, { isActive: true });
      await load();
    } catch (ex) {
      setErr(userFacingApiError(ex, 'No se pudo reactivar'));
    } finally {
      setBusy(false);
    }
  }

  function renderRow(emp: Employee) {
    if (editingId === emp.id) {
      return (
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            className="inp flex-1"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            aria-label="Nuevo nombre"
          />
          <Button type="button" onClick={() => void saveRename(emp.id)} loading={busy}>
            Guardar
          </Button>
          <Button type="button" variant="secondary" onClick={() => setEditingId(null)}>
            Cancelar
          </Button>
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <p className="text-base font-semibold text-text">{emp.name}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setEditingId(emp.id);
              setEditName(emp.name);
            }}
          >
            Renombrar
          </Button>
          {emp.isActive ? (
            <Button type="button" variant="danger" onClick={() => setDeactivateTarget(emp)}>
              Desactivar
            </Button>
          ) : (
            <Button type="button" variant="secondary" loading={busy} onClick={() => void reactivate(emp.id)}>
              Reactivar
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl text-text">Empleados</h1>
        <p className="text-base text-text-muted mt-1">
          Quién hace el conteo. Se desactivan; no se borran.
        </p>
      </div>

      <form className="card space-y-3" onSubmit={onCreate}>
        <Field
          id="empleado-nombre"
          label="Nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Button type="submit" loading={busy}>
          Añadir
        </Button>
      </form>

      {err ? (
        <p className="text-base text-rejected-text" role="alert">
          {err}
        </p>
      ) : null}

      {!employees ? (
        <p className="text-base text-text-muted">Cargando…</p>
      ) : employees.length === 0 ? (
        <p className="card text-base text-text-muted">Todavía no hay empleados.</p>
      ) : (
        <div className="space-y-4">
          <ul className="card p-0 divide-y divide-border-light overflow-hidden">
            {active.map((emp) => (
              <li key={emp.id} className="px-4 py-3 space-y-2">
                {renderRow(emp)}
              </li>
            ))}
            {active.length === 0 ? (
              <li className="px-4 py-3 text-base text-text-muted">No hay empleados activos.</li>
            ) : null}
          </ul>

          {inactive.length > 0 ? (
            <section className="card space-y-2">
              <button
                type="button"
                className="w-full min-h-[var(--target-min)] flex items-center justify-between text-left"
                aria-expanded={inactiveOpen}
                onClick={() => setInactiveOpen((v) => !v)}
              >
                <span className="text-base font-semibold text-text">
                  Desactivados ({inactive.length})
                </span>
                {inactiveOpen ? (
                  <ChevronDown size={20} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
              {inactiveOpen ? (
                <ul className="divide-y divide-border-light border-t border-border-light">
                  {inactive.map((emp) => (
                    <li key={emp.id} className="px-1 py-3 space-y-2">
                      {renderRow(emp)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}
        </div>
      )}

      <Dialog
        open={Boolean(deactivateTarget)}
        title={`¿Desactivar a ${deactivateTarget?.name || ''}?`}
        onClose={() => setDeactivateTarget(null)}
        destructive
        secondaryAction={{ label: 'Cancelar', onClick: () => setDeactivateTarget(null) }}
        primaryAction={{
          label: 'Desactivar',
          loading: busy,
          onClick: () => void confirmDeactivate(),
        }}
      >
        <p>No aparecerá en la lista del conteo. Su historial se mantiene.</p>
      </Dialog>
    </div>
  );
}
