import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { Employee } from '../../api/client';
import { employeesApi } from '../../api/client';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';

export default function EmpleadosPage() {
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const { employees: rows } = await employeesApi.list({ inactive: true });
      setEmployees(rows);
    } catch (e) {
      setEmployees([]);
      setErr(e instanceof Error ? e.message : 'No se pudieron cargar los empleados');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await employeesApi.create({ name: name.trim() });
      setName('');
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'No se pudo crear');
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
      setErr(ex instanceof Error ? ex.message : 'No se pudo renombrar');
    } finally {
      setBusy(false);
    }
  }

  async function setActive(id: string, isActive: boolean) {
    setBusy(true);
    setErr('');
    try {
      await employeesApi.patch(id, { isActive });
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'No se pudo actualizar');
    } finally {
      setBusy(false);
    }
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
        <ul className="card p-0 divide-y divide-border-light overflow-hidden">
          {employees.map((emp) => (
            <li key={emp.id} className="px-4 py-3 space-y-2">
              {editingId === emp.id ? (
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
              ) : (
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div>
                    <p className="text-base font-semibold text-text">{emp.name}</p>
                    <p className="text-sm text-text-muted">{emp.isActive ? 'Activo' : 'Inactivo'}</p>
                  </div>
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
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void setActive(emp.id, !emp.isActive)}
                      loading={busy}
                    >
                      {emp.isActive ? 'Desactivar' : 'Reactivar'}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
